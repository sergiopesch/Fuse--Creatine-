const { test, expect } = require('./site-fixture');

test('a visitor can set up a future station, delegate the batch and review the evidence', async ({
    page,
}) => {
    // A slow or unavailable GPU must not affect the visible experiment clock.
    await page.addInitScript(() => {
        const getContext = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
            return type === 'webgl2' ? null : getContext.call(this, type, ...args);
        };
    });
    const voices = [];
    page.on('request', request => {
        if (request.url().endsWith('.mp3')) voices.push(request.url());
    });
    await page.clock.install({ time: new Date('2026-12-15T08:00:00Z') });
    await page.clock.pauseAt(new Date('2026-12-15T08:00:02Z'));
    await page.goto('/research-lab');
    const main = page.locator('#world-main');
    const action = page.locator('#p-primary');
    const slider = page.locator('#p-slider');
    await expect(main).toHaveAttribute('data-view', 'flat');
    await page.clock.fastForward(30000);
    await expect(main).toHaveAttribute('data-completed', '0');

    await action.click();
    await expect(main).toHaveAttribute('data-station', 'grain');
    await action.click();
    await expect(main).toHaveAttribute('data-job', 'grain');
    await expect(slider).toBeDisabled();
    await page.getByRole('button', { name: 'Compaction', exact: true }).click();
    await slider.press('ArrowLeft');
    await slider.press('ArrowLeft');
    await expect(slider).toHaveAttribute('aria-valuetext', '45 MPa');
    await page.clock.fastForward(4200);
    await expect(main).toHaveAttribute('data-completed', '1');
    await expect(main).toHaveAttribute('data-job', 'idle');
    await expect(main).toHaveAttribute('data-station', 'press');

    await page.locator('#p-delegate').click();
    await expect(main).toHaveAttribute('data-job', 'blend');
    await expect(main).toHaveAttribute('data-station', 'blend');
    await expect(page.locator('#p-description')).toContainText(/3 g.*fast motion/);
    await page.locator('#openRecord').click();
    await page.locator('#p-log [data-person="max"]').click();
    await expect(main).toHaveAttribute('data-station', 'assay');
    await expect(page.locator('#p-speaker')).toContainText('Max');
    await page.clock.fastForward(41000);
    await expect(main).toHaveAttribute('data-completed', '6');
    await expect(page.locator('#p-reading')).toContainText('5.9 s');
    await expect(page.locator('#p-reading')).toContainText('49 mg');
    expect(voices).toEqual([]);

    await page.reload();
    await expect(page.locator('#p-reading')).toContainText('49 mg');
    await action.click();
    await expect(page.locator('#p-batch')).toHaveText('Batch 02');
    await page.getByRole('button', { name: 'Compaction', exact: true }).click();
    await expect(slider).toHaveValue('45');
    await slider.press('ArrowRight');
    await slider.press('ArrowRight');
    await page.locator('#p-delegate').click();
    await page.clock.fastForward(42000);
    await expect(main).toHaveAttribute('data-completed', '6');
    await expect(page.locator('#p-description')).toContainText('0.5 s slower');
    await page.locator('#openRecord').click();
    await expect(page.locator('#p-log')).toContainText('56 mg');
    await expect(page.locator('#p-log')).toContainText('49 mg');
});

