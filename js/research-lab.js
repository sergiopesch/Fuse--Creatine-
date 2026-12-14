(function () {
    'use strict';

    const API_URL = '/api/research-lab';
    const TICK_INTERVAL_MS = 8500;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    const metricLabels = {
        dissolve: 'Dissolve',
        taste: 'Taste',
        mouthfeel: 'Texture',
        dose: 'Dose',
        heat: 'Heat',
        make: 'Make',
        claims: 'Claims',
    };

    const metricColors = {
        dissolve: '#44d7b6',
        taste: '#f5b56b',
        mouthfeel: '#ffb1c5',
        dose: '#ff3b30',
        heat: '#d7ed69',
        make: '#b890ff',
        claims: '#8fb8ff',
    };

    let scene;
    let loadingScene = false;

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

    function setView(threeD) {
        els.labWorld.classList.remove('has-cover');
        els.labWorld.classList.toggle('has-scene', threeD);
        els.viewControls.hidden = els.cameraActions.hidden = !threeD;
        $('director').hidden = !threeD || reducedMotion.matches;
        if (!threeD && els.labScene.dataset.camera === 'tour') scene?.view('home');
        els.modeButton.hidden = !scene;
        $('inspect').hidden = !threeD || !state.data?.batchResults?.length;
        els.modeButton.textContent = threeD ? '2D map' : '3D lab';
        els.viewStatus.textContent = threeD ? '3D lab · Drag to orbit' : 'Lab map';
        if (scene) scene.setActive(threeD);
        if (!threeD) {
            const map = els.labWorld.querySelector('.lab-world-map');
            if (!map.src) map.src = map.dataset.src;
            for (const label of els.agentLayer.children) label.hidden = false;
        } else if (!els.agentFocus.hidden) {
            scene.view('focus', state.selectedAgentId);
        }
    }

    function updateScene() {
        if (!scene || !state.data) return;
        scene.update(
            state.data,
            state.selectedAgentId,
            !document.body.classList.contains('world-paused')
        );
    }

    async function prepareScene() {
        if (loadingScene) return;
        loadingScene = true;
        els.viewStatus.textContent = 'Loading 3D lab…';
        function fallback() {
            scene = null;
            exitReplay();
            setView(false);
            scheduleTick();
            els.viewStatus.textContent = 'Lab map · 3D unavailable';
        }
        try {
            if (!window.WebGL2RenderingContext) return fallback();
            const { mountLab } = await import('/js/generated/lab.js');
            scene = await mountLab(els.labScene, Array.from(els.agentLayer.children), fallback);
            updateScene();
            setView(true);
            if (state.isRunning && els.agentFocus.hidden && !reducedMotion.matches) {
                scene.view('tour');
            }
            scheduleTick();
        } catch (error) {
            console.warn('[Lab view]', error.message);
            fallback();
        }
    }

    const experiments = {
        'Hot coffee disappearance run': 'Coffee dispersion',
        'Tongue-cleanliness panel': 'Mouthfeel test',
        'Carrier ratio screen': 'Mixing ratios',
        'Dose integrity audit': 'Portion consistency',
        'Claims boundary review': 'Evidence review',
        'Pilot cube feasibility check': 'Block strength',
        'FTO constrained taste screen': 'Flavour test',
    };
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
    function renderMonitor() {
        const { currentExperiment: test, batchResults, labClock, complete } = state.data;
        const batch = batchResults[0];
        const lead = getAgent(test.leadAgentId);
        $('stepCount').textContent = String(labClock).padStart(2, '0') + ' / 42';
        $('leader').hidden = !lead || complete;
        if (lead) {
            $('leadPhoto').src = portraitPath(lead.id);
            $('leadName').textContent = lead.name;
        }
        if (complete) setFollowing(false);
        if (following && lead && lead.id !== state.selectedAgentId) followLead();
        const percent = Math.round((labClock / 42) * 100);
        els.experimentProgress.style.width = percent + '%';
        els.experimentProgress.parentElement.setAttribute('aria-valuenow', String(percent));
        $('metrics').hidden = !batch;
        if (!batch) return;
        $('readTime').textContent = batch.seconds + ' s';
        $('readGrit').textContent = batch.grit + '/100';
        $('readTaste').textContent = batch.taste + '/100';
        $('batchId').textContent = batch.batchId;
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
        scene?.sampleAt(t / Number(slider.max));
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
    function inspect() {
        if (!scene || state.isBusy || benchOpen) return;
        const [current] = state.data.batchResults;
        if (!current) return;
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
        chooseBatch(0);
        $('replay').focus();
    }
    function chooseBatch(index) {
        stopReplay();
        const current = state.data.batchResults[index];
        const previous = state.data.batchResults[index + 1];
        $('sampleTime').max = current.seconds;
        const delta = previous ? Math.round(10 * (current.seconds - previous.seconds)) / 10 : 0;
        $('comparisonText').textContent = previous
            ? (delta === 0
                  ? 'Same time as '
                  : Math.abs(delta) + ' s ' + (delta > 0 ? 'slower' : 'faster') + ' than ') +
              previous.batchId +
              ' · Grit ' +
              current.grit +
              ' · Taste ' +
              current.taste
            : 'Oldest batch · Grit ' + current.grit + ' · Taste ' + current.taste;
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
            scene.view('home');
        }
        updateControls();
        scheduleTick();
        if (scene) $('inspect').focus();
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
        $('inspect').onclick = inspect;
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

    function bindView() {
        bindMonitor();
        const director = $('director');
        els.labScene.addEventListener('labcamera', ({ detail }) => {
            director.setAttribute('aria-pressed', String(detail.mode === 'tour'));
        });
        director.addEventListener('click', () => {
            const active = els.labScene.dataset.camera === 'tour';
            setFollowing(false);
            els.agentFocus.hidden = true;
            scene?.view(active ? 'home' : 'tour');
        });
        els.fullscreenPlayback.addEventListener('click', () => els.toggleWorld.click());
        els.modeButton.addEventListener('click', () =>
            setView(!els.labWorld.classList.contains('has-scene'))
        );
        els.labelsButton.addEventListener('click', () => {
            const hidden = els.labWorld.classList.toggle('hide-names');
            els.labelsButton.setAttribute('aria-pressed', String(!hidden));
        });
        document.querySelectorAll('[data-view]').forEach(button => {
            button.addEventListener('click', () => {
                const action = button.dataset.view;
                if (action === 'home' || action === 'overhead') {
                    setFollowing(false);
                    els.agentFocus.hidden = true;
                }
                scene?.view(action);
                if (els.labNotebook.open) els.labNotebook.close();
            });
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
        }
        els.openNotebook.addEventListener('click', () => open($('tabOverview')));
        $('openAgent').addEventListener('click', () => open($('tabTeam')));
        els.reviewResults.addEventListener('click', () => open($('tabResults')));
        $('closeNotebook').addEventListener('click', () => notebook.close());
        notebook.addEventListener('click', event => {
            if (event.target === notebook && event.clientX < notebook.getBoundingClientRect().left)
                notebook.close();
        });
        notebook.addEventListener('close', () => els.labViewport.before(els.labError));
        function overview() {
            setFollowing(false);
            els.agentFocus.hidden = true;
            scene?.view('home');
            els.agentRoster.querySelector('[aria-pressed="true"]')?.focus();
        }
        $('closeAgent').addEventListener('click', overview);
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && !notebook.open && !els.agentFocus.hidden) overview();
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
    function mapPositions(agents) {
        const positions = new Map();
        const gap = window.innerWidth <= 640 ? 12 : 8;
        for (const agent of agents) {
            const x = clamp(agent.x, gap / 2, 100 - gap / 2);
            const y = clamp(agent.y, gap / 2, 100 - gap / 2);
            let point = { x, y };
            for (const prior of positions.values()) {
                const dx = point.x - prior.x;
                const dy = (point.y - prior.y) * 0.76;
                const d = Math.hypot(dx, dy);
                if (d < gap) {
                    const angle = Math.atan2(dy, dx);
                    point = {
                        x: clamp(prior.x + gap * Math.cos(angle), gap / 2, 100 - gap / 2),
                        y: clamp(prior.y + (gap * Math.sin(angle)) / 0.76, gap / 2, 100 - gap / 2),
                    };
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
        els.fullscreenPlayback.disabled = els.toggleWorld.disabled =
            benchOpen || unavailable || complete;
        els.toggleWorld.textContent = complete ? 'Finished' : state.isRunning ? 'Pause' : 'Resume';
        const mode = state.failed
            ? 'Disconnected'
            : !state.data
              ? 'Connecting'
              : complete
                ? 'Complete'
                : paused
                  ? 'Paused'
                  : 'Running';
        if (els.worldMode.textContent !== mode) els.worldMode.textContent = mode;
        $('playbackText').textContent = benchOpen ? 'Paused' : els.toggleWorld.textContent;
        const playback = complete
            ? 'Simulation finished'
            : benchOpen
              ? 'Paused for batch replay'
              : els.toggleWorld.textContent + ' simulation';
        els.fullscreenPlayback.setAttribute('aria-label', playback);
        els.fullscreenPlayback.title = playback;
        updateScene();
    }

    // Schedule from the end of each request. Never replay a failed write.
    function scheduleTick() {
        clearTimeout(state.timer);
        if (
            state.isRunning &&
            !state.failed &&
            !state.isBusy &&
            !document.hidden &&
            !els.labWorld.classList.contains('has-cover') &&
            !benchOpen &&
            !els.resetDialog.open
        ) {
            state.timer = setTimeout(() => requestState('tick'), TICK_INTERVAL_MS);
        }
    }

    async function requestState(action = 'state') {
        if (state.isBusy) return;
        clearTimeout(state.timer);
        state.isBusy = true;
        updateControls();
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 15000);
        try {
            const read = action === 'state';
            const response = await fetch(read ? API_URL + '?action=state' : API_URL, {
                method: read ? 'GET' : 'POST',
                headers: read ? {} : { 'Content-Type': 'application/json' },
                body: read ? undefined : JSON.stringify({ action }),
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
            state.data = payload.data;
            if (state.data.complete) state.isRunning = false;
            if (!getAgent(state.selectedAgentId)) state.selectedAgentId = state.data.agents[0].id;
            render();
            prepareScene();
            if (state.failed) {
                els.labError.hidden = true;
                if (els.labNotebook.open) $('closeNotebook').focus();
                else els.openNotebook.focus();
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
                scene?.view('home');
                if (els.labNotebook.open) els.advanceWorld.focus();
            }
            scheduleTick();
        }
    }

    function updateSelection() {
        document.querySelectorAll('[data-agent]').forEach(button => {
            button.setAttribute(
                'aria-pressed',
                String(button.dataset.agent === state.selectedAgentId)
            );
        });
        renderSelectedAgent();
        if (scene) updateScene();
    }

    // Preserve the buttons across ticks so keyboard focus and position transitions survive.
    function renderAgents() {
        const conversation = state.data.conversations?.[0];
        const agents = state.data.agents;
        els.agentCount.textContent = String(agents.length);
        const points = mapPositions(agents);
        els.stationGrid.innerHTML =
            renderReplayBeacons() + renderInteractionLink(conversation, points);
        for (const container of [els.agentRoster, els.agentLayer, els.notebookRoster]) {
            const onMap = container === els.agentLayer;
            const buttons = Array.from(container.children);
            agents.forEach((agent, index) => {
                let button = buttons[index];
                if (!button || button.dataset.agent !== agent.id) {
                    const next = document.createElement('button');
                    next.type = 'button';
                    next.className = onMap ? 'world-agent' : 'agent-card';
                    next.dataset.agent = agent.id;
                    next.setAttribute(
                        'aria-controls',
                        container === els.notebookRoster ? 'selectedAgentDetail' : 'agentFocus'
                    );
                    next.setAttribute('aria-label', agent.name + ', ' + agent.role);
                    next.title = agent.name + ' · ' + agent.role;
                    next.innerHTML = onMap
                        ? '<span class="world-agent-core">' + labCharacterMarkup(agent) + '</span>'
                        : labCharacterMarkup(agent);
                    if (container === els.agentRoster) {
                        const label = document.createElement('span');
                        label.textContent = agent.name.replace(/^Dr[.] /, '').split(' ')[0];
                        next.append(label);
                    }
                    if (onMap) {
                        const name = document.createElement('span');
                        name.className = 'agent-name';
                        name.textContent = agent.name.replace(/^Dr\.\s+/, '').split(' ')[0];
                        next.append(name);
                    }
                    if (button) button.replaceWith(next);
                    else container.append(next);
                    button = next;
                }
                button.style.setProperty('--agent-color', safeHex(agent.color, '#ffffff'));
                const lead = state.data.currentExperiment?.leadAgentId === agent.id;
                button.classList.toggle('is-active', lead);
                if (!onMap) return;
                button.classList.toggle(
                    'is-speaking',
                    conversation?.from === agent.id || conversation?.to === agent.id
                );
                const { x, y } = points.get(agent.id);
                const properties = {
                    '--x': x,
                    '--y': y,
                    '--depth': Math.round(y),
                    '--travel-duration':
                        clamp(agent.motion?.travelDuration || 1800, 1400, 4200) + 'ms',
                };
                for (const [name, value] of Object.entries(properties))
                    button.style.setProperty(name, value);
            });
            buttons.slice(agents.length).forEach(button => button.remove());
        }
        updateSelection();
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
        const leading = hypotheses[0];
        els.leadScore.textContent = leading ? `${scoreAverage(leading.scores)}/100` : '--';

        els.missionStatus.textContent = 'Top score ' + els.leadScore.textContent;
        els.hypothesisList.innerHTML = hypotheses
            .map((hypothesis, index) => {
                const rows = Object.entries(metricLabels)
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

    function renderSelectedAgent() {
        const agent = getAgent(state.selectedAgentId) || state.data.agents[0];
        if (!agent) return;
        const partner = state.data.conversations?.[0]?.to;
        const active =
            agent.id === partner || agent.id === state.data.currentExperiment?.leadAgentId;
        const station = getStation(
            active ? state.data.currentExperiment.stationId : agent.stationId
        );

        const image = portraitPath(agent.id);
        if (els.profilePhoto.getAttribute('src') !== image) els.profilePhoto.src = image;
        els.profilePhoto.hidden = false;
        els.focusAgent.textContent = agent.name;
        $('focusRole').textContent = agent.role + ' · ' + (station?.name || 'Lab');
        if (els.selectedAgentName.textContent !== agent.name) $('agentNotebook').scrollTop = 0;
        els.focusIntent.textContent =
            state.data.currentExperiment.leadAgentId === agent.id
                ? state.data.disputes?.[0]?.title || agent.intent
                : experiments[agent.intent] || agent.intent;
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
                                <span>${escapeHtml(hypothesis?.id || 'LAB')}</span>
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

    function renderBatches() {
        els.dailyDiscoveryDetail.innerHTML = (state.data.batchResults || [])
            .map(
                batch => `
                <tr>
                    <th scope="row">${escapeHtml(batch.batchId)}</th>
                    <td>${escapeHtml(batch.seconds)} s</td>
                    <td>${escapeHtml(batch.grit)}</td>
                    <td>${escapeHtml(batch.taste)}</td>
                </tr>
            `
            )
            .join('');
    }

    function renderTopline() {
        const current = state.data.currentExperiment || {};
        const station = getStation(current.stationId);
        const batch = current.batchId;
        const progress = clamp(current.progress, 0, 100);
        els.labDay.textContent = 'Day ' + (state.data.labDay ?? '—');
        els.labClock.textContent = formatClock(state.data.labClock);
        els.missionText.textContent = state.data.complete
            ? 'Two simulated weeks complete. Review the results or reset to replay.'
            : 'Compare simulated batches to find which blocks disperse quickly without changing the taste or texture of coffee.';
        els.activeExperiment.textContent = state.data.complete
            ? 'Study complete'
            : experiments[current.title] || current.title || 'No current experiment';
        els.experimentLabel.hidden = !!state.data.complete;
        els.experimentReading.hidden = !!state.data.complete;
        els.completionLabel.hidden = !state.data.complete;
        els.reviewResults.hidden = !state.data.complete;
        els.experimentTitle.textContent = els.activeExperiment.textContent;
        els.progressText.textContent = progress + '%';
        els.experimentMeta.textContent = [station?.name, batch, 'Test progress ' + progress + '%']
            .filter(Boolean)
            .join('  /  ');
        els.evidenceGate.hidden = !current.evidenceLevel || current.evidenceLevel === 'Simulation';
        els.evidenceGate.textContent = current.evidenceLevel || '';
        els.activeDispute.textContent = state.data.disputes?.[0]?.title || 'None';
        els.guardrailText.textContent =
            'These simulations can suggest questions to test. They cannot establish how the product performs.';
        renderMonitor();
    }

    function render() {
        if (!state.data) return;
        renderTopline();
        renderAgents();
        renderHypotheses();
        renderConversations();
        renderMemories();
        renderQueue();
        renderFormulationBoard();
        renderDiscoveryReplay();
        renderBatches();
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
            state.isRunning = !state.isRunning;
            updateControls();
            scheduleTick();
        });
        els.resetWorld.addEventListener('click', () => {
            els.resetDialog.returnValue = '';
            els.resetDialog.showModal();
            updateControls();
            scheduleTick();
        });
        els.resetDialog.addEventListener('close', () => {
            if (els.resetDialog.returnValue === 'reset') {
                state.isRunning = false;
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
                state.selectedAgentId = button.dataset.agent;
                updateSelection();
                els.agentFocus.hidden = false;
                if (
                    container !== els.notebookRoster &&
                    event.detail === 0 &&
                    document.activeElement === button
                ) {
                    $('openAgent').focus();
                }
                if (els.labWorld.classList.contains('has-scene')) {
                    scene.view('focus', state.selectedAgentId);
                }
            });
        }
        document.addEventListener('visibilitychange', scheduleTick);
        reducedMotion.addEventListener('change', event => {
            $('director').hidden = event.matches || !els.labWorld.classList.contains('has-scene');
            if (!event.matches) return;
            stopReplay();
            state.isRunning = false;
            updateControls();
            scheduleTick();
        });
    }

    function init() {
        cacheElements();
        bindEvents();
        bindView();
        bindNotebook();
        requestState();
    }

    document.addEventListener('DOMContentLoaded', init);
})();
