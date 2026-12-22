const { AxeBuilder } = require('@axe-core/playwright');
const { test, expect, assetPath } = require('./site-fixture');

test('homepage and lab serve the expected assets and cache policy', async ({ request }) => {
    const built = process.env.FUSE_TEST_BUILD === '1';
    for (const route of ['/', '/research-lab']) {
        const page = await request.get(route);
        expect(page.status()).toBe(200);
        const script = (await page.text()).match(/<script[^>]+src="([^"]+)"/)?.[1];
        const url = new URL(script, page.url());
        expect(url.origin).toBe(new URL(page.url()).origin);
        expect(url.pathname).toMatch(built ? /^\/static\/[a-f0-9]{20}\/js\// : /^\/js\//);
        const response = await request.get(url.href);
        expect(response.status()).toBe(200);
        expect(response.headers()['cache-control']).toBe(
            built ? 'public, max-age=31536000, immutable' : 'no-store'
        );
    }
    expect((await request.get('/teams/developers/context.md')).status()).toBe(404);
});

test('first visit stays within 380 kB and defers the model and chat', async ({ page }) => {
    const requests = [];
    page.on('request', request => requests.push(assetPath(new URL(request.url()).pathname)));
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    const bytes = await page.evaluate(() =>
        performance
            .getEntriesByType('resource')
            .reduce((sum, file) => sum + file.decodedBodySize, 0)
    );
    expect(bytes).toBeGreaterThan(0);
    expect(bytes).toBeLessThan(380000);
    expect(requests).toContain('/assets/story/coffee.avif');
    expect(requests.some(path => path.startsWith('/assets/science/'))).toBe(false);
    expect(
        requests.some(file => file.startsWith('/js/generated/') || /\.(glb|bin)$/.test(file))
    ).toBe(false);
    for (const path of [
        '/js/wheel.js',
        '/assets/models/block-3840.webp',
        '/assets/lab/studio.webp',
        '/assets/lab/studio.avif',
        '/assets/lab/floor/home.avif',
        '/assets/lab/floor/home-portrait.avif',
        '/assets/story/crema.avif',
        '/assets/story/crema.webp',
        '/api/chat',
        '/api/health',
    ]) {
        expect(requests).not.toContain(path);
    }
    for (const section of ['.questions', '.lab-entry']) {
        await scrollToChapter(page, section);
        const photos = page.locator(section + ' img');
        await expect(photos).toHaveCount(section === '.questions' ? 3 : 1);
        await expect
            .poll(() => photos.evaluateAll(items => items.every(photo => photo.naturalWidth > 0)))
            .toBe(true);
    }
    const { width, height } = page.viewportSize();
    await page.setViewportSize({ width: height, height: width });
    const rotated = height / width <= 0.92 ? 'home-portrait.avif' : 'home.avif';
    await expect
        .poll(() => page.locator('.lab-entry img').evaluate(img => img.currentSrc.split('/').pop()))
        .toBe(rotated);
});