test('walk the floor and inspect a different station during a live operation', async ({ page }) => {
    test.setTimeout(60000);
    await page.goto('/research-lab');
    const main = page.locator('#world-main');
    await expect(main).toHaveAttribute('data-view', 'room', { timeout: 35000 });
    await expect(page.locator('#labScene')).toBeVisible();
    await page.keyboard.press('w');
    await expect(page.locator('#p-return')).toBeVisible();
    await page.locator('#p-return').click();
    await page.locator('#p-primary').click();
    await page.keyboard.press('w');
    await expect(page.locator('.p-pin.p-reach')).toHaveAttribute('data-stop', 'grain');
    await page.keyboard.press('e');
    await expect(main).toHaveAttribute('data-station', 'grain');
    await page.locator('#p-primary').click();
    await page.getByRole('button', { name: 'Temperature', exact: true }).click();
    await expect(main).toHaveAttribute('data-station', 'heat');
    await expect(main).toHaveAttribute('data-completed', '1', { timeout: 15000 });
    await page.locator('#p-zoom').click();
    await expect(main).toHaveClass(/p-zoomed/);
    await expect(page.locator('#p-macro')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(main).not.toHaveClass(/p-zoomed/);

    await page
        .locator('#labScene')
        .evaluate(canvas => canvas.dispatchEvent(new Event('webglcontextlost')));
    await expect(main).toHaveAttribute('data-view', 'flat');
    await expect(main).toHaveAttribute('data-station', 'heat');
    await expect(main).toHaveAttribute('data-completed', '1');
    await expect(page.locator('#p-slider')).toBeEnabled();
    await page.locator('#openRecord').click();
    await page.locator('#p-change-view').click();
    await expect(main).toHaveAttribute('data-view', 'room', { timeout: 30000 });
    await expect(main).toHaveAttribute('data-station', 'heat');
    await page.locator('#openRecord').click();
    await page.locator('#p-change-view').click();
    await expect(main).toHaveAttribute('data-view', 'flat');
    await page.reload();
    await expect(main).toHaveAttribute('data-view', 'flat');
    await expect(main).toHaveAttribute('data-completed', '1');
});

test.describe('touch navigation', () => {
    test.use({ hasTouch: true, viewport: { width: 320, height: 640 } });
    test('watching a batch leaves the bench clear until a visitor requests detail', async ({
        page,
    }, testInfo) => {
        test.setTimeout(60000);
        const landscape = testInfo.project.name === 'desktop';
        await page.setViewportSize(
            landscape ? { width: 844, height: 390 } : { width: 390, height: 844 }
        );
        await page.clock.install({ time: new Date('2026-12-15T08:00:00Z') });
        await page.clock.pauseAt(new Date('2026-12-15T08:00:02Z'));
        await page.goto('/research-lab');
        const main = page.locator('#world-main');
        await expect(main).toHaveAttribute('data-view', 'room', { timeout: 35000 });
        await expect(page.locator('.p-pin:visible')).toHaveCount(0);
        await expect(page.locator('#p-title')).toHaveText('Six seconds.');
        await page.getByRole('button', { name: 'Follow batch', exact: true }).tap();
        await page.clock.fastForward(1000);
        await expect(main).toHaveAttribute('data-job', 'grain');
        await expect(page.locator('#p-live')).toBeVisible();
        await expect(page.locator('#p-live')).toHaveText(/g$/);
        await expect(page.locator('#p-description')).toBeHidden();
        await expect(page.locator('#p-macro')).toBeHidden();
        await expect(page.locator('#p-line')).toBeHidden();
        await expect(page.locator('#p-slider')).toBeHidden();
        const box = await page.locator('#p-panel').boundingBox();
        expect(box.height).toBeLessThanOrEqual(landscape ? 48 : 96);
        await page.getByRole('button', { name: 'Ask Jules' }).tap();
        await expect(page.locator('#p-line')).toBeVisible();
        await page.locator('#p-zoom').tap();
        await page.clock.fastForward(200);
        await expect(page.locator('#p-macro')).toBeVisible();
        await page.locator('#p-zoom').tap();
        await expect(page.locator('#p-macro')).toBeHidden();
        if (landscape) {
            // A wider screen should still offer just the working surface
            // and its reading until the visitor requests the cross-section.
            await page.setViewportSize({ width: 1366, height: 768 });
            await expect(page.locator('#p-live')).toBeHidden();
            await expect(page.locator('#p-sensor')).toBeVisible();
            await expect(page.locator('#p-macro')).toBeHidden();
            await page.locator('#p-zoom').click();
            await page.clock.fastForward(200);
            await expect(page.locator('#p-macro')).toBeVisible();
            await page.keyboard.press('Escape');
            await expect(page.locator('#p-macro')).toBeHidden();
        }
        await page.getByRole('button', { name: 'Lab book', exact: true }).tap();
        await expect(page.locator('#p-log')).toBeVisible();
    });

    test('walking control clears the brief and action buttons on small screens', async ({
        page,
    }, testInfo) => {
        const viewports =
            testInfo.project.name === 'mobile'
                ? [
                      [320, 568],
                      [375, 667],
                      [390, 844],
                      [412, 915],
                  ]
                : [
                      [768, 1024],
                      [1024, 768],
                      [844, 390],
                      [667, 375],
                  ];
        test.setTimeout(50000);
        await page.goto('/research-lab');
        const stick = page.locator('#p-stick');
        await expect(stick).toBeVisible({ timeout: 35000 });
        for (const [width, height] of viewports) {
            await page.setViewportSize({ width, height });
            const bounds = await stick.boundingBox();
            for (const selector of ['#p-description', '#p-primary', '#p-delegate']) {
                const item = await page.locator(selector).boundingBox();
                expect(item.y + item.height <= bounds.y || item.x + item.width <= bounds.x).toBe(
                    true
                );
            }
        }
        await page.locator('#p-primary').tap();
        await expect(stick).toBeHidden();
        await page.locator('#p-back').tap();
        await expect(stick).toBeVisible();
    });
});

test('researcher calls have captions and only play sound after opt-in', async ({ page }) => {
    await page.route('**/pilot-floor.js', route => route.abort());
    const voices = [];
    page.on('request', request => {
        if (request.url().includes('/pilot-voices/')) voices.push(request.url());
    });
    await page.goto('/research-lab');
    await page.locator('#p-primary').click();
    await page.locator('#p-primary').click();
    await expect(page.locator('#p-speaker')).toContainText('Jules');
    await expect(page.locator('#p-line')).toBeVisible();
    await expect(page.locator('#p-face')).toHaveAttribute('src', /headshots\/jules\.webp$/);
    await expect(page.locator('#p-ask img')).toHaveAttribute('src', /headshots\/jules\.webp$/);
    expect(voices).toEqual([]);
    const sound = page.locator('#sound');
    await sound.click();
    await expect(sound).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#openRecord').click();
    const portraits = page.locator('#p-log [data-person] img');
    await expect(portraits).toHaveCount(7);
    await portraits.evaluateAll(images => Promise.all(images.map(img => img.decode())));
    const roster = await portraits.evaluateAll(images =>
        images.map(img => [
            img.parentElement.dataset.person,
            new URL(img.src).pathname,
            img.naturalWidth,
        ])
    );
    for (const [id, src, width] of roster) {
        expect(src.endsWith('/assets/lab/headshots/' + id + '.webp')).toBe(true);
        expect(width).toBe(224);
    }
    await page.locator('#p-log [data-person="mira"]').click();
    await expect(page.locator('#p-face')).toHaveAttribute('src', /headshots\/mira\.webp$/);
    await expect(page.locator('#p-speaker')).toContainText('Mira');
    await expect.poll(() => voices.some(url => url.endsWith('/askMira.mp3'))).toBe(true);
    await sound.click();
    await expect(sound).toHaveAttribute('aria-pressed', 'false');
});

test('data saver follows the sample until a visitor branches off and compares a new pressure', async ({
    page,
}) => {
    const requests = [];
    page.on('request', req => requests.push(req.url()));
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
    });
    await page.clock.install({ time: new Date('2026-12-15T08:00:00Z') });
    await page.clock.pauseAt(new Date('2026-12-15T08:00:02Z'));
    await page.goto('/research-lab');
    const stage = page.locator('main');
    const follow = page.locator('#p-track');
    const note = page.locator('#p-description');
    await expect(stage).toHaveAttribute('data-view', 'flat');
    await page.locator('#p-delegate').click();
    await expect(follow).toHaveAttribute('aria-pressed', 'true');
    await page.clock.fastForward(4500);
    await expect(stage).toHaveAttribute('data-station', 'blend');
    await page.keyboard.press('4');
    await page.clock.fastForward(5000);
    await expect(stage).toHaveAttribute('data-station', 'heat');
    await expect(follow).toHaveAttribute('aria-pressed', 'false');
    await expect(stage).toHaveAttribute('data-job', 'press');
    await follow.click();
    await expect(stage).toHaveAttribute('data-station', 'press');
    await page.clock.fastForward(12000);
    await expect(stage).toHaveAttribute('data-station', 'stir');
    await expect(note).toContainText('6 s of contact');
    await expect(page.locator('#p-reading')).toBeHidden();
    await page.clock.fastForward(4000);
    await expect(page.locator('#p-line')).toContainText('past the time limit');
    await expect(note).toContainText(/split.*15 s/);
    await page.clock.fastForward(10000);
    await expect(stage).toHaveAttribute('data-job', 'assay');
    await expect(page.locator('#p-sensor')).toContainText('Limit 50 mg');
    await expect(page.locator('#p-reading')).toBeHidden();
    await page.clock.fastForward(10000);
    await expect(stage).toHaveAttribute('data-station', 'assay');
    await expect(page.locator('#p-reading')).toContainText('56 mg');
    await page.getByRole('button', { name: 'Try 45 MPa' }).click();
    await expect(page.locator('#p-slider')).toHaveValue('45');
    await expect(page.locator('#p-label')).toContainText('was 55 MPa');
    await page.locator('#p-ask').click();
    await expect(page.locator('#p-line')).toContainText('ease the pressure');
    const skyline = page.locator('#skyline');
    await expect(skyline).toHaveCSS('background-image', /floor\/theo(-portrait)?\.avif/);
    await expect(skyline).toHaveCSS('filter', 'none');
    const instrument = page.locator('#p-macro');
    if (page.viewportSize().width <= 760) await expect(instrument).toBeHidden();
    else {
        const box = await instrument.boundingBox();
        expect(box.x + box.width).toBeLessThan(page.viewportSize().width / 2);
    }
    await expect(page.locator('#p-zoom')).toBeVisible();
    await page.clock.fastForward(5000);
    await expect(page.locator('#p-speech')).toBeHidden();
    await expect(skyline).toHaveCSS('background-image', /floor\/press(-portrait)?\.avif/);
    await expect(instrument).toBeVisible();
    await expect(skyline).toHaveCSS('filter', /blur/);
    await expect(page.locator('#p-slider')).toHaveValue('45');
    await page.locator('#p-delegate').click();
    // Starting a trial at the suggested setting follows a fresh sample
    // from the balance, even though the visitor was looking at the press.
    await expect(stage).toHaveAttribute('data-station', 'grain');
    await expect(follow).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#openRecord').click();
    await page.clock.fastForward(41000);
    const book = page.locator('#p-log');
    await expect(book).toContainText('7 mg less');
    await expect(book).toContainText('0.5 s faster');
    await page.locator('#p-close').click();
    await expect(note).toContainText(/55 to 45 MPa.*0.5 s faster.*7 mg less/);
    expect(
        requests.some(url => url.includes('pilot-floor.js') || /\.(glb|bin|mp3)$/.test(url))
    ).toBe(false);
    expect(requests.some(url => url.includes('/lab/floor/home'))).toBe(true);
});

