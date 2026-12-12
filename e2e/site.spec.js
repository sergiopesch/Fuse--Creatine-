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
    for (const path of [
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

test('sign-in gates, viewport fit and WCAG checks across all pages', async ({ page }) => {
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