test('explore the continuous story and check amounts in reduced motion', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/FUSE Creatine/);
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('[data-studio], #blockStudio, .gallery')).toHaveCount(0);
    await expect(page.locator('#journey')).not.toHaveClass(/moving/);
    await expect(page.locator('.stand-in')).toBeVisible();
    await expect(page.locator('#hero :is(button,a)')).toHaveCount(0);
    for (const button of await page.locator('[data-updates]:visible').all())
        await expect(button).not.toBeInViewport();
    await scrollToChapter(page, '#product');
    await expect(page.locator('#conceptTitle')).toBeInViewport();
    await page.getByText('Inside the block').click();
    await expect(page.getByText(/It needs to hold together/)).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    const menu = page.getByRole('button', { name: 'Open menu' });
    if (await menu.isVisible()) await menu.click();
    await page.locator('header').getByText('Science', { exact: true }).click();
    await expect(page).toHaveURL(/#science$/);
    await page.getByText('Explore the research and amounts').click();
    await page.getByRole('slider').press('ArrowRight');
    await expect(page.locator('#concentration')).toHaveText('16 g/l');
    await page.getByLabel('Cup size').selectOption('350');
    await expect(page.locator('#concentration')).toHaveText('11.4 g/l');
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
    await page.locator('.chat-link', { hasText: 'Get research updates' }).click();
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

async function scrollToChapter(page, selector, fraction = 0) {
    await page.locator(selector).evaluate((el, offset) => {
        window.scrollTo({
            top: scrollY + el.getBoundingClientRect().top - offset * innerHeight,
            behavior: 'instant',
        });
    }, fraction);
}

test('one WebGL block follows forward and reverse scrolling, then falls back on context loss', async ({
    page,
}) => {
    test.setTimeout(60000);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    const model = page.locator('.flight.lit canvas');
    await expect(model).toBeVisible({ timeout: 20000 });
    // A shared room import used to pull in over 690 kB for the opening shot.
    const modules = await page.evaluate(() =>
        performance
            .getEntriesByType('resource')
            .filter(file => file.name.includes('/js/generated/'))
            .map(file => [new URL(file.name).pathname, file.decodedBodySize])
    );
    expect(modules.map(([url]) => assetPath(url))).toEqual(['/js/generated/studio.js']);
    expect(modules[0][1]).toBeGreaterThan(0);
    expect(modules[0][1]).toBeLessThan(30000);
    const downloads = await page.evaluate(() =>
        performance
            .getEntriesByType('resource')
            .filter(file => file.name.includes('/assets/models/fuse.'))
            .map(file => [new URL(file.name).pathname, file.encodedBodySize])
    );
    expect(downloads).toHaveLength(1);
    expect(assetPath(downloads[0][0])).toBe('/assets/models/fuse.bin');
    expect(downloads[0][1]).toBeGreaterThan(0);
    expect(downloads[0][1]).toBeLessThan(30000);
    // Measure the outer scroll transform independently of the draw region.
    const rig = page.locator('#flight');
    const initial = await rig.boundingBox();
    const size = await model.evaluate(canvas => canvas.width);
    const width = async () => (await rig.boundingBox()).width;
    if (page.viewportSize().width <= 820) {
        // Model the larger viewport exposed by a collapsed address bar.
        // Each move must stay in phase with the text and remain reversible.
        const states = await page.evaluate(async () => {
            const journey = document.querySelector('#journey');
            const nodes = ['#flight', '.powder', '.liquid'].map(sel => document.querySelector(sel));
            journey.style.setProperty('--scene', innerHeight + 80 + 'px');
            const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
            await frame();
            await frame();
            await frame();
            const tracks = nodes.map(el =>
                el.getAnimations().find(animation => animation.timeline instanceof ViewTimeline)
            );
            const poses = [];
            for (const step of [0.6, 2, 0.6]) {
                window.scrollTo({
                    top: document.querySelector('.cinema').clientHeight * step,
                    behavior: 'instant',
                });
                await frame();
                await frame();
                poses.push([
                    new DOMMatrix(getComputedStyle(nodes[0]).transform).m42,
                    +getComputedStyle(nodes[1]).opacity,
                    new DOMMatrix(getComputedStyle(nodes[2]).transform).m42,
                ]);
            }
            journey.style.removeProperty('--scene');
            return {
                shared: tracks.every(track => track && track.timeline === tracks[0].timeline),
                poses,
            };
        });
        expect(states.shared).toBe(true);
        expect(states.poses[0]).toEqual(states.poses[2]);
        expect(states.poses[0][0]).not.toBe(states.poses[1][0]);
        expect(states.poses[0][1]).toBeCloseTo(0.26, 1);
        // The coffee rises from below the stage.
        expect(states.poses[1][2]).toBeLessThan(states.poses[0][2] * 0.8);
        await scrollToChapter(page, '#product', -0.12);
        await expect(page.locator('.formula')).toHaveCSS('opacity', '1');
        await scrollToChapter(page, '#science', -0.17);
        await expect(page.locator('.science-head')).toHaveCSS('opacity', '1');
    }
    await scrollToChapter(page, '#product', 0.5);
    await expect.poll(width).toBeGreaterThan(initial.width * 1.12);
    const halfway = await width();
    await expect.poll(() => model.evaluate(canvas => canvas.style.transform)).toBe('');
    await scrollToChapter(page, '#product');
    await expect(page.locator('.formula')).toHaveCSS('opacity', '1');
    await expect(page.locator('#mobileMenu [aria-current]')).toHaveAttribute('href', '#product');
    await expect.poll(width).toBeGreaterThan(halfway);
    // Zooming uses the existing drawing buffer. Switching its size at
    // the start of each turn used to stall on rapid reversals.
    expect(await model.evaluate(canvas => canvas.width)).toBe(size);
    await page.getByText('Block or loose powder?').click();
    await expect(page.locator('#comparison p')).toBeVisible();
    await scrollToChapter(page, '#science');
    await expect(page.locator('.liquid')).toHaveCSS('opacity', '1');
    await expect(page.locator('.science-head')).toHaveCSS('opacity', '1');
    await expect(page.locator('#mobileMenu [aria-current]')).toHaveAttribute('href', '#science');
    await scrollToChapter(page, '.lab-entry');
    await expect(page.locator('.room')).toHaveCSS('opacity', '1');
    await expect
        .poll(() => page.locator('.room img').evaluate(img => img.naturalWidth))
        .toBeGreaterThan(0);
    await expect(page.locator('.room canvas')).toHaveCount(0);
    const assets = await page.evaluate(() =>
        performance.getEntriesByType('resource').map(entry => new URL(entry.name).pathname)
    );
    expect(assets.map(assetPath)).not.toContain('/js/generated/lab.js');
    expect(assets.map(assetPath)).not.toContain('/assets/lab/team.bin');
    await scrollToChapter(page, '#hero');
    await expect.poll(width).toBeCloseTo(initial.width, 0);
    await expect(page.locator('.introduction')).toHaveCSS('opacity', '1');
    await model.evaluate(el => el.dispatchEvent(new Event('webglcontextlost')));
    await expect(page.locator('.stand-in')).toBeVisible();
    await expect(model).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(page.locator('#journey')).not.toHaveClass(/moving/);
    await expect(page.locator('#flight')).toHaveCSS('transform', 'none');
});

test('coffee keeps one drawing buffer across scene changes and reversals', async ({ page }) => {
    test.setTimeout(60000);
    await page.goto('/');
    // Exercise the water renderer in isolation. Software CI normally skips
    // this optional effect, and slow machines can shed it mid-test.
    const result = await page.evaluate(async () => {
        const script = document.querySelector('script[src$="/js/studio-loader.js"]');
        await import(new URL('espresso.js', script.src).href);
        const canvas = document.createElement('canvas');
        canvas.className = 'surface';
        // Exercise the preconverted textures on the phone-sized project
        // and the standard texture upload on the desktop project.
        const water = await window.createEspresso(canvas, false, innerWidth <= 820);
        const sizes = [];
        let resets = 0;
        const observer = new MutationObserver(changes => (resets += changes.length));
        for (const scene of ['cup', 'liquid', 'swirl', 'liquid', 'cup']) {
            const target = scene === 'swirl' ? '.exposure:nth-child(2)' : '.' + scene;
            document.querySelector(target).append(canvas);
            while (!water.paint(scene, 1, 0.5, 0)) {
                await new Promise(resolve => requestAnimationFrame(resolve));
            }
            sizes.push(canvas.width + 'x' + canvas.height);
            if (sizes.length === 1)
                observer.observe(canvas, { attributeFilter: ['width', 'height'] });
        }
        resets += observer.takeRecords().length;
        observer.disconnect();
        water.dispose();
        return { sizes, resets };
    });
    expect(result.resets).toBe(0);
    expect(new Set(result.sizes).size).toBe(1);
    expect(result.sizes[0]).not.toBe('300x150');
});

test('chapter text tracks the native scroll timeline in both directions', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('#journey')).toHaveClass(/native-copy/);
    const { height } = page.viewportSize();
    const lag = await page.evaluate(() => window.fusePacing.lag);
    for (const [selector, text] of [
        ['#product', '.formula'],
        ['#science', '.science-head'],
        ['.questions article:first-child', '.finding'],
    ]) {
        for (const fraction of [0.14, -0.09, 0.14]) {
            await scrollToChapter(page, selector, fraction);
            // Words lag a little on arrival, then hold still through the rest.
            const expected = fraction > 0 ? -Math.round(fraction * height) * lag : 0;
            await expect
                .poll(() =>
                    page
                        .locator(selector)
                        .locator(text)
                        .evaluate(el => {
                            const transform = getComputedStyle(el).transform;
                            return transform === 'none' ? 0 : new DOMMatrix(transform).m42;
                        })
                )
                .toBeCloseTo(expected, 0);
        }
    }
});

