(function () {
    'use strict';

    const API_URL = '/api/research-lab';
    const TICK_INTERVAL_MS = 8500;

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

    const defaultCharacterProfile = {
        skin: '#c99b78',
        hair: '#171a1c',
        coat: '#f4f1e9',
        sleeve: '#ece8dd',
        trousers: '#15191d',
        shoes: '#101214',
        accent: null,
        glasses: '#d6f5ff',
        hairStyle: 'cap',
        accessory: 'none',
        detail: 'badge',
    };

    const characterProfiles = {
        mira: {
            asset: 'assets/lab/characters/mira-solvay.svg',
            skin: '#b8795d',
            hair: '#191416',
            coat: '#f7f2e9',
            sleeve: '#efe8db',
            trousers: '#252b31',
            shoes: '#101214',
            accent: '#ff3b30',
            glasses: '#bcefff',
            hairStyle: 'bob',
            accessory: 'goggles-vial',
            detail: 'capsule',
        },
        theo: {
            asset: 'assets/lab/characters/theo-roast.svg',
            accent: '#c58b59',
        },
        ava: {
            asset: 'assets/lab/characters/ava-palate.svg',
            accent: '#f5b56b',
        },
        max: {
            asset: 'assets/lab/characters/max-flux.svg',
            accent: '#44d7b6',
        },
        nina: {
            asset: 'assets/lab/characters/nina-claims.svg',
            accent: '#8fb8ff',
        },
        jules: {
            asset: 'assets/lab/characters/jules-batch.svg',
            accent: '#b890ff',
        },
        pipette: {
            asset: 'assets/lab/characters/pipette.svg',
            accent: '#d7ed69',
        },
    };

    const state = {
        data: null,
        selectedAgentId: 'mira',
        isRunning: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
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

    function safeCharacterAsset(value) {
        const asset = String(value || '');
        return /^assets\/lab\/characters\/[a-z0-9-]+\.svg$/i.test(asset) ? asset : '';
    }

    function resolveCharacterProfile(agent) {
        const custom = characterProfiles[agent.id] || {};
        const profile = {
            ...defaultCharacterProfile,
            ...custom,
            ...(agent.character || {}),
        };
        profile.accent = profile.accent || agent.color || defaultCharacterProfile.accent;
        return profile;
    }

    function characterStyle(profile) {
        return [
            ['--char-skin', safeHex(profile.skin, defaultCharacterProfile.skin)],
            ['--char-hair', safeHex(profile.hair, defaultCharacterProfile.hair)],
            ['--char-coat', safeHex(profile.coat, defaultCharacterProfile.coat)],
            ['--char-sleeve', safeHex(profile.sleeve, defaultCharacterProfile.sleeve)],
            ['--char-trousers', safeHex(profile.trousers, defaultCharacterProfile.trousers)],
            ['--char-shoes', safeHex(profile.shoes, defaultCharacterProfile.shoes)],
            ['--char-accent', safeHex(profile.accent, '#ff3b30')],
            ['--char-glasses', safeHex(profile.glasses, defaultCharacterProfile.glasses)],
        ]
            .map(([name, value]) => `${name}: ${value}`)
            .join('; ');
    }

    function labCharacterMarkup(agent, variant = 'world') {
        const safeName = escapeHtml(agent.name);
        const profile = resolveCharacterProfile(agent);
        const hairStyle = safeToken(profile.hairStyle, defaultCharacterProfile.hairStyle);
        const accessory = safeToken(profile.accessory, defaultCharacterProfile.accessory);
        const detail = safeToken(profile.detail, defaultCharacterProfile.detail);
        const asset = safeCharacterAsset(profile.asset);
        if (asset) {
            return `
                <span class="lab-character lab-character-${variant} lab-character-sprite" style="${characterStyle(profile)}" aria-label="${safeName}">
                    <span class="lab-character-shadow"></span>
                    <img class="lab-character-image" src="${asset}" alt="" decoding="async" draggable="false" />
                </span>
            `;
        }
        return `
            <span class="lab-character lab-character-${variant} character-hair-${hairStyle} character-accessory-${accessory} character-detail-${detail}" style="${characterStyle(profile)}" aria-label="${safeName}">
                <span class="lab-character-shadow"></span>
                <span class="lab-character-head"></span>
                <span class="lab-character-hair"></span>
                <span class="lab-character-face"></span>
                <span class="lab-character-glasses"></span>
                <span class="lab-character-body">
                    <span class="lab-character-lapel"></span>
                    <span class="lab-character-badge"></span>
                </span>
                <span class="lab-character-arm left"></span>
                <span class="lab-character-arm right"></span>
                <span class="lab-character-leg left"></span>
                <span class="lab-character-leg right"></span>
                <span class="lab-character-tool"></span>
            </span>
        `;
    }

    function formatClock(value) {
        return `Tick ${String(value || 0).padStart(3, '0')}`;
    }

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, Number(value) || 0));
    }

    function stableSeed(value) {
        return String(value)
            .split('')
            .reduce((sum, char) => sum + char.charCodeAt(0), 0);
    }

    function motionFor(agentId, labClock = 0) {
        const seed = stableSeed(agentId);
        const walkDuration = 920 + (seed % 9) * 170;
        const stepDuration = 620 + (seed % 6) * 120;
        return {
            walkDuration,
            stepDuration,
            travelDuration: 1800 + (seed % 8) * 260,
            delay: -((seed * 41 + labClock * 97) % walkDuration),
            stepDelay: -((seed * 67 + labClock * 53) % stepDuration),
        };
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
        const paused = !state.isRunning || unavailable || els.resetDialog.open;
        document.body.classList.toggle('world-paused', paused);
        document.body.classList.toggle('world-error', state.failed);
        els.advanceWorld.disabled = els.resetWorld.disabled = state.isBusy || unavailable;
        if (complete) els.advanceWorld.disabled = true;
        els.retryWorld.disabled = state.isBusy;
        els.toggleWorld.disabled = unavailable || complete;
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
    }

    // Schedule from the end of each request. Never replay a failed write.
    function scheduleTick() {
        clearTimeout(state.timer);
        if (
            state.isRunning &&
            !state.failed &&
            !state.isBusy &&
            !document.hidden &&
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
            if (state.failed) {
                els.labError.hidden = true;
                els.toggleWorld.disabled = false;
                els.toggleWorld.focus();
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
    }

    // Preserve the buttons across ticks so keyboard focus and position transitions survive.
    function renderAgents() {
        const conversation = state.data.conversations?.[0];
        const agents = state.data.agents;
        els.agentCount.textContent = String(agents.length);
        els.stationGrid.innerHTML = renderReplayBeacons() + renderInteractionLink(conversation);
        for (const container of [els.agentRoster, els.agentLayer]) {
            const onMap = container === els.agentLayer;
            const buttons = Array.from(container.children);
            agents.forEach((agent, index) => {
                let button = buttons[index];
                if (!button || button.dataset.agent !== agent.id) {
                    const next = document.createElement('button');
                    next.type = 'button';
                    next.className = onMap ? 'world-agent' : 'agent-card';
                    next.dataset.agent = agent.id;
                    next.setAttribute('aria-controls', 'agentNotebook');
                    if (onMap) next.setAttribute('aria-label', agent.name + ', ' + agent.role);
                    next.innerHTML = onMap
                        ? '<span class="world-agent-core">' + labCharacterMarkup(agent) + '</span>'
                        : '<span class="agent-avatar" aria-hidden="true">' +
                          labCharacterMarkup(agent, 'portrait') +
                          '</span><span class="agent-info"><strong>' +
                          escapeHtml(agent.name) +
                          '</strong><span>' +
                          escapeHtml(agent.role) +
                          '</span></span>';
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
                const x = clamp(agent.x, 4, 96);
                const y = clamp(agent.y, 4, 96);
                const target = getStation(agent.targetStationId) || getStation(agent.stationId);
                const motion = agent.motion || motionFor(agent.id, state.data.labClock);
                const properties = {
                    '--x': x,
                    '--y': y,
                    '--depth': Math.round(y),
                    '--facing': target && target.x + target.w / 2 < x - 1 ? -1 : 1,
                    '--step-duration': clamp(motion.stepDuration, 520, 1500) + 'ms',
                    '--travel-duration': clamp(motion.travelDuration, 1400, 4200) + 'ms',
                    '--walk-delay': clamp(motion.delay, -1600, 0) + 'ms',
                    '--step-delay': clamp(motion.stepDelay, -1200, 0) + 'ms',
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

    function renderInteractionLink(conversation) {
        if (!conversation) return '';
        const from = getAgent(conversation.from);
        const to = getAgent(conversation.to);
        if (!from || !to) return '';

        const x1 = clamp(from.x, 4, 96);
        const y1 = clamp(from.y, 4, 96);
        const x2 = clamp(to.x, 4, 96);
        const y2 = clamp(to.y, 4, 96);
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
        const station = getStation(agent?.stationId);
        if (!agent) return;

        els.focusAgent.textContent = [agent.name, station?.name].filter(Boolean).join(' · ');
        if (els.selectedAgentName.textContent !== agent.name) $('agentNotebook').scrollTop = 0;
        els.focusIntent.textContent = agent.intent;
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
            : state.data.mission;
        els.activeExperiment.textContent = current.title || 'No current experiment';
        els.experimentMeta.textContent = [
            station?.name,
            current.hypothesisId,
            batch,
            progress + '%',
        ]
            .filter(Boolean)
            .join('  /  ');
        els.evidenceGate.hidden = !current.evidenceLevel || current.evidenceLevel === 'Simulation';
        els.evidenceGate.textContent = current.evidenceLevel || '';
        els.activeDispute.textContent = state.data.disputes?.[0]?.title || 'None';
        els.guardrailText.textContent = state.data.guardrail;
        els.experimentProgress.style.width = progress + '%';
        els.experimentProgress.parentElement.setAttribute('aria-valuenow', String(progress));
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
        for (const container of [els.agentRoster, els.agentLayer]) {
            container.addEventListener('click', event => {
                const button = event.target.closest('[data-agent]');
                if (!button) return;
                state.selectedAgentId = button.dataset.agent;
                updateSelection();
            });
        }
        document.addEventListener('visibilitychange', scheduleTick);
    }

    function init() {
        cacheElements();
        bindEvents();
        requestState();
    }

    document.addEventListener('DOMContentLoaded', init);
})();
