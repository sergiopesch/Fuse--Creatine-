(function () {
    'use strict';

    const view = new URLSearchParams(location.search).get('view');
    if (view !== 'bench' && view !== 'archive') {
        document.body.classList.add('on-shift');
        import('/js/generated/pilot.js').then(app => app.mount()).catch(error => {
            console.error(error);
            document.getElementById('shiftError').hidden = false;
        });
        return;
    }
    document.getElementById('shiftError').remove();

    const API_URL = '/api/research-lab';
    const TICK_INTERVAL_MS = 8500;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    const metricLabels = { dissolve: 'Speed', taste: 'Flavour', mouthfeel: 'Smoothness' };
    const metricColors = { dissolve: '#44d7b6', taste: '#f5b56b', mouthfeel: '#b890ff' };
    const steps = ['Brew', 'Press', 'Release', 'Mix', 'Analyse', 'Taste', 'Decide'];
    const variables = { temperatureC: '°C', compressionKpa: ' kPa', stirRateRpm: ' rpm' };
    const readings = [
        ['seconds', 'Time', ' s', 4],
        ['grit', 'Grit', '/100', 5],
        ['taste', 'Taste', '/100', 6],
    ];
    let comparisonSelection = null;

    let scene;
    let loadingScene = false;
    let cue = null;
    let startedAt = null;
    let elapsed = 0;
    let returnToWalk = false;
    let priorView = 'home';

    function portraitPath(id) {
        return '/assets/lab/portraits/' + safeToken(id, 'mira') + '.webp';
    }

    function labCharacterMarkup(agent) {
        return (
            '<img src="' + portraitPath(agent.id) + '" alt="" draggable="false" decoding="async">'
        );
    }

    const state = {
        data: null,
        selectedAgentId: 'mira',
        isRunning: !reducedMotion.matches,
        failed: false,
        timer: null,
        isBusy: false,
    };

    const els = {};

    function $(id) {
        return document.getElementById(id);
    }

    function setText(node, text) {
        if (node.textContent !== text) node.textContent = text;
    }

    function escapeHtml(value) {
        return String(value ?? '')
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;')
            .replaceAll('"', '&quot;')
            .replaceAll("'", '&#39;');
    }

    function safeToken(value, fallback) {
        const token = String(value || '');
        return /^[a-z0-9-]+$/i.test(token) ? token : fallback;
    }

    function safeHex(value, fallback) {
        const color = String(value || '');
        return /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(color) ? color : fallback;
    }

    function onMap() {
        return !atBench && !els.labWorld.matches('.has-cover, .has-scene');
    }

    function setView(threeD) {
        // The chamber action is only available with a loaded 3D scene.
        renderedPanels.delete('results');
        const loading = threeD && !scene;
        const active = threeD && !loading;
        els.labWorld.classList.toggle('has-cover', loading);
        els.labWorld.classList.toggle('has-scene', active);
        els.viewControls.hidden = els.cameraActions.hidden = $('cameraGuide').hidden = !active;
        $('director').hidden = !active || reducedMotion.matches;
        $('walk').hidden = !active;
        if (!active) {
            returnToWalk = false;
            setWalking(false);
        }
        if (!threeD && ['tour', 'walk'].includes(els.labScene.dataset.camera)) scene?.view('home');
        $('inspect').hidden = !active || !state.data?.batchResults?.length;
        const label = threeD ? '2D map' : '3D lab';
        els.modeButton.textContent = els.switchView.querySelector('span').textContent = label;
        els.switchView.title = 'Open ' + label;
        els.switchView.setAttribute('aria-label', els.switchView.title);
        $('sceneStatus').hidden = !loading;
        els.viewStatus.textContent = loading
            ? 'Loading 3D lab…'
            : active
              ? '3D lab · Drag to orbit'
              : 'Lab map';
        scene?.setActive(active);
        if (!threeD) {
            const map = els.labWorld.querySelector('.lab-world-map');
            if (!map.src) {
                map.addEventListener('error', () => (map.src = map.dataset.fallback), {
                    once: true,
                });
                map.src = map.dataset.src;
            }
            if (state.data) renderMap();
        } else if (active) {
            updateScene();
            if (!els.agentFocus.hidden) scene.view('focus', state.selectedAgentId);
        }
    }

    function updateScene() {
        if (atBench || !scene || !state.data || onMap()) return;
        scene.update(
            state.data,
            state.selectedAgentId,
            !document.body.classList.contains('world-paused'),
            cue
        );
    }

    // Fetch the module alongside the simulation. Mount only once both are ready,
    // using the real, stable label buttons shared by the cover, room and map.
    async function prepareScene() {
        if (atBench || loadingScene || scene || onMap()) return;
        loadingScene = true;
        function fallback() {
            scene = null;
            exitReplay();
            setView(false);
            els.modeButton.hidden = els.switchView.hidden = true;
            scheduleTick();
            els.viewStatus.textContent = 'Lab map · 3D unavailable';
        }
        try {
            if (!window.WebGL2RenderingContext) return fallback();
            const { mountLab } = await import('/js/generated/lab.js');
            if (atBench || !state.data || onMap()) return;
            scene = await mountLab(els.labScene, Array.from(els.agentLayer.children), fallback);
            // A slow model download must never take the visitor out of the map.
            if (atBench || onMap()) return scene.setActive(false);
            setView(true);
            if (state.isRunning && els.agentFocus.hidden && !reducedMotion.matches) {
                scene.view('tour');
            }
            scheduleTick();
        } catch (error) {
            console.warn('[Lab view]', error.message);
            fallback();
        } finally {
            loadingScene = false;
        }
    }

    let following = false;
    let replayFrame = 0;
    let replayStart = 0;
    let benchOpen = false;
    let folded = matchMedia('(max-height: 560px)').matches;

    function fold(value) {
        folded = value;
        $('readings').hidden = value;
        $('foldPanel').setAttribute('aria-expanded', String(!value));
        $('foldPanel').setAttribute(
            'aria-label',
            value ? 'Expand experiment' : 'Collapse experiment'
        );
    }
    function setFollowing(value) {
        following = value;
        $('follow').setAttribute('aria-pressed', String(value));
        $('follow').textContent = value ? 'Following' : 'Follow';
    }
    function followLead() {
        const lead = getAgent(state.data.currentExperiment.leadAgentId);
        if (!lead) return;
        state.selectedAgentId = lead.id;
        els.agentFocus.hidden = false;
        updateSelection();
        if (els.labWorld.classList.contains('has-scene')) scene.view('focus', lead.id);
    }
    function referenceFor(batch) {
        return state.data.batchResults.find(item => item.batchId === batch.comparisonBatchId);
    }

    function settingChange(trial, batch) {
        const ref = referenceFor(batch);
        if (trial.variable === 'repeat') return 'of ' + ref.batchId;
        if (!ref || !variables[trial.variable]) return 'B-400';
        const key = trial.variable;
        return ref[key] + ' → ' + batch[key] + variables[key];
    }

    function comparison(value, reference) {
        const diff = Math.round((value - reference) * 10) / 10;
        return diff > 0 ? '+' + diff : diff < 0 ? '−' + Math.abs(diff) : 'No change';
    }

    function showResult(batch, beat) {
        return !!batch.decision || state.data.currentExperiment.trial.beat >= beat;
    }

    function renderMonitor() {
        const { currentExperiment: test, batchResults, labClock, complete } = state.data;
        const batch = batchResults[0];
        const lead = getAgent(test.leadAgentId);
        $('stepCount').textContent = String(labClock).padStart(2, '0') + ' / 42';
        $('leader').hidden = !lead || complete;
        if (lead) {
            const portrait = portraitPath(lead.id);
            if ($('leadPhoto').getAttribute('src') !== portrait) $('leadPhoto').src = portrait;
            setText($('leadName'), lead.name);
        }
        if (complete) setFollowing(false);
        if (following && lead && lead.id !== state.selectedAgentId) followLead();
        const percent = Math.round((labClock / 42) * 100);
        els.experimentProgress.style.width = percent + '%';
        els.experimentProgress.parentElement.setAttribute('aria-valuenow', String(percent));
        els.experimentProgress.parentElement.setAttribute(
            'aria-valuetext',
            'Step ' + labClock + ' of 42'
        );
        $('metrics').hidden = !batch;
        if (!batch) return;
        const trial = test.trial;
        $('trialLine').hidden = !trial.number;
        setText($('trialName'), trial.name);
        setText($('change'), settingChange(trial, batch));
        const note =
            trial.stage === 'brief' || trial.stage === 'brew' ? trial.question : trial.decision;
        $('trialNote').hidden = !note;
        setText($('trialNote'), note || '');
        const settings = [
            ['temperatureC', 'Brew'],
            ['compressionKpa', 'Press'],
            ['stirRateRpm', 'Stir'],
        ];
        readings.forEach(([field, label, unit, beat], i) => {
            const [input, setting] = settings[i];
            const ready = showResult(batch, beat);
            const display = $('read' + label);
            const target = display.parentElement;
            target.classList.toggle(
                'highlight',
                trial.beat === beat || (!ready && trial.variable === input)
            );
            const before = referenceFor(batch);
            const ref = ready && before ? comparison(batch[field], before[field]) : '';
            target.title = ref ? ref + ' vs ' + before.batchId : '';
            setText(
                $(field === 'seconds' ? 'timeLabel' : field + 'Label'),
                ready ? label : setting
            );
            setText(display, ready ? batch[field] + unit : batch[input] + variables[input]);
        });
        setText($('batchId'), batch.batchId);
        setText($('inspectText'), trial.beat && trial.beat < 4 ? 'Preview' : 'Inspect batch');
        if (complete) fold(false);
    }

    // Replays use the visitor's current batch. They never write a step or
    // feed an interpolated value back into the running experiment.
    function seek(seconds) {
        const slider = $('sampleTime');
        const t = clamp(seconds, 0, Number(slider.max));
        slider.value = t;
        const label = t.toFixed(1) + ' / ' + slider.max + ' s';
        if ($('elapsed').textContent !== label) $('elapsed').textContent = label;
        scene?.sampleAt(
            t / Number(slider.max),
            state.data.batchResults[Number($('batchSelect').value)]
        );
    }
    function stopReplay() {
        cancelAnimationFrame(replayFrame);
        replayFrame = 0;
        $('replay').textContent = 'Play';
    }
    function animateReplay(now) {
        // Let the camera arrive before starting the batch clock.
        if (els.labScene.dataset.moving) {
            replayStart = now;
            replayFrame = requestAnimationFrame(animateReplay);
            return;
        }
        const seconds = (now - replayStart) / 1000;
        seek(seconds);
        if (seconds >= Number($('sampleTime').max)) stopReplay();
        else replayFrame = requestAnimationFrame(animateReplay);
    }
    function replay() {
        if (replayFrame) {
            stopReplay();
            return;
        }
        const slider = $('sampleTime');
        const offset = slider.valueAsNumber >= Number(slider.max) ? 0 : slider.valueAsNumber;
        replayStart = performance.now() - offset * 1000;
        $('replay').textContent = 'Pause';
        replayFrame = requestAnimationFrame(animateReplay);
    }
    function inspect(requested) {
        if (atBench || !scene || state.isBusy || benchOpen) return;
        const [current] = state.data.batchResults;
        if (!current) return;
        priorView = els.labScene.dataset.camera;
        if (priorView === 'focus' && returnToWalk) priorView = 'walk';
        returnToWalk = false;
        benchOpen = true;
        setFollowing(false);
        els.agentFocus.hidden = true;
        document.body.classList.add('inspecting');
        $('inspection').hidden = false;
        updateControls();
        scheduleTick();
        const selector = $('batchSelect');
        selector.replaceChildren(
            ...state.data.batchResults.map((batch, i) => new Option(batch.batchId, String(i)))
        );
        scene.view('sample');
        const index = state.data.batchResults.findIndex(batch => batch.batchId === requested);
        selector.selectedIndex = Math.max(0, index);
        chooseBatch(selector.selectedIndex);
        $('replay').focus();
    }
    function chooseBatch(index) {
        stopReplay();
        const current = state.data.batchResults[index];
        const previous = referenceFor(current);
        $('sampleTime').max = current.seconds;
        $('sampleProtocol').textContent = [
            current.name,
            current.temperatureC + '°C',
            current.compressionKpa + ' kPa',
            current.stirRateRpm + ' rpm',
        ].join(' · ');
        const delta = previous ? Math.round(10 * (current.seconds - previous.seconds)) / 10 : 0;
        const change = previous
            ? (delta === 0
                  ? 'Same time as '
                  : Math.abs(delta) + ' s ' + (delta > 0 ? 'slower' : 'faster') + ' than ') +
              previous.batchId
            : 'Reference cup';
        $('comparisonText').textContent =
            change +
            (showResult(current, 5) ? ' · Grit ' + current.grit : '') +
            (showResult(current, 6) ? ' · Taste ' + current.taste : '');
        seek(0);
        if (state.isRunning && !reducedMotion.matches) replay();
    }
    function exitReplay() {
        if (!benchOpen) return;
        stopReplay();
        benchOpen = false;
        document.body.classList.remove('inspecting');
        $('inspection').hidden = true;
        if (scene) {
            scene.sampleAt(null);
            const resume = priorView === 'walk' || (priorView === 'tour' && !reducedMotion.matches);
            scene.view(resume ? priorView : 'home');
        }
        updateControls();
        scheduleTick();
        if (scene)
            (priorView === 'walk' ? $('leaveWalk') : $('inspect')).focus({ preventScroll: true });
        else els.openNotebook.focus();
    }
    function bindMonitor() {
        fold(folded);
        $('foldPanel').onclick = () => fold(!folded);
        $('stepOnce').onclick = () => els.advanceWorld.click();
        $('follow').onclick = () => {
            setFollowing(!following);
            if (following) followLead();
            else {
                els.agentFocus.hidden = true;
                scene?.view('home');
            }
        };
        $('batchSelect').onchange = event => chooseBatch(Number(event.target.value));
        $('inspect').onclick = () => inspect();
        $('leaveBench').onclick = exitReplay;
        $('replay').onclick = replay;
        $('sampleTime').oninput = event => {
            stopReplay();
            seek(event.target.valueAsNumber);
        };
        document.addEventListener('keydown', event => {
            if (benchOpen && event.key === 'Escape') exitReplay();
        });
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) stopReplay();
        });
    }

    function setWalking(active) {
        document.body.classList.toggle('walking', active);
        $('walkTools').hidden = !active;
        const speech = $('dialogue');
        if (active) {
            $('walkTools').append(speech);
            $('leaveWalk').focus({ preventScroll: true });
        } else if (speech.parentElement === $('walkTools')) {
            els.agentFocus.before(speech);
        }
    }

    function bindView() {
        $('walk').addEventListener('click', () => {
            setFollowing(false);
            els.agentFocus.hidden = true;
            returnToWalk = false;
            scene?.view('walk');
        });
        function exitWalk() {
            if ($('walkTools').hidden) return;
            scene?.view('home');
            $('walk').focus({ preventScroll: true });
        }
        $('leaveWalk').addEventListener('click', exitWalk);
        document.addEventListener('keydown', event => {
            if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return;
            exitWalk();
        });
        els.labScene.addEventListener('labinspect', inspect);
        function focusPerson(id) {
            const card = Array.from(els.agentRoster.children).find(el => el.dataset.agent === id);
            if (!card) return;
            card.click();
            $('openAgent').focus({ preventScroll: true });
        }
        for (const who of ['speaker', 'listener']) {
            $(who).addEventListener('click', () => focusPerson(cue?.[who]));
        }
        $('focusPartner').addEventListener('click', () =>
            focusPerson($('focusPartner').dataset.partner)
        );
        bindMonitor();
        const director = $('director');
        els.labScene.addEventListener('labcamera', ({ detail }) => {
            director.setAttribute('aria-pressed', String(detail.mode === 'tour'));
            setWalking(detail.mode === 'walk');
            if (detail.mode !== 'focus') returnToWalk = false;
        });
        director.addEventListener('click', () => {
            const active = els.labScene.dataset.camera === 'tour';
            setFollowing(false);
            els.agentFocus.hidden = true;
            scene?.view(active ? 'home' : 'tour');
        });
        els.fullscreenPlayback.addEventListener('click', () => els.toggleWorld.click());
        function switchView() {
            const wasLoading = els.labWorld.classList.contains('has-cover');
            setView(onMap());
            if (wasLoading || els.labWorld.classList.contains('has-cover')) scheduleTick();
            prepareScene();
        }
        els.modeButton.addEventListener('click', switchView);
        els.switchView.addEventListener('click', switchView);
        els.labelsButton.addEventListener('click', () => {
            const hidden = els.labWorld.classList.toggle('hide-names');
            els.labelsButton.setAttribute('aria-pressed', String(!hidden));
        });
        function moveCamera(action) {
            if (action === 'home' || action === 'overhead') {
                setFollowing(false);
                els.agentFocus.hidden = true;
            }
            scene?.view(action);
            if (els.labNotebook.open) els.labNotebook.close();
        }
        document.querySelectorAll('[data-view]').forEach(button => {
            button.addEventListener('click', () => moveCamera(button.dataset.view));
        });
        els.viewControls.addEventListener('keydown', event => {
            if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
            const action = {
                ArrowLeft: 'left',
                ArrowRight: 'right',
                ArrowUp: 'plus',
                ArrowDown: 'minus',
                Home: 'home',
            }[event.key];
            if (!action) return;
            event.preventDefault();
            moveCamera(action);
        });
        if (document.fullscreenEnabled) {
            els.expandButton.hidden = false;
            els.expandButton.addEventListener('click', async () => {
                try {
                    if (document.fullscreenElement) await document.exitFullscreen();
                    else await document.documentElement.requestFullscreen();
                } catch {
                    els.expandButton.hidden = true;
                }
            });
            document.addEventListener('fullscreenchange', () => {
                const title = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
                els.expandButton.title = title;
                els.expandButton.setAttribute('aria-label', title);
            });
        }
    }

    function bindNotebook() {
        els.dailyDiscoveryDetail.addEventListener('click', event => {
            const row = event.target.closest('button[data-row]');
            if (!row) return;
            const batch = state.data.batchResults[Number(row.dataset.row)];
            comparisonSelection = batch.batchId;
            for (const item of els.dailyDiscoveryDetail.querySelectorAll('button'))
                item.setAttribute('aria-pressed', String(item === row));
            renderComparison(batch);
        });
        const notebook = els.labNotebook;
        const tabs = Array.from(notebook.querySelectorAll('[role="tab"]'));
        function activate(tab) {
            for (const item of tabs) {
                const selected = tab === item;
                item.setAttribute('aria-selected', String(selected));
                item.tabIndex = selected ? 0 : -1;
                const panel = $(item.getAttribute('aria-controls'));
                panel.hidden = !selected;
                if (selected) panel.scrollTop = 0;
            }
            renderNotebook(tab.getAttribute('aria-controls'));
        }
        tabs.forEach((tab, index) => {
            tab.addEventListener('click', () => activate(tab));
            tab.addEventListener('keydown', event => {
                const target = {
                    ArrowLeft: (index - 1 + tabs.length) % tabs.length,
                    ArrowRight: (index + 1) % tabs.length,
                    Home: 0,
                    End: tabs.length - 1,
                }[event.key];
                if (target === undefined) return;
                event.preventDefault();
                activate(tabs[target]);
                tabs[target].focus();
            });
        });
        function open(tab) {
            activate(tab);
            notebook.querySelector('.notebook-tabs').after(els.labError);
            notebook.showModal();
            if (atBench && !state.data?.stations) requestState();
            else if (atBench) scheduleTick();
        }
        els.openNotebook.addEventListener('click', () => open($('tabOverview')));
        $('openAgent').addEventListener('click', () => open($('tabTeam')));
        els.reviewResults.addEventListener('click', () => open($('tabResults')));
        $('closeNotebook').addEventListener('click', () => notebook.close());
        notebook.addEventListener('click', event => {
            if (event.target === notebook && event.clientX < notebook.getBoundingClientRect().left)
                notebook.close();
        });
        notebook.addEventListener('close', () => {
            els.labViewport.before(els.labError);
            if (atBench) scheduleTick();
        });
        function overview() {
            setFollowing(false);
            els.agentFocus.hidden = true;
            if (returnToWalk) {
                returnToWalk = false;
                scene?.view('walk');
            } else {
                scene?.view('home');
                els.agentRoster.querySelector('[aria-pressed="true"]')?.focus();
            }
        }
        $('closeAgent').addEventListener('click', overview);
        document.addEventListener('keydown', event => {
            if (
                event.key === 'Escape' &&
                !document.querySelector('dialog[open]') &&
                !els.agentFocus.hidden
            )
                overview();
        });
    }

    function formatClock(value) {
        return `Tick ${String(value || 0).padStart(3, '0')}`;
    }

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, Number(value) || 0));
    }

    // Space portraits in map coordinates; keep both ends of a conversation
    // selectable even when the two simulated locations are nearly identical.
    function mapPositions(agents, gap) {
        const aspect = 760 / 978;
        const inset = gap / 2;
        const positions = new Map();
        for (const agent of agents) {
            const x = clamp(agent.x, inset, 100 - inset);
            const y = clamp(agent.y, inset / aspect, 100 - inset / aspect);
            let point = { x, y };
            // Move just far enough from a neighbour, then try other angles if
            // a wall or a third portrait is in the way.
            const prior = Array.from(positions.values());
            const overlaps = p => Math.hypot(point.x - p.x, (point.y - p.y) * aspect) < gap;
            const near = prior.find(overlaps);
            if (near) {
                const direction = Math.atan2((y - near.y) * aspect, x - near.x);
                for (let i = 0; i < 24; i++) {
                    const angle = direction + (i * Math.PI) / 6;
                    const distance = gap * (i < 12 ? 1.01 : 1.6);
                    point = {
                        x: clamp(near.x + distance * Math.cos(angle), inset, 100 - inset),
                        y: clamp(
                            near.y + (distance * Math.sin(angle)) / aspect,
                            inset / aspect,
                            100 - inset / aspect
                        ),
                    };
                    if (!prior.some(overlaps)) break;
                }
            }
            positions.set(agent.id, point);
        }
        return positions;
    }

    function getAgent(agentId) {
        return (state.data?.agents || []).find(agent => agent.id === agentId);
    }

    function getStation(stationId) {
        return (state.data?.stations || []).find(station => station.id === stationId);
    }

    function getHypothesis(hypothesisId) {
        return (state.data?.hypotheses || []).find(hypothesis => hypothesis.id === hypothesisId);
    }

    function scoreAverage(scores) {
        const values = Object.values(scores || {});
        if (!values.length) return 0;
        return Math.round(
            values.reduce((sum, value) => sum + Number(value || 0), 0) / values.length
        );
    }

    function statusClass(value) {
        return safeToken(
            String(value || 'watch')
                .toLowerCase()
                .replace(/\s+/g, '-'),
            'watch'
        );
    }

    function updateControls() {
        const unavailable = !state.data || state.failed;
        const complete = state.data?.complete;
        const paused = !state.isRunning || unavailable || els.resetDialog.open || benchOpen;
        $('inspect').hidden =
            !scene ||
            !els.labWorld.classList.contains('has-scene') ||
            !state.data?.batchResults?.length;
        $('inspect').disabled = unavailable || state.isBusy;
        $('stepOnce').disabled = benchOpen || state.isBusy || unavailable || complete;
        document.body.classList.toggle('world-paused', paused);
        document.body.classList.toggle('world-error', state.failed);
        els.advanceWorld.disabled = els.resetWorld.disabled = state.isBusy || unavailable;
        if (complete) els.advanceWorld.disabled = true;
        els.retryWorld.disabled = state.isBusy;
        els.fullscreenPlayback.disabled = els.toggleWorld.disabled = benchOpen || unavailable;
        const action = state.isRunning
            ? 'Pause'
            : complete && elapsed >= TICK_INTERVAL_MS
              ? 'Replay ending'
              : 'Resume';
        setText(els.toggleWorld, action);
        const mode = state.failed
            ? 'Disconnected'
            : !state.data
              ? 'Connecting'
              : complete
                ? 'Complete'
                : paused
                  ? 'Paused'
                  : 'Running';
        setText(els.worldMode, mode);
        setText($('playbackText'), benchOpen ? 'Paused' : action);
        const playback = benchOpen
            ? 'Paused for batch replay'
            : action === 'Replay ending'
              ? 'Replay the ending'
              : action + ' simulation';
        if (els.fullscreenPlayback.title !== playback) {
            els.fullscreenPlayback.setAttribute('aria-label', playback);
            els.fullscreenPlayback.title = playback;
        }
        $('benchPause').disabled = unavailable || seeking;
        $('benchPause').setAttribute(
            'aria-label',
            action === 'Replay ending' ? 'Replay simulation' : playback
        );
        $('benchProgress').disabled = unavailable || state.isBusy;
        $('benchMenu').disabled = $('benchResults').disabled =
            state.isBusy || unavailable || seeking;
        $('exploreRoom').disabled = state.isBusy || unavailable || !state.data?.stations;
        updateScene();
    }

    // One simulation clock powers the voices, the camera, the rigs and the
    // instruments. Pause it during replay, hidden tabs and network requests.
    function elapsedMs() {
        return Math.min(
            TICK_INTERVAL_MS,
            elapsed + (startedAt === null ? 0 : performance.now() - startedAt)
        );
    }
    function freezeClock() {
        clearTimeout(state.timer);
        elapsed = elapsedMs();
        startedAt = null;
    }
    function prepareCue(data) {
        const test = data.currentExperiment;
        const conversation = data.conversations?.[0];
        if (state.failed || cue?.tick !== data.labClock) elapsed = 0;
        const from = conversation?.from || test.leadAgentId;
        const to = conversation?.to || from;
        cue = {
            from,
            to,
            lead: test.leadAgentId,
            tick: data.labClock,
            trial: test.trial,
            batch: data.batchResults[0],
            jaw: data.recording?.jaw,
            duration: TICK_INTERVAL_MS / 1000,
            get phase() {
                return elapsedMs() / TICK_INTERVAL_MS;
            },
            get speaker() {
                return this.phase < 0.5 ? from : to;
            },
            get listener() {
                return this.phase < 0.5 ? to : from;
            },
        };
    }
    function displayExchange() {
        const conversation = state.data?.conversations?.[0];
        const line = conversation?.lines?.find(item => item.speakerId === cue.speaker);
        const speaker = cue && getAgent(cue.speaker);
        const listener = cue && getAgent(cue.listener);
        const visible = line && speaker && listener && !state.failed;
        $('dialogue').hidden = !visible;
        if (!visible) return;
        if (atBench) tellStory();
        const first = agent => agent.name.replace(/^Dr[.] /, '').split(' ')[0];
        for (const [id, agent] of [
            ['speaker', speaker],
            ['listener', listener],
        ]) {
            setText($(id), first(agent));
            $(id).title = 'Focus on ' + agent.name;
        }
        const changed = $('spokenLine').textContent !== line.text;
        setText($('spokenLine'), line.text);
        for (const card of els.agentRoster.children) {
            card.classList.toggle('on-air', card.dataset.agent === speaker.id);
        }
        if (changed && !reducedMotion.matches) {
            $('spokenLine').animate?.(
                [
                    { opacity: 0.2, transform: 'translateY(3px)' },
                    { opacity: 1, transform: 'none' },
                ],
                { duration: 220, easing: 'ease-out' }
            );
        }
    }
    function syncVoice(playing) {
        els.labScene.dispatchEvent(
            new CustomEvent('labvoice', {
                detail: {
                    id: state.data?.recording?.id,
                    playing,
                    position: () => elapsedMs() / 1000,
                },
            })
        );
    }

    function scheduleTick() {
        freezeClock();
        displayExchange();
        if (
            !state.data ||
            !state.isRunning ||
            state.failed ||
            state.isBusy ||
            document.hidden ||
            (atBench ? seeking : els.labWorld.classList.contains('has-cover')) ||
            benchOpen ||
            els.resetDialog.open
        ) {
            syncVoice(false);
            updateBench();
            return;
        }
        startedAt = performance.now();
        syncVoice(true);
        updateBench();
        const half = TICK_INTERVAL_MS / 2;
        if (elapsed < half) {
            state.timer = setTimeout(scheduleTick, Math.ceil(half - elapsed));
        } else {
            state.timer = setTimeout(
                () => {
                    if (!state.data.complete) return requestState('tick');
                    freezeClock();
                    elapsed = TICK_INTERVAL_MS;
                    state.isRunning = false;
                    updateControls();
                    syncVoice(false);
                    updateBench();
                },
                Math.ceil(TICK_INTERVAL_MS - elapsed)
            );
        }
    }

    async function requestState(action = 'state', seek = null) {
        if (state.isBusy) return;
        freezeClock();
        state.isBusy = true;
        updateBench();
        syncVoice(false);
        updateControls();
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 15000);
        try {
            const read = action === 'state';
            const compact = atBench && !els.labNotebook.open;
            const url =
                API_URL +
                (read
                    ? '?action=state' + (compact ? '&view=bench' : '')
                    : compact
                      ? '?view=bench'
                      : '');
            const response = await fetch(url, {
                method: read ? 'GET' : 'POST',
                headers: read ? {} : { 'Content-Type': 'application/json' },
                body: read
                    ? undefined
                    : JSON.stringify(seek ? { action, tick: seek.tick } : { action }),
                signal: controller.signal,
            });
            if (!response.ok) throw new Error('HTTP ' + response.status);
            const payload = await response.json();
            if (
                !payload.success ||
                !Array.isArray(payload.data?.agents) ||
                !payload.data.agents.length
            ) {
                throw new Error('Invalid lab response');
            }
            const first = !cue;
            state.data = payload.data;
            prepareCue(state.data);
            if (seek) elapsed = seek.offset;
            if (state.data.complete && ((read && first) || elapsed >= TICK_INTERVAL_MS))
                state.isRunning = false;
            if (!getAgent(state.selectedAgentId)) state.selectedAgentId = state.data.agents[0].id;
            if (state.data.stations) render();
            prepareScene();
            if (state.failed) {
                els.labError.hidden = true;
                if (els.labNotebook.open) $('closeNotebook').focus();
                else (atBench ? $('benchMenu') : els.openNotebook).focus();
            }
            state.failed = false;
        } catch (error) {
            console.warn('[ResearchWorld]', error.message);
            state.failed = true;
            state.isRunning = false;
            els.labError.hidden = false;
            els.errorMessage.textContent = state.data
                ? 'Updates paused. Reconnect to check the latest lab state.'
                : 'Could not load the simulation. Check your connection and try again.';
            if (!state.data) els.activeExperiment.textContent = 'Lab unavailable';
        } finally {
            clearTimeout(timeout);
            state.isBusy = false;
            updateControls();
            if (action === 'reset' && !state.failed) {
                setFollowing(false);
                els.agentFocus.hidden = true;
                if (els.labNotebook.open) {
                    if (!atBench) scene?.view('home');
                    els.advanceWorld.focus();
                } else if (atBench) {
                    $('benchPause').focus();
                } else {
                    scene?.view(reducedMotion.matches ? 'home' : 'tour');
                    els.fullscreenPlayback.focus();
                }
            }
            scheduleTick();
        }
    }

    function markSelection(button) {
        const pressed = String(button.dataset.agent === state.selectedAgentId);
        if (button.getAttribute('aria-pressed') !== pressed)
            button.setAttribute('aria-pressed', pressed);
    }

    function updateSelection() {
        for (const container of [els.agentRoster, els.agentLayer]) {
            for (const button of container.children) markSelection(button);
        }
        renderSelectedAgent();
        renderedPanels.delete('agentNotebook');
        if (els.labNotebook.open && !$('agentNotebook').hidden) renderNotebook('agentNotebook');
        updateScene();
    }

    function createAgentButton(agent, container) {
        const button = document.createElement('button');
        const label = container === els.agentLayer;
        button.type = 'button';
        button.className = label ? 'world-agent' : 'agent-card';
        button.dataset.agent = agent.id;
        button.setAttribute(
            'aria-controls',
            container === els.notebookRoster ? 'selectedAgentDetail' : 'agentFocus'
        );
        button.setAttribute('aria-label', agent.name + ', ' + agent.role);
        button.title = agent.name + ' · ' + agent.role;
        button.style.setProperty('--agent-color', safeHex(agent.color, '#ffffff'));
        if (!label) button.innerHTML = labCharacterMarkup(agent);
        if (container !== els.notebookRoster) {
            const name = document.createElement('span');
            if (label) name.className = 'agent-name';
            name.textContent = agent.name.replace(/^Dr[.] /, '').split(' ')[0];
            button.append(name);
        }
        return button;
    }

    // Keep the label objects referenced by the renderer, keyboard focus and transitions.
    function renderRoster(container) {
        const { agents, currentExperiment } = state.data;
        agents.forEach((agent, index) => {
            let button = container.children[index];
            if (button?.dataset.agent !== agent.id) {
                const next = createAgentButton(agent, container);
                if (button) button.replaceWith(next);
                else container.append(next);
                button = next;
            }
            button.classList.toggle('is-active', currentExperiment?.leadAgentId === agent.id);
            markSelection(button);
        });
        while (container.children.length > agents.length) container.lastElementChild.remove();
    }

    function renderMap(animate = false) {
        const conversation = state.data.conversations?.[0];
        const agents = state.data.agents;
        agents.forEach((agent, index) => {
            const button = els.agentLayer.children[index];
            button.hidden = false;
            if (!button.querySelector('.world-agent-core')) {
                const marker = document.createElement('span');
                marker.className = 'world-agent-core';
                marker.innerHTML = labCharacterMarkup(agent);
                button.prepend(marker);
            }
            button.classList.toggle(
                'is-speaking',
                conversation?.from === agent.id || conversation?.to === agent.id
            );
        });
        const diameter = els.agentLayer.firstElementChild.offsetWidth;
        const points = mapPositions(
            agents,
            clamp(((diameter + 8) * 100) / els.labWorld.clientWidth, 7, 22)
        );
        els.stationGrid.innerHTML =
            renderReplayBeacons() + renderInteractionLink(conversation, points);
        agents.forEach((agent, index) => {
            const button = els.agentLayer.children[index];
            const { x, y } = points.get(agent.id);
            button.style.setProperty('--x', x);
            button.style.setProperty('--y', y);
            button.style.setProperty('--depth', Math.round(y));
            button.style.setProperty(
                '--travel-duration',
                animate ? clamp(agent.motion?.travelDuration || 1800, 1400, 4200) + 'ms' : '0ms'
            );
        });
    }

    function renderReplayBeacons() {
        const replay = state.data.discoveryReplay || {};
        const beats = replay.beats || [];
        const activeIndex = clamp(replay.activeBeatIndex, 0, Math.max(0, beats.length - 1));

        return beats
            .map((beat, index) => {
                const station = getStation(beat.stationId);
                const x = clamp(beat.x || (station ? station.x + station.w / 2 : 50), 4, 96);
                const y = clamp(beat.y || (station ? station.y + station.h / 2 : 50), 4, 96);
                const active = index === activeIndex;
                return `
                    <div
                        class="replay-beacon${active ? ' is-active' : ''}"
                        style="--x: ${x}; --y: ${y}; --replay-delay: ${index * 160}ms"
                        aria-hidden="true"
                    >
                        <span>${index + 1}</span>
                    </div>
                `;
            })
            .join('');
    }

    function renderInteractionLink(conversation, points) {
        if (!conversation) return '';
        const from = getAgent(conversation.from);
        const to = getAgent(conversation.to);
        if (!from || !to) return '';

        const { x: x1, y: y1 } = points.get(from.id);
        const { x: x2, y: y2 } = points.get(to.id);
        const mx = (x1 + x2) / 2;
        const my = Math.max(4, (y1 + y2) / 2 - 8);
        const dx = x2 - x1;
        const dy = y2 - y1;
        const scaledY = (dy * 760) / 978;
        const distance = Math.hypot(dx, scaledY);
        const angle = Math.atan2(scaledY, dx);
        const fromName = from.name.replace(/^Dr\.\s+/, '').split(' ')[0];
        const toName = to.name.replace(/^Dr\.\s+/, '').split(' ')[0];

        return `
            <div
                class="interaction-link"
                style="--x1: ${x1}; --y1: ${y1}; --mx: ${mx}; --my: ${my}; --distance: ${distance}; --link-angle: ${angle}rad; --agent-color: ${safeHex(from.color, '#ffffff')}"
                aria-label="${escapeHtml(from.name)} talking with ${escapeHtml(to.name)}"
            >
                <span class="interaction-line"></span>
                <span class="interaction-chip">${escapeHtml(fromName)} ↔ ${escapeHtml(toName)}</span>
            </div>
        `;
    }

    function renderHypotheses() {
        const hypotheses = [...(state.data.hypotheses || [])].sort(
            (a, b) => scoreAverage(b.scores) - scoreAverage(a.scores)
        );
        els.missionStatus.textContent = 'Top score ' + leadingScore();
        els.hypothesisList.innerHTML = hypotheses
            .map((hypothesis, index) => {
                const rows = Object.entries(metricLabels)
                    .filter(([key]) => Number.isFinite(hypothesis.scores[key]))
                    .map(([key, label]) => {
                        const value = clamp(hypothesis.scores[key], 0, 100);
                        return `
                            <div class="score-row">
                                <span>${escapeHtml(label)}</span>
                                <span class="score-track"><i style="--score: ${value}%; --score-color: ${metricColors[key]}"></i></span>
                                <span>${value}</span>
                            </div>
                        `;
                    })
                    .join('');
                return `
                    <article class="hypothesis-card${index === 0 ? ' is-leading' : ''}">
                        <div class="hypothesis-meta">
                            <span>${escapeHtml(hypothesis.id)}</span>
                            <span>${escapeHtml(hypothesis.evidenceLevel)}</span>
                        </div>
                        <strong>${escapeHtml(hypothesis.name)}</strong>
                        <p>${escapeHtml(hypothesis.summary)}</p>
                        <div class="score-grid">${rows}</div>
                    </article>
                `;
            })
            .join('');
    }

    function renderSelectedAgent(profile = false) {
        if (!profile && els.agentFocus.hidden) return;
        const agent = getAgent(state.selectedAgentId) || state.data.agents[0];
        if (!agent) return;
        const partner = state.data.conversations?.[0]?.to;
        const active =
            agent.id === partner || agent.id === state.data.currentExperiment?.leadAgentId;
        const station = getStation(
            active ? state.data.currentExperiment.stationId : agent.stationId
        );

        if (!profile) {
            els.focusAgent.textContent = agent.name;
            $('focusRole').textContent = agent.role + ' · ' + (station?.name || 'Lab');
            const exchange = state.data.conversations?.[0];
            const line = exchange?.lines?.find(item => item.speakerId === agent.id);
            const other =
                line && getAgent(exchange.from === agent.id ? exchange.to : exchange.from);
            const jump = $('focusPartner');
            jump.hidden = !other;
            if (other) {
                jump.dataset.partner = other.id;
                jump.textContent = 'View ' + other.name.replace(/^Dr[.] /, '').split(' ')[0];
            }
            els.focusIntent.textContent = line ? '“' + line.text + '”' : agent.intent;
            return;
        }

        const image = portraitPath(agent.id);
        if (els.profilePhoto.getAttribute('src') !== image) els.profilePhoto.src = image;
        els.profilePhoto.hidden = false;
        if (els.selectedAgentName.textContent !== agent.name) $('agentNotebook').scrollTop = 0;
        els.selectedAgentName.textContent = agent.name;
        els.selectedAgentStation.textContent = station?.name || '--';

        const needs = Object.entries(agent.needs || {})
            .map(([label, value]) => {
                const safeValue = clamp(value, 0, 100);
                return `
                    <div class="need-row">
                        <span>${escapeHtml(label)}</span>
                        <span class="need-track"><i style="--need: ${safeValue}%"></i></span>
                        <strong>${safeValue}</strong>
                    </div>
                `;
            })
            .join('');
        const planSteps = (agent.activePlan?.steps || [])
            .map(step => {
                return `
                    <li>
                        <span>L${escapeHtml(step.level)}</span>
                        <strong>${escapeHtml(step.status)}</strong>
                        <p>${escapeHtml(step.label)}</p>
                    </li>
                `;
            })
            .join('');
        const retrieved = (agent.retrievedMemories || [])
            .map(memory => {
                return `
                    <li>
                        <span>${escapeHtml(memory.type || 'memory')} ${escapeHtml(memory.retrievalScore || 0)}</span>
                        <p>${escapeHtml(memory.summary)}</p>
                    </li>
                `;
            })
            .join('');
        const scratch = agent.scratch || {};

        els.selectedAgentDetail.innerHTML = `
            <article class="selected-detail" style="--agent-color: ${safeHex(agent.color, '#ffffff')}">
                <strong>${escapeHtml(agent.role)}</strong>
                <p>${escapeHtml(agent.intent)}</p>
                <p>${escapeHtml(agent.reflection)}</p>
                <div class="agent-scratch">
                    <span>${escapeHtml(scratch.specialty || 'Research specialty')}</span>
                    <p>${escapeHtml(scratch.directive || 'Working from current lab objective.')}</p>
                </div>
                <div class="need-grid">${needs}</div>
                <div class="cognition-block">
                    <span>Retrieved memories</span>
                    <ul>${retrieved || '<li><p>No relevant memories retrieved yet.</p></li>'}</ul>
                </div>
                <div class="cognition-block">
                    <span>Current plan</span>
                    <ul>${planSteps || '<li><p>No active plan assigned.</p></li>'}</ul>
                </div>
            </article>
        `;
    }

    function renderConversations() {
        const conversations = (state.data.conversations || []).slice(0, 5);
        els.conversationCount.textContent = String(conversations.length);
        els.conversationFeed.innerHTML = conversations.length
            ? conversations
                  .map(conversation => {
                      const from = getAgent(conversation.from);
                      const to = getAgent(conversation.to);
                      const hypothesis = getHypothesis(conversation.hypothesisId);
                      const lines = (conversation.lines || [])
                          .map(line => {
                              const speaker = getAgent(line.speakerId);
                              return `<p><strong>${escapeHtml(speaker?.name || 'Agent')}</strong> ${escapeHtml(line.text)}</p>`;
                          })
                          .join('');
                      return `
                        <article class="conversation-item">
                            <div class="conversation-meta">
                                <span>${escapeHtml(formatClock(conversation.createdTick))}</span>
                                <span>${escapeHtml(from?.name || conversation.from)} → ${escapeHtml(to?.name || conversation.to)}</span>
                                <span>${escapeHtml(hypothesis?.id || conversation.batchId || 'Lab')}</span>
                            </div>
                            <div class="conversation-lines">${lines}</div>
                        </article>
                    `;
                  })
                  .join('')
            : '<p class="is-empty">No active conversations yet.</p>';
    }

    function renderMemories() {
        const memories = (state.data.memories || []).slice(0, 8);
        els.memoryCount.textContent = String(memories.length);
        els.memoryFeed.innerHTML = memories.length
            ? memories
                  .map(memory => {
                      const agent = getAgent(memory.agentId);
                      return `
                        <article class="memory-item">
                            <div class="memory-meta">
                                <span>${escapeHtml(formatClock(memory.createdTick))}</span>
                                <span>${escapeHtml(memory.type || 'memory')}</span>
                                <span>${escapeHtml(memory.evidenceLevel)}</span>
                                <span>importance ${escapeHtml(memory.importance)}</span>
                            </div>
                            <strong>${escapeHtml(agent?.name || 'Lab memory')}</strong>
                            <p>${escapeHtml(memory.summary)}</p>
                        </article>
                    `;
                  })
                  .join('')
            : '<p class="is-empty">The world is waiting for its first memory.</p>';
    }

    function renderQueue() {
        const queue = (state.data.experimentQueue || []).slice(0, 7);
        els.queueCount.textContent = String(queue.length);
        els.experimentQueue.innerHTML = queue.length
            ? queue
                  .map(item => {
                      return `
                        <article class="queue-item">
                            <div>
                                <strong>${escapeHtml(item.title)}</strong>
                                <p>${escapeHtml(item.reason)}</p>
                            </div>
                            <em>${escapeHtml(item.priority || item.owner)}</em>
                        </article>
                    `;
                  })
                  .join('')
            : '<p class="is-empty">No queued experiments.</p>';
    }

    function renderFormulationBoard() {
        const board = state.data.formulationBoard || {};
        const route = board.leadingRoute || {};
        const scorecard = board.scorecard || [];
        const gates = board.gates || [];
        const nextTest = board.nextPhysicalTest;

        els.formulationBoardState.textContent = board.status || 'Waiting';

        const scoreRows = scorecard
            .map(row => {
                const score = clamp(row.score, 0, 100);
                return `
                    <article class="formulation-score-card is-${statusClass(row.status)}">
                        <div class="formulation-score-head">
                            <span>${escapeHtml(row.status || 'watch')}</span>
                            <strong>${score}</strong>
                        </div>
                        <h3>${escapeHtml(row.label)}</h3>
                        <em>${escapeHtml(row.target || '')}</em>
                        <div class="formulation-score-track"><i style="--score: ${score}%"></i></div>
                        <p>${escapeHtml(row.rationale)}</p>
                    </article>
                `;
            })
            .join('');

        const gateRows = gates
            .slice(0, 4)
            .map(gate => {
                return `
                    <li class="is-${statusClass(gate.status)}">
                        <span>${escapeHtml(gate.status)}</span>
                        <strong>${escapeHtml(gate.label)}</strong>
                    </li>
                `;
            })
            .join('');

        els.formulationBoardDetail.innerHTML = `
            <article class="formulation-route">
                <span>${escapeHtml(route.hypothesisId || 'FUSE-POR-01')}</span>
                <strong>${escapeHtml(route.routeName || 'Porous Monohydrate Agglomerate')}</strong>
                <p>${escapeHtml(route.reasonForMovement || 'Waiting for the next daily synthesis.')}</p>
                <p class="evidence-gap">${escapeHtml(route.evidenceGap || 'Evidence gap not recorded yet.')}</p>
            </article>
            <div class="formulation-score-grid">${scoreRows}</div>
            ${
                nextTest
                    ? `<article class="board-next-test">
                        <span>Next physical test</span>
                        <strong>${escapeHtml(nextTest.title)}</strong>
                        <p>${escapeHtml(nextTest.successCriteria || nextTest.protocol || '')}</p>
                    </article>`
                    : ''
            }
            <ul class="evidence-gate-list">${gateRows}</ul>
        `;
    }

    function renderDiscoveryReplay() {
        const replay = state.data.discoveryReplay || {};
        const beats = replay.beats || [];
        const activeIndex = clamp(replay.activeBeatIndex, 0, Math.max(0, beats.length - 1));
        els.replayCount.textContent = `${beats.length} beats`;

        const beatRows = beats
            .map((beat, index) => {
                return `
                    <li class="${index === activeIndex ? 'is-active' : ''}">
                        <span>${String(index + 1).padStart(2, '0')} · ${escapeHtml(beat.stationName || beat.stationId)}</span>
                        <strong>${escapeHtml(beat.agentName || beat.agentId)}</strong>
                        <p>${escapeHtml(beat.action)}</p>
                    </li>
                `;
            })
            .join('');

        els.discoveryReplayDetail.innerHTML = `
            <article class="discovery-replay-card">
                <span>${escapeHtml(replay.evidenceLevel || 'Internal simulation')}</span>
                <strong>${escapeHtml(replay.title || 'Current formulation finding replay')}</strong>
                <p>${escapeHtml(replay.subtitle || 'Waiting for the next daily synthesis replay.')}</p>
                <ol>${beatRows || '<li><p>No replay beats recorded yet.</p></li>'}</ol>
            </article>
        `;
    }

    function renderComparison(batch) {
        const ref = referenceFor(batch);
        const rows = readings
            .map(([key, label, unit, beat]) => {
                const ready = showResult(batch, beat);
                const delta = ref && ready ? comparison(batch[key], ref[key]) : '';
                return `<div><span>${label}</span>
                <strong>${ready ? escapeHtml(batch[key]) + unit : 'Pending'}</strong>
                <span>${delta}</span></div>`;
            })
            .join('');
        $('comparePanel').innerHTML =
            `<div class="panel-title"><strong>${escapeHtml(batch.name)}</strong>
            <span>${escapeHtml(batch.batchId)}${ref ? ' vs ' + escapeHtml(ref.batchId) : ''}</span></div>
            <p>${escapeHtml(batch.temperatureC)}°C · ${escapeHtml(batch.compressionKpa)} kPa · ${escapeHtml(batch.stirRateRpm)} rpm</p>
            <div class="trial-comparison">${rows}</div>
            <p>${escapeHtml(batch.decision || state.data.currentExperiment.trial.question)}</p>
            ${onMap() || !scene ? '' : '<button id="previewBatch" type="button" class="control-button">Watch ' + escapeHtml(batch.batchId) + ' in the chamber</button>'}`;
        $('previewBatch')?.addEventListener('click', () => {
            if (state.isBusy) return;
            els.labNotebook.close();
            inspect(batch.batchId);
        });
    }

    function renderBatches() {
        const batches = state.data.batchResults;
        const selected = batches.find(b => b.batchId === comparisonSelection) || batches[0];
        // A live trial can add a row while the visitor is using the keyboard.
        const focused = document.activeElement;
        const restoreBatch = els.dailyDiscoveryDetail.contains(focused)
            ? focused.textContent
            : null;
        const restorePreview = focused?.id === 'previewBatch';
        els.dailyDiscoveryDetail.innerHTML = batches
            .map(
                (batch, i) => `
            <tr><th scope="row"><button type="button" data-row="${i}" aria-pressed="${selected === batch}">${escapeHtml(batch.batchId)}</button></th>
            ${readings.map(([key, , unit, beat]) => `<td>${showResult(batch, beat) ? escapeHtml(batch[key]) + (key === 'seconds' ? unit : '') : '—'}</td>`).join('')}</tr>
        `
            )
            .join('');
        renderComparison(selected);
        const restore = restorePreview
            ? $('previewBatch')
            : restoreBatch &&
              Array.from(els.dailyDiscoveryDetail.querySelectorAll('button')).find(
                  button => button.textContent === restoreBatch
              );
        restore?.focus({ preventScroll: true });
    }

    function renderTrialSheet() {
        const { trial } = state.data.currentExperiment;
        const batch = state.data.batchResults[0];
        const path = steps
            .map(
                (label, i) =>
                    `<li class="${i + 1 === trial.beat ? 'current' : i < trial.beat ? 'done' : ''}">${label}</li>`
            )
            .join('');
        $('trialSheet').innerHTML =
            `<div class="panel-title"><strong>${escapeHtml(trial.name)} · ${escapeHtml(batch.batchId)}</strong>
            <span>${trial.number ? 'Trial ' + trial.number + ' of 6' : 'Starting point'}</span></div>
            <ol class="trial-path">${path}</ol>
            <p>${escapeHtml(trial.question)}</p>
            <p>${escapeHtml(trial.observation)}</p>
            <p><strong>Next</strong> ${escapeHtml(trial.nextStep)}</p>`;
    }

    function leadingScore() {
        const scores = (state.data.hypotheses || []).map(item => scoreAverage(item.scores));
        return scores.length ? Math.max(...scores) + '/100' : '--';
    }

    function renderOverview() {
        const current = state.data.currentExperiment || {};
        const station = getStation(current.stationId);
        const batch = current.batchId;
        const progress = clamp(current.progress, 0, 100);
        els.leadScore.textContent = leadingScore();
        els.labClock.textContent = formatClock(state.data.labClock);
        els.missionText.textContent = state.data.complete
            ? 'Compare the repeat with B-402, then check what still needs a physical test.'
            : state.data.mission;
        renderTrialSheet();
        els.experimentTitle.textContent = els.activeExperiment.textContent;
        els.progressText.textContent = progress + '%';
        els.experimentMeta.textContent = [station?.name, batch, 'Test progress ' + progress + '%']
            .filter(Boolean)
            .join('  /  ');
        els.evidenceGate.hidden = !current.evidenceLevel || current.evidenceLevel === 'Simulation';
        els.evidenceGate.textContent = current.evidenceLevel || '';
        els.guardrailText.textContent =
            'These simulations can suggest questions to test. They cannot establish how the product performs.';
    }

    // Each panel is built on first visit per simulation snapshot. Switching tabs
    // without advancing the simulation keeps their contents and loaded portraits.
    const renderedPanels = new Set();
    function renderNotebook(panel) {
        if (!state.data?.stations || renderedPanels.has(panel)) return;
        switch (panel) {
            case 'overview':
                renderOverview();
                break;
            case 'agentNotebook':
                els.agentCount.textContent = String(state.data.agents.length);
                renderRoster(els.notebookRoster);
                renderSelectedAgent(true);
                break;
            case 'activity':
                renderConversations();
                renderMemories();
                renderQueue();
                renderDiscoveryReplay();
                break;
            case 'results':
                els.activeDispute.textContent = state.data.disputes?.[0]?.title || 'None';
                renderHypotheses();
                renderFormulationBoard();
                renderBatches();
                break;
        }
        renderedPanels.add(panel);
    }

    function render() {
        const current = state.data.currentExperiment || {};
        const trial = current.trial;
        setText(els.labDay, trial?.number ? 'Trial ' + trial.number + ' of 6' : 'Six trials');
        setText(
            els.activeExperiment,
            state.data.complete
                ? 'What we learned'
                : current.trial?.stage === 'brief'
                  ? 'The capsule test'
                  : current.title || 'No current experiment'
        );
        els.experimentLabel.hidden = false;
        els.experimentReading.hidden = !!state.data.complete;
        els.completionLabel.hidden = !state.data.complete;
        $('closingActions').hidden = !state.data.complete;
        if (!state.data.labClock) comparisonSelection = null;
        renderedPanels.clear();
        renderMonitor();
        renderRoster(els.agentRoster);
        renderRoster(els.agentLayer);
        if (onMap()) renderMap(true);
        renderSelectedAgent();
        if (els.labNotebook.open) {
            renderNotebook(els.labNotebook.querySelector('[role="tabpanel"]:not([hidden])').id);
        }
    }

    function cacheElements() {
        [
            'worldMode',
            'labWorld',
            'labViewport',
            'labScene',
            'profilePhoto',
            'viewStatus',
            'viewControls',
            'cameraActions',
            'agentFocus',
            'notebookRoster',
            'labNotebook',
            'openNotebook',
            'experimentTitle',
            'experimentLabel',
            'experimentReading',
            'reviewResults',
            'completionLabel',
            'progressText',
            'modeButton',
            'switchView',
            'labelsButton',
            'expandButton',
            'fullscreenPlayback',
            'resetDialog',
            'labError',
            'errorMessage',
            'retryWorld',
            'focusAgent',
            'focusIntent',
            'experimentMeta',
            'missionText',
            'advanceWorld',
            'toggleWorld',
            'resetWorld',
            'labDay',
            'labClock',
            'agentCount',
            'agentRoster',
            'activeExperiment',
            'evidenceGate',
            'activeDispute',
            'stationGrid',
            'agentLayer',
            'experimentProgress',
            'guardrailText',
            'leadScore',
            'missionStatus',
            'hypothesisList',
            'selectedAgentName',
            'selectedAgentStation',
            'selectedAgentDetail',
            'conversationCount',
            'conversationFeed',
            'replayCount',
            'discoveryReplayDetail',
            'memoryCount',
            'memoryFeed',
            'queueCount',
            'experimentQueue',
            'formulationBoardState',
            'formulationBoardDetail',
            'dailyDiscoveryDetail',
        ].forEach(id => {
            els[id] = $(id);
        });
    }

    function bindEvents() {
        els.advanceWorld.addEventListener('click', () => requestState('tick'));
        els.retryWorld.addEventListener('click', () => requestState());
        els.toggleWorld.addEventListener('click', () => {
            if (state.data?.complete && elapsed >= TICK_INTERVAL_MS) elapsed = 0;
            state.isRunning = !state.isRunning;
            updateControls();
            scheduleTick();
        });
        $('revisit').addEventListener('click', () => els.resetWorld.click());
        els.resetWorld.addEventListener('click', () => {
            els.resetDialog.returnValue = '';
            els.resetDialog.showModal();
            updateControls();
            scheduleTick();
        });
        els.resetDialog.addEventListener('close', () => {
            if (els.resetDialog.returnValue === 'reset') {
                state.isRunning = !els.labNotebook.open && !reducedMotion.matches;
                requestState('reset');
            } else {
                updateControls();
                scheduleTick();
            }
        });
        for (const container of [els.agentRoster, els.agentLayer, els.notebookRoster]) {
            container.addEventListener('click', event => {
                const button = event.target.closest('[data-agent]');
                if (!button) return;
                setFollowing(false);
                if (els.labScene.dataset.camera === 'walk') returnToWalk = true;
                state.selectedAgentId = button.dataset.agent;
                els.agentFocus.hidden = false;
                updateSelection();
                if (
                    container !== els.notebookRoster &&
                    event.detail === 0 &&
                    document.activeElement === button
                ) {
                    $('openAgent').focus();
                }
                if (!atBench && els.labWorld.classList.contains('has-scene')) {
                    scene.view('focus', state.selectedAgentId);
                    if (returnToWalk) $('closeAgent').focus({ preventScroll: true });
                }
            });
        }
        document.addEventListener('visibilitychange', scheduleTick);
        new ResizeObserver(() => {
            if (state.data && onMap()) renderMap();
        }).observe(els.labWorld);
        reducedMotion.addEventListener('change', event => {
            $('director').hidden = event.matches || !els.labWorld.classList.contains('has-scene');
            if (!event.matches) return;
            stopReplay();
            state.isRunning = false;
            updateControls();
            scheduleTick();
        });
    }

    // Both views consume the same cue. The larger room and its portraits
    // are mounted only after a visitor chooses to explore the floor.
    let atBench = view !== 'archive';
    let bench;
    let benchImport;
    let seeking = false;
    let seekTimer;
    const stepSeconds = TICK_INTERVAL_MS / 1000;
    const minutes = secs =>
        Math.floor(secs / 60) + ':' + String(Math.floor(secs % 60)).padStart(2, '0');

    function updateBench() {
        if (!atBench || !cue) return;
        const paused = startedAt === null || seeking;
        bench?.update(cue, !paused);
        writeTime(cue.phase);
    }
    function writeTime(phase) {
        if (!cue || seeking) return;
        const seconds = (cue.tick + phase) * stepSeconds;
        const slider = $('benchProgress');
        const time = minutes(seconds);
        if (
            $('benchTime').textContent !== time ||
            Math.abs(slider.valueAsNumber - seconds) >= 0.5
        ) {
            setText($('benchTime'), time);
            slider.value = seconds;
            slider.setAttribute(
                'aria-valuetext',
                time + ' · ' + state.data.currentExperiment.title
            );
        }
        $('played').style.transform = 'scaleX(' + seconds / slider.max + ')';
    }
    // Each trial answers the last verdict. Dialogue is still taken directly
    // from the voice script so spoken words and subtitles stay in sync.
    const chapters = [
        { title: 'The last grain.' },
        {
            title: 'A lighter press.',
            setup: 'Theo keeps the coffee and stirrer unchanged. Mira wants to know if the square is too dense.',
            edge: 'Mira spots a corner flaking away. Will those fragments follow the square into solution?',
            verdict: 'Fast, but gritty.',
        },
        {
            title: 'Halfway back.',
            setup: 'The first square scattered crumbs. Jules tries a pressure halfway between the two settings.',
            edge: 'The edges hold a little longer. Max wants to know what remains when the outline is gone.',
            verdict: 'A smoother cup.',
        },
        {
            title: 'A faster stir.',
            setup: 'Mira keeps the smoother square. Theo turns up the stirrer to see if they can save a second.',
            edge: 'The stronger current pulls the square apart. Ava has a separate test for the coffee itself.',
            verdict: 'Speed costs flavour.',
        },
        {
            title: 'A gentler stir.',
            setup: 'Ava wants the flavour back. Theo slows the stirrer below the speed of the original cup.',
            edge: 'One corner hangs on. Has the current lost the strength to lift the last few grains?',
            verdict: 'The grit returns.',
        },
        {
            title: 'A cooler cup.',
            setup: 'What if someone lets the coffee sit? Theo restores the middle settings and lowers the temperature.',
            edge: 'The square is still visible when the hotter cup was already clear. Max checks the residue.',
            verdict: 'Heat matters.',
        },
        {
            title: 'One more cup.',
            setup: 'Mira asks for a repeat of trial two. Could the smoothest balanced result have been a fluke?',
            edge: 'Theo watches the outline fade. He is looking for a repeatable time, even if it takes longer.',
            verdict: 'Out of the model.',
        },
    ];
    function tellStory() {
        const { trial, batch, tick } = cue;
        const title = $('benchHeading');
        const { number, stage, name, decision, question } = trial;
        const label = number ? 'Trial ' + number + ' / 6' : 'Reference cup';
        const setting = settingChange(trial, batch);
        const chapter = chapters[number];
        const headings = {
            brief: chapters[0].title,
            brew: chapter.title,
            press: 'Press the square.',
            release: 'The drop.',
            mix: 'Watch the swirl.',
            analyse: 'Check for grit.',
            taste: 'Compare flavour.',
            decide: chapter.verdict,
        };
        setText($('batchName'), label);
        if (title.dataset.tick !== String(tick)) {
            title.dataset.tick = tick;
            title.textContent = headings[stage];
            if (!reducedMotion.matches)
                title.animate?.(
                    [
                        { opacity: 0.65, transform: 'translateY(4px)' },
                        { opacity: 1, transform: 'none' },
                    ],
                    { duration: 370, easing: 'ease-out' }
                );
        }
        const secondHalf = cue.phase >= 0.5;
        const reference = referenceFor(batch) || batch;
        const mixChange = trial.variable === 'stirRateRpm';
        const note = {
            brief: secondHalf
                ? 'Theo clocks ' +
                  batch.seconds +
                  ' seconds in the model. Mira suspects the square is pressed too tightly.'
                : 'Can Mira and Theo get a FUSE creatine square to disappear into coffee without leaving grit?',
            brew: secondHalf ? question : chapter.setup,
            press:
                trial.variable === 'compressionKpa'
                    ? name +
                      ' · ' +
                      setting +
                      '. Jules keeps the same amount of creatine in the mould.'
                    : 'Jules presses the same square at ' +
                      batch.compressionKpa +
                      ' kPa. ' +
                      (mixChange
                          ? 'Only the stirring speed changes.'
                          : number === 5
                            ? 'Only the coffee temperature changes.'
                            : 'The team repeats the settings from trial two.'),
            release: secondHalf
                ? 'Contact. Theo starts timing. Watch the edges of the square.'
                : 'Pipette centres the square over the ' +
                  batch.temperatureC +
                  '°C coffee. The clock starts on contact.',
            mix: secondHalf
                ? chapter.edge
                : (mixChange
                      ? 'Stirring speed ' + setting + '. '
                      : 'The stirrer runs at ' + batch.stirRateRpm + ' rpm. ') +
                  'Theo stops the clock when the outline disappears.',
            analyse: secondHalf
                ? 'Grit ' +
                  reference.grit +
                  ' → ' +
                  batch.grit +
                  ' out of 100. Lower means a smoother cup.'
                : 'Max checks the flecks. The square took ' +
                  batch.seconds +
                  ' seconds to break up, compared with ' +
                  reference.seconds +
                  ' seconds.',
            taste: secondHalf
                ? 'Flavour ' +
                  reference.taste +
                  ' → ' +
                  batch.taste +
                  ' out of 100. Higher means closer to plain coffee.'
                : 'Ava and Nina compare the flavour score with plain coffee. Would a blind tasting agree?',
            decide: secondHalf ? trial.nextStep : decision,
        };
        const line = state.data.conversations[0].lines.find(item => item.speakerId === cue.speaker);
        const spoken =
            $('sound').getAttribute('aria-pressed') === 'true' && $('voices').checked && line;
        const speaker = getAgent(cue.speaker)
            ?.name.replace(/^Dr[.] /, '')
            .split(' ')[0];
        const text = spoken ? speaker + ' — ' + line.text : note[stage];
        setText($('benchStory'), text);
        $('benchResults').hidden = !state.data.complete;
    }

    function setSpace(useBench) {
        atBench = useBench;
        document.body.classList.toggle('at-bench', atBench);
        $('benchStage').hidden = $('benchMenu').hidden = $('roomEntry').hidden = !atBench;
        els.labViewport.hidden = $('roomViews').hidden = $('returnBench').hidden = atBench;
        if (atBench) {
            setFollowing(false);
            els.agentFocus.hidden = true;
            setWalking(false);
            if (benchOpen) exitReplay();
            scene?.setActive(false);
            benchImport ??= import('/js/generated/bench.js')
                .then(({ mountBench }) => {
                    bench = mountBench($('benchStage'), writeTime);
                    updateBench();
                })
                .catch(() => {
                    $('benchStage').classList.add('static-bench');
                    $('benchGlass').src = '/assets/lab/bench/glass-small.webp';
                });
        } else {
            bench?.suspend();
            setView(true);
            if (scene && !reducedMotion.matches && state.isRunning) scene.view('tour');
        }
    }
    function bindBench() {
        const slider = $('benchProgress');
        const caption = $('seekCaption');
        const describe = () => {
            const value = slider.valueAsNumber;
            const tick = Math.min(42, Math.floor(value / stepSeconds));
            const stage = tick ? steps[(tick - 1) % 7] : 'Reference cup';
            const label = (tick ? 'Trial ' + Math.ceil(tick / 7) + ' · ' : '') + stage;
            caption.hidden = false;
            caption.textContent = label;
            slider.setAttribute('aria-valuetext', minutes(value) + ' · ' + label);
            setText($('benchTime'), minutes(value));
            $('played').style.transform = 'scaleX(' + value / slider.max + ')';
        };
        function preview() {
            if (!seeking) {
                freezeClock();
                syncVoice(false);
                seeking = true;
                updateBench();
            }
            describe();
            const position = slider.valueAsNumber / stepSeconds;
            const tick = Math.min(42, Math.floor(position));
            const stage = tick ? steps[(tick - 1) % 7].toLowerCase() : 'brief';
            // Scrub the physical pose locally. Read the new trial and its
            // exact measurements only when the gesture finishes.
            const batch = state.data.batchResults.find(
                item => item.batchId === 'B-' + (400 + Math.ceil(tick / 7))
            );
            bench?.update(
                {
                    tick,
                    trial: { stage },
                    phase: position - tick,
                    duration: stepSeconds,
                    batch: batch || cue.batch,
                },
                false
            );
        }
        function commit() {
            if (!seeking) return;
            clearTimeout(seekTimer);
            caption.hidden = true;
            const value = slider.valueAsNumber;
            const tick = Math.min(42, Math.floor(value / stepSeconds));
            seeking = false;
            if (tick === cue.tick) {
                elapsed = (value - tick * stepSeconds) * 1000;
                updateControls();
                scheduleTick();
                return;
            }
            requestState('seek', { tick, offset: (value - tick * stepSeconds) * 1000 });
        }
        slider.addEventListener('input', preview);
        slider.addEventListener('change', () => {
            // Holding an arrow key should make at most one request per gesture.
            clearTimeout(seekTimer);
            seekTimer = setTimeout(commit, 140);
        });
        slider.addEventListener('pointerup', () => {
            // A round trip to the original value can omit the change event.
            if (seeking) {
                clearTimeout(seekTimer);
                seekTimer = setTimeout(commit, 140);
            }
        });
        slider.addEventListener('pointercancel', () => {
            clearTimeout(seekTimer);
            seeking = false;
            caption.hidden = true;
            scheduleTick();
        });
        $('benchPause').onclick = () => {
            if (state.data.complete && elapsed >= TICK_INTERVAL_MS && !state.isRunning) {
                state.isRunning = true;
                requestState('seek', { tick: 0, offset: 0 });
            } else els.toggleWorld.click();
        };
        $('benchMenu').onclick = () => els.openNotebook.click();
        $('benchResults').onclick = () => els.reviewResults.click();
        $('exploreRoom').onclick = () => {
            if (state.isBusy || !state.data?.stations) return;
            els.labNotebook.close();
            setSpace(false);
            render();
            updateControls();
            prepareScene();
            scheduleTick();
            $('returnBench').focus({ preventScroll: true });
        };
        $('returnBench').onclick = () => {
            setSpace(true);
            tellStory();
            updateControls();
            scheduleTick();
            $('benchMenu').focus({ preventScroll: true });
        };
        new MutationObserver(() => {
            if (atBench && cue) tellStory();
        }).observe($('sound'), { attributes: true, attributeFilter: ['aria-pressed'] });
        $('voices').addEventListener('change', () => {
            if (atBench && cue) tellStory();
        });
    }

    function init() {
        cacheElements();
        bindEvents();
        bindView();
        bindNotebook();
        bindBench();
        setSpace(atBench);
        requestState();
        prepareScene();
    }

    document.addEventListener('DOMContentLoaded', init);
})();