test.describe('touch scrolling', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 715 } });

    test('chapter artwork stays on the text timeline when WebKit rejects a calculated inset', async ({
        page,
    }) => {
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await page.addInitScript(() => {
            Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
            // CSS resolves the chapter inset even on WebKit versions where
            // constructing the corresponding timeline in JS throws a TypeError.
            window.ViewTimeline = new Proxy(window.ViewTimeline, {
                construct(target, args) {
                    if (args[0]?.inset?.includes('calc(')) throw new TypeError('Unsupported inset');
                    return Reflect.construct(target, args);
                },
            });
        });
        await page.goto('/');
        await page.evaluate(async () => {
            await document.fonts.ready;
            document.querySelector('#journey').style.setProperty('--scene', '835px');
            // Reproduce WebKit's subpixel chapter height with an integral
            // sticky clientHeight. The midpoint keyframes must stay ordered.
            for (const article of document.querySelectorAll('.questions article'))
                article.style.minHeight = '834.984375px';
        });
        await scrollToChapter(page, '#lab');
        await expect(page.locator('.room img')).toBeInViewport();
        const shared = await page.evaluate(() => {
            const animations = selector => document.querySelector(selector).getAnimations();
            const chapter = animations('.formula').find(a => a.animationName === 'chapter-travel');
            return (
                chapter?.timeline instanceof ViewTimeline &&
                ['.flight', '.cup', '.powder', '.liquid', '.bean-a', '.bean-d', '#aroma'].every(
                    selector => animations(selector).some(a => a.timeline === chapter.timeline)
                )
            );
        });
        expect(shared).toBe(true);
        // The same native timelines carry the continuous macro and the
        // glass-to-lab move, including without a GPU or on Data Saver.
        const optics = page.locator('.exposure, .room img');
        await expect(optics).toHaveCount(5);
        expect(
            await optics.evaluateAll(nodes =>
                nodes.every(node =>
                    node.getAnimations().some(a => a.timeline instanceof ViewTimeline)
                )
            )
        ).toBe(true);
        expect(
            await page.evaluate(() =>
                performance
                    .getEntriesByType('resource')
                    .some(entry => entry.name.endsWith('/espresso.js'))
            )
        ).toBe(false);
        const halfway = async () => {
            await page.evaluate(() => window.scrollTo({ top: 418, behavior: 'instant' }));
            await expect
                .poll(() => page.locator('.powder').evaluate(el => +getComputedStyle(el).opacity))
                .toBeCloseTo(0.26, 1);
            return page.evaluate(() =>
                ['.flight', '.bean-a'].map(
                    selector => getComputedStyle(document.querySelector(selector)).transform
                )
            );
        };
        const start = await halfway();
        await scrollToChapter(page, '#hero');
        await expect(page.locator('.powder')).toHaveCSS('opacity', '0');
        expect(await halfway()).toEqual(start);
    });

    test('one compact water surface ripples at rest and yields to reduced motion', async ({
        page,
    }) => {
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await page.addInitScript(() => {
            // CI uses SwiftShader. Exercise the optional hardware path and
            // count completed submissions independently of the sticky camera.
            const gl = WebGL2RenderingContext.prototype;
            const query = gl.getParameter;
            const draw = gl.drawElements;
            gl.getParameter = function (key) {
                return key === 0x9246 ? 'Test GPU' : query.call(this, key);
            };
            gl.drawElements = function (...args) {
                draw.apply(this, args);
                if (this.canvas.classList.contains('surface')) {
                    this.canvas.frames = (this.canvas.frames || 0) + 1;
                }
            };
        });
        await page.goto('/');
        const water = page.locator('.cup .surface');
        await expect(water).toBeVisible();
        await expect.poll(() => water.evaluate(canvas => canvas.frames || 0)).toBeGreaterThan(1);
        const buffer = await water.evaluate(canvas => canvas.width * canvas.height);
        expect(buffer).toBeGreaterThan(300 * 150);
        expect(buffer).toBeLessThan(361000);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await expect(page.locator('.surface')).toHaveCount(0);
        await expect(page.locator('.questions article img, #lab img')).toHaveCount(4);
        await expect(page.locator('.optics')).toBeHidden();
    });

    for (const native of [true, false]) {
        test(`touch copy follows a swipe in both directions with ${native ? 'native' : 'scripted'} animation`, async ({
            page,
        }) => {
            await page.emulateMedia({ reducedMotion: 'no-preference' });
            if (!native)
                await page.addInitScript(() => {
                    const supports = CSS.supports.bind(CSS);
                    CSS.supports = (...args) =>
                        !args[0].includes('view-timeline') && supports(...args);
                    Object.defineProperty(window, 'ViewTimeline', { value: undefined });
                });
            await page.goto('/');
            await page.evaluate(() => document.fonts.ready);
            const paths = await page.evaluate(async () => {
                const frame = () => new Promise(requestAnimationFrame);
                const values = [];
                for (const text of document.querySelectorAll(
                    '.introduction, .formula, .science-head, .finding, #lab .wrap'
                )) {
                    const start = Math.round(
                        text.closest('section,article').getBoundingClientRect().top + scrollY
                    );
                    const path = [];
                    for (const delta of [0, 100, 0]) {
                        scrollTo({ top: start + delta, behavior: 'instant' });
                        await frame();
                        await frame();
                        path.push(text.getBoundingClientRect().top);
                    }
                    values.push(path);
                }
                return values;
            });
            expect(paths).toHaveLength(7);
            for (const [i, [start, forward, reverse]] of paths.entries()) {
                // The science title holds still while the block dissolves.
                expect(start - forward).toBeCloseTo(i === 2 ? 0 : 100, 0);
                expect(reverse).toBeCloseTo(start, 0);
            }
            await scrollToChapter(page, '#product');
            await expect(page.locator('.formula')).toHaveCSS('opacity', '1');
            // Read the actual first frame. Checking only after the resize
            // settles misses a one-frame jump of the block on disclosure.
            const [start, first, settled] = await page
                .locator('#comparison summary')
                .evaluate(async summary => {
                    const frame = () => new Promise(requestAnimationFrame);
                    const pose = () =>
                        ['#conceptTitle', '.flight'].map(
                            selector => document.querySelector(selector).getBoundingClientRect().top
                        );
                    // Let the preceding jump from the lab deliver its scroll
                    // event and scripted paint before measuring the product.
                    await frame();
                    await frame();
                    const before = pose();
                    summary.click();
                    await frame();
                    const opened = pose();
                    await frame();
                    return [before, opened, pose()];
                });
            await expect(page.locator('#comparison p')).toBeVisible();
            for (const [title, block] of [first, settled]) {
                expect(title).toBeCloseTo(start[0], 0);
                expect(block).toBeCloseTo(start[1], 0);
            }
            // An expanded answer must not pin the product across its own title.
            const gap = () =>
                page.evaluate(() => {
                    const flight = document.querySelector('.flight').getBoundingClientRect();
                    return (
                        document.querySelector('#conceptTitle').getBoundingClientRect().top -
                        flight.top
                    );
                });
            await page.evaluate(() => scrollBy({ top: 170, behavior: 'instant' }));
            await expect.poll(gap).toBeCloseTo(start[0] - start[1], 0);
            // The words follow the finger while the crema turns underneath.
            // Check a small reversal in the middle of the shot on both paths.
            const angles = await page.evaluate(async () => {
                const shot = document.querySelector('.exposure:nth-child(2)');
                const article = document.querySelector('.questions article:nth-child(2)');
                const y = Math.round(scrollY + article.getBoundingClientRect().top);
                const values = [];
                for (const step of [0, 80, 0]) {
                    scrollTo({ top: y + step, behavior: 'instant' });
                    await new Promise(requestAnimationFrame);
                    await new Promise(requestAnimationFrame);
                    const matrix = new DOMMatrix(getComputedStyle(shot).transform);
                    values.push(Math.atan2(matrix.b, matrix.a));
                }
                return values;
            });
            expect(angles[1] - angles[0]).toBeGreaterThan(0.08);
            expect(angles[2]).toBeCloseTo(angles[0], 4);
            await scrollToChapter(page, '#lab');
            await expect(page.locator('#lab a')).toBeInViewport();
            expect(
                await page.evaluate(
                    () =>
                        performance
                            .getEntriesByType('resource')
                            .filter(entry => entry.name.endsWith('/wheel.js')).length
                )
            ).toBe(0);
        });
    }
});

