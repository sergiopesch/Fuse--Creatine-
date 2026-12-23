const { test, expect, assetPath } = require('./site-fixture');

const roomURL = '/research-lab?view=archive';

const archiveFiles = ['/css/research-lab.css', '/js/research-lab.js'];

test('the pilot starts without fetching the archive or its controller', async ({ page }) => {
    const requests = [];
    page.on('request', request => requests.push(assetPath(new URL(request.url()).pathname)));
    await page.addInitScript(() =>
        Object.defineProperty(navigator, 'connection', { value: { saveData: true } })
    );
    for (const path of ['/research-lab', '/research-lab?view=room']) {
        await page.goto(path);
        await expect(page.locator('#p-primary')).toBeEnabled();
        await expect(page.locator('#world-main')).toHaveAttribute('data-view', 'flat');
    }
    expect(requests).toContain('/js/generated/pilot.js');
    for (const file of [
        ...archiveFiles,
        '/js/generated/pilot-floor.js',
        '/assets/lab/team.bin',
        '/assets/lab/drape.webp',
        '/assets/models/fuse.bin',
    ]) {
        expect(requests).not.toContain(file);
    }
});

test('the pilot downloads alongside the sound bus and mounts after it', async ({ page }) => {
    await page.addInitScript(() =>
        Object.defineProperty(navigator, 'connection', { value: { saveData: true } })
    );
    let release;
    const sound = new Promise(resolve => {
        release = resolve;
    });
    await page.route('**/js/sound.js', async route => {
        await sound;
        await route.continue();
    });
    const pilot = page.waitForRequest('**/js/generated/pilot.js', { timeout: 5000 });
    try {
        await page.goto('/research-lab', { waitUntil: 'commit' });
        await pilot;
        await expect(page.locator('#p-primary')).toHaveCount(0);
    } finally {
        release();
    }
    await expect(page.locator('#p-primary')).toBeEnabled();
});

test('the room requests its code and portraits without waiting for the crew', async ({ page }) => {
    const requests = [];
    page.on('request', request => requests.push(assetPath(new URL(request.url()).pathname)));
    const portraits = () => requests.filter(file => /\/lab\/portraits\/(?!mattes)/.test(file));
    let release;
    const crew = new Promise(resolve => {
        release = resolve;
    });
    await page.route('**/assets/lab/team.bin', async route => {
        await crew;
        await route.continue();
    });
    await page.route('**/js/generated/pilot-floor.js', async route => {
        // The page itself names the shared runtime, ahead of the floor.
        await expect
            .poll(() => requests.some(file => /\/shared-[\w-]+\.js$/.test(file)))
            .toBe(true);
        await route.continue();
    });
    try {
        await page.goto('/research-lab');
        await expect.poll(() => portraits().length).toBe(6);
    } finally {
        release();
    }
    await expect(page.locator('#world-main')).toHaveAttribute('data-view', 'room', {
        timeout: 30000,
    });
    // Three.js picks up the same responses instead of downloading them again.
    expect(new Set(portraits()).size).toBe(6);
    expect(portraits()).toHaveLength(6);
    for (const map of ['drape', 'portraits/mattes'])
        expect(requests.filter(file => file === `/assets/lab/${map}.webp`)).toHaveLength(1);
});

test('station view keeps the portrait poster at the exact crop breakpoint', async ({ page }) => {
    await page.setViewportSize({ width: 920, height: 1000 });
    await page.addInitScript(() =>
        Object.defineProperty(navigator, 'connection', { value: { saveData: true } })
    );
    const requests = [];
    page.on('request', request => requests.push(assetPath(new URL(request.url()).pathname)));
    await page.goto('/research-lab');
    await expect(page.locator('#world-main')).toHaveAttribute('data-view', 'flat');
    await expect(page.locator('#skyline')).toHaveCSS('background-image', /home-portrait\.avif/);
    expect(requests).not.toContain('/assets/lab/floor/home.avif');
});

test('a missing lab entry script leaves a keyboard retry on the same route', async ({ page }) => {
    await page.addInitScript(() =>
        Object.defineProperty(navigator, 'connection', { value: { saveData: true } })
    );
    await page.route('**/js/lab-entry.js', route => route.abort(), { times: 1 });
    await page.goto('/research-lab?view=room');
    const retry = page.getByRole('link', { name: 'Reload the lab' });
    await expect(retry).toBeVisible();
    await retry.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#p-primary')).toBeEnabled();
    await expect(page).toHaveURL(/\/research-lab\?view=room$/);
    await expect(page.locator('#labRetry')).toHaveCount(0);
});

