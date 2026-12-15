// One continuous camera move. The document owns the scroll position and focus.
(() => {
    const header = document.querySelector('.masthead');
    const story = document.querySelector('#journey');
    const select = selector => story.querySelector(selector);
    const stage = select('.cinema');
    const flight = select('.flight');
    const product = select('#product');
    const science = select('#science');
    const cup = select('.cup');
    const paper = select('.powder');
    const liquid = select('.liquid');
    const shadow = select('.cast-shadow');
    const fallback = select('.stand-in');
    const formula = select('.formula');
    const intro = select('.introduction');
    const copy = select('.science-head');
    const meter = document.querySelector('.scroll-meter');
    const beans = Array.from(cup.querySelectorAll('.bean'));
    const lab = document.querySelector('.lab-entry');
    const research = window.createResearch(story);
    let vapour;
    const water = document.createElement('canvas');
    water.className = 'surface';
    const campaign = select('#campaign');
    const mist = select('#aroma');
    let espresso;
    let constrained = false,
        pressure = 0,
        scrolling = false;
    water.addEventListener(
        'webglcontextlost',
        () => {
            espresso = null;
            water.remove();
        },
        { once: true }
    );
    const pending = new Map();
    function originalPhoto(image) {
        image.classList.remove('feathered');
        if (image.dataset.srcset) image.srcset = image.dataset.srcset;
        image.src = image.dataset.src;
    }
    function loadPhoto(image) {
        // The moving exposures have their gradients baked into the alpha
        // channel. Reuse the regular crema photo when WebGL needs its texture.
        const soft =
            image.dataset.motionSrc &&
            !reduced &&
            !navigator.connection?.saveData &&
            (image.parentElement !== research.swirl || !espresso);
        if (soft) {
            image.classList.add('feathered');
            image.addEventListener('error', () => originalPhoto(image), { once: true });
            image.src = image.dataset.motionSrc;
        } else originalPhoto(image);
        image.decode().catch(() => {});
    }
    // Native lazy loading may fetch the entire page on a fast connection.
    // Reserve image space in CSS, then request each file ahead of the reader.
    const photos = new IntersectionObserver(
        entries => {
            for (const { target, isIntersecting } of entries) {
                if (!isIntersecting) continue;
                photos.unobserve(target);
                const image = pending.get(target);
                pending.delete(target);
                if (image.dataset.fallback) {
                    image.addEventListener('error', () => (image.src = image.dataset.fallback), {
                        once: true,
                    });
                }
                image.decoding = 'async';
                loadPhoto(image);
            }
        },
        { rootMargin: '950px 0px' }
    );
    document.querySelectorAll('img[data-src]').forEach(photo => {
        // Observe the article, since the photographs share one sticky stage.
        const stop = photo.closest('article,.lab-entry') || photo;
        pending.set(stop, photo);
        photos.observe(stop);
    });
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    let reduced = media.matches;
    const motion = document.getElementById('motion');
    const phone = matchMedia('(max-width:820px)');
    const clamp = v => Math.max(0, Math.min(1, v));
    function smooth(start, end, t) {
        const s = clamp((t - start) / (end - start));
        return s * s * (3 - 2 * s);
    }
    const menu = header.querySelector('.links');
    const conceptLink = menu.querySelector('[href="#product"]');
    const scienceLink = menu.querySelector('[href="#science"]');
    const labLink = menu.querySelector('[href="/research-lab"]');
    const faqLink = menu.querySelector('[href="#faq"]');
    const faq = document.querySelector('#faq');
    let currentLink;
    let frame,
        geometry,
        renderer,
        requested = false;

    function measure() {
        const width = stage.clientWidth;
        const height = stage.clientHeight;
        const heroSize = flight.offsetWidth;
        const specimen = select('.specimen').getBoundingClientRect();
        const start = product.getBoundingClientRect();
        const closeSize = phone.matches
            ? Math.min(width, specimen.height * 1.41)
            : Math.min(width * 0.6, height * 1.09);
        // These landmarks only change with layout. Reading their viewport
        // positions on every animation tick would force repeated style flushes.
        const y = scrollY;
        const total = document.documentElement.scrollHeight;
        geometry = {
            total,
            viewport: innerWidth,
            ratio: devicePixelRatio,
            product: start.top + y,
            science: science.getBoundingClientRect().top + y,
            lab: lab.getBoundingClientRect().top + y,
            faq: faq.getBoundingClientRect().top + y,
            range: Math.max(1, total - innerHeight),
            width,
            height,
            heroSize,
            closeSize,
            x: flight.offsetLeft,
            y: flight.offsetTop,
            endX: phone.matches ? width * 0.5 : width * 0.26,
            endY: phone.matches ? specimen.top - start.top + specimen.height * 0.5 : height * 0.476,
        };
        dispersed = false;
        renderer?.resize(closeSize, constrained);
        research.measure(width, height);
        schedule();
    }
    function showIllustration() {
        flight.classList.remove('lit');
        renderer = null;
        espresso?.dispose();
        espresso = null;
        water.remove();
    }
    let waterRequested = false;
    function loadWater() {
        if (
            waterRequested ||
            constrained ||
            reduced ||
            navigator.connection?.saveData ||
            !window.WebGL2RenderingContext
        )
            return;
        waterRequested = true;
        import('/js/espresso.js')
            .then(() => window.createEspresso(water, renderer?.compact))
            .then(surface => {
                if (constrained || !renderer) return surface?.dispose();
                espresso = surface;
                schedule();
            })
            .catch(() => water.remove());
    }
    function enhance() {
        if (
            requested ||
            reduced ||
            navigator.connection?.saveData ||
            !window.WebGL2RenderingContext
        )
            return;
        requested = true;
        // Begin the tiny model transfer alongside the runtime. Fetch preloads
        // are consumed by studio-model.js, including on hosts that disable caching.
        if (typeof DecompressionStream !== 'undefined') {
            const link = document.createElement('link');
            link.rel = 'preload';
            link.as = 'fetch';
            link.crossOrigin = 'anonymous';
            link.href = '/assets/models/fuse.bin';
            document.head.append(link);
        }
        import('/js/generated/studio.js')
            .then(module => module.createStudio(flight, showIllustration))
            .then(view => {
                renderer = view;
                if (view.hardware) loadWater();
                measure();
            })
            .catch(showIllustration);
    }
    // Count only consecutive scrolling frames, never time spent idle or
    // off-tab. Under sustained pressure keep the 3D block and retire the
    // second WebGL surface for this visit. No repeated reallocations.
    function budget(delta, elapsed) {
        if (constrained || !renderer?.hardware) return;
        if (scrolling && delta && elapsed < 300) {
            pressure = Math.max(0, pressure + (elapsed > 48 ? 2 : elapsed > 36 ? 1 : -2));
            if (pressure >= 8) {
                constrained = true;
                renderer.resize(geometry.closeSize, true);
                if (espresso) {
                    const surface = espresso;
                    espresso = null;
                    water.style.opacity = 0;
                    setTimeout(() => {
                        surface.dispose();
                        water.remove();
                    }, 300);
                }
            }
        } else pressure = 0;
        scrolling = !!delta;
        if (scrolling) schedule();
    }
    let aimX = 0,
        aimY = 0,
        targetX = 0,
        targetY = 0;
    function centre() {
        targetX = targetY = 0;
        schedule();
    }
    // Parallax is decorative. Native scrolling and keyboard controls own navigation.
    window.addEventListener(
        'pointermove',
        e => {
            if (reduced || e.pointerType !== 'mouse') return;
            targetX = (e.clientX / innerWidth) * 2 - 1;
            targetY = (e.clientY / innerHeight) * 2 - 1;
            schedule();
        },
        { passive: true }
    );
    document.documentElement.addEventListener('pointerleave', centre);
    let velocity = 0,
        lastY = scrollY,
        lastTime = 0,
        lastAmbient = -100,
        lastScene;
    let dispersed = false;
    let lightTime = 0,
        lean = 0;
    // At rest the surface gets its own low-frequency clock. Scrolling and
    // focus changes always bypass that cap and paint on the next display frame.
    let idle;
    function ambientFrame() {
        idle = 0;
        if (!document.hidden && !reduced) schedule();
    }
    // The liquid simulation receives the same centre as the tablet, in viewport space.
    const tablet = new Float32Array(2);
    function waterFrame(scene, t, position) {
        if (!espresso || !scene) return;
        if (scene !== lastScene) {
            if (scene === 'cup') campaign.parentElement.after(water);
            else (scene === 'liquid' ? liquid : research.swirl).append(water);
            lastScene = scene;
        }
        espresso.paint(scene, t, clamp(position), velocity, tablet);
    }
    function positionCopy(element, opacity, shift) {
        element.style.opacity = opacity;
        element.style.translate = opacity ? '0 ' + shift + 'px' : '';
        element.style.pointerEvents = opacity < 0.08 ? 'none' : '';
    }
    // CSS backgrounds can defer AVIF decoding until the first nonzero
    // opacity. Decode the upcoming image when its request already starts.
    function reveal(phase, url) {
        if (story.classList.contains(phase)) return;
        story.classList.add(phase);
        if (
            !reduced &&
            !navigator.connection?.saveData &&
            campaign.currentSrc.endsWith('.avif') &&
            CSS.supports('background', 'image-set(url(x) type("image/avif"))')
        ) {
            const image = new Image();
            image.src = url;
            image.decode().catch(() => {});
        }
    }
    function render(now) {
        if (remeasure) {
            remeasure = false;
            measure();
        }
        frame = 0;
        const top = scrollY;
        const first = geometry.product - top;
        const second = geometry.science - top;
        const labTop = geometry.lab - top;
        const { height, width, heroSize, closeSize, x, y, endX, endY } = geometry;
        if (geometry.lastTop !== top) {
            geometry.lastTop = top;
            if (first < Math.max(height, innerHeight) - 1)
                reveal('arriving', '/assets/story/powder.avif');
            if (second < height * 1.48) reveal('diving', '/assets/story/crema.avif');
            meter.style.transform = 'scaleX(' + clamp(top / geometry.range) + ')';
            document.body.classList.toggle('away', top > height * 0.05);
            header.classList.toggle(
                'paper-light',
                (first < height * (reduced ? 0.06 : 0.28) &&
                    second > height * (reduced ? 0.06 : 0.67)) ||
                    geometry.faq - top < height * 0.055
            );
            const cut = height * 0.5;
            const link =
                geometry.faq - top < cut
                    ? faqLink
                    : labTop < cut
                      ? labLink
                      : second < cut
                        ? scienceLink
                        : first < cut
                          ? conceptLink
                          : null;
            if (link !== currentLink) {
                currentLink?.removeAttribute('aria-current');
                link?.setAttribute('aria-current', 'location');
                currentLink = link;
            }
        }
        if (reduced || document.hidden) return;
        const elapsed = Math.min(700, Math.max(8, now - lastTime));
        const delta = top - lastY;
        const rate =
            Math.abs(delta) > 0.48 * height
                ? 0
                : Math.max(-1, Math.min(1, (delta / elapsed) * 0.64));
        velocity += (rate - velocity) * (1 - Math.exp(-elapsed / (delta ? 48 : 186)));
        if (Math.abs(velocity) < 0.001) velocity = 0;
        lastY = top;
        lastTime = now;
        // Once the last chapter has scrolled away, native document scrolling
        // and the header are the only work left.
        if (labTop <= -height) return;
        if (second > -3 * height) budget(delta, elapsed);
        else scrolling = false;
        const activeGPU = renderer?.hardware && !constrained;
        const interval = activeGPU ? 40 : 66;
        const ambient = now - lastAmbient >= interval;
        const t = now * 0.001;
        const damp = (from, to) =>
            Math.abs(to - from) < 0.005 ? to : to - (to - from) * Math.exp(-elapsed / 72);
        aimX = damp(aimX, targetX);
        aimY = damp(aimY, targetY);
        if (aimX !== targetX || aimY !== targetY) schedule();
        const chapter = research.paint(-second, t, velocity, aimX, aimY, ambient);
        const scene =
            chapter > 1.04 && chapter < 2.85
                ? 'swirl'
                : chapter >= 0.8
                  ? null
                  : second < height * 0.95
                    ? 'liquid'
                    : first > height * 0.21
                      ? 'cup'
                      : null;
        const paintWater = scene !== lastScene || ambient || (activeGPU && delta);
        // Hand off to the first microscope shot at the same speed as the copy.
        if (second <= 0 && geometry.copy !== chapter) {
            geometry.copy = chapter;
            positionCopy(copy, 1 - smooth(0.06, 0.43, chapter), chapter * height * 0.68);
        }
        if (paintWater && second <= 0)
            waterFrame(scene, t, scene === 'swirl' ? (chapter - 1) / 2 : 1);
        if (ambient) lastAmbient = now;
        if (ambient && scene === 'cup' && !delta) {
            if (vapour === undefined) vapour = createVapour(mist);
            vapour?.(t);
        }
        const background =
            !!(scene && espresso) ||
            (scene === 'cup' && vapour !== null) ||
            chapter > 0 ||
            (activeGPU && second > 0);
        if ((background || velocity) && !idle) idle = setTimeout(ambientFrame, interval - 7);
        // At science the tablet has dispersed completely. Leave its last frame
        // cached until the reader crosses back into the coffee.
        if (second <= 0 && dispersed) {
            // The optics stage is opaque here. Stop rasterising the coffee
            // under the next four chapters, even on slow reverse scrolls.
            liquid.style.visibility = chapter >= 0.8 ? 'hidden' : '';
            return;
        }
        dispersed = second <= 0;
        // Each travel leg occupies the final viewport before its destination.
        // Expanding the disclosures therefore extends the stop at the specimen.
        // Read both legs from the same sample as the header, copy and
        // liquid. Only inertia and pointer tilt have a separate time base.
        const progress = clamp(1 - first / height);
        const dive = clamp(1 - second / height);
        const turn = smooth(0.03, 0.97, progress);
        const sink = smooth(0.03, 0.99, dive);
        const light = smooth(0.27, 0.78, progress);
        const amber = smooth(0.18, 0.68, dive);
        const dissolve = smooth(0.22, 0.91, dive);
        const arc = Math.sin(turn * Math.PI);
        const wave = Math.sin(sink * Math.PI);
        const handheld = phone.matches;

        // The lighting and liquid have a clock of their own. Once the
        // camera is settled they do not require a new DOM composition.
        if (
            geometry.first !== first ||
            geometry.aimX !== aimX ||
            geometry.aimY !== aimY ||
            geometry.velocity !== velocity
        ) {
            geometry.first = first;
            geometry.aimX = aimX;
            geometry.aimY = aimY;
            geometry.velocity = velocity;
            // Compositor crossfades keep the photos cached. Rebuilding a
            // viewport-sized radial mask on every tick forced a full repaint.
            const splash = light < 1;
            cup.style.visibility = splash ? '' : 'hidden';
            if (splash) {
                mist.style.opacity = 1 - smooth(0.02, 0.32, progress);
                cup.style.transform =
                    'scale(' +
                    (1 + 0.72 * turn) +
                    ') rotate(' +
                    (turn * 22 + velocity * 2 + aimX * 0.65) +
                    'deg) translateY(' +
                    -turn * 11 +
                    '%)';
                beans.forEach((bean, i) => {
                    const depth = [25, 32, 18, 61][i];
                    bean.style.transform =
                        'translate3d(' +
                        (aimX * -0.8 + velocity * 0.5) * depth +
                        'px,' +
                        (aimY * -0.78 + velocity * 0.52) * depth +
                        'px,0) ' +
                        'translateY(' +
                        -turn * depth +
                        'vh) rotate(' +
                        (turn * depth * 5 + velocity * 12) +
                        'deg)';
                });
            }
            story.classList.toggle('resting', progress === 0);
            paper.style.opacity = light;
            paper.style.visibility = amber === 1 ? 'hidden' : '';
            if (light && amber < 1)
                paper.style.transform = 'scale(' + (1 + (1 - turn) * 0.34 + sink * 0.28) + ')';
            liquid.style.opacity = amber;
            liquid.style.visibility = chapter >= 0.8 ? 'hidden' : '';
            if (amber) liquid.style.transform = 'scale(' + (1 + 0.2 * (1 - sink)) + ')';
            shadow.style.opacity = smooth(0.67, 0.98, progress) * (1 - smooth(0, 0.24, dive));
            const toLeft = (endX - x) * turn;
            const slide = ((handheld ? 0.5 : 0.7) * width - endX) * sink;
            // On a narrow screen the image precedes the copy. Let it travel offscreen
            // along with that space as an expanded answer moves up the page.
            const excess = handheld ? Math.max(0, second - first - height) : 0;
            const offset = Math.max(-excess, Math.min(0, first)) * (1 - sink);
            const lift = (endY - y) * turn - arc * height * 0.045 + offset;
            const fall = ((handheld ? 0.63 : 0.61) * height - endY) * sink + wave * height * 0.1;
            // Ease into the close-up without overshooting on the narrow portrait stage.
            const zoom = handheld ? 1 - (1 - turn) ** 2 : turn;
            const size = heroSize + (closeSize - heroSize) * zoom;
            const scale = (size / heroSize) * (1 + (handheld ? 0 : 0.135 * arc) - 0.29 * sink);
            tablet[0] = (x + toLeft + slide) / width;
            tablet[1] = (y + lift + fall) / height;
            flight.style.transform =
                'translate3d(' +
                (toLeft + slide) +
                'px,' +
                (lift + fall) +
                'px,0) scale(' +
                scale +
                ')';
            fallback.style.transform = 'rotate(' + (turn * 27 - 35 * sink) + 'deg)';
            fallback.style.opacity = 1 - dissolve;
            // Counter some natural scroll while a title is visible. On narrow screens
            // the block must clear the text before it starts to sink, in either direction.
            positionCopy(
                intro,
                1 - smooth(0.08, 0.4, progress),
                progress * height * (handheld ? 0.88 : 0.68)
            );
            const productFade = handheld
                ? smooth(0.75, 0.96, progress) * (1 - smooth(0.025, 0.23, dive))
                : smooth(0.7, 0.9, progress) * (1 - smooth(0.05, 0.39, dive));
            const arrival = Math.max(0, first) * (handheld ? 0.44 : 0.68);
            const departure = Math.max(0, height - second) * (handheld ? 1.24 : 0.68);
            positionCopy(formula, productFade, departure - arrival);
            if (second > 0) {
                geometry.copy = null;
                positionCopy(copy, smooth(0.64, 0.87, dive), (dive - 1) * height * 0.68);
            }
        }
        if (paintWater && second > 0) waterFrame(scene, t, scene === 'cup' ? progress : dive);
        // Hold the last lighting phase when stepping down the pixel budget.
        // Let any residual tilt settle instead of snapping to a neutral pose.
        if (activeGPU) {
            lightTime = t;
            lean = velocity;
        } else if (lean) {
            lean = damp(lean, 0);
            if (lean) schedule();
        }
        if (
            renderer &&
            renderer.paint(turn, sink, dissolve, aimX, aimY, lightTime, lean) &&
            !flight.classList.contains('lit')
        )
            flight.classList.add('lit');
    }
    function schedule() {
        if (!frame) frame = requestAnimationFrame(render);
    }
    function mode() {
        motion.hidden = false;
        motion.setAttribute('aria-pressed', String(reduced));
        motion.title = reduced ? 'Enable motion' : 'Reduce motion';
        lastTime = 0;
        lastAmbient = -100;
        scrolling = false;
        lastY = scrollY;
        velocity = 0;
        story.classList.toggle('moving', !reduced);
        research.mode(!reduced);
        dispersed = false;
        lastScene = null;
        if (reduced) {
            // Restore square photographs when returning to the static articles.
            for (const image of story.querySelectorAll('img.feathered')) loadPhoto(image);
            for (const node of [
                intro,
                formula,
                copy,
                cup,
                mist,
                flight,
                liquid,
                paper,
                shadow,
                fallback,
                ...beans,
            ]) {
                node.removeAttribute('style');
            }
            flight.classList.remove('lit');
            water.remove();
            clearTimeout(idle);
            idle = 0;
        } else {
            // Give the priority campaign photo a head start. The lighter
            // renderer no longer needs to wait for window.load.
            requestAnimationFrame(enhance);
            if (renderer?.hardware) loadWater();
        }
        measure();
    }
    // A browser may tab to a control in the next chapter while its text is
    // still fading in. Bring its chapter fully into view in the same frame.
    story.addEventListener('focusin', event => {
        if (reduced || !event.target.matches(':focus-visible')) return;
        const chapter = event.target.closest('.chapter');
        if (!chapter) return;
        const box = chapter.getBoundingClientRect();
        if (box.top > 1 || box.bottom < geometry.height - 1) {
            const align = box.top > 1 ? 'start' : 'end';
            chapter.scrollIntoView({ behavior: 'instant', block: align });
        }
    });
    function showComparison() {
        if (location.hash === '#comparison' && !reduced) {
            product.scrollIntoView({ behavior: 'instant' });
        }
    }
    window.addEventListener('hashchange', showComparison);
    window.addEventListener('pageshow', showComparison);
    // Expanding a short answer can reposition the specimen without changing
    // the overall chapter height, especially on tall phones.
    let remeasure = false;
    function invalidate() {
        remeasure = true;
        schedule();
    }
    const sizes = new ResizeObserver(invalidate);
    sizes.observe(document.body);
    sizes.observe(story);
    sizes.observe(formula);
    sizes.observe(stage);
    window.addEventListener('resize', () => {
        if (innerWidth !== geometry.viewport || devicePixelRatio !== geometry.ratio) invalidate();
        else {
            // Browser chrome can slide while the 100svh stage stays fixed.
            geometry.range = Math.max(1, geometry.total - innerHeight);
            geometry.lastTop = undefined;
            schedule();
        }
    });
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('pageshow', invalidate);
    document.addEventListener('visibilitychange', schedule);
    let previousArticle = 3;
    function changeMotion(still) {
        if (still === reduced) return;
        // The static version shows the questions side by side. Preserve the
        // current subject when switching between the two reading layouts.
        const stops = [
            ...story.querySelectorAll('.chapter, .questions article, .lab-entry'),
            document.querySelector('#faq'),
        ];
        let index = stops.findLastIndex(el => el.getBoundingClientRect().top <= innerHeight * 0.5);
        if (index >= 3 && index < 6) {
            if (still) previousArticle = index;
            else {
                // On tall phones the next still article may already be above
                // mid-screen. Keep the one we pinned until the reader moves.
                const sameRow = stops[3].offsetTop === stops[5].offsetTop;
                const pinned = Math.abs(stops[previousArticle].getBoundingClientRect().top) < 1;
                if (sameRow || pinned) index = previousArticle;
            }
        }
        const subject = stops[index] || stops[0];
        const top = subject.getBoundingClientRect().top;
        reduced = still;
        mode();
        if (index >= 3) {
            const offset = subject.getBoundingClientRect().top;
            window.scrollBy({ top: offset - (index >= 6 ? top : 0), behavior: 'instant' });
        }
    }
    media.addEventListener('change', () => changeMotion(media.matches));
    motion.addEventListener('click', () => changeMotion(!reduced));
    // A visitor can opt out here even when their OS permits motion.
    function respectMotion(event) {
        if (reduced) event.viewTransition?.skipTransition();
    }
    window.addEventListener('pageswap', respectMotion);
    window.addEventListener('pagereveal', respectMotion);
    mode();
    // Warm only the static lab interface after an intentional hover or
    // keyboard focus. The simulation starts exclusively on the lab page.
    let warmed = false;
    function warmLab() {
        if (warmed || navigator.connection?.saveData) return;
        warmed = true;
        for (const href of [
            '/css/research-lab.css',
            '/css/pilot.css',
            '/css/pilot-book.css',
            '/js/research-lab.js',
            '/js/generated/pilot.js',
        ]) {
            const link = document.createElement('link');
            link.rel = 'prefetch';
            link.href = href;
            document.head.append(link);
        }
    }
    for (const link of document.querySelectorAll('a[href="/research-lab"]')) {
        link.addEventListener('focus', warmLab, { once: true });
        link.addEventListener('pointerenter', warmLab, { once: true });
    }
})();