test('changing the motion preference keeps the reading position under mobile toolbars', async ({
    page,
}) => {
    await page.setViewportSize({ width: 390, height: 715 });
    await page.goto('/');
    await page.evaluate(async () => {
        await document.fonts.ready;
        const sheet = [...document.styleSheets].find(sheet => sheet.href?.endsWith('/studio.css'));
        // Headless Chromium has no browser bars. Give the moving scene
        // the extra height of a retracted address bar and bottom controls.
        sheet.insertRule('#journey.moving { --scene: 835px !important; }');
    });
    for (const chapter of ['#product', '#science']) {
        await scrollToChapter(page, chapter);
        for (const preference of ['no-preference', 'reduce']) {
            await page.emulateMedia({ reducedMotion: preference });
            await expect(page.locator('#motion')).toHaveAttribute(
                'aria-pressed',
                String(preference === 'reduce')
            );
            await expect
                .poll(async () => Math.abs((await page.locator(chapter).boundingBox()).y))
                .toBeLessThan(1);
        }
    }
});

test('the lab pullback follows the chapter and lands inside the visible phone screen', async ({
    page,
}) => {
    await page.setViewportSize({ width: 390, height: 715 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript(() =>
        Object.defineProperty(navigator, 'connection', { value: { saveData: true } })
    );
    await page.goto('/');
    await page.evaluate(async () => {
        await document.fonts.ready;
        document.querySelector('#journey').style.setProperty('--scene', '835px');
    });
    await scrollToChapter(page, '.questions article:last-child');
    await expect(page.locator('.evidence summary')).toBeInViewport({ ratio: 1 });
    await page.locator('.evidence summary').click();
    await scrollToChapter(page, '#lab', 0.54);
    const glow = page.locator('.halo');
    await expect(glow).toHaveCSS('opacity', '1');
    const room = page.locator('.room img');
    const pose = () => room.evaluate(img => getComputedStyle(img).transform);
    const start = await pose();
    const synced = await page.evaluate(() => {
        const tracks = ['.room', '.room img', '.halo', '.exposure:nth-child(4)'].map(selector =>
            document
                .querySelector(selector)
                .getAnimations()
                // The beaker also has its own approach in the chapter before.
                .find(a => a.timeline?.subject?.matches('.lab-entry'))
        );
        return tracks.every(a => a && a.timeline === tracks[0].timeline);
    });
    expect(synced).toBe(true);
    await scrollToChapter(page, '#lab');
    await expect(glow).toHaveCSS('opacity', '0');
    await expect(page.locator('#lab .lead')).toBeInViewport({ ratio: 1 });
    await expect
        .poll(() =>
            room.evaluate(img => {
                const { y, height } = img.getBoundingClientRect();
                return Math.abs(y * 2 + height - innerHeight);
            })
        )
        .toBeLessThan(1);
    await scrollToChapter(page, '#lab', 0.54);
    await expect.poll(pose).toBe(start);
});

test('a small landscape phone fits the product and its disclosure links side by side', async ({
    page,
}) => {
    await page.setViewportSize({ width: 730, height: 365 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript(() =>
        Object.defineProperty(window, 'WebGL2RenderingContext', { value: undefined })
    );
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setSmallViewportHeightDifferenceOverride', { difference: 50 });
    // With desktop emulation Chromium grows lvh. On a phone it shrinks svh.
    const largeViewport = await page.evaluate(() => {
        const probe = document.createElement('div');
        probe.style.cssText = 'position:absolute;height:100lvh';
        document.body.append(probe);
        const height = probe.clientHeight;
        probe.remove();
        return height;
    });
    await expect(page.locator('.cinema')).toHaveCSS('height', largeViewport + 'px');
    await scrollToChapter(page, '#product');
    await expect(page.locator('.formula')).toHaveCSS('opacity', '1');
    await expect(page.locator('.formula')).toBeInViewport({ ratio: 1 });
    const [image, copy] = await Promise.all([
        page.locator('.flight').boundingBox(),
        page.locator('.formula').boundingBox(),
    ]);
    // The picture has a clear margin around the block on every side.
    expect(image.x + image.width * 0.95).toBeLessThan(copy.x);
});

test('a stepped mouse wheel travels through intermediate poses and reverses without a tail', async ({
    page,
}) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript(() =>
        Object.defineProperty(navigator, 'connection', { value: { saveData: true } })
    );
    await page.goto('/');
    await page.evaluate(async () => {
        await document.fonts.ready;
        window.scrollTo({ top: 330, behavior: 'instant' });
    });
    await page.waitForFunction(() =>
        performance.getEntriesByType('resource').some(entry => entry.name.endsWith('/js/wheel.js'))
    );
    await page.mouse.move(180, 360);
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(330);
    await page.evaluate(() => {
        window.path = [scrollY];
        window.addEventListener('scroll', () => window.path.push(scrollY));
    });
    await page.mouse.wheel(0, 120);
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(450);
    const positions = await page.evaluate(() => window.path);
    expect(positions.some(y => y > 330 && y < 450)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    await page.mouse.wheel(0, -120);
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(330);

    // A new direction cancels the unfinished distance from the previous tick.
    const movement = await page.evaluate(async () => {
        const target = document.querySelector('#hero');
        const frame = () => new Promise(done => requestAnimationFrame(done));
        const turn = deltaY =>
            target.dispatchEvent(
                new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true })
            );
        turn(120);
        await frame();
        await frame();
        const pivot = scrollY;
        turn(-120);
        const values = [pivot];
        for (let i = 0; i < 18; i++) {
            await frame();
            values.push(scrollY);
        }
        return values;
    });
    expect(movement).toEqual([...movement].sort((a, b) => b - a));
    expect(movement.at(-1)).toBeLessThan(movement[0]);
});

test('scaled and line-based wheel steps add up across the header, story and footer', async ({
    page,
}) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript(() =>
        Object.defineProperty(navigator, 'connection', { value: { saveData: true } })
    );
    await page.goto('/');
    await page.waitForFunction(() =>
        performance.getEntriesByType('resource').some(entry => entry.name.endsWith('/js/wheel.js'))
    );
    const handled = await page.evaluate(async () => {
        await document.fonts.ready;
        window.scrollTo({ top: 330, behavior: 'instant' });
        const tick = (selector, deltaY, deltaMode = WheelEvent.DOM_DELTA_PIXEL) =>
            !document
                .querySelector(selector)
                .dispatchEvent(
                    new WheelEvent('wheel', { deltaY, deltaMode, cancelable: true, bubbles: true })
                );
        const first = tick('.masthead .wordmark', 96);
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        return [
            first,
            tick('#hero', 66.667),
            tick('#hero', 53.333),
            tick('#hero', 125),
            tick('#hero', 1, WheelEvent.DOM_DELTA_LINE),
            tick('#hero', 8, WheelEvent.DOM_DELTA_LINE),
            tick('footer', 144),
        ];
    });
    expect(handled).toEqual(Array(7).fill(true));
    await expect
        .poll(() => page.evaluate(() => scrollY))
        .toBe(330 + 96 + 120 + 125 + 16 + 128 + 144);
});

test('settled fractional wheel clicks retain their distance until another input takes over', async ({
    page,
}) => {
    // The default reduced-motion page has no controller. Drive a test instance
    // through each entire step without depending on the runner's frame rate.
    await page.goto('/');
    const positions = await page.evaluate(async () => {
        await document.fonts.ready;
        const { attachWheel } = await import('/js/wheel.js');
        const controller = new AbortController();
        const advance = attachWheel(() => {}, controller.signal);
        const tick = deltaY => {
            document
                .querySelector('#hero')
                .dispatchEvent(
                    new WheelEvent('wheel', { deltaY, cancelable: true, bubbles: true })
                );
            const now = document.timeline.currentTime ?? performance.now();
            for (let i = 1; i <= 20; i++) advance(now + i * 16, 2000);
            return scrollY;
        };
        const result = [tick(66.4), tick(66.4), tick(-66.4), tick(-66.4)];
        tick(66.4);
        window.scrollTo({ top: 300, behavior: 'instant' });
        result.push(tick(66.4));
        controller.abort();
        return result;
    });
    expect(positions).toEqual([66, 133, 66, 0, 366]);
});

test('wheel handling yields to zoom, controls, trackpads and reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    const allowed = await page.evaluate(() => {
        const hero = document.querySelector('#hero');
        const dispatch = (opts, node = hero) =>
            node.dispatchEvent(
                new WheelEvent('wheel', {
                    deltaY: 120,
                    cancelable: true,
                    bubbles: true,
                    ...opts,
                })
            );
        return [
            dispatch({ ctrlKey: true }),
            dispatch({ shiftKey: true }),
            dispatch({}, document.querySelector('.cup-settings select')),
            dispatch({ deltaY: 2.2 }),
            dispatch({}),
            dispatch({ deltaX: 5 }),
        ];
    });
    expect(allowed).toEqual([true, true, true, true, true, true]);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(page.locator('#journey')).not.toHaveClass(/moving/);
    expect(
        await page
            .locator('#hero')
            .evaluate(node =>
                node.dispatchEvent(
                    new WheelEvent('wheel', { deltaY: 120, cancelable: true, bubbles: true })
                )
            )
    ).toBe(true);
});

