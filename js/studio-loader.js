// One continuous camera move. The document owns the scroll position and focus.
(() => {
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
    const down = select('.down');
    const meter = document.querySelector('.scroll-meter');
    const [firstCaption, secondCaption] = select('.caption').children;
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
    const labImage = lab.querySelector('img');
    // Native lazy loading may fetch the entire page on a fast connection.
    // Reserve image space in CSS, then request each file ahead of the reader.
    const photos = new IntersectionObserver(
        entries => {
            for (const { target, isIntersecting } of entries) {
                if (!isIntersecting) continue;
                photos.unobserve(target);
                if (target.dataset.srcset) target.srcset = target.dataset.srcset;
                target.src = target.dataset.src;
            }
        },
        { rootMargin: '950px 0px' }
    );
    document.querySelectorAll('img[data-src]').forEach(photo => photos.observe(photo));
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const phone = matchMedia('(max-width:820px)');
    const clamp = v => Math.max(0, Math.min(1, v));
    function smooth(start, end, t) {
        const s = clamp((t - start) / (end - start));
        return s * s * (3 - 2 * s);
    }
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
            ? Math.min(width * 0.89, specimen.height * 1.41)
            : Math.min(width * 0.6, height * 1.09);
        geometry = {
            width,
            height,
            heroSize,
            closeSize,
            x: flight.offsetLeft,
            y: flight.offsetTop,
            endX: phone.matches ? width * 0.5 : width * 0.275,
            endY: phone.matches ? specimen.top - start.top + specimen.height * 0.5 : height * 0.476,
        };
        renderer?.resize(closeSize);
        schedule();
    }
    function showIllustration() {
        flight.classList.remove('lit');
        renderer = null;
    }
    function enhance() {
        if (
            requested ||
            media.matches ||
            navigator.connection?.saveData ||
            !window.WebGL2RenderingContext
        )
            return;
        requested = true;
        import('/js/generated/studio.js')
            .then(module => module.createStudio(flight, showIllustration))
            .then(view => {
                renderer = view;
                measure();
            })
            .catch(showIllustration);
    }
    function render() {
        frame = 0;
        const first = product.getBoundingClientRect().top;
        const second = science.getBoundingClientRect().top;
        const labTop = lab.getBoundingClientRect().top;
        const { height, width, heroSize, closeSize, x, y, endX, endY } = geometry;
        // Load later photographs as the reader approaches their chapters.
        if (first < height - 1 || first < innerHeight - 1) story.classList.add('arriving');
        if (second < height * 1.26) story.classList.add('diving');
        meter.style.transform =
            'scaleX(' +
            clamp(scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight)) +
            ')';
        if (media.matches) return;
        if (labTop < innerHeight && labTop > -lab.offsetHeight) {
            const position = (innerHeight - labTop) / (innerHeight + lab.offsetHeight);
            labImage.style.transform = 'translateY(' + (position - 0.5) * 14 + '%)';
        }
        if (second < -height || document.hidden) return;
        // Each travel leg occupies the final viewport before its destination.
        // Expanding the disclosures therefore extends the stop at the specimen.
        const progress = clamp(1 - first / height);
        const dive = clamp(1 - second / height);
        const turn = smooth(0.03, 0.97, progress);
        const sink = smooth(0.03, 0.99, dive);
        const light = smooth(0.29, 0.74, progress);
        const amber = smooth(0.18, 0.68, dive);
        const dissolve = smooth(0.33, 0.9, dive);
        const arc = Math.sin(turn * Math.PI);
        const wave = Math.sin(sink * Math.PI);
        const handheld = phone.matches;

        if (progress > 0) enhance();
        cup.style.transform = 'scale(' + (1 + 0.4 * turn) + ') translateY(' + -turn * 11 + '%)';
        beans.forEach((bean, i) => {
            const depth = [25, 32, 18, 61][i];
            bean.style.transform =
                'translateY(' + -turn * depth + 'vh) rotate(' + turn * depth * 5 + 'deg)';
        });
        reveal(paper, light, '37% 43%');
        firstCaption.style.opacity =
            smooth(0.26, 0.42, progress) * (1 - smooth(0.6, 0.74, progress));
        secondCaption.style.opacity = smooth(0.26, 0.41, dive) * (1 - smooth(0.59, 0.72, dive));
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
        const size = heroSize + (closeSize - heroSize) * turn;
        const scale = (size / heroSize) * (1 + 0.13 * arc - 0.29 * sink);
        flight.style.transform =
            'translate3d(' +
            (toLeft + slide) +
            'px,' +
            (lift + fall) +
            'px,0) scale(' +
            scale +
            ')';
        fallback.style.transform = 'rotate(' + (turn * 360 - 35 * sink) + 'deg)';
        fallback.style.opacity = 1 - dissolve;
        // Keep text fully legible on each photograph. Never hide a focused link.
        const heroFade = 1 - smooth(0.06, 0.4, progress);
        const productFade = smooth(0.59, 0.84, progress) * (1 - smooth(0.05, 0.39, dive));
        const scienceFade = smooth(0.55, 0.82, dive);
        intro.style.opacity = heroFade;
        down.style.opacity = 1 - smooth(0, 0.15, progress);
        formula.style.opacity = productFade;
        copy.style.opacity = scienceFade;
        for (const [el, opacity] of [
            [intro, heroFade],
            [formula, productFade],
            [copy, scienceFade],
        ]) {
            el.style.pointerEvents = opacity < 0.08 ? 'none' : '';
        }
        if (renderer && renderer.paint(turn, sink, dissolve)) flight.classList.add('lit');
    }
    function schedule() {
        if (!frame) frame = requestAnimationFrame(render);
    }
    function mode() {
        story.classList.toggle('moving', !media.matches);
        if (media.matches) {
            for (const node of [
                intro,
                formula,
                copy,
                down,
                cup,
                flight,
                liquid,
                paper,
                shadow,
                fallback,
                labImage,
                ...beans,
            ]) {
                node.removeAttribute('style');
            }
            flight.classList.remove('lit');
        }
        measure();
    }
    // A browser may tab to a control in the next chapter while its text is
    // still fading in. Bring its chapter fully into view in the same frame.
    story.addEventListener('focusin', event => {
        if (media.matches || !event.target.matches(':focus-visible')) return;
        const chapter = event.target.closest('.chapter');
        if (!chapter) return;
        const box = chapter.getBoundingClientRect();
        if (box.top > 1 || box.bottom < geometry.height - 1) {
            const align = box.top > 1 ? 'start' : 'end';
            chapter.scrollIntoView({ behavior: 'instant', block: align });
        }
    });
    function showComparison() {
        if (location.hash === '#comparison' && !media.matches) {
            product.scrollIntoView({ behavior: 'instant' });
        }
    }
    window.addEventListener('hashchange', showComparison);
    window.addEventListener('pageshow', showComparison);
    // Expanding a short answer can reposition the specimen without changing
    // the overall chapter height, especially on tall phones.
    const sizes = new ResizeObserver(measure);
    sizes.observe(story);
    sizes.observe(formula);
    sizes.observe(stage);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('pageshow', measure);
    document.addEventListener('visibilitychange', schedule);
    media.addEventListener('change', mode);
    mode();
    // A sharp poster appears immediately. The shader is ready before most first scrolls.
    window.addEventListener('load', () => setTimeout(enhance, 650), { once: true });
})();

// Backlit vapour and airborne droplets rise from the rim in separate depth planes.
// Only the small transparent overlay animates while the WebGL model is stationary.
(() => {
    const canvas = document.getElementById('aroma');
    const ctx = canvas.getContext('2d');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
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
                    121 +
                    151 * i +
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
            const x = 366 + Math.sin(7 * i) * (162 + 134 * f);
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
        if (visible && !document.hidden && !reduced.matches) frame = requestAnimationFrame(draw);
    }
    new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        sync();
    }).observe(document.querySelector('#hero'));
    document.addEventListener('visibilitychange', sync);
    reduced.addEventListener('change', sync);
})();
