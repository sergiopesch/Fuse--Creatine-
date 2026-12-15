// The only persisted audio state is a visitor's choice for this tab.
(() => {
    const button = document.getElementById('sound');
    if (!button) return;
    if (!window.AudioContext) {
        button.hidden = true;
        return;
    }
    const product = document.getElementById('product');
    const science = document.getElementById('science');
    const counter = document.getElementById('stepCount');
    const key = 'fuse.sound';
    let audio, master, reflection, current, suspendTimer;
    let dialogue, voiceLevel, track, speaking, voicePan;
    let voiceEnabled = true;
    const recordings = new Map();
    let enabled = false;
    let noise, water, flow, placement;
    let frame = 0;
    let lastNote = -1;
    let lastPosition = scrollY;
    let lastTime = 0;

    // The home menu uses a stable toggle label. The lab also shows the state in text.
    const stateLabel = button.querySelector('span');
    function indicate() {
        const on = enabled && audio?.state === 'running';
        button.setAttribute('aria-pressed', String(on));
        if (stateLabel) {
            stateLabel.textContent = on ? 'Sound on' : 'Sound off';
            button.setAttribute('aria-label', stateLabel.textContent);
        }
    }

    // Breath, a slightly detuned open fifth, and an upper harmonic to carry
    // the chord on small phone speakers. Everything shares the same fade.
    function build() {
        audio = new AudioContext({ latencyHint: 'playback' });
        audio.onstatechange = () => {
            indicate();
            syncVoice();
        };
        master = audio.createGain();
        master.gain.value = 0;
        master.connect(audio.destination);
        reflection = audio.createDelay();
        reflection.delayTime.value = counter ? 0.068 : 0.19;
        const returnLevel = audio.createGain();
        returnLevel.gain.value = 0.19;
        reflection.connect(returnLevel).connect(master);

        function tone(hz, volume, drift) {
            const osc = audio.createOscillator();
            const gain = audio.createGain();
            osc.frequency.value = hz;
            gain.gain.value = volume;
            osc.connect(gain).connect(master);
            const swell = audio.createOscillator();
            const depth = audio.createGain();
            swell.frequency.value = drift;
            depth.gain.value = volume * 0.5;
            swell.connect(depth).connect(gain.gain);
            swell.start();
            osc.start();
        }
        tone(55, 0.07, 0.054);
        tone(110.18, 0.043, 0.093);
        tone(164.81, 0.031, 0.065);
        tone(counter ? 329.63 : 220, 0.014, 0.126);

        // Filtered stereo air brightens with the velocity of the falling block.
        const air = audio.createBufferSource();
        air.buffer = audio.createBuffer(2, audio.sampleRate * 3, audio.sampleRate);
        for (let i = 0; i < 2; i++) {
            const samples = air.buffer.getChannelData(i);
            for (let j = 0; j < samples.length; j++) samples[j] = Math.random() * 2 - 1;
        }
        air.loop = true;
        current = audio.createBiquadFilter();
        current.type = 'bandpass';
        current.frequency.value = counter ? 360 : 210;
        const level = audio.createGain();
        level.gain.value = 0.16;
        air.connect(current).connect(level).connect(master);
        if (counter) {
            voiceLevel = audio.createGain();
            voiceLevel.gain.value = 1.72;
            voicePan = audio.createStereoPanner();
            voiceLevel.connect(voicePan).connect(master);
            const room = audio.createGain();
            room.gain.value = 0.29;
            voicePan.connect(room).connect(reflection);
            noise = air.buffer;
            placement = audio.createStereoPanner();
            flow = audio.createGain();
            flow.gain.value = 0;
            water = audio.createBiquadFilter();
            water.type = 'bandpass';
            water.Q.value = 1.18;
            air.connect(water).connect(flow).connect(placement);
            placement.connect(master);
            placement.connect(reflection);
        }
        air.start();
    }

    // A short, inharmonic glass strike, or a rising resonance for a bubble.
    function strike(hz, liquid = false, pan = 0, volume = 1) {
        const t = audio.currentTime;
        if (t - lastNote < 0.15) return;
        lastNote = t;
        const position = audio.createStereoPanner();
        position.pan.value = pan;
        position.connect(master);
        position.connect(reflection);
        const length = liquid ? 0.16 : 1.5;
        for (const ratio of [1, 2.71]) {
            const osc = audio.createOscillator();
            const level = audio.createGain();
            osc.frequency.value = hz * ratio;
            if (liquid) osc.frequency.exponentialRampToValueAtTime(hz * ratio * 1.7, t + length);
            level.gain.setValueAtTime(0, t);
            level.gain.linearRampToValueAtTime(
                (volume * (liquid ? 0.07 : 0.043)) / ratio,
                t + 0.009
            );
            level.gain.exponentialRampToValueAtTime(0.0001, t + length);
            osc.connect(level).connect(position);
            osc.start(t);
            osc.stop(t + length);
        }
    }

    function scrollSound(now) {
        frame = 0;
        if (!enabled || document.hidden || audio.state !== 'running') return;
        const h = innerHeight;
        const turn = 1 - product.getBoundingClientRect().top / h;
        const dive = 1 - science.getBoundingClientRect().top / h;
        const dt = Math.min(90, Math.max(16, now - lastTime));
        const speed = Math.min(1, Math.abs(scrollY - lastPosition) / dt);
        lastTime = now;
        lastPosition = scrollY;
        if (turn <= 0 || dive >= 1) return;
        const wet = dive > 0;
        const stage = wet ? dive : turn;
        const t = audio.currentTime;
        const cutoff = current.frequency;
        cutoff.cancelScheduledValues(t);
        cutoff.setTargetAtTime(210 + speed * (wet ? 380 : 1780), t, 0.055);
        cutoff.setTargetAtTime(210, t + 0.09, 0.15);
        if (stage < 1 && speed > 0.06) {
            const note = [440, 554.37, 659.25, 830.61, 880][Math.floor(stage * 5)];
            // Match the screen position of the block through both arcs.
            const pan = (0.42 - stage * 0.84) * (wet ? -1 : 1);
            strike(wet ? note / 2 : note, wet, pan);
        }
    }

    // Only the active scene and its successor need decoding. The screenplay
    // and all performances are local. A delayed file never delays a step.
    function loadRecording(id) {
        if (!recordings.has(id)) {
            const file = fetch('/assets/lab/voices/' + id + '.mp3')
                .then(response => {
                    if (!response.ok) throw new Error('Voice unavailable');
                    return response.arrayBuffer();
                })
                .then(bytes => audio.decodeAudioData(bytes))
                .catch(() => {
                    recordings.delete(id);
                    return null;
                });
            recordings.set(id, file);
        }
        return recordings.get(id);
    }
    function silence() {
        if (!speaking) return;
        const now = audio.currentTime;
        speaking.volume.gain.setTargetAtTime(0, now, 0.009);
        speaking.source.stop(now + 0.045);
        speaking = null;
    }
    async function syncVoice() {
        if (!counter) return;
        const id = dialogue?.id;
        if (
            !enabled ||
            !voiceEnabled ||
            audio?.state !== 'running' ||
            document.hidden ||
            !dialogue?.playing ||
            !Number.isInteger(id) ||
            id < 0 ||
            id > 42
        ) {
            track = null;
            silence();
            return;
        }
        if (track === id) return;
        silence();
        track = id;
        for (const key of recordings.keys()) {
            if (key !== id && key !== id + 1) recordings.delete(key);
        }
        const buffer = await loadRecording(id);
        if (track !== id || !buffer || speaking) return;
        const offset = dialogue.position();
        if (offset >= buffer.duration) return;
        const source = audio.createBufferSource();
        source.buffer = buffer;
        const volume = audio.createGain();
        volume.gain.value = 0;
        volume.gain.setTargetAtTime(1, audio.currentTime, 0.022);
        source.connect(volume).connect(voiceLevel);
        source.start(0, offset);
        speaking = { source, volume };
        if (id < 42) loadRecording(id + 1);
    }
    if (counter) {
        const canvas = document.getElementById('labScene');
        const audible = () => enabled && !document.hidden && audio?.state === 'running';
        canvas.addEventListener('labvoice', e => {
            dialogue = e.detail;
            syncVoice();
        });
        const voices = document.getElementById('voices');
        voices.addEventListener('change', () => {
            voiceEnabled = voices.checked;
            syncVoice();
        });
        let immersed = false,
            latched = false,
            reading = false;
        canvas.addEventListener('labmix', ({ detail }) => {
            if (!audible()) return;
            const {
                pan,
                level,
                inlet,
                stir,
                impact,
                press = 0,
                scan = 0,
                presence,
                voicePan: facing,
            } = detail;
            voicePan.pan.setTargetAtTime(facing, audio.currentTime, 0.103);
            voiceLevel.gain.setTargetAtTime(1.72 * presence, audio.currentTime, 0.145);
            if (level && press > 0.72 && !latched) strike(129, false, pan, level * 1.55);
            if (level && scan > 0.55 && !reading) strike(812, false, pan, level * 0.64);
            latched = press > 0.72;
            reading = scan > 0.55;
            const now = audio.currentTime;
            placement.pan.setTargetAtTime(pan, now, 0.06);
            water.frequency.setTargetAtTime(420 + 1170 * inlet + 570 * impact, now, 0.06);
            flow.gain.cancelScheduledValues(now);
            flow.gain.setTargetAtTime(
                level * (0.22 * inlet + 0.11 * stir + 0.16 * impact + 0.09 * press),
                now,
                0.05
            );
            // A paused frame, map switch or lost GPU will stop sending mixes.
            flow.gain.setTargetAtTime(0, now + 0.16, 0.07);
            if (level && impact > 0.45 && !immersed) strike(316, true, pan, level * 1.65);
            immersed = impact > 0.45;
        });
        canvas.addEventListener('labfootstep', ({ detail }) => {
            if (!audible()) return;
            const now = audio.currentTime;
            const heel = audio.createBufferSource();
            const filter = audio.createBiquadFilter();
            const envelope = audio.createGain();
            const side = audio.createStereoPanner();
            heel.buffer = noise;
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(760, now);
            filter.frequency.exponentialRampToValueAtTime(92, now + 0.093);
            filter.Q.value = 3;
            side.pan.value = detail ? 0.33 : -0.33;
            envelope.gain.setValueAtTime(0, now);
            envelope.gain.linearRampToValueAtTime(0.49, now + 0.009);
            envelope.gain.exponentialRampToValueAtTime(0.0001, now + 0.21);
            heel.connect(filter).connect(envelope).connect(side);
            side.connect(master);
            side.connect(reflection);
            heel.start(now, Math.random() * 2, 0.22);
        });
    } else if (product && science) {
        window.addEventListener(
            'scroll',
            () => {
                if (enabled && !frame) frame = requestAnimationFrame(scrollSound);
            },
            { passive: true }
        );
    }

    function sync() {
        clearTimeout(suspendTimer);
        if (enabled && !document.hidden) {
            try {
                if (!audio) build();
                lastPosition = scrollY;
                audio.resume().catch(indicate);
                master.gain.setTargetAtTime(counter ? 0.37 : 0.56, audio.currentTime, 0.25);
            } catch {
                enabled = false;
                button.hidden = true;
            }
        } else if (audio) {
            master.gain.setTargetAtTime(0, audio.currentTime, 0.015);
            if (document.hidden) audio.suspend();
            else suspendTimer = setTimeout(() => audio.suspend(), 120);
        }
        indicate();
        syncVoice();
    }
    button.addEventListener('click', () => {
        enabled = button.getAttribute('aria-pressed') !== 'true';
        try {
            if (enabled) sessionStorage.setItem(key, '1');
            else sessionStorage.removeItem(key);
        } catch {
            // Storage may be disabled. Retain the choice for this page only.
        }
        sync();
    });
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('pageshow', () => {
        try {
            enabled = sessionStorage.getItem(key) === '1';
        } catch {
            // Leave the in-memory preference intact.
        }
        sync();
    });
    indicate();
})();