test('small scroll reversals retrace the opening, paper and coffee without a header flash', async ({
    page,
}) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript(() =>
        Object.defineProperty(navigator, 'connection', { value: { saveData: true } })
    );
    await page.goto('/');
    const samples = await page.evaluate(async () => {
        await document.fonts.ready;
        const header = document.querySelector('.masthead');
        const height = document.querySelector('.cinema').clientHeight;
        const shots = [];
        const frame = () => new Promise(done => requestAnimationFrame(done));
        for (const [selector, chapter, before] of [
            ['.cup', '#product', 0.61],
            ['.powder', '#product', 0.5],
            ['.liquid', '#science', 0.29],
            ['.exposure:nth-child(1)', '.questions article:nth-child(1)', 0.3],
            ['.exposure:nth-child(2)', '.questions article:nth-child(2)', 0.3],
            ['.halo', '#lab', 0.59],
        ]) {
            const top = document.querySelector(chapter).getBoundingClientRect().top + scrollY;
            const subject = document.querySelector(selector);
            const poses = [];
            for (const step of [-1, 1, -1]) {
                window.scrollTo({
                    top: Math.round(top - before * height) + step,
                    behavior: 'instant',
                });
                await frame();
                await frame();
                const style = getComputedStyle(subject);
                poses.push({
                    transform: style.transform,
                    opacity: style.opacity,
                    paper: Number(getComputedStyle(header, '::after').opacity),
                });
            }
            shots.push(poses);
        }
        return shots;
    });
    for (const [initial, forward, back] of samples) {
        expect(back).toEqual(initial);
        expect(forward.transform).not.toBe(initial.transform);
        expect(Math.abs(initial.paper - forward.paper)).toBeLessThan(0.03);
    }
    for (const index of [1, 2]) {
        expect(samples[index][0].paper).toBeGreaterThan(0);
        expect(samples[index][0].paper).toBeLessThan(1);
    }
});