test('missing archive styles leave a usable route to the live floor', async ({ page }) => {
    const requests = [];
    page.on('request', request => requests.push(assetPath(new URL(request.url()).pathname)));
    await page.route('**/css/research-lab.css', route => route.abort());
    await page.goto(roomURL);
    await expect(page.locator('#shiftError')).toBeVisible();
    await expect(page.locator('#shiftError a')).toHaveAttribute('href', '/research-lab');
    expect(requests).not.toContain('/api/research-lab');
    expect(requests).not.toContain('/js/generated/lab.js');
});

test('the live bench animates without loading the 3D room', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const requests = [];
    page.on('request', request => requests.push(assetPath(new URL(request.url()).pathname)));
    await page.goto('/research-lab?view=bench');
    const bench = page.locator('canvas#bench');
    await expect(bench).toBeVisible();
    for (const file of archiveFiles) expect(requests).toContain(file);
    expect(requests).not.toContain('/js/generated/pilot.js');
    await expect(page.locator('#benchStage')).toHaveAttribute('data-physics', 'wasm-120');
    const pause = page.locator('#benchPause');
    await expect(pause).toHaveAccessibleName('Pause simulation');
    const progress = page.locator('#benchProgress');
    const start = Number(await progress.inputValue());
    await expect.poll(async () => Number(await progress.inputValue())).toBeGreaterThan(start + 0.4);

    // Downsample the live layer only, so movement in a CSS overlay cannot pass this check.
    const frame = () =>
        bench.evaluate(canvas => {
            const sample = document.createElement('canvas');
            sample.width = sample.height = 64;
            sample.getContext('2d').drawImage(canvas, 0, 0, 64, 64);
            return sample.toDataURL();
        });
    const initialFrame = await frame();
    await expect.poll(frame).not.toBe(initialFrame);
    await pause.click();
    await expect(pause).toHaveAccessibleName('Resume simulation');

    const bytes = await page.evaluate(async () => {
        await document.fonts.ready;
        return [
            ...performance.getEntriesByType('navigation'),
            ...performance.getEntriesByType('resource'),
        ].reduce((sum, file) => sum + file.encodedBodySize, 0);
    });
    expect(bytes).toBeGreaterThan(0);
    // Both projects use 1× pixels. The phone loads the smaller room photograph.
    expect(bytes).toBeLessThan(page.viewportSize().width < 600 ? 630000 : 690000);
    expect(
        requests.filter(path =>
            /\.(bin|glb)$|\/(studio\.avif|lab\.js|shared-[\w-]+\.js)$/.test(path)
        )
    ).toEqual([]);
});

test.describe('high-density screens', () => {
    test.use({ deviceScaleFactor: 3 });
    test('match the instrument textures to the projected glass', async ({ page }) => {
        await page.goto('/research-lab?view=bench');
        await page.waitForFunction(() => performance.getEntriesByName('bench-ready').length);
        const textures = await page.evaluate(() =>
            performance
                .getEntriesByType('resource')
                .filter(entry => /\/bench\/(grip|glass|square).*\.webp$/.test(entry.name))
                .map(entry => [entry.name.split('/').pop(), entry.encodedBodySize])
        );
        const phone = page.viewportSize().width < 600;
        const suffix = phone ? '-medium.webp' : '.webp';
        expect(textures.map(([file]) => file).sort()).toEqual(
            ['glass', 'grip', 'square'].map(name => name + suffix)
        );
        if (phone) expect(textures.reduce((sum, [, bytes]) => sum + bytes, 0)).toBeLessThan(205000);
    });
});

