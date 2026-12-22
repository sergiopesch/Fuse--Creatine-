// One continuous camera move. The document owns the scroll position and focus.
(() => {
    const pacing = window.fusePacing;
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
    const burst = select('.burst');
    const concept = select('.concept');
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
    // The progress line follows the document without any script.
    let nativeMeter = false;
    if (window.ScrollTimeline) {
        const timeline = new ScrollTimeline({ source: document.documentElement });
        const line = meter.animate(
            { transform: ['scaleX(0)', 'scaleX(1)'] },
            { timeline, fill: 'both' }
        );
        nativeMeter = line.timeline === timeline;
        if (!nativeMeter) line.cancel();
    }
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
    const rest = pacing.rest[touch ? 'touch' : 'mouse'];
    const chapters = [select('#hero'), product, science, ...story.querySelectorAll('article'), lab];
    [rest.hero, rest.product, rest.science, ...rest.articles, rest.lab].forEach((value, i) => {
        chapters[i].style.setProperty('--rest', value);
        chapters[i].classList.toggle('rests', value > 0);
    });
    story.style.setProperty('--lag', pacing.lag);
    const research = window.createResearch(story, nativeCopy, chapterTimeline, portrait, touch);
    let vapour;
    const water = document.createElement('canvas');
    water.className = 'surface';
    const campaign = select('#campaign');
    const mist = select('#aroma');
    let espresso;
    // Settled on photographs alone. Only then may CSS move them by itself.
    function stillWater() {
        story.classList.add('still-water');
        if (!touch) return;
        leans.get(liquid)?.cancel();
        leans.delete(liquid);
    }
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
            stillWater();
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
    const chosen = window.fuseMotion.read();
    let reduced = chosen ? chosen === 'reduce' : media.matches;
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
    const finale = document.querySelector('.finale');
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
        // A resting chapter pins its copy. Measure the specimen against the
        // pinned box, so a resize halfway through the rest changes nothing.
        const pinned = product.classList.contains('rests') && !reduced;
        const origin = (pinned ? concept : product).getBoundingClientRect().top;
        const length = concept.offsetHeight;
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
            slack: pinned ? Math.max(0, start.height - Math.max(length, height)) : 0,
            excess: Math.max(0, (pinned ? length : start.height) - height),
            science: science.getBoundingClientRect().top + y,
            melt: Math.max(1, science.offsetHeight - height),
            lab: lab.getBoundingClientRect().top + y,
            faq: faq.getBoundingClientRect().top + y,
            finale: finale.getBoundingClientRect().top + y,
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
                ? specimen.top - origin + specimen.height * 0.5
                : height * (landscape.matches ? 0.53 : 0.476),
        };
        dispersed = false;
        renderer?.resize(closeSize);
        research.measure(width, height, landscape.matches);
        syncCamera(previous);
        syncLean();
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
        const excess = stacked ? geometry.excess : 0;
        const travel = Math.min(0, first + geometry.slack);
        const offset = Math.max(touch ? -height * 0.68 : -excess, travel) * (1 - sink);
        const lift = (endY - y) * turn - arc * height * 0.045 + offset;
        const level = stacked ? 0.36 : 0.52;
        const fall = (level * height - endY) * sink + wave * height * 0.1;
        // Ease into the close-up without overshooting on the narrow portrait stage.
        const zoom = stacked ? 1 - (1 - turn) ** 2 : turn;
        const size = heroSize + (closeSize - heroSize) * zoom;
        const scale = (size / heroSize) * (1 + (stacked ? 0 : 0.135 * arc) - 0.14 * sink);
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
    // The block only starts to dissolve once the coffee has settled and the
    // next chapter is at rest. This gives it a full screen of scroll.
    function dispersion(second) {
        return second < 0 ? clamp(ramp(pacing.melt, -second / geometry.melt)) : 0;
    }
    const ramp = ([start, end], t) => (t - start) / (end - start);
    const mixed = ([start, end], t) => start + (end - start) * t;
    // One clock for the liquid, from the first rise to the last grain.
    const flowAt = (dive, melt) => 0.62 * dive + 0.38 * melt;
    const coffeeZoom = flow => 1.2 - 0.2 * smooth(0.03, 0.99, flow);
    const leanAt = (dive, melt) => coffeeZoom(flowAt(dive, melt)) / coffeeZoom(flowAt(dive, 0));
    function riseAt(dive) {
        return smooth(...(touch ? pacing.coffee.riseTouch : pacing.coffee.rise), dive);
    }
    // The wave crest sits above the plate, so start a little below the stage.
    const lowered = dive => (1 - riseAt(dive)) * 1.24;
    function coffeePose(dive) {
        return `translateY(${lowered(dive) * 100}%) scale(${coffeeZoom(flowAt(dive, 0))})`;
    }
    function burstPose(progress) {
        const { appear, clear, grow } = pacing.burst;
        const size = clamp(ramp(grow, progress));
        return {
            opacity: smooth(...appear, progress) * (1 - smooth(...clear, progress)),
            transform: `scale(${0.16 + 3.5 * size ** 1.6}) rotate(${-24 + 40 * size}deg)`,
        };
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
    function productFade() {
        const { touch: hand, touchWide, stacked, wide } = pacing.product;
        if (touch) return geometry.stacked ? hand : touchWide;
        return geometry.stacked ? stacked : wide;
    }
    function productOpacity(progress, dive) {
        const { arrive, leave } = productFade();
        return smooth(...arrive, progress) * (leave ? 1 - smooth(...leave, dive) : 1);
    }
    const tracks = [];
    const cameraKeys = [
        'height',
        'width',
        'heroSize',
        'closeSize',
        'x',
        'y',
        'endX',
        'endY',
        'stacked',
        'slack',
        'excess',
    ];
    function stopCamera() {
        for (const animation of tracks) animation.cancel();
        tracks.length = 0;
    }
    // The camera leans in while the block dissolves. The browser scales the
    // finished photograph. An inline style would repaint it on every frame.
    const leans = new Map();
    let leanSpan;
    function stopLean() {
        for (const track of leans.values()) track.cancel();
        leans.clear();
    }
    function syncLean() {
        const { height, melt } = geometry;
        if (!tracks.length) return stopLean();
        const length = height + melt;
        const key = height + ':' + length;
        if (key !== leanSpan) stopLean();
        leanSpan = key;
        const at = amount => (height + melt * mixed(pacing.melt, amount)) / (height + length);
        const track = (range, value) => {
            const frames = [{ offset: 0, ...value(0) }];
            for (let i = 0; i <= range; i++)
                frames.push({ offset: at(i / range), ...value(i / range) });
            frames.push({ offset: 1, ...value(1) });
            return frames;
        };
        const block = track(1, melt => ({ scale: 1 + 0.24 * melt }));
        const layers = [
            [flight.querySelector('.product-viewport'), block],
            [fallback, track(1, melt => ({ scale: 1 + 0.24 * melt, opacity: 1 - melt }))],
        ];
        // Without live water, phones already breathe on this property.
        if (!touch || !story.classList.contains('still-water'))
            layers.push([liquid, track(24, melt => ({ scale: leanAt(1, melt) }))]);
        try {
            const timeline =
                leans.values().next().value?.timeline ?? chapterTimeline(science, copy, height);
            for (const [node, frames] of layers) {
                if (!node || leans.has(node)) continue;
                const animation = node.animate(frames, { timeline, fill: 'both' });
                leans.set(node, animation);
                if (animation.timeline !== timeline) return stopLean();
            }
        } catch {
            stopLean();
        }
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
            cameraKeys.every(key => previous[key] === geometry[key])
        )
            return;
        // A new timeline can have a pending first sample for one frame.
        // Keep the existing view timeline alive while an answer expands.
        if (!touch || previous?.height !== height) stopCamera();
        const span = height + length;
        const block = [],
            splash = [],
            powder = [],
            cloud = [],
            coffee = [],
            still = [];
        // A cubic with linear x is the same smoothstep as the script
        // fallback. Mark the hold exactly, even on a short screen.
        const fade = (t, opacity, leg = 0) => ({
            offset: (t * height + leg) / span,
            opacity,
            easing: 'cubic-bezier(0.333333,0,0.666667,1)',
        });
        const { arrive, leave } = productFade();
        const description = [fade(arrive[0], 0), fade(arrive[1], 1)];
        if (leave) description.push(fade(leave[0], 1, length), fade(leave[1], 0, length));
        const title = [fade(pacing.hero.leave[0], 1), fade(pacing.hero.leave[1], 0)];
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
            });
            cloud.push({ offset, ...burstPose(progress) });
            powder.push({
                offset,
                opacity: smooth(...pacing.burst.plate, progress),
                transform: 'scale(' + (1 + (1 - turn) * 0.34 + sink * 0.28) + ')',
            });
            coffee.push({ offset, transform: coffeePose(dive) });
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
                [burst, cloud],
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
        stillWater();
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
                if (!surface) return stillWater();
                espresso = surface;
                schedule();
            })
            .catch(() => {
                water.remove();
                stillWater();
            });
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
                else stillWater();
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
    const wakeAt = new Float32Array(2);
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
                stillWater();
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
        // The wake is drawn in the liquid's own frame while it is still rising.
        wakeAt[0] = tablet[0];
        wakeAt[1] = tablet[1];
        if (scene === 'liquid' && position < 0.62) wakeAt[1] -= lowered(position / 0.62);
        if (espresso.paint(scene, seconds, clamp(position), wake, wakeAt)) {
            if (scene === 'swirl') research.mirror(water);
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
            if (!nativeMeter) meter.style.transform = 'scaleX(' + clamp(top / geometry.range) + ')';
            // Reversing a few pixels should only reverse a few pixels of
            // the transition, even if a touch gesture stops halfway through.
            // The bar turns dark as the coffee or the answers' paper clears it.
            const paperExit = touch
                ? smooth(0.1, 0.2, second / height)
                : smooth(0.22, 0.36, second / height);
            const daylight = Math.max(
                reduced
                    ? smooth(0, 0.1, 0.11 - first / height) * smooth(0, 0.1, second / height)
                    : smooth(0.42, 0.58, 1 - first / height) * paperExit,
                smooth(0, 0.14, 0.14 - (geometry.faq - top) / height) *
                    smooth(0.02, 0.1, (geometry.finale - top) / height)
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
        const melt = dispersion(second);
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
        // A phone that keeps up gets the water on every frame too.
        const eased = touch && !pressure;
        const waterInterval =
            touch && pressure ? (fast ? 48 : 32) : !touch && scene !== 'swirl' && fast ? 32 : 15;
        const paintWater =
            !busy &&
            (scene !== lastScene || (delta ? now - lastSurface >= waterInterval : ambient));
        // Hand off to the first microscope shot at the same speed as the copy.
        if (second <= 0 && geometry.copy !== Math.min(0.8, chapter)) {
            geometry.copy = Math.min(0.8, chapter);
            if (!touch)
                positionCopy(
                    copy,
                    1 - smooth(...pacing.panel, chapter),
                    chapter * height * pacing.lag
                );
            liquid.classList.toggle('off-camera', chapter >= 0.8);
        }
        if (paintWater && second <= 0)
            waterFrame(scene, now, scene === 'swirl' ? (chapter - 1) / 2 : flowAt(1, melt));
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
        if (melt === 1 && dispersed) return;
        dispersed = melt === 1;
        // Each travel leg occupies the final viewport before its destination.
        // Expanding the disclosures therefore extends the stop at the specimen.
        // Read both legs from the same sample as the header, copy and
        // liquid. Only inertia and pointer tilt have a separate time base.
        const progress = clamp(1 - first / height);
        const dive = clamp(1 - second / height);
        const turn = turnAt(progress);
        const sink = immersion(dive);
        const light = smooth(...pacing.burst.plate, progress);
        const flow = flowAt(dive, melt);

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
            if (progress < 0.4 && !tracks.length)
                mist.style.opacity = 1 - smooth(0.02, 0.32, progress);
            paper.style.visibility = riseAt(dive) === 1 ? 'hidden' : '';
            const flying = progress > pacing.burst.appear[0] && progress < pacing.burst.clear[1];
            burst.style.visibility = flying ? 'visible' : 'hidden';
            liquid.classList.toggle('off-camera', !dive || chapter >= 0.8);
            if (!tracks.length) {
                shadow.style.opacity = smooth(0.67, 0.98, progress) * (1 - smooth(0, 0.24, dive));
                paper.style.opacity = light;
                if (light && dive < 1)
                    paper.style.transform = 'scale(' + (1 + (1 - turn) * 0.34 + sink * 0.28) + ')';
                if (flying) Object.assign(burst.style, burstPose(progress));
                if (dive) liquid.style.transform = coffeePose(dive);
                flight.style.transform = pose(first, turn, sink, tablet);
            } else if (espresso && scene === 'liquid') {
                pose(first, turn, sink, tablet);
            }
            // Hold the camera on the dissolve and lean in as it progresses.
            if (!leans.has(liquid)) liquid.style.scale = leanAt(dive, melt);
            if (!leans.size) flight.style.setProperty('--lean', 1 + 0.24 * melt);
            if (!flight.classList.contains('lit') && !leans.size) {
                if (!tracks.length)
                    fallback.style.transform = 'rotate(' + (turn * 27 - 35 * sink) + 'deg)';
                fallback.style.opacity = 1 - melt;
            }
            // Only the mouse presentation counter-scrolls the titles.
            // Touch copy travels in normal flow, including the script fallback.
            positionCopy(
                intro,
                1 - smooth(...pacing.hero.leave, progress),
                progress * height * pacing.lag
            );
            const arrival = Math.max(0, first) * pacing.lag;
            const departure = Math.max(0, height - second) * pacing.lag;
            positionCopy(formula, productOpacity(progress, dive), departure - arrival);
            if (second > 0) {
                geometry.copy = null;
                if (!touch)
                    positionCopy(
                        copy,
                        smooth(...pacing.science.arrive, dive),
                        (dive - 1) * height * pacing.lag
                    );
            }
        }
        // The pressure ring meets the block later on phones, after the
        // answers have passed. Its centre and zoom share the block's pose.
        if (paintWater && second > 0) waterFrame(scene, now, scene === 'cup' ? progress : flow);
        // Product orientation tracks scroll. Keep slow light changes on
        // their own clock so repeated samples of a settled shot are free.
        if ((activeGPU && (ambient || moving)) || (touch && ambient && !moving && espresso)) {
            lightTime += Math.min(now - lastLight, 100) * 0.001;
            lastLight = now;
        }
        const lean = activeGPU ? velocity : 0;
        if (
            renderer &&
            renderer.paint(turn, sink, melt, aimX, aimY, lightTime, lean, moving, busy, eased) &&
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
                burst,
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
            if (navigator.connection?.saveData || !window.WebGL2RenderingContext) stillWater();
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
    // Page Down and Space stop at the next resting shot. A plain page step is
    // shorter than a chapter and used to drift into the transitions.
    function resting() {
        const { height } = geometry;
        const y = position();
        const stops = chapters.map(el => el.getBoundingClientRect().top + y);
        stops.push(geometry.science + geometry.melt, geometry.faq - 0.12 * height);
        return stops.concat(geometry.range).sort((a, b) => a - b);
    }
    document.addEventListener('keydown', event => {
        const space = event.key === ' ';
        if (reduced || touch || event.defaultPrevented) return;
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        if (!space && event.key !== 'PageDown' && event.key !== 'PageUp') return;
        if (event.target.closest('a,button,summary,input,select,textarea,dialog,[contenteditable]'))
            if (space || event.target.closest('select,textarea,dialog,input')) return;
        const back = event.key === 'PageUp' || (space && event.shiftKey);
        // Read the destination of a step already in flight, so quick
        // presses add up instead of restarting from the middle.
        const y = keyTarget ?? position();
        const stops = resting();
        const next = back ? stops.findLast(stop => stop < y - 8) : stops.find(stop => stop > y + 8);
        // An expanded answer can be taller than the window. Read through it.
        if (next === undefined || Math.abs(next - y) > geometry.height * 1.6) return;
        event.preventDefault();
        keyTarget = Math.min(next, geometry.range);
        window.scrollTo({ top: keyTarget, behavior: 'smooth' });
    });
    let keyTarget;
    const settled = () => (keyTarget = undefined);
    window.addEventListener('scrollend', settled);
    for (const type of ['wheel', 'pointerdown', 'resize'])
        window.addEventListener(type, settled, { passive: true });
    // A distant menu link used to race through every scene on the way. Dip
    // to dark, move while covered, then open on the destination at rest.
    const curtain = document.createElement('div');
    curtain.className = 'curtain';
    curtain.hidden = true;
    document.body.append(curtain);
    document.addEventListener('click', event => {
        const link = event.target.closest('a[href^="#"]');
        if (!link || reduced || event.defaultPrevented || event.button) return;
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        if (link.classList.contains('skip-link')) return;
        const target = document.getElementById(link.hash.slice(1));
        if (!target) return;
        const distance = Math.abs(target.getBoundingClientRect().top);
        if (distance < geometry.height * 1.7) return;
        event.preventDefault();
        curtain.hidden = false;
        const timing = { duration: 190, easing: 'ease-out', fill: 'forwards' };
        curtain.animate({ opacity: [0, 1] }, timing).finished.then(() => {
            const root = document.documentElement;
            root.style.scrollBehavior = 'auto';
            // Setting the hash also moves the keyboard's starting point.
            if (location.hash === link.hash) target.scrollIntoView();
            else location.hash = link.hash;
            requestAnimationFrame(() =>
                requestAnimationFrame(() => {
                    root.style.scrollBehavior = '';
                    const open = { ...timing, duration: 340, easing: 'ease-in-out' };
                    const reveal = curtain.animate({ opacity: [1, 0] }, open);
                    reveal.finished.then(() => {
                        curtain.getAnimations().forEach(a => a.cancel());
                        curtain.hidden = true;
                    });
                })
            );
        });
    });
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
    media.addEventListener('change', () => {
        if (!window.fuseMotion.read()) changeMotion(media.matches);
    });
    motion.addEventListener('click', () => {
        changeMotion(!reduced);
        window.fuseMotion.save(reduced);
    });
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
