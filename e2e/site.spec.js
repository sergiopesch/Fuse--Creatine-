const { AxeBuilder } = require('@axe-core/playwright');
const { test, expect } = require('@playwright/test');

const failuresByPage = new WeakMap();
test.beforeEach(async ({ page, baseURL }) => {
    const failures = [];
    failuresByPage.set(page, failures);
    page.on('pageerror', error => failures.push(error.message));
    page.on('response', response => {
        if (response.status() >= 400 && !response.url().includes('/api/')) {
            failures.push(response.url());
        }
    });
    await page.route('**/*', route => {
        if (new URL(route.request().url()).origin === baseURL) return route.continue();
        failures.push('Unexpected external request: ' + route.request().url());
        return route.abort();
    });
});

test.afterEach(async ({ page }) => {
    expect(failuresByPage.get(page)).toEqual([]);
});

test('first visit stays within 500 kB and defers the gallery and chat', async ({ page }) => {
    const requests = [];
    page.on('request', request => requests.push(new URL(request.url()).pathname));
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    const bytes = await page.evaluate(() =>
        performance
            .getEntriesByType('resource')
            .reduce((sum, file) => sum + file.decodedBodySize, 0)
    );
    expect(bytes).toBeGreaterThan(0);
    expect(bytes).toBeLessThan(500000);
    expect(requests).toContain('/assets/fuse-coffee.webp');
    expect(requests.some(file => file.startsWith('/js/generated/') || file.endsWith('.glb'))).toBe(
        false
    );
    for (const path of [
        '/assets/models/block-3840.webp',
        '/assets/fuse-block.webp',
        '/assets/fuse-beaker.webp',
        '/api/chat',
        '/api/health',
    ]) {
        expect(requests).not.toContain(path);
    }
});

test('explore the concept, switch photos and check amounts', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/FUSE Creatine/);
    await expect(page.locator('h1')).toBeVisible();
    await page.getByRole('button', { name: 'Next photo' }).click();
    await expect(page.locator('#campaign')).toHaveAttribute('src', /block.webp$/);
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#campaign')).toHaveAttribute('src', /coffee.webp$/);
    const menu = page.locator('#mobileToggle');
    if (await menu.isVisible()) await menu.click();
    await page.locator('header').getByText('Science', { exact: true }).click();
    await expect(page).toHaveURL(/#science$/);
    await page.getByText('Explore the research and amounts').click();
    await page.getByRole('slider').press('ArrowRight');
    await expect(page.locator('#concentration')).toHaveText('16 g/l');
    await page.getByText('Will it change the taste of my coffee?').click();
    await expect(page.getByText(/Preserving the taste/)).toBeVisible();
});

test('guide works without AI and signup needs consent, supports retry and returns focus', async ({
    page,
}) => {
    const attempts = [];
    await page.route('**/api/signup', route => {
        attempts.push(route.request().postDataJSON());
        return attempts.length === 1
            ? route.fulfill({ status: 503, json: { code: 'SERVICE_UNAVAILABLE' } })
            : route.fulfill({ json: { message: 'Registered' } });
    });
    await page.goto('/');
    await page.locator('#chatToggle').click();
    await expect(page.locator('.chat-refresh')).toBeVisible();
    await page.locator('.chat-question').first().click();
    await expect(page.locator('.chat-answer').first()).toBeVisible();
    await page.getByText('Get research updates', { exact: true }).click();
    const dialog = page.locator('#waitlistModal');
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Full name').fill('Test Reader');
    await dialog.getByLabel('Email address').fill('reader@example.invalid');
    await dialog.getByRole('combobox').selectOption({ label: 'Just Curious' });
    await dialog.locator('#submitBtn').click();
    await expect(dialog.getByRole('checkbox')).not.toBeChecked();
    expect(attempts).toHaveLength(0);
    await dialog.getByRole('checkbox').check();
    await dialog.locator('#submitBtn').click();
    await expect(dialog.getByRole('alert')).toContainText('temporarily unavailable');
    await expect(dialog.getByLabel('Full name')).toHaveValue('Test Reader');
    await dialog.locator('#submitBtn').click();
    await expect(dialog.locator('#successMessage')).toBeVisible();
    expect(attempts).toHaveLength(2);
    expect(attempts[0]).toEqual(attempts[1]);
    expect(attempts[1].consentToContact).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.locator('#chatToggle')).toBeFocused();
});

test('cookie preferences start off and survive navigation', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Cookie settings' }).click();
    const analytics = page.locator('[data-category="analytics"]');
    const functional = page.locator('[data-category="functional"]');
    await expect(analytics).not.toBeChecked();
    await expect(functional).not.toBeChecked();
    await functional.check();
    await page.getByText('Save choices').click();
    await page.goto('/privacy');
    await page.getByText('Manage cookie settings').click();
    await expect(analytics).not.toBeChecked();
    await expect(functional).toBeChecked();
    await page.getByText('Reject all').click();
    await expect(page.getByRole('dialog')).not.toBeVisible();
});

test('a lab step persists on reload and cancelling reset leaves it intact', async ({ page }) => {
    test.setTimeout(60000);
    await page.goto('/research-lab');
    await expect(page.locator('#agentCount')).toHaveText('7');
    await page.locator('#advanceWorld').click();
    await expect(page.locator('#labClock')).toHaveText('Tick 001');
    await page.locator('#resetWorld').click();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await page.reload();
    await expect(page.locator('#labClock')).toHaveText('Tick 001');
    await page.locator('#resetWorld').click();
    await page.getByRole('button', { name: 'Reset simulation' }).click();
    await expect(page.locator('#labClock')).toHaveText('Tick 000');
});

