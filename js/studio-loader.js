// One continuous camera move. The document owns the scroll position and focus.
(() => {
    const header = document.querySelector('.masthead');
    const mark = header.querySelector('.wordmark svg');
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
    const nativeCopy =
        CSS.supports('view-timeline-inset: 0 calc(100% - 100svh)') &&
        CSS.supports('animation-range: entry 0% exit 100%');
    story.classList.toggle('native-copy', nativeCopy);
    // WebKit accepts the chapter's CSS inset but can reject the same calc()
    // in new ViewTimeline(). Share the timeline the browser already resolved
    // for the text, including any changes to the visible Safari toolbar.
    function chapterTimeline(subject, text, height) {
        const chapter = text.getAnimations().find(a => a.timeline?.subject === subject);
        return (
            chapter?.timeline ??
            new ViewTimeline({
                subject,
                inset: '0px calc(100% - ' + height + 'px)',
            })
        );
    }
    // Keep the gesture model stable through rotation or an attached mouse.
    const touch = matchMedia('(pointer: coarse)').matches;
    const portrait = matchMedia('(max-aspect-ratio: 23/25)');
    story.classList.toggle('handheld', touch);
    const research = window.createResearch(story, nativeCopy, chapterTimeline, portrait, touch);
    let vapour;
    const water = document.createElement('canvas');
    water.className = 'surface';
    const campaign = select('#campaign');
    const mist = select('#aroma');
    let espresso;
    let slowGPU = false,
        misses = 0;
    let pressure = 0,
        congested = false,
        lastInput = -Infinity;
    // iOS reports negative scroll offsets during top-edge rubber banding.
    const position = () => Math.max(0, scrollY);
    water.addEventListener(
        'webglcontextlost',
        () => {
            espresso = null;
            water.remove();
        },
        { once: true }
    );
    // Use exactly the same responsive still as the first frame in the lab.
    // Defer this request with the other chapters even on orientation changes.
    const poster = lab.querySelector('img');
    function roomSource() {
        return portrait.matches ? poster.dataset.portrait : poster.dataset.src;
    }
    portrait.addEventListener('change', () => {
        if (poster.hasAttribute('src') && poster.getAttribute('src') !== poster.dataset.fallback)
            poster.src = roomSource();
    });
    const pending = new Map();
    function originalPhoto(image) {
        image.classList.remove('feathered');
        if (image.dataset.srcset) image.srcset = image.dataset.srcset;
        image.src = image === poster ? roomSource() : image.dataset.src;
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
        { rootMargin: Math.max(950, Math.ceil(innerHeight * 1.38)) + 'px 0px' }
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
    const landscape = matchMedia(
        '(min-width:560px) and (min-aspect-ratio:3/2) and (max-height:520px)'
    );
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
        const stacked = phone.matches && !landscape.matches;
        const closeSize = stacked
            ? Math.min(width, specimen.height * 1.41)
            : landscape.matches
              ? Math.min(specimen.width, height * 0.92)
              : Math.min(width * 0.6, height * 1.09);
        // These landmarks only change with layout. Reading their viewport
        // positions on every animation tick would force repeated style flushes.
        const y = scrollY;
        const total = document.documentElement.scrollHeight;
        const previous = geometry;
        geometry = {
            total,
            viewport: innerWidth,
            ratio: devicePixelRatio,
            product: start.top + y,
            productHeight: start.height,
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
            stacked,
            endX: stacked
                ? width * 0.5
                : landscape.matches
                  ? specimen.left + specimen.width / 2
                  : width * 0.26,
            endY: stacked
                ? specimen.top - start.top + specimen.height * 0.5
                : height * (landscape.matches ? 0.53 : 0.476),
        };
        dispersed = false;
        renderer?.resize(closeSize);
        research.measure(width, height, landscape.matches);
        syncCamera(previous);
        schedule();
    }
    // The opening shot follows one timeline, including during shader loads,
    // context loss and recovery. Both paths sample the same physical pose.
    function pose(first, turn, sink, centre) {
        const { height, width, heroSize, closeSize, x, y, endX, endY } = geometry;
        const stacked = geometry.stacked;
        const arc = Math.sin(turn * Math.PI);
        const wave = Math.sin(sink * Math.PI);
        const toLeft = (endX - x) * turn;
        const slide = ((stacked ? 0.5 : 0.7) * width - endX) * sink;
        // On a narrow screen the image precedes the copy. Let it travel offscreen
        // along with that space as an expanded answer moves up the page.
        const excess = stacked ? Math.max(0, geometry.productHeight - height) : 0;
        const offset = Math.max(touch ? -height * 0.68 : -excess, Math.min(0, first)) * (1 - sink);
        const lift = (endY - y) * turn - arc * height * 0.045 + offset;
        const level = touch && stacked ? 0.38 : stacked ? 0.63 : 0.61;
        const fall = (level * height - endY) * sink + wave * height * 0.1;
        // Ease into the close-up without overshooting on the narrow portrait stage.
        const zoom = stacked ? 1 - (1 - turn) ** 2 : turn;
        const size = heroSize + (closeSize - heroSize) * zoom;
        const scale = (size / heroSize) * (1 + (stacked ? 0 : 0.135 * arc) - 0.29 * sink);
        if (centre) {
            centre[0] = (x + toLeft + slide) / width;
            centre[1] = (y + lift + fall) / height;
        }
        return (
            'translate3d(' + (toLeft + slide) + 'px,' + (lift + fall) + 'px,0) scale(' + scale + ')'
        );
    }
    function cupPose(turn) {
        // Keep the full-screen texture axis aligned. Rotation belongs to
        // the smaller foreground objects and the current in the live mesh.
        return 'scale(' + (1 + 0.68 * turn) + ') translate(' + -turn * 3 + '%,' + -turn * 10 + '%)';
    }
    // On phones the block and its label leave together. The paper occludes
    // the turn, then reveals the block meeting the coffee above the next title.
    function immersion(dive) {
        return touch ? smooth(0.35, 0.94, dive) : smooth(0.03, 0.99, dive);
    }
    function dispersion(dive) {
        return touch ? smooth(0.69, 1, dive) : smooth(0.22, 0.91, dive);
    }
    function coffeePose(sink) {
        return 'scale(' + (1 + 0.2 * (1 - sink)) + ')';
    }
    const depths = [25, 32, 18, 61];
    function beanPose(i, turn, height, x = 0, y = 0) {
        const depth = depths[i];
        const dx = x * -0.8 * depth;
        const dy = (y * -0.78 - (turn * height) / 100) * depth;
        return `translate3d(${dx}px,${dy}px,0) rotate(${turn * depth * 5}deg)`;
    }
    // Keep the block moving from the first touch to the end of the turn.
    function turnAt(progress) {
        const eased = smooth(0.03, 0.97, progress);
        return touch ? 0.65 * progress + 0.35 * eased : eased;
    }
    const touchFade = [0.46, 0.61];
    const touchWideFade = [0.8, 0.95];
    const phoneFade = [0.71, 0.86, 0.125, 0.26];
    const wideFade = [0.7, 0.9, 0.05, 0.39];
    function productFade() {
        if (touch) return geometry.stacked ? touchFade : touchWideFade;
        return geometry.stacked ? phoneFade : wideFade;
    }
    function productOpacity(progress, dive) {
        const [start, inView, leave, end] = productFade();
        return smooth(start, inView, progress) * (touch ? 1 : 1 - smooth(leave, end, dive));
    }
    const tracks = [];
    function stopCamera() {
        for (const animation of tracks) animation.cancel();
        tracks.length = 0;
    }
    function syncCamera(previous) {
        if (reduced || !nativeCopy || !window.ViewTimeline) {
            stopCamera();
            return;
        }
        // Header/FAQ resizes do not change the camera path. In particular,
        // keep the animation attached when the address bar retracts.
        const { height, productHeight: length } = geometry;
        if (
            tracks.length &&
            previous.productHeight === length &&
            ['height', 'width', 'heroSize', 'closeSize', 'x', 'y', 'endX', 'endY', 'stacked'].every(
                key => previous[key] === geometry[key]
            )
        )
            return;
        // A new timeline can have a pending first sample for one frame.
        // Keep the existing view timeline alive while an answer expands.
        if (!touch || previous?.height !== height) stopCamera();
        const span = height + length;
        const block = [],
            splash = [],
            powder = [],
            coffee = [],
            still = [];
        // A cubic with linear x is the same smoothstep as the script
        // fallback. Mark the hold exactly, even on a short screen.
        const fade = (t, opacity, leg = 0) => ({
            offset: (t * height + leg) / span,
            opacity,
            easing: 'cubic-bezier(0.333333,0,0.666667,1)',
        });
        const [enter, held, leave, end] = productFade();
        const description = [fade(enter, 0), fade(held, 1)];
        if (!touch) description.push(fade(leave, 1, length), fade(end, 0, length));
        const title = [fade(0.08, 1), fade(0.4, 0)];
        const steam = [fade(0.02, 1), fade(0.32, 0)];
        const shade = [fade(0.67, 0), fade(0.98, 1), fade(0, 1, length), fade(0.24, 0, length)];
        // Explicit endpoints prevent interpolation back to the element's
        // underlying opacity before entry or after leaving the shot.
        for (const frames of [description, title, shade, steam]) {
            frames.unshift({ offset: 0, opacity: frames[0].opacity });
            frames.push({ offset: 1, opacity: frames[frames.length - 1].opacity });
        }
        function sample(distance) {
            const offset = distance / span;
            const first = height - distance;
            const progress = clamp(distance / height);
            const dive = clamp((distance - length) / height);
            const turn = turnAt(progress);
            const sink = immersion(dive);
            block.push({ offset, transform: pose(first, turn, sink) });
            splash.push({ offset, transform: cupPose(turn) });
            still.push({
                offset,
                transform: 'rotate(' + (turn * 27 - 35 * sink) + 'deg)',
                opacity: 1 - dispersion(dive),
            });
            powder.push({
                offset,
                opacity: smooth(0.27, 0.78, progress),
                transform: 'scale(' + (1 + (1 - turn) * 0.34 + sink * 0.28) + ')',
            });
            coffee.push({
                offset,
                opacity: smooth(0.18, 0.68, dive),
                transform: coffeePose(sink),
            });
        }
        // Include both sides of an expanded answer. Its middle section
        // tracks the document linearly while the camera holds its angle.
        // Sample at roughly 20 CSS pixel intervals. Interpolation between
        // poses is native and independent of the display refresh rate.
        const steps = Math.ceil(height / 20);
        for (let i = 0; i < steps; i++) sample((Math.min(length, height) * i) / steps);
        if (length > height) sample(height);
        if (touch && length > height * 1.68) sample(height * 1.68);
        for (let i = 0; i <= steps; i++) sample(length + (height * i) / steps);
        try {
            const timeline = tracks[0]?.timeline ?? chapterTimeline(product, formula, height);
            const layers = [
                [flight, block],
                [cup, splash],
                [shadow, shade],
                [intro, title],
                [formula, description],
                [fallback, still],
                [paper, powder],
                [mist, steam],
                [liquid, coffee],
            ];
            // A touch swipe has no mouse tilt. Let the browser carry each
            // bean with the coffee, even between JavaScript paint callbacks.
            if (!finePointer.matches) {
                beans.forEach((bean, i) => {
                    const from = beanPose(i, 0, height);
                    const to = beanPose(i, 1, height);
                    layers.push([
                        bean,
                        [
                            { offset: 0, transform: from },
                            {
                                offset: (0.03 * height) / span,
                                transform: from,
                                easing: 'cubic-bezier(0.333333,0,0.666667,1)',
                            },
                            { offset: (0.97 * height) / span, transform: to },
                            { offset: 1, transform: to },
                        ],
                    ]);
                });
            }
            for (const [target, frames] of layers) {
                const track = tracks.find(a => a.effect.target === target);
                if (track) {
                    track.effect.setKeyframes(frames);
                    continue;
                }
                const animation = target.animate(frames, { timeline, fill: 'both' });
                tracks.push(animation);
                if (animation.timeline !== timeline) return stopCamera();
            }
        } catch {
            // Some engines expose ViewTimeline without supporting inset.
            stopCamera();
        }
    }
    function showIllustration() {
        flight.classList.remove('lit');
        renderer = null;
        if (geometry) geometry.first = undefined;
        dispersed = false;
        schedule();
        espresso?.dispose();
        espresso = null;
        water.remove();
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
            .then(() => window.createEspresso(water, renderer?.compact, touch))
            .then(surface => {
                if (!renderer) return surface?.dispose();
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
            .then(module => module.createStudio(flight, showIllustration, schedule))
            .then(view => {
                renderer = view;
                if (view.hardware) loadWater();
                measure();
            })
            .catch(showIllustration);
    }
    // Keep the product pose current. Reduce decorative work first if a
    // burst of wheel/touch samples misses consecutive display deadlines.
    // Hysteresis avoids switching quality back and forth between wheel ticks.
    function budget(now, delta) {
        const gap = now - lastInput;
        if (delta) {
            if (gap >= 160) {
                pressure = 0;
                congested = false;
            }
            lastInput = now;
            // Slow wheel ticks can be several frames apart. Sample the
            // next display callback to measure paint cadence independently.
            // On a long swipe, resume the water as soon as the display
            // recovers. A single late frame must not freeze later chapters.
            if ((touch || !congested) && !slowGPU)
                requestAnimationFrame(next => {
                    const elapsed = next - now;
                    if (reduced || document.hidden || elapsed >= 160) return;
                    const cost = elapsed > 38 ? 4 : elapsed > 23 ? 2 : -1;
                    pressure = Math.min(8, Math.max(0, pressure + cost));
                    congested = pressure >= 4 || (congested && pressure > 0);
                });
        }
        return now - lastInput < 160;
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
        lastY = position(),
        lastTime = 0,
        lastAmbient = -100,
        lastScene;
    let dispersed = false;
    let lightTime = 0,
        lastLight = 0;
    // At rest the surface gets its own low-frequency clock. Scrolling and
    // focus changes always bypass that cap and paint on the next display frame.
    let idle;
    function ambientFrame() {
        idle = 0;
        if (!document.hidden && !reduced) schedule();
    }
    // The liquid simulation receives the same centre as the tablet, in viewport space.
    const tablet = new Float32Array(2);
    // Check the next actual display frame after a dual-canvas render.
    // Scroll-event intervals alone cannot distinguish a slow wheel from
    // a GPU that is already saturated before the first wheel event.
    function checkWater(now) {
        const surface = espresso;
        requestAnimationFrame(next => {
            const gap = next - now;
            if (document.hidden || reduced || espresso !== surface || gap > 300) return;
            misses = Math.max(0, misses + (gap > 45 ? 1 : -1));
            if (misses < 4) return;
            slowGPU = true;
            espresso = null;
            water.style.opacity = 0;
            setTimeout(() => {
                surface.dispose();
                water.remove();
            }, 250);
        });
    }
    let surfaceTime = 0,
        lastSurface = 0;
    function waterFrame(scene, now, position) {
        if (!espresso || !scene) return;
        if (scene !== lastScene) {
            if (scene === 'cup') campaign.parentElement.after(water);
            else (scene === 'liquid' ? liquid : research.swirl).append(water);
            lastScene = scene;
        }
        // Advance only from a frame that reached the screen. A delayed
        // decode, a busy GPU or a hidden tab must not fast-forward the waves.
        const seconds = surfaceTime + Math.min(50, now - lastSurface) * 0.001;
        const wake = 0.22 * velocity * Math.abs(velocity);
        if (espresso.paint(scene, seconds, clamp(position), wake, tablet)) {
            surfaceTime = seconds;
            lastSurface = now;
            checkWater(now);
        }
    }
    const copyFrames = new Map();
    function positionCopy(element, opacity, shift) {
        const before = copyFrames.get(element);
        if (opacity !== before) {
            if (!tracks.length || element === copy) element.style.opacity = opacity;
            const disabled = opacity < 0.08;
            if (before === undefined || before < 0.08 !== disabled)
                element.style.pointerEvents = disabled ? 'none' : '';
            copyFrames.set(element, opacity);
        }
        if (!touch && !nativeCopy && (opacity || opacity !== before))
            element.style.translate = opacity ? '0 ' + shift + 'px' : '';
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
    // Touch and reduced-motion visits need no wheel controller.
    const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
    let wheel, wheelEvents;
    function syncWheel() {
        wheelEvents?.abort();
        wheel = null;
        if (touch || reduced || !finePointer.matches) return;
        wheelEvents = new AbortController();
        const { signal } = wheelEvents;
        import('/js/wheel.js')
            .then(({ attachWheel }) => {
                if (!signal.aborted) wheel = attachWheel(schedule, signal);
            })
            .catch(() => {}); // Native scrolling remains available.
    }
    finePointer.addEventListener('change', () => {
        syncWheel();
        stopCamera();
        invalidate();
    });
    function render(now) {
        if (remeasure) {
            remeasure = false;
            measure();
        }
        frame = 0;
        wheel?.(now, geometry.range);
        const top = position();
        const first = geometry.product - top;
        const second = geometry.science - top;
        const labTop = geometry.lab - top;
        const { height } = geometry;
        if (geometry.lastTop !== top) {
            geometry.lastTop = top;
            if (first < Math.max(height, innerHeight) - 1)
                reveal('arriving', '/assets/story/powder.avif');
            if (second < height * 1.48) reveal('diving', '/assets/story/crema.avif');
            meter.style.transform = 'scaleX(' + clamp(top / geometry.range) + ')';
            // Reversing a few pixels should only reverse a few pixels of
            // the transition, even if a touch gesture stops halfway through.
            const paperExit = touch
                ? smooth(0, 0.12, second / height)
                : smooth(0.45, 0.8, second / height);
            const daylight = Math.max(
                reduced
                    ? smooth(0, 0.1, 0.11 - first / height) * smooth(0, 0.1, second / height)
                    : smooth(0.51, 0.8, 1 - first / height) * paperExit,
                smooth(0, 0.14, 0.14 - (geometry.faq - top) / height)
            );
            if (geometry.daylight !== daylight) {
                geometry.daylight = daylight;
                header.style.setProperty('--daylight', daylight);
                header.classList.toggle('paper-light', daylight >= 0.5);
            }
            const compact = reduced ? 0 : smooth(0, 0.18, top / height);
            if (geometry.compact !== compact) {
                geometry.compact = compact;
                mark.style.transform = 'scale(' + (1 - 0.22 * compact) + ')';
            }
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
        const jump = Math.abs(delta) > 0.48 * height;
        if (jump) velocity = 0;
        const rate = jump ? 0 : Math.max(-1, Math.min(1, (delta / elapsed) * 0.64));
        velocity += (rate - velocity) * (1 - Math.exp(-elapsed / (delta ? 48 : 186)));
        if (Math.abs(velocity) < 0.001) velocity = 0;
        lastY = top;
        lastTime = now;
        // Once the last chapter has scrolled away, native document scrolling
        // and the header are the only work left.
        if (labTop <= -height) return;
        const moving = budget(now, delta);
        const busy = moving && (slowGPU || congested);
        // Touch feedback belongs to the water. Keep momentum out of the block
        // and never schedule extra frames to chase a swipe after it ends.
        const activeGPU = renderer?.hardware && !slowGPU && !touch;
        // Only the live renderer needs a tail after the gesture. The
        // illustration and photographs are already at their final poses.
        if (activeGPU && !congested && Math.abs(velocity) > 0.06 && labTop > height * 0.8)
            schedule();
        const interval = busy ? 84 : touch && espresso ? 32 : activeGPU ? 40 : 66;
        const sinceAmbient = now - lastAmbient;
        const ambient = sinceAmbient >= interval && !(touch && busy);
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
        // The water is a secondary exposure. Its transform rides with
        // the photograph every frame, even if the simulation updates slower.
        // Hold the last water frame on a slow scroll. Detach only when
        // its shot is over, so the stills can travel without a live mask.
        if (busy && lastScene && lastScene !== scene) {
            water.remove();
            lastScene = null;
        }
        // During a quick swipe the full-screen photograph still follows
        // every scroll sample. Give the block priority over a second GPU
        // pass when both canvases are visible and competing for a frame.
        const fast = Math.abs(velocity) > 0.32;
        const waterInterval = touch ? (fast ? 48 : 32) : scene !== 'swirl' && fast ? 32 : 15;
        const paintWater =
            !busy &&
            (scene !== lastScene || (delta ? now - lastSurface >= waterInterval : ambient));
        // Hand off to the first microscope shot at the same speed as the copy.
        if (second <= 0 && geometry.copy !== Math.min(0.8, chapter)) {
            geometry.copy = Math.min(0.8, chapter);
            if (!touch)
                positionCopy(
                    copy,
                    1 - (phone.matches ? smooth(0.18, 0.46, chapter) : smooth(0.06, 0.43, chapter)),
                    chapter * height * (phone.matches ? 0.96 : 0.68)
                );
            liquid.classList.toggle('off-camera', chapter >= 0.8);
        }
        if (paintWater && second <= 0)
            waterFrame(scene, now, scene === 'swirl' ? (chapter - 1) / 2 : 1);
        if (ambient) lastAmbient = now;
        if (ambient && scene === 'cup' && first > height * 0.68 && !delta) {
            if (vapour === undefined) vapour = createVapour(mist);
            vapour?.(t);
        }
        const background =
            !!(scene && espresso) ||
            (scene === 'cup' && first > height * 0.68 && vapour !== null) ||
            chapter > 0 ||
            (activeGPU && second > 0) ||
            (touch && espresso && first > -height * 0.34);
        // Once the steam has cleared there is no more time-driven motion.
        // A fresh scroll, resize or reversal schedules its own paint.
        if (chapter <= 3.68 && (background || (!touch && velocity) || moving) && !idle)
            idle = setTimeout(ambientFrame, interval - 7);
        // At science the tablet has dispersed completely. Leave its last frame
        // cached until the reader crosses back into the coffee.
        if (second <= 0 && dispersed) return;
        dispersed = second <= 0;
        // Each travel leg occupies the final viewport before its destination.
        // Expanding the disclosures therefore extends the stop at the specimen.
        // Read both legs from the same sample as the header, copy and
        // liquid. Only inertia and pointer tilt have a separate time base.
        const progress = clamp(1 - first / height);
        const dive = clamp(1 - second / height);
        const turn = turnAt(progress);
        const sink = immersion(dive);
        const light = smooth(0.27, 0.78, progress);
        const amber = smooth(0.18, 0.68, dive);
        const dissolve = dispersion(dive);
        const stacked = geometry.stacked;

        const travel = geometry.first !== first;
        const splash = light < 1;
        // A wheel tick is a distance, not an impulse. Keep the near
        // beans and coffee on the same path even with sparse input.
        if (splash && (travel || geometry.aimX !== aimX || geometry.aimY !== aimY)) {
            geometry.aimX = aimX;
            geometry.aimY = aimY;
            if (!tracks.length && travel) cup.style.transform = cupPose(turn);
            if (!tracks.length || finePointer.matches) {
                beans.forEach((bean, i) => {
                    bean.style.transform = beanPose(i, turn, height, aimX, aimY);
                });
            }
        }
        // Pointer tilt, inertia and light changes never move the document.
        if (travel) {
            geometry.first = first;
            // Leave a margin behind the opaque plate so the compositor
            // has time to restore its backing layer on a direction change.
            cup.classList.toggle('off-camera', progress >= 0.88);
            flight.classList.toggle('off-camera', dispersed);
            if (splash && !tracks.length) mist.style.opacity = 1 - smooth(0.02, 0.32, progress);
            paper.style.visibility = dive >= 0.78 ? 'hidden' : '';
            liquid.classList.toggle('off-camera', !dive || chapter >= 0.8);
            if (!tracks.length) {
                shadow.style.opacity = smooth(0.67, 0.98, progress) * (1 - smooth(0, 0.24, dive));
                paper.style.opacity = light;
                if (light && amber < 1)
                    paper.style.transform = 'scale(' + (1 + (1 - turn) * 0.34 + sink * 0.28) + ')';
                liquid.style.opacity = amber;
                if (amber) liquid.style.transform = coffeePose(sink);
                flight.style.transform = pose(first, turn, sink, tablet);
            } else if (espresso && scene === 'liquid') {
                pose(first, turn, sink, tablet);
            }
            if (!tracks.length && !flight.classList.contains('lit')) {
                fallback.style.transform = 'rotate(' + (turn * 27 - 35 * sink) + 'deg)';
                fallback.style.opacity = 1 - dissolve;
            }
            // Only the mouse presentation counter-scrolls the titles.
            // Touch copy travels in normal flow, including the script fallback.
            positionCopy(
                intro,
                1 - smooth(0.08, 0.4, progress),
                progress * height * (phone.matches ? 0.88 : 0.68)
            );
            const arrival = Math.max(0, first) * (stacked ? 0.44 : 0.68);
            const departure = Math.max(0, height - second) * (stacked ? 1.24 : 0.68);
            positionCopy(formula, productOpacity(progress, dive), departure - arrival);
            if (second > 0) {
                geometry.copy = null;
                if (!touch)
                    positionCopy(copy, smooth(0.64, 0.87, dive), (dive - 1) * height * 0.68);
            }
        }
        // The pressure ring meets the block later on phones, after the
        // answers have passed. Its centre and zoom share the block's pose.
        if (paintWater && second > 0)
            waterFrame(scene, now, scene === 'cup' ? progress : touch ? sink : dive);
        // Product orientation tracks scroll. Keep slow light changes on
        // their own clock so repeated samples of a settled shot are free.
        if ((activeGPU && (ambient || moving)) || (touch && ambient && !moving && espresso)) {
            lightTime += Math.min(now - lastLight, 100) * 0.001;
            lastLight = now;
        }
        const lean = activeGPU ? velocity : 0;
        if (
            renderer &&
            renderer.paint(turn, sink, dissolve, aimX, aimY, lightTime, lean, moving, busy) &&
            !flight.classList.contains('lit')
        )
            flight.classList.add('lit');
    }
    function schedule() {
        if (!frame) frame = requestAnimationFrame(render);
    }
    function mode() {
        syncWheel();
        motion.hidden = false;
        motion.setAttribute('aria-pressed', String(reduced));
        motion.title = reduced ? 'Enable motion' : 'Reduce motion';
        lastTime = 0;
        lastAmbient = -100;
        copyFrames.clear();
        pressure = 0;
        congested = false;
        lastInput = -Infinity;
        lastY = position();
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
            // A single fast flick can expose the powder before its first
            // request completes. Let the priority hero decode first.
            if (!navigator.connection?.saveData) {
                campaign
                    .decode()
                    .then(() => {
                        if (!reduced) reveal('arriving', '/assets/story/powder.avif');
                    })
                    .catch(() => {});
            }
            if (renderer?.hardware) loadWater();
        }
        measure();
    }
    // A browser may tab to a control in the next chapter while its text is
    // still fading in. Bring its chapter fully into view in the same frame.
    story.addEventListener('focusin', event => {
        if (touch || reduced || !event.target.matches(':focus-visible')) return;
        const chapter = event.target.closest('.chapter');
        if (!chapter) return;
        const box = chapter.getBoundingClientRect();
        if (box.top > 1 || box.bottom < geometry.height - 1) {
            const align = box.top > 1 ? 'start' : 'end';
            chapter.scrollIntoView({ behavior: 'instant', block: align });
        }
    });
    function showComparison() {
        if (!touch && location.hash === '#comparison' && !reduced) {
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
    // A disclosure changes the product timeline immediately. Waiting for
    // the next resize frame would briefly sample the old poses against the
    // new height. Only an actual open/close needs this pre-paint measure.
    if (touch) {
        new MutationObserver(() => {
            if (!reduced && tracks.length) measure();
        }).observe(formula, { subtree: true, attributeFilter: ['open'] });
    }
    const sizes = new ResizeObserver(invalidate);
    sizes.observe(document.body);
    sizes.observe(story);
    sizes.observe(formula);
    sizes.observe(stage);
    window.addEventListener('resize', () => {
        if (innerWidth !== geometry.viewport || devicePixelRatio !== geometry.ratio) invalidate();
        else {
            // Browser chrome can slide while the scene height stays fixed.
            research.viewport();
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
        // The large viewport can add a toolbar's height per preceding
        // chapter. Preserve the reading position through that change too.
        if (index > 0) {
            const offset = subject.getBoundingClientRect().top;
            const target = index >= 3 && index < 6 ? 0 : top;
            if (offset !== target) window.scrollBy({ top: offset - target, behavior: 'instant' });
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
            '/css/lab-shell.css',
            '/css/pilot.css',
            '/css/pilot-book.css',
            '/js/lab-entry.js',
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