test('opting into motion keeps the mobile menu fixed and the chapter title in view', async ({
    page,
}) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.locator('#mobileToggle').click();
    await page.locator('#motion').click();
    await expect(page.locator('#journey')).toHaveClass(/moving/);
    const menu = page.locator('#mobileMenu');
    if (!(await menu.isVisible())) await page.locator('#mobileToggle').click();
    for (const y of [45, 0]) {
        await page.evaluate(top => window.scrollTo({ top, behavior: 'instant' }), y);
        await expect(menu).toHaveCSS('width', '390px');
    }
    await page.locator('#mobileToggle').click();
    await scrollToChapter(page, '#science', -0.17);
    for (const line of ['h2', 'p'])
        await expect(page.locator('.science-head ' + line)).toBeInViewport({ ratio: 1 });
});

for (const native of [true, false]) {
    test(`a phone close-up never snaps at its chapter with ${native ? 'native' : 'scripted'} animation`, async ({
        browser,
        baseURL,
    }) => {
        const context = await browser.newContext({
            baseURL,
            viewport: { width: 390, height: 844 },
            hasTouch: true,
            isMobile: true,
            reducedMotion: 'no-preference',
        });
        const page = await context.newPage();
        if (!native)
            await page.addInitScript(() => {
                Object.defineProperty(window, 'ViewTimeline', { value: undefined });
            });
        await page.goto('/');
        await scrollToChapter(page, '#science');
        const steps = await page.evaluate(async () => {
            const frame = () => new Promise(requestAnimationFrame);
            const articles = [...document.querySelectorAll('.questions article')];
            const photos = document.querySelectorAll('.exposure:not(.second-cup .exposure)');
            const largest = [];
            for (const i of [0, 1]) {
                const top = articles[i].getBoundingClientRect().top + scrollY;
                let last,
                    zoom = 0,
                    turn = 0;
                for (let y = top - 60; y <= top + 60; y += 6) {
                    scrollTo({ top: y, behavior: 'instant' });
                    await frame();
                    await frame();
                    const m = new DOMMatrix(getComputedStyle(photos[i]).transform);
                    const pose = [Math.hypot(m.a, m.b), (Math.atan2(m.b, m.a) * 180) / Math.PI];
                    if (last) {
                        zoom = Math.max(zoom, Math.abs(pose[0] / last[0] - 1));
                        turn = Math.max(turn, Math.abs(pose[1] - last[1]));
                    }
                    last = pose;
                }
                largest.push({ zoom, turn });
            }
            return largest;
        });
        for (const { zoom, turn } of steps) {
            expect(zoom).toBeLessThan(0.02);
            expect(turn).toBeLessThan(3);
        }
        // The photograph still moves, so the check is not reading a still.
        expect(steps[1].turn).toBeGreaterThan(0.1);
        await context.close();
    });
}

test('photographs and fades travel without a style change or repaint per frame', async ({
    page,
}) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    await scrollToChapter(page, '#science');
    // An inline style on these full-screen layers redraws the photograph.
    const changes = await page.evaluate(async () => {
        const frame = () => new Promise(requestAnimationFrame);
        const layers = '.liquid, .optics, .exposure, .cooled, .second-cup, .scroll-meter';
        const top = scrollY;
        const end = document.querySelector('#lab').getBoundingClientRect().top + scrollY;
        const count = {};
        // Prepare the lab shot, which sets each resting pose once.
        scrollTo({ top: end, behavior: 'instant' });
        await frame();
        await frame();
        const watch = new MutationObserver(records => {
            for (const { target } of records)
                count[target.className] = (count[target.className] || 0) + 1;
        });
        for (const node of document.querySelectorAll(layers))
            watch.observe(node, { attributeFilter: ['style'] });
        for (let y = top; y < end; y += innerHeight / 12) {
            scrollTo({ top: y, behavior: 'instant' });
            await frame();
            await frame();
        }
        return count;
    });
    for (const [layer, amount] of Object.entries(changes))
        expect(amount, layer).toBeLessThanOrEqual(6);
});

test('dragging the cup seam keeps both halves lined up after the pointer moves', async ({
    page,
}) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    await scrollToChapter(page, '.questions article:nth-of-type(2)');
    const offset = () =>
        page.evaluate(() => {
            const x = node => new DOMMatrix(getComputedStyle(node).transform).e;
            const twin = document.querySelector('.second-cup .exposure');
            const photo = document.querySelectorAll('.cinema .exposure:not(.second-cup *)')[1];
            const shift = node => parseFloat(getComputedStyle(node).translate) || 0;
            // The window's own position cancels out in the second picture.
            return {
                window: x(document.querySelector('.second-cup')),
                net: x(document.querySelector('.second-cup')) + shift(twin) - shift(photo),
            };
        });
    await page.locator('.compare input').fill('30');
    await expect.poll(async () => Math.abs((await offset()).net)).toBeLessThan(1);
    const { window: seam } = await offset();
    await page.mouse.move(120, 140);
    await page.waitForTimeout(500);
    await page.mouse.move(300, 240);
    await page.waitForTimeout(500);
    expect(Math.abs((await offset()).net)).toBeLessThan(1);
    expect((await offset()).window).toBeCloseTo(seam, 0);
});

