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
});

test.describe('touch navigation', () => {
    test.use({ hasTouch: true, viewport: { width: 320, height: 640 } });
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
    expect(voices).toEqual([]);
    const sound = page.locator('#sound');
    await sound.click();
    await expect(sound).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#openRecord').click();
    await page.locator('#p-log [data-person="mira"]').click();
    await expect(page.locator('#p-speaker')).toContainText('Mira');
    await expect.poll(() => voices.some(url => url.endsWith('/askMira.mp3'))).toBe(true);
    await sound.click();
    await expect(sound).toHaveAttribute('aria-pressed', 'false');
});