async function completedBatch(page, pressures) {
    await page.addInitScript(values => {
        Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
        const history = values.map((press, i) => ({
            run: i + 1,
            settings: { grain: 90, blend: 40, press, heat: 72, stir: 350 },
        }));
        sessionStorage.setItem('fuse.shift.1', JSON.stringify({ history, finished: true }));
    }, pressures);
    await page.goto('/research-lab');
    await expect(page.locator('#p-reading')).toBeVisible();
}

test('the lab book compares completed batches at the same instant without changing the run', async ({
    page,
}) => {
    const downloads = [];
    page.on('request', request => {
        if (request.url().endsWith('/pilot-replay.js')) downloads.push(request.url());
    });
    await completedBatch(page, [55, 65, 45]);
    expect(downloads).toHaveLength(0);
    await page.locator('#p-delegate').click();
    const picker = page.getByRole('combobox', { name: 'Compare with' });
    await expect(picker).toHaveValue('1');
    const samples = page.locator('.log-sample');
    await expect(samples.first()).toContainText('65 MPa');
    const slider = page.getByRole('slider', { name: 'Time in coffee' });
    await slider.press('End');
    await picker.selectOption({ label: 'Batch 01' });
    await expect(samples.first()).toContainText('55 MPa');
    await expect(slider).toHaveValue('15');
    await expect(slider).toHaveAttribute(
        'aria-valuetext',
        /Batch 1, Clumps only, 56 mg.*Batch 3, Clumps only, 49 mg/
    );
    await expect(page.locator('.log-readings')).toContainText('0.5 s faster');
    await expect(page.locator('.log-readings')).toContainText('7 mg less');
    const first = samples.first().locator('canvas');
    const image = () => first.evaluate(c => c.toDataURL());
    await expect
        .poll(() => first.evaluate(c => c.getContext('2d').getImageData(180, 180, 1, 1).data[3]))
        .toBe(255);
    const finalImage = await image();
    await slider.press('Home');
    await expect(slider).toHaveAttribute(
        'aria-valuetext',
        /Intact core, 3,000 mg.*Intact core, 3,000 mg/
    );
    expect(await image()).not.toBe(finalImage);
    await slider.fill('6');
    await expect(slider).toHaveAttribute(
        'aria-valuetext',
        /Core \+ clumps, 1,542 mg.*Clumps only, 1,367 mg/
    );
    await slider.press('End');
    expect((await image()) === finalImage).toBe(true);
    expect(downloads).toHaveLength(1);
    await expect(page.locator('#p-log')).toBeVisible();
    expect(await page.locator('#p-log').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(
        true
    );
    await page.keyboard.press('Escape');
    await expect(page.locator('#p-reading')).toContainText('49 mg');
    await expect(page.locator('#p-description')).toContainText('65 to 45 MPa');
});

test('a single completed report can still be inspected if the illustration is unavailable', async ({
    page,
}) => {
    await page.route('**/pilot-replay.js', route => route.abort());
    await completedBatch(page, [55]);
    await page.locator('#openRecord').click();
    await expect(page.locator('.log-sample')).toHaveCount(1);
    await expect(page.locator('.log-sample canvas')).toBeHidden();
    const slider = page.locator('#log-seek');
    await slider.fill('6.4');
    await expect(slider).toHaveAttribute('aria-valuetext', /Clumps only/);
    await slider.press('ArrowLeft');
    await expect(slider).toHaveAttribute('aria-valuetext', /6.3 seconds.*Core \+ clumps/);
    await slider.press('End');
    await expect(page.locator('.log-sample')).toContainText('56 mg');
    await page.getByRole('button', { name: 'Reuse batch 01 settings' }).click();
    await expect(page.locator('#p-log')).toBeHidden();
    await expect(page.locator('#p-batch')).toHaveText('Batch 02');
});

test('the wheel moves one station per turn and leaves page zoom alone', async ({ page }) => {
    await page.goto('/research-lab');
    const stage = page.locator('#world-main');
    await expect(stage).toHaveAttribute('data-view', /room|flat/, { timeout: 30000 });
    await expect(stage).toHaveAttribute('data-station', 'floor');
    const turn = (deltaY, rest = {}) =>
        stage.evaluate(
            (el, options) =>
                !el.dispatchEvent(
                    new WheelEvent('wheel', { bubbles: true, cancelable: true, ...options })
                ),
            { deltaY, ...rest }
        );
    expect(await turn(120, { ctrlKey: true })).toBe(false);
    await expect(stage).toHaveAttribute('data-station', 'floor');
    // A long gesture moves one station. Its tail does not skip another.
    const handled = await stage.evaluate(el =>
        [120, 90, 70, 60, 60, 50, 40, 30, 20].map(
            deltaY =>
                !el.dispatchEvent(
                    new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY })
                )
        )
    );
    expect(handled).toEqual(Array(9).fill(true));
    await expect(stage).toHaveAttribute('data-station', 'grain');
    await page.waitForTimeout(950);
    await turn(120);
    await expect(stage).toHaveAttribute('data-station', 'blend');
    await page.waitForTimeout(950);
    await turn(-120);
    await expect(stage).toHaveAttribute('data-station', 'grain');
});