test('the opening never jumps, blinks or changes layout while the page loads', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript(() => {
        // Report a real GPU, so the live block and the water both take over.
        const { getParameter } = WebGL2RenderingContext.prototype;
        WebGL2RenderingContext.prototype.getParameter = function (name) {
            return name === 37446 ? 'GPU' : getParameter.call(this, name);
        };
        window.opening = { boxes: new Set(), hidden: 0 };
        const box = selector => {
            const { x, y, width, height } = document
                .querySelector(selector)
                .getBoundingClientRect();
            return [x, y, width, height].map(v => Math.round(v)).join();
        };
        const sample = () => {
            const canvas = document.querySelector('.flight canvas');
            const still = document.querySelector('.stand-in');
            if (
                still &&
                document.fonts.check('700 20px Inter') &&
                document.readyState !== 'loading'
            ) {
                window.opening.boxes.add(['h1', '#campaign', '.stand-in'].map(box).join(' | '));
                const live = canvas ? Number(getComputedStyle(canvas).opacity) : 0;
                const { visibility, opacity } = getComputedStyle(still);
                const shown = visibility === 'visible' ? Number(opacity) : 0;
                // One of the two pictures of the block is always solid.
                if (Math.max(live, shown) < 0.99) window.opening.hidden++;
            }
            requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
    });
    let navigations = 0;
    page.on('framenavigated', () => navigations++);
    await page.goto('/');
    await expect(page.locator('.flight')).toHaveClass(/lit/, { timeout: 15000 });
    await page.waitForTimeout(1500);
    const { boxes, hidden } = await page.evaluate(() => ({
        boxes: [...window.opening.boxes],
        hidden: window.opening.hidden,
    }));
    expect(navigations).toBe(1);
    expect(hidden).toBe(0);
    expect(boxes).toHaveLength(1);
});

test('reversing a turn without native timelines returns to the same framing on the next paint', async ({
    page,
}) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript(() => {
        Object.defineProperty(window, 'WebGL2RenderingContext', { value: undefined });
        Object.defineProperty(window, 'ViewTimeline', { value: undefined });
    });
    await page.goto('/');
    const poses = await page.evaluate(async () => {
        await document.fonts.ready;
        const block = document.querySelector('#flight');
        const paper = document.querySelector('.powder');
        const liquid = document.querySelector('.liquid');
        const stage = document.querySelector('.cinema');
        const poses = [];
        for (const chapter of ['#product', '#science']) {
            const y = document.querySelector(chapter).getBoundingClientRect().top + scrollY;
            for (const offset of [0.5, 0.29, 0.5]) {
                window.scrollTo({ top: y - stage.clientHeight * offset, behavior: 'instant' });
                await new Promise(resolve =>
                    requestAnimationFrame(() => requestAnimationFrame(resolve))
                );
                poses.push([block.style.transform, paper.style.opacity, liquid.style.transform]);
            }
        }
        return poses;
    });
    for (const start of [0, 3]) {
        expect(poses[start][0]).toContain('translate3d');
        expect(poses[start]).not.toEqual(poses[start + 1]);
        expect(poses[start]).toEqual(poses[start + 2]);
    }
});