test('seek the paused bench, explore the lab from the notebook and return', async ({ page }) => {
    await page.goto('/research-lab?view=bench');
    const bench = page.locator('#benchStage');
    const room = page.locator('#labViewport');
    const pause = page.locator('#benchPause');
    const progress = page.locator('#benchProgress');
    await expect(bench).toBeVisible();
    await expect(room).toBeHidden();
    await expect(pause).toHaveAccessibleName('Resume simulation');
    await expect(progress).toHaveValue('0');

    const seeks = [];
    page.on('request', request => {
        if (request.method() === 'POST' && request.url().includes('/api/research-lab?view=bench')) {
            seeks.push(request.postDataJSON());
        }
    });
    await progress.press('End');
    await expect(page.locator('#benchResults')).toBeVisible();
    await expect(progress).toHaveValue('365.5');
    await progress.press('Home');
    await expect(page.locator('#benchResults')).toBeHidden();
    await expect(progress).toHaveValue('0');
    expect(seeks).toEqual([
        { action: 'seek', tick: 42 },
        { action: 'seek', tick: 0 },
    ]);
    await expect(pause).toHaveAccessibleName('Resume simulation');

    await page.locator('#benchMenu').click();
    const notebook = page.locator('#labNotebook');
    await expect(notebook.getByRole('tabpanel', { name: 'Overview' })).toBeVisible();
    await expect(notebook.locator('#labClock')).toHaveText('Tick 000');
    await notebook.locator('#exploreRoom').click();
    await expect(notebook).toBeHidden();
    await expect(room).toBeVisible();
    await expect(bench).toBeHidden();
    await page.locator('#returnBench').click();
    await expect(room).toBeHidden();
    await expect(bench).toBeVisible();
    await expect(pause).toHaveAccessibleName('Resume simulation');
});

test('a refused Wasm module keeps the trial and notebook usable', async ({ page }) => {
    await page.route('**/physics.wasm', route => route.abort());
    await page.goto('/research-lab?view=bench');
    await expect(page.locator('#benchStage')).toHaveAttribute('data-physics', 'analytic');
    await page.locator('#benchProgress').press('End');
    await expect(page.locator('#benchHeading')).toHaveText('Out of the model.');
    await page.locator('#benchResults').click();
    await expect(page.getByRole('tabpanel', { name: 'Results' })).toBeVisible();
});

async function openMap(page) {
    // Exercise the same fallback as a device that cannot create a GPU context.
    await page.addInitScript(() => {
        const getContext = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
            if (type.includes('webgl')) return null;
            return getContext.call(this, type, ...args);
        };
    });
    await page.goto(roomURL);
    await expect(page.locator('.lab-world-map')).toBeVisible();
    await expect(page.locator('#agentLayer [data-agent]')).toHaveCount(7);
}

async function openOverview(page) {
    await page.locator('#openNotebook').click();
    await expect(page.getByRole('tabpanel', { name: 'Overview' })).toBeVisible();
}