// A soft stamp can be reused for every strand of steam. Generate it once
// instead of rasterising hundreds of rotated gradients on every frame.
function createVapour(canvas) {
    const ctx = canvas.getContext('2d');
    if (!ctx || navigator.connection?.saveData) return null;
    const stamp = document.createElement('canvas');
    stamp.width = stamp.height = 64;
    const brush = stamp.getContext('2d');
    if (!brush) return null;
    const mist = brush.createRadialGradient(32, 32, 0, 32, 32, 32);
    mist.addColorStop(0, '#f6c18d');
    mist.addColorStop(1, '#efae7700');
    brush.fillStyle = mist;
    brush.fillRect(0, 0, 64, 64);
    // Leave the empty left quarter out of the transparent surface.
    ctx.translate(-180, 0);
    return t => {
        ctx.clearRect(180, 0, 540, 480);
        for (let i = 0; i < 4; i++) {
            for (let j = 0; j < 16; j++) {
                const f = (j / 16 + t * 0.12 + i * 0.09) % 1;
                const y = 445 - f * 415;
                const x =
                    335 +
                    89 * i +
                    Math.sin(5 * f + 1.3 * t + i * 2.1) * 30 +
                    26 * Math.sin(f * 10 - t * 0.84 + i);
                const r = 17 + 64 * f;
                ctx.globalAlpha = Math.sin(Math.PI * f) * 0.067;
                ctx.drawImage(stamp, x - r, y - r - 34, r * 2, r * 2 + 68);
            }
        }
        for (let i = 1; i <= 46; i++) {
            const f = (i * 0.618 + t * (0.13 + (i % 5) * 0.046)) % 1;
            const x = 495 + Math.sin(7 * i) * (144 + 76 * f);
            const y = 443 - (236 + 147 * Math.cos(i)) * 4 * f * (1 - f);
            const size = 0.72 + (i % 7) ** 2 * 0.055;
            ctx.globalAlpha = Math.sin(f * Math.PI) * 0.85;
            ctx.fillStyle = '#b45817';
            ctx.beginPath();
            ctx.arc(x, y, size, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ffeebd';
            ctx.beginPath();
            ctx.arc(x - 0.28 * size, y - 0.45 * size, 0.48 * size, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    };
}