test('the scroll narrative and lab link work when WebGL is unavailable', async ({ page }) => {
    await page.addInitScript(() => {
        Object.defineProperty(window, 'WebGL2RenderingContext', { value: undefined });
        const getContext = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
            if (type.includes('webgl')) return null;
            return getContext.call(this, type, ...args);
        };
    });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    await scrollToChapter(page, '#product');
    await expect(page.locator('.stand-in')).toBeVisible();
    await expect(page.locator('.powder')).toHaveCSS('opacity', '1');
    await expect(page.locator('#flight canvas')).toHaveCount(0);
    // The block arrives whole, then dissolves over the next screen.
    await scrollToChapter(page, '#science');
    await expect(page.locator('.stand-in')).toHaveCSS('opacity', '1');
    await scrollToChapter(page, '#science', -1);
    await expect(page.locator('.stand-in')).toHaveCSS('opacity', '0');
    await scrollToChapter(page, '.questions article:first-child');
    const exposure = page.locator('.exposure').first();
    const photo = exposure.locator('img');
    await expect(photo).toHaveAttribute('src', /format-soft\.webp$/);
    await expect.poll(() => photo.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    await expect(exposure).toHaveCSS('mask-image', 'none');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(page.locator('.questions article:first-child img')).toHaveAttribute(
        'src',
        /format-384\.webp$/
    );
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(photo).toBeVisible();
    await expect(exposure).not.toHaveCSS('mask-image', 'none');
    await scrollToChapter(page, '.lab-entry');
    const entry = page.getByRole('link', { name: 'Enter the lab' });
    await expect(entry).toHaveAttribute('href', '/research-lab');
    await expect(entry).toBeInViewport();
    const poster = page.locator('.room img');
    await expect.poll(() => poster.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    const source = await poster.evaluate(img => img.currentSrc);
    await entry.click();
    await expect(page.locator('#world-main')).toHaveAttribute('data-view', 'flat');
    await expect(page.locator('#skyline')).toHaveCSS('background-image', `url("${source}")`);
    await page.locator('#p-primary').click();
    await expect(page.locator('#p-slider')).toBeEnabled();
    await page.locator('#openRecord').click();
    await expect(page.locator('#p-log [data-person]')).toHaveCount(7);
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

test('playback settings stay out of the story until requested, then close on Escape', async ({
    page,
}) => {
    await page.goto('/');
    const sound = page.locator('#sound');
    const menu = page.locator('#mobileToggle');
    await expect(sound).toBeHidden();
    await expect(page.locator('#chatToggle')).not.toBeInViewport();
    await menu.click();
    await expect(sound).toHaveAccessibleName('Ambient sound');
    await expect(sound).toHaveAttribute('aria-pressed', 'false');
    await sound.click();
    await expect(sound).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(menu).toBeFocused();
    await expect(sound).toBeHidden();
    await scrollToChapter(page, '#science');
    await menu.click();
    await expect(sound).toBeInViewport();
    await sound.click();
    await expect(sound).toHaveAttribute('aria-pressed', 'false');
    await page.reload();
    await expect(sound).toHaveAttribute('aria-pressed', 'false');
    await expect(sound).toBeHidden();
});

test('the lab light follows the beaker in both directions and the motion preference keeps the subject', async ({
    page,
}) => {
    await page.addInitScript(() =>
        Object.defineProperty(window, 'WebGL2RenderingContext', { value: undefined })
    );
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    const heat = page.locator('.questions article').last();
    const motion = page.getByRole('button', { name: 'Reduce motion' });
    await scrollToChapter(page, '.questions article:last-child');
    await expect(heat.locator('.finding')).toHaveCSS('opacity', '1');
    await scrollToChapter(page, '.lab-entry', 0.54);
    await expect(page.locator('.halo')).toHaveCSS('opacity', '1');
    await scrollToChapter(page, '.lab-entry');
    await expect(page.locator('.room')).toHaveCSS('opacity', '1');
    // The next route opens on the same photograph with CSS center / cover.
    await expect
        .poll(() =>
            page.locator('.room img').evaluate(img => {
                const { left, top, width, height } = img.getBoundingClientRect();
                const fit = Math.max(
                    innerWidth / img.naturalWidth,
                    innerHeight / img.naturalHeight
                );
                return Math.max(
                    Math.abs(left * 2 + width - innerWidth),
                    Math.abs(top * 2 + height - innerHeight),
                    Math.abs(width - img.naturalWidth * fit),
                    Math.abs(height - img.naturalHeight * fit)
                );
            })
        )
        .toBeLessThan(1);
    await scrollToChapter(page, '.questions article:last-child');
    await expect(page.locator('.room')).toHaveCSS('opacity', '0');
    await page.locator('#mobileToggle').click();
    await motion.click();
    await expect(motion).toHaveAttribute('aria-pressed', 'true');
    await expect(heat.locator('img')).toBeInViewport();
    await expect(page.locator('.optics')).toBeHidden();
    await motion.click();
    await expect(motion).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Escape');
    await expect(heat.locator('.finding')).toHaveCSS('opacity', '1');
    await page.locator('.evidence summary').click();
    await page.getByLabel('Cup size').selectOption('350');
    await expect(page.locator('#concentration')).toHaveText('8.6 g/l');
    await scrollToChapter(page, '.lab-entry');
    await expect(page.getByRole('link', { name: 'Enter the lab' })).toBeInViewport();
});

// Sample the whole story and read what a visitor could read at each point.
async function readable(page) {
    return page.evaluate(async () => {
        const frame = () => new Promise(done => requestAnimationFrame(done));
        const panels = [
            ...document.querySelectorAll(
                '.introduction, .formula, .science-head, .finding, #lab .wrap'
            ),
        ];
        const end = document.querySelector('#lab').getBoundingClientRect().top + scrollY;
        const values = [];
        for (let y = 0; y <= end; y += innerHeight / 16) {
            window.scrollTo({ top: y, behavior: 'instant' });
            await frame();
            await frame();
            values.push(
                Math.max(
                    ...panels.map(panel => {
                        const seen = [...panel.querySelectorAll('h1,h2,h3,p,summary')].some(el => {
                            const { top, bottom, height } = el.getBoundingClientRect();
                            const middle = (top + bottom) / 2;
                            return height && middle > 70 && middle < innerHeight;
                        });
                        return seen ? Number(getComputedStyle(panel).opacity) : 0;
                    })
                )
            );
        }
        return values;
    });
}

test('there is something to read through at least 90% of the story', async ({ page }) => {
    test.setTimeout(60000);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript(() =>
        Object.defineProperty(navigator, 'connection', { value: { saveData: true } })
    );
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    const values = await readable(page);
    const share = test => values.filter(test).length / values.length;
    expect(share(v => v >= 0.5)).toBeGreaterThan(0.9);
    // On a phone the block passes alone above its title for a moment.
    expect(share(v => v < 0.1)).toBeLessThan(page.viewportSize().width > 820 ? 0.02 : 0.04);
});

test('Page Down and Space stop at resting shots, and the dissolve gets a screen of its own', async ({
    page,
}) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript(() =>
        Object.defineProperty(navigator, 'connection', { value: { saveData: true } })
    );
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    const at = selector =>
        page.evaluate(
            sel => Math.abs(document.querySelector(sel).getBoundingClientRect().top),
            selector
        );
    const stage = await page.locator('.cinema').evaluate(el => el.clientHeight);
    const block = page.locator('.stand-in');
    await page.keyboard.press('PageDown');
    await expect.poll(() => at('#product')).toBeLessThan(2);
    await page.keyboard.press('Space');
    await expect.poll(() => at('#science')).toBeLessThan(2);
    await expect(block).toHaveCSS('opacity', '1');
    const before = await page.evaluate(() => scrollY);
    await page.keyboard.press('PageDown');
    await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(before + stage, -1);
    await expect(block).toHaveCSS('opacity', '0');
    await expect(page.locator('.science-head')).toHaveCSS('opacity', '1');
    await page.keyboard.press('PageDown');
    await expect.poll(() => at('.questions article:first-child')).toBeLessThan(2);
    await page.keyboard.press('PageUp');
    await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(before + stage, -1);
});

test('the motion choice is remembered on the next visit and in the lab', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    await expect(page.locator('#journey')).toHaveClass(/moving/);
    await page.locator('#mobileToggle').click();
    await page.locator('#motion').click();
    await expect(page.locator('#journey')).not.toHaveClass(/moving/);
    await page.reload();
    await expect(page.locator('#motion')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#journey')).not.toHaveClass(/moving/);
    await page.goto('/research-lab');
    await expect(page.locator('html')).toHaveClass(/still/);
});

test('the two cups slide under the visitor’s control', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript(() =>
        Object.defineProperty(navigator, 'connection', { value: { saveData: true } })
    );
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    await scrollToChapter(page, '.questions article:nth-child(2)');
    const cup = page.locator('.second-cup');
    await expect(cup).toHaveCSS('opacity', '1');
    const slider = page.getByRole('slider', { name: 'Slide between two cups' });
    const left = () => cup.evaluate(el => el.getBoundingClientRect().left);
    await slider.press('Home');
    const start = await left();
    await slider.press('End');
    await expect.poll(left).toBeGreaterThan(start + 100);
});

test('the page ends with the block, a full cup and one sign-up button', async ({ page }) => {
    await page.goto('/');
    await scrollToChapter(page, '#updates');
    await expect(page.getByRole('heading', { name: 'Your cup is next.' })).toBeInViewport();
    for (const image of ['.finale .mug', '.finale .last-block'])
        await expect
            .poll(() => page.locator(image).evaluate(img => img.naturalWidth))
            .toBeGreaterThan(0);
    await page.locator('.finale [data-updates]').click();
    await expect(page.locator('#waitlistModal')).toBeVisible();
});
