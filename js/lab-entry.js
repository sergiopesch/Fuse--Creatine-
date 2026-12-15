// Defer until the shared canvas, controls and sound bus exist. The live
// floor never needs the archive's timeline, map or scripted bench.
(async () => {
    const view = new URLSearchParams(location.search).get('view');
    const archive = view === 'bench' || view === 'archive';
    const body = document.body;
    const failure = document.getElementById('shiftError');
    try {
        if (archive) {
            // Start both downloads together, but wait for the layout before
            // the archive can measure its stage or allocate a WebGL buffer.
            const script = document.createElement('link');
            script.rel = 'modulepreload';
            script.href = '/js/research-lab.js';
            document.head.append(script);
            await new Promise((resolve, reject) => {
                const sheet = document.createElement('link');
                sheet.rel = 'stylesheet';
                sheet.href = '/css/research-lab.css';
                sheet.onload = resolve;
                sheet.onerror = reject;
                document.head.append(sheet);
            });
            await import(script.href);
        } else {
            body.classList.add('on-shift');
            const floor = await import('/js/generated/pilot.js');
            floor.mount();
        }
        body.classList.remove('lab-loading');
        failure.remove();
    } catch (error) {
        console.error(error);
        if (archive) {
            const link = failure.querySelector('a');
            link.href = '/research-lab';
            link.textContent = 'Open the interactive lab';
        }
        failure.hidden = false;
    } finally {
        document.getElementById('labRetry').remove();
    }
})();