test('the hero switches between the live model and photos and survives a lost GPU context', async ({
    page,
}) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    await page.locator('#campaign').evaluate(image => image.decode());
    const live = page.locator('#liveMount canvas');
    await page.locator('.hero').hover();
    await expect(live).toBeVisible({ timeout: 15000 });
    await page.locator('#nextPhoto').click();
    await expect(live).toBeHidden();
    await page.locator('#previousPhoto').click();
    await expect(live).toBeVisible();
    await page.locator('.hero-foot [data-studio]').click();
    const canvas = page.locator('#studioStage canvas');
    await expect(canvas).toBeVisible();
    await canvas.evaluate(view => view.dispatchEvent(new Event('webglcontextlost')));
    await expect(page.locator('#studioPoster')).toBeVisible();
    await expect(canvas).toBeHidden();
    await page.locator('#closeStudio').click();
    await expect(page.locator('#campaign')).toBeVisible();
    await expect(live).toBeHidden();
});

test('inspect the 3D block with the keyboard, lighting and rotation controls', async ({ page }) => {
    test.setTimeout(60000);
    await page.goto('/');
    const trigger = page.locator('.hero-foot [data-studio]');
    await trigger.click();
    const viewer = page.locator('#blockStudio');
    await expect(viewer.locator('canvas')).toBeVisible({ timeout: 20000 });
    await expect(page.locator('#studioControls')).toBeVisible();
    const spin = page.locator('#playSpin');
    await spin.click();
    await expect(spin).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('ArrowRight');
    await expect(spin).toHaveAttribute('aria-pressed', 'false');
    await page.locator('#zoomOut').click();
    await expect(page.locator('#zoomOut')).toBeDisabled();
    await viewer.getByRole('button', { name: 'Daylight' }).click();
    await expect(viewer).toHaveClass(/day/);
    await page.keyboard.press('Home');
    await expect(page.locator('#zoomOut')).toBeEnabled();
    await expect(viewer.getByRole('button', { name: 'Espresso' })).toHaveAttribute(
        'aria-pressed',
        'true'
    );
    const still = viewer.getByRole('link', { name: '4K still' });
    const dimensions = await still.evaluate(async link => {
        const image = new Image();
        image.src = link.href;
        await image.decode();
        return [image.naturalWidth, image.naturalHeight];
    });
    expect(dimensions).toEqual([3840, 3840]);
    await page.keyboard.press('Escape');
    await expect(viewer).toBeHidden();
    await expect(trigger).toBeFocused();
});

test('select a lab agent, change the camera and switch between the model and map', async ({
    page,
}) => {
    test.setTimeout(60000);
    await page.goto('/research-lab');
    const scene = page.locator('#labWorld');
    await expect(scene).toHaveClass(/has-scene/, { timeout: 30000 });
    await expect(page.locator('#labScene')).toBeVisible();
    await page.locator('#agentRoster [data-agent="ava"]').click();
    const name = page.locator('#selectedAgentName');
    await expect(name).toHaveText('Dr. Ava Palate');
    await page.locator('[data-view="plus"]').click();
    await page.locator('[data-view="home"]').click();
    await page.locator('#labelsButton').click();
    await expect(page.locator('#labelsButton')).toHaveAttribute('aria-pressed', 'false');
    await page.locator('#modeButton').click();
    await expect(scene).not.toHaveClass(/has-scene/);
    await expect(name).toHaveText('Dr. Ava Palate');
    await page.locator('#modeButton').click();
    await expect(scene).toHaveClass(/has-scene/);
    await expect(name).toHaveText('Dr. Ava Palate');
});

test('the still and interactive map remain usable without WebGL', async ({ page }) => {
    await page.addInitScript(() => {
        const getContext = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
            if (type.includes('webgl')) return null;
            return getContext.call(this, type, ...args);
        };
    });
    await page.goto('/');
    await page.locator('.hero-foot [data-studio]').click();
    await expect(page.locator('#studioStatus')).toContainText('unavailable');
    await expect(page.locator('#studioPoster')).toBeVisible();
    await expect(page.locator('#studioControls')).toBeHidden();
    await page.keyboard.press('Escape');
    await page.goto('/research-lab');
    await expect(page.locator('#viewStatus')).toContainText('unavailable');
    await expect(page.locator('#modeButton')).toBeHidden();
    await page.locator('#agentLayer [data-agent="ava"]').click();
    await expect(page.locator('#selectedAgentName')).toHaveText('Dr. Ava Palate');
    await page.locator('#advanceWorld').click();
    await expect(page.locator('#labClock')).toHaveText('Tick 001');
});

test('sign-in gates, viewport fit and WCAG checks across all pages', async ({ page }) => {
    test.setTimeout(60000);
    for (const [url, selector] of [
        ['/', '#hero'],
        ['/research-lab', '#world-main'],
        ['/terms', 'h1'],
        ['/privacy', 'h1'],
        ['/admin', '#loginCard'],
        ['/dashboard', '#biometricGate'],
    ]) {
        await page.goto(url);
        await expect(page.locator(selector)).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - innerWidth
        );
        expect(overflow, url).toBeLessThanOrEqual(1);
        const { violations } = await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
            .analyze();
        const issues = violations.map(({ id, nodes }) => ({
            id,
            targets: nodes.map(node => node.target),
        }));
        expect.soft(issues, url).toEqual([]);
    }
});
