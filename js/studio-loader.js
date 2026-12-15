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
    function reveal(layer, amount, origin) {
        // A travelling, feathered boundary preserves contrast between exposures.
        const radius = 145 * amount - 40;
        layer.style.opacity = amount > 0 ? 1 : 0;
        layer.style.maskImage =
            amount > 0 && amount < 1
                ? 'radial-gradient(ellipse farthest-corner at ' +
                  origin +
                  ', black ' +
                  radius +
                  '%, transparent ' +
                  (radius + 40) +
                  '%)'
                : 'none';
    }
    const beans = Array.from(cup.querySelectorAll('.bean'));
    const lab = document.querySelector('.lab-entry');
    const room = document.createElement('div');
    room.className = 'room';
    const research = window.createResearch(story, room);
    const water = document.createElement('canvas');
    water.className = 'surface';
    const campaign = select('#campaign');
    let espresso;
    water.addEventListener(
        'webglcontextlost',
        () => {
            espresso = null;
        },
        { once: true }
    );
    const pending = new Map();
    // Native lazy loading may fetch the entire page on a fast connection.
    // Reserve image space in CSS, then request each file ahead of the reader.
    const photos = new IntersectionObserver(
        entries => {
            for (const { target, isIntersecting } of entries) {
                if (!isIntersecting) continue;
                photos.unobserve(target);
                const image = pending.get(target);
                pending.delete(target);
                if (image.dataset.srcset) image.srcset = image.dataset.srcset;
                if (image.dataset.fallback) {
                    image.addEventListener('error', () => (image.src = image.dataset.fallback), {
                        once: true,
                    });
                }
                image.src = image.dataset.src;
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
    let preview;
    async function preparePreview() {
        if (
            reduced ||
            !renderer ||
            !renderer.hardware ||
            navigator.connection?.saveData ||
            (navigator.deviceMemory && navigator.deviceMemory < 4)
        )
            return;
        const canvas = document.createElement('canvas');
        canvas.setAttribute('aria-hidden', 'true');
        function fallbackToPhoto() {
            room.classList.remove('ready');
            preview = null;
            canvas.remove();
        }
        try {
            const { mountLab } = await import('/js/generated/lab.js');
            room.append(canvas);
            preview = await mountLab(canvas, null, fallbackToPhoto);
            if (!preview) return fallbackToPhoto();
            schedule();
        } catch {
            fallbackToPhoto();
        }
    }
    const approachLab = new IntersectionObserver(
        ([entry]) => {
            if (!entry.isIntersecting) return;
            approachLab.disconnect();
            preparePreview();
        },
        { rootMargin: '105% 0px' }
    );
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
        geometry = {
            product: start.top + y,
            science: science.getBoundingClientRect().top + y,
            lab: lab.getBoundingClientRect().top + y,
            faq: faq.getBoundingClientRect().top + y,
            range: Math.max(1, document.documentElement.scrollHeight - innerHeight),
            width,
            height,
            heroSize,
            closeSize,
            x: flight.offsetLeft,
            y: flight.offsetTop,
            endX: phone.matches ? width * 0.5 : width * 0.26,
            endY: phone.matches ? specimen.top - start.top + specimen.height * 0.5 : height * 0.476,
        };
        renderer?.resize(closeSize);
        research.measure(width, height);
        schedule();
    }
    function showIllustration() {
        flight.classList.remove('lit');
        renderer = null;
    }
    let waterRequested = false;
    function loadWater() {
        if (
            waterRequested ||
            reduced ||
            navigator.connection?.saveData ||
            !window.WebGL2RenderingContext
        )
            return;
        waterRequested = true;
        import('/js/espresso.js')
            .then(() => {
                espresso = window.createEspresso(water);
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
        // are consumed by models.js, including on hosts that disable caching.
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
                approachLab.observe(lab);
                measure();
            })
            .catch(showIllustration);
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
    let travel = 0,
        lastPaint = 0;
    let velocity = 0,
        lastY = scrollY,
        lastTime = 0,
        lastAmbient = -100,
        lastScene;
    let dispersed = false;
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
    function render(now) {
        frame = 0;
        const top = scrollY;
        const first = geometry.product - top;
        const second = geometry.science - top;
        const labTop = geometry.lab - top;
        const { height, width, heroSize, closeSize, x, y, endX, endY } = geometry;
        if (geometry.lastTop !== top) {
            geometry.lastTop = top;
            if (first < Math.max(height, innerHeight) - 1) story.classList.add('arriving');
            if (second < height * 1.26) story.classList.add('diving');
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
        const visible = labTop > -height;
        const activeGPU = renderer?.hardware;
        const interval = activeGPU ? 40 : 66;
        const ambient = now - lastAmbient >= interval;
        const t = now * 0.001;
        const damp = (from, to) =>
            Math.abs(to - from) < 0.005 ? to : to - (to - from) * Math.exp(-elapsed / 72);
        aimX = damp(aimX, targetX);
        aimY = damp(aimY, targetY);
        if (aimX !== targetX || aimY !== targetY) schedule();
        if (!visible) return;
        const chapter = research.paint(-second, t, velocity, aimX, aimY, preview, ambient);
        const scene =
            chapter > 1.24 && chapter < 2.76
                ? 'swirl'
                : chapter > 0.78
                  ? null
                  : second < height * 0.87
                    ? 'liquid'
                    : first > height * 0.25
                      ? 'cup'
                      : null;
        const paintWater = scene !== lastScene || ambient || (activeGPU && delta);
        // Hand off to the first microscope shot at the same speed as the copy.
        if (second <= 0) {
            positionCopy(copy, 1 - smooth(0.06, 0.43, chapter), chapter * height * 0.68);
        }
        if (paintWater && second <= 0)
            waterFrame(scene, t, scene === 'swirl' ? (chapter - 1) / 2 : 1);
        if (ambient) lastAmbient = now;
        const background = !!(scene && espresso) || chapter > 0 || (activeGPU && second > 0);
        if ((background || velocity) && !idle) idle = setTimeout(ambientFrame, interval - 7);
        // At science the tablet has dispersed completely. Leave its last frame
        // cached until the reader crosses back into the coffee.
        if (second <= 0 && dispersed && travel === 2) return;
        dispersed = second <= 0;
        // Each travel leg occupies the final viewport before its destination.
        // Expanding the disclosures therefore extends the stop at the specimen.
        // Dampen wheel notches without intercepting scroll or delaying anchor jumps.
        const target = clamp(1 - first / height) + clamp(1 - second / height);
        const dt = Math.min(90, now - lastPaint);
        lastPaint = now;
        const gap = target - travel;
        travel =
            Math.abs(gap) >= 0.39 || Math.abs(gap) < 0.002 || target === 0 || target === 2
                ? target
                : target - gap * Math.exp(-dt / 46);
        if (travel !== target) schedule();
        const progress = Math.min(travel, 1);
        const dive = Math.max(0, travel - 1);
        const turn = smooth(0.03, 0.97, progress);
        const sink = smooth(0.03, 0.99, dive);
        const light = smooth(0.27, 0.78, progress);
        const amber = smooth(0.18, 0.68, dive);
        const dissolve = smooth(0.22, 0.91, dive);
        const arc = Math.sin(turn * Math.PI);
        const wave = Math.sin(sink * Math.PI);
        const handheld = phone.matches;

        if (progress > 0 && !requested) {
            enhance();
            loadWater();
        }
        // The lighting and liquid have a clock of their own. Once the
        // camera is settled they do not require a new DOM composition.
        if (
            geometry.travel !== travel ||
            geometry.first !== first ||
            geometry.aimX !== aimX ||
            geometry.aimY !== aimY ||
            geometry.velocity !== velocity
        ) {
            geometry.travel = travel;
            geometry.first = first;
            geometry.aimX = aimX;
            geometry.aimY = aimY;
            geometry.velocity = velocity;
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
                    'translate(' +
                    (aimX * -0.8 + velocity * 0.5) * depth +
                    'px,' +
                    (aimY * -0.78 + velocity * 0.52) * depth +
                    'px) ' +
                    'translateY(' +
                    -turn * depth +
                    'vh) rotate(' +
                    (turn * depth * 5 + velocity * 12) +
                    'deg)';
            });
            reveal(paper, light, '37% 43%');
            story.classList.toggle('resting', progress === 0);
            paper.style.transform = 'scale(' + (1 + (1 - turn) * 0.34 + sink * 0.28) + ')';
            reveal(liquid, amber, '73% 66%');
            liquid.style.transform = 'scale(' + (1 + 0.2 * (1 - sink)) + ')';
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
            if (second > 0)
                positionCopy(copy, smooth(0.64, 0.87, dive), (dive - 1) * height * 0.68);
        }
        if (paintWater && second > 0) waterFrame(scene, t, scene === 'cup' ? progress : dive);
        if (
            renderer &&
            renderer.paint(
                turn,
                sink,
                dissolve,
                aimX,
                aimY,
                activeGPU ? lastAmbient * 0.001 : 0,
                activeGPU ? velocity : 0
            )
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
        lastPaint = 0;
        story.classList.toggle('moving', !reduced);
        research.mode(!reduced);
        dispersed = false;
        lastScene = null;
        if (reduced) {
            for (const node of [
                intro,
                formula,
                copy,
                cup,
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
            room.classList.remove('ready');
            water.remove();
            clearTimeout(idle);
            idle = 0;
        } else if (document.readyState === 'complete') {
            loadWater();
            enhance();
            if (renderer && !preview) approachLab.observe(lab);
        }
        measure();
        story.dispatchEvent(new Event('motionchange'));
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
    const sizes = new ResizeObserver(measure);
    sizes.observe(document.body);
    sizes.observe(story);
    sizes.observe(formula);
    sizes.observe(stage);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('pageshow', measure);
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
            else if (stops[3].offsetTop === stops[5].offsetTop) index = previousArticle;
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
    // Keep the initial paint independent from the Three.js dependency graph.
    window.addEventListener(
        'load',
        () => {
            requestAnimationFrame(() => {
                loadWater();
                enhance();
            });
        },
        { once: true }
    );
})();

// Backlit mist and fine airborne droplets sweep around the splash.
// Only the small transparent overlay animates while the WebGL model is stationary.
(() => {
    const canvas = document.getElementById('aroma');
    const ctx = canvas.getContext('2d');
    const journey = document.getElementById('journey');
    if (!ctx || navigator.connection?.saveData) return;
    const vapour = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    vapour.addColorStop(0, 'rgba(246,193,141,.032)');
    vapour.addColorStop(1, 'rgba(239,174,119,0)');
    let frame,
        visible = false,
        last = 0;
    function draw(now) {
        frame = requestAnimationFrame(draw);
        if (now - last < 48) return;
        last = now;
        const t = now * 0.001;
        ctx.clearRect(0, 0, 720, 480);
        for (let i = 0; i < 4; i++) {
            for (let j = 0; j < 44; j++) {
                const f = (j / 44 + t * 0.12 + i * 0.09) % 1;
                const y = 445 - f * 415;
                const x =
                    335 +
                    89 * i +
                    Math.sin(5 * f + 1.3 * t + i * 2.1) * 30 +
                    26 * Math.sin(f * 10 - t * 0.84 + i);
                ctx.save();
                ctx.translate(x, y);
                ctx.rotate(0.57 * Math.cos(f * 10 - t * 0.84 + i));
                ctx.scale(17 + 64 * f, 51 + 49 * f);
                ctx.globalAlpha = Math.sin(Math.PI * f) * 0.76;
                ctx.fillStyle = vapour;
                ctx.fillRect(-1, -1, 2, 2);
                ctx.restore();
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
    }
    function sync() {
        cancelAnimationFrame(frame);
        if (visible && !document.hidden && journey.classList.contains('moving'))
            frame = requestAnimationFrame(draw);
    }
    new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        sync();
    }).observe(document.querySelector('#hero'));
    document.addEventListener('visibilitychange', sync);
    journey.addEventListener('motionchange', sync);
})();