test('the team and map work while the 3D module is still loading', async ({ page }) => {
    let release;
    const pending = new Promise(resolve => (release = resolve));
    await page.route('**/js/generated/lab.js*', async route => {
        await pending;
        await route.fulfill({
            contentType: 'application/javascript',
            body: `document.body.dataset.moduleReady = 'true';
                export function mountLab() { throw new Error('Unexpected mount in map view'); }`,
        });
    });
    await page.goto(roomURL, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#sceneStatus')).toBeVisible();
    await expect(page.locator('#agentRoster [data-agent="ava"] img')).toHaveAttribute(
        'src',
        /headshots\/ava\.webp$/
    );
    await page.locator('#follow').click();
    await expect(page.locator('#agentFocus')).toBeVisible();
    await page.getByRole('button', { name: 'Open 2D map' }).click();
    await expect(page.locator('.lab-world-map')).toBeVisible();
    release();
    await expect(page.locator('body')).toHaveAttribute('data-module-ready', 'true');
    await page.locator('#stepOnce').click();
    await expect(page.locator('#stepCount')).toHaveText('01 / 42');
    await expect(page.locator('#focusAgent')).toContainText('Dr. Ava Palate');
    await expect(page.getByRole('button', { name: 'Open 3D lab' })).toBeVisible();
    await expect(page.locator('#hypothesisList > *')).toHaveCount(0);
    await openOverview(page);
    await page.getByRole('tab', { name: 'Results' }).click();
    await expect(page.locator('#dailyDiscoveryDetail tr').first()).toContainText('B-401');
});

test('manual progress survives reload until a reset is confirmed', async ({ page }) => {
    await openMap(page);
    const clock = page.locator('#labClock');
    const advance = page.locator('#advanceWorld');
    const reset = page.locator('#resetWorld');
    const dialog = page.locator('#resetDialog');

    await openOverview(page);
    await expect(clock).toHaveText('Tick 000');
    await expect(page.locator('#worldMode')).toHaveText('Paused');
    await advance.click();
    await expect(clock).toHaveText('Tick 001');
    await reset.click();
    const cancel = dialog.getByRole('button', { name: 'Cancel' });
    await expect(cancel).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(reset).toBeFocused();
    await page.reload();
    await openOverview(page);
    await expect(clock).toHaveText('Tick 001');

    await reset.click();
    await dialog.getByRole('button', { name: 'Reset simulation' }).click();
    await expect(clock).toHaveText('Tick 000');
    await expect(advance).toBeFocused();
    await page.reload();
    await openOverview(page);
    await expect(clock).toHaveText('Tick 000');
});

test('the map and keyboard notebook remain usable without WebGL', async ({ page }) => {
    await openMap(page);
    await page.locator('#agentLayer [data-agent="ava"]').click();
    await expect(page.locator('#focusAgent')).toContainText('Dr. Ava Palate');
    const opener = page.locator('#openAgent');
    await opener.click();
    const notebook = page.locator('#labNotebook');
    const tab = name => notebook.getByRole('tab', { name });
    const team = tab('Team');
    await expect(team).toHaveAttribute('aria-selected', 'true');
    await expect(notebook.locator('#selectedAgentName')).toHaveText('Dr. Ava Palate');
    await team.press('ArrowRight');
    await expect(tab('Activity')).toBeFocused();
    await expect(tab('Activity')).toHaveAttribute('aria-selected', 'true');
    await expect(notebook.locator('#conversationFeed')).toBeVisible();
    await page.keyboard.press('End');
    await expect(tab('Results')).toBeFocused();
    await expect(notebook.locator('#dailyDiscoveryDetail tr').first()).toBeVisible();
    await page.keyboard.press('Home');
    await expect(tab('Overview')).toBeFocused();
    await expect(notebook.locator('#viewStatus')).toContainText(/unavailable/i);
    await expect(notebook.locator('#modeButton')).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(notebook).toBeHidden();
    await expect(opener).toBeFocused();
});

test('reconnecting after a failed step reads progress without repeating the write', async ({
    page,
}) => {
    await openMap(page);
    await openOverview(page);
    const requests = [];
    await page.route('**/api/research-lab*', route => {
        requests.push(route.request().method());
        if (route.request().method() !== 'POST') return route.fallback();
        return route.fulfill({ status: 503, json: { success: false } });
    });
    const advance = page.locator('#advanceWorld');
    await advance.click();
    await expect(page.locator('#labError')).toBeVisible();
    await expect(advance).toBeDisabled();
    await page.locator('#retryWorld').click();
    await expect(advance).toBeEnabled();
    await expect(page.locator('#labError')).toBeHidden();
    await expect(page.locator('#labClock')).toHaveText('Tick 000');
    expect(requests).toEqual(['POST', 'GET']);
});

test('focus on a researcher, control the camera and switch to the map and back', async ({
    page,
}) => {
    test.setTimeout(60000);
    await page.goto(roomURL);
    const world = page.locator('#labWorld');
    const canvas = page.locator('#labScene');
    const ava = page.locator('#agentRoster [data-agent="ava"]');
    await expect(world).toHaveClass(/has-scene/, { timeout: 30000 });
    const loaded = await page.evaluate(() =>
        performance
            .getEntriesByType('resource')
            .filter(file => /\.(bin|glb)$/.test(file.name))
            .map(file => [new URL(file.name).pathname, file.encodedBodySize])
    );
    expect(loaded.map(([url]) => assetPath(url)).sort()).toEqual([
        '/assets/lab/team.bin',
        '/assets/models/fuse.bin',
    ]);
    const bytes = loaded.reduce((sum, [, size]) => sum + size, 0);
    expect(bytes).toBeGreaterThan(0);
    // Includes six independently articulated faces and articulated hands.
    expect(bytes).toBeLessThan(430000);
    await expect(canvas).toBeVisible();
    await expect(canvas).toHaveAttribute('data-camera', 'home');
    const initialZoom = await canvas.getAttribute('data-zoom');
    expect(Number(initialZoom)).toBeGreaterThan(0);

    await ava.click();
    await expect(ava).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#focusAgent')).toContainText('Dr. Ava Palate');
    await expect(canvas).toHaveAttribute('data-camera', 'focus');
    await expect(canvas).toHaveAttribute('data-focus-agent', 'ava');
    const focusedZoom = Number(await canvas.getAttribute('data-zoom'));
    await page.getByRole('button', { name: 'Zoom towards selected agent' }).click();
    await expect
        .poll(async () => Number(await canvas.getAttribute('data-zoom')), { timeout: 12000 })
        .toBeGreaterThan(focusedZoom);
    await page.getByRole('button', { name: 'Recenter camera' }).click();
    await expect(canvas).toHaveAttribute('data-camera', 'home');
    await expect(canvas).toHaveAttribute('data-zoom', initialZoom, { timeout: 12000 });
    await expect(page.locator('#agentFocus')).toBeHidden();
    const recenter = page.getByRole('button', { name: 'Recenter camera' });
    await recenter.press('ArrowRight');
    await expect(canvas).toHaveAttribute('data-camera', 'orbit');
    await recenter.press('Home');
    await expect(canvas).toHaveAttribute('data-camera', 'home');

    await openOverview(page);
    const names = page.locator('#labelsButton');
    await names.click();
    await expect(names).toHaveAttribute('aria-pressed', 'false');
    await page.getByRole('button', { name: 'Overhead' }).click();
    await expect(canvas).toHaveAttribute('data-camera', 'overhead');
    await openOverview(page);
    const mode = page.locator('#modeButton');
    await mode.click();
    await expect(world).not.toHaveClass(/has-scene/);
    await expect(page.locator('.lab-world-map')).toBeVisible();
    await mode.click();
    await expect(world).toHaveClass(/has-scene/);
    await expect(names).toHaveAttribute('aria-pressed', 'false');
    await page.locator('#closeNotebook').click();
    await expect(page.locator('#openNotebook')).toBeFocused();
    await expect(ava).toHaveAttribute('aria-pressed', 'true');

    // A mounted room must not push the bench header off small screens.
    await page.locator('#returnBench').click();
    await expect(page.locator('#benchMenu')).toBeInViewport({ ratio: 0.99 });
});

test('follow the lead through a handover and replay either batch without advancing', async ({
    page,
}) => {
    test.setTimeout(90000);
    await page.goto(roomURL);
    await expect(page.locator('#inspect')).toBeVisible({ timeout: 30000 });
    await page.locator('#follow').click();
    await expect(page.locator('#labScene')).toHaveAttribute('data-focus-agent', 'theo');
    await page.locator('#stepOnce').click();
    await expect(page.locator('#labScene')).toHaveAttribute('data-focus-agent', 'ava', {
        timeout: 15000,
    });
    await expect(page.locator('#stepCount')).toHaveText('01 / 42');
    await page.locator('#closeAgent').click();
    await page.locator('#inspect').click();
    await expect(page.locator('#labScene')).toHaveAttribute('data-camera', 'sample');
    await expect(page.locator('#agentRoster')).toBeHidden();
    await expect(page.locator('#stepOnce')).toBeDisabled();
    await expect(page.locator('#comparisonText')).toContainText('B-400');
    await page.locator('#batchSelect').selectOption({ label: 'B-400' });
    await page.locator('#sampleTime').press('End');
    await expect(page.locator('#elapsed')).toContainText('7.6 / 7.6');
    await page.keyboard.press('Escape');
    await expect(page.locator('#inspect')).toBeFocused();
    await expect(page.locator('#batchId')).toHaveText('B-401');
    await expect(page.locator('#stepCount')).toHaveText('01 / 42');
    await expect(page.locator('#fullscreenPlayback')).toHaveAccessibleName('Resume simulation');
});

test('the guided camera yields to manual control and reduced motion', async ({ page }) => {
    test.setTimeout(90000);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto(roomURL);
    const camera = page.locator('#labScene');
    const director = page.getByRole('button', { name: 'Director camera' });
    await expect(camera).toHaveAttribute('data-camera', 'tour', { timeout: 35000 });
    await expect(director).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#fullscreenPlayback').click();
    await director.click();
    await expect(camera).toHaveAttribute('data-camera', 'home');
    await director.click();
    await expect(camera).toHaveAttribute('data-camera', 'tour');
    await page.getByRole('button', { name: 'Zoom out' }).click();
    await expect(director).toHaveAttribute('aria-pressed', 'false');
    await director.click();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(director).toBeHidden();
    await expect(camera).toHaveAttribute('data-camera', 'home');
});

test('walk to the chamber, inspect it and return to the floor with the clock paused', async ({
    page,
}) => {
    test.setTimeout(90000);
    await page.goto(roomURL);
    const camera = page.locator('#labScene');
    const walk = page.getByRole('button', { name: 'Walk through the lab' });
    await expect(walk).toBeVisible({ timeout: 35000 });
    await expect(page.locator('#speaker')).toHaveText('Theo');
    await expect(page.locator('#listener')).toHaveText('Mira');
    await page.locator('#sound').click();
    await expect(page.locator('#sound')).toHaveAttribute('aria-pressed', 'true');
    await walk.click();
    await expect(camera).toHaveAttribute('data-camera', 'walk');
    await expect(page.locator('#walkAction')).toContainText('Inspect batch', { timeout: 12000 });
    await page.keyboard.press('e');
    await expect(camera).toHaveAttribute('data-camera', 'sample');
    await page.keyboard.press('Escape');
    await expect(camera).toHaveAttribute('data-camera', 'walk');
    await expect(page.locator('#leaveWalk')).toBeFocused();
    await camera.evaluate(canvas => {
        canvas.addEventListener('labfootstep', () => (canvas.dataset.stepped = 'true'), {
            once: true,
        });
    });
    await page.keyboard.down('w');
    await expect(camera).toHaveAttribute('data-stepped', 'true', { timeout: 15000 });
    await page.keyboard.up('w');
    await page.keyboard.press('Escape');
    await expect(walk).toBeFocused();
    await expect(page.locator('#stepCount')).toHaveText('00 / 42');
    await expect(camera).toHaveAttribute('data-camera', 'home');
    await page.locator('#listener').click();
    await expect(camera).toHaveAttribute('data-focus-agent', 'mira');
    await expect(page.locator('#focusIntent')).toContainText('ease the press');
    await page.getByRole('button', { name: 'View Theo' }).click();
    await expect(camera).toHaveAttribute('data-focus-agent', 'theo');
});

test('pausing holds both halves of an exchange and only its end advances the simulation', async ({
    page,
}) => {
    // Keep the test clock independent of GPU and asset loading speed.
    await page.route('**/js/generated/lab.js*', route =>
        route.fulfill({
            contentType: 'application/javascript',
            body: 'export function mountLab(){return {update(){},view(){},setActive(){}}}',
        })
    );
    await page.clock.install();
    await page.goto(roomURL);
    await expect(page.locator('#speaker')).toHaveText('Theo');
    const playback = page.locator('#fullscreenPlayback');
    await playback.click();
    await page.clock.fastForward(2200);
    await playback.click();
    await page.clock.fastForward(9000);
    await expect(page.locator('#speaker')).toHaveText('Theo');
    await playback.click();
    await page.clock.fastForward(2700);
    await expect(page.locator('#speaker')).toHaveText('Mira');
    await expect(page.locator('#listener')).toHaveText('Theo');
    await expect(page.locator('#stepCount')).toHaveText('00 / 42');
    await page.clock.fastForward(3900);
    await expect(page.locator('#stepCount')).toHaveText('01 / 42');
    await expect(page.locator('#speaker')).toHaveText('Ava');
});

test('one sample carries through the seven stages and can be compared to its reference', async ({
    page,
}) => {
    await openMap(page);
    const step = async n => {
        await page.locator('#stepOnce').click();
        await expect(page.locator('#stepCount')).toHaveText('0' + n + ' / 42');
        await expect(page.locator('#batchId')).toHaveText(n === 8 ? 'B-402' : 'B-401');
    };
    await step(1);
    await expect(page.locator('#change')).toHaveText('22 → 18 kPa');
    await expect(page.locator('#readTime')).toHaveText('78°C');
    await step(2);
    await step(3);
    await expect(page.locator('#readGrit')).toHaveText('18 kPa');
    await step(4);
    await expect(page.locator('#readTime')).toHaveText('6.4 s');
    await step(5);
    await expect(page.locator('#readGrit')).toHaveText('46/100');
    await step(6);
    await expect(page.locator('#readTaste')).toHaveText('78/100');
    await step(7);
    await expect(page.locator('#trialNote')).toContainText('more grit');
    await step(8);
    await expect(page.locator('#change')).toHaveText('18 → 20 kPa');
    await openOverview(page);
    await page.getByRole('tab', { name: 'Results' }).click();
    const panel = page.locator('#comparePanel');
    await expect(panel).toContainText('Pending');
    await page.getByRole('button', { name: 'B-401', exact: true }).click();
    await expect(panel).toContainText('B-401 vs B-400');
    await expect(panel).toContainText('−1.2');
    await expect(panel).toContainText('+7');
    await page.getByRole('button', { name: 'B-400', exact: true }).click();
    await expect(panel).toContainText('Reference');
    await expect(panel).not.toContainText('Pending');
});

test('voices only load on demand and resume from the paused line', async ({ page }) => {
    const files = [];
    page.on('request', request => {
        if (request.url().endsWith('.mp3')) files.push(assetPath(new URL(request.url()).pathname));
    });
    await page.addInitScript(() => {
        window.voiceEvents = [];
        for (const method of ['start', 'stop']) {
            const original = AudioBufferSourceNode.prototype[method];
            AudioBufferSourceNode.prototype[method] = function (...args) {
                if (this.buffer?.duration > 8) window.voiceEvents.push([method, args[1] || 0]);
                return original.apply(this, args);
            };
        }
    });
    await openMap(page);
    const playback = page.locator('#fullscreenPlayback');
    await playback.click();
    expect(files).toEqual([]);
    await page.locator('#sound').click();
    const actions = () => page.evaluate(() => window.voiceEvents.map(event => event[0]));
    await expect.poll(actions).toEqual(['start']);
    await expect
        .poll(() => files)
        .toEqual(['/assets/lab/voices/0.mp3', '/assets/lab/voices/1.mp3']);
    await playback.click();
    await expect.poll(actions).toEqual(['start', 'stop']);
    await playback.click();
    await expect.poll(actions).toEqual(['start', 'stop', 'start']);
    const positions = await page.evaluate(() => window.voiceEvents.map(event => event[1]));
    expect(positions[2]).toBeGreaterThan(positions[0]);
    await openOverview(page);
    await page.locator('#voices').uncheck();
    await expect.poll(actions).toEqual(['start', 'stop', 'start', 'stop']);
    await expect(page.locator('#sound')).toHaveAttribute('aria-pressed', 'true');
});

test('the final recommendation plays in full and can be repeated without an extra step', async ({
    page,
    context,
    baseURL,
}) => {
    await context.addCookies([
        {
            url: baseURL + '/api/research-lab',
            name: 'fuse_lab',
            value: '41.' + Date.now(),
        },
    ]);
    await page.clock.install();
    await openMap(page);
    await expect(page.locator('#stepCount')).toHaveText('41 / 42');
    await page.locator('#stepOnce').click();
    const play = page.locator('#fullscreenPlayback');
    await expect(page.locator('#stepCount')).toHaveText('42 / 42');
    await expect(page.locator('#speaker')).toHaveText('Nina');
    await expect(page.locator('#trialLine')).toHaveText('Repeat of B-402');
    await play.click();
    await page.clock.fastForward(4400);
    await expect(page.locator('#speaker')).toHaveText('Mira');
    await expect(page.locator('#spokenLine')).toContainText('middle press');
    await page.clock.fastForward(4500);
    await expect(play).toHaveAccessibleName('Replay the ending');
    await play.click();
    await expect(page.locator('#speaker')).toHaveText('Nina');
    await expect(page.locator('#stepOnce')).toBeDisabled();
    await page.locator('#reviewResults').click();
    await expect(page.locator('#dailyDiscoveryDetail tr')).toHaveCount(7);
    await expect(page.locator('#comparePanel')).toContainText('B-406 vs B-402');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Start over' }).click();
    await page.getByRole('button', { name: 'Reset simulation' }).click();
    await expect(page.locator('#stepCount')).toHaveText('00 / 42');
    await expect(play).toBeFocused();
});
