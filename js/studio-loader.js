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
        paper.style.opacity = light;
        paper.style.transform = 'scale(' + (1 + (1 - turn) * 0.34 + sink * 0.28) + ')';
        liquid.style.opacity = amber;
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
        const productFade = smooth(0.57, 0.92, progress) * (1 - smooth(0.05, 0.39, dive));
        const scienceFade = smooth(0.52, 0.88, dive);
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
