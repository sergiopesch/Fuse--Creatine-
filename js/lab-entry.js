// Fetch the active controller while styles and sound are still loading.
// The deferred sound bus must see the original DOM before the pilot mounts.
(async () => {
    const view = new URLSearchParams(location.search).get('view');
    const archive = view === 'bench' || view === 'archive';
    const ready =
        document.readyState === 'complete'
            ? Promise.resolve()
            : new Promise(resolve => {
                  document.addEventListener('DOMContentLoaded', resolve, { once: true });
                  // A late async script can miss DOMContentLoaded.
                  window.addEventListener('load', resolve, { once: true });
              });
    const script = document.createElement('link');
    script.rel = 'modulepreload';
    script.href = archive ? '/js/research-lab.js' : '/js/generated/pilot.js';
    script.fetchPriority = 'high';
    document.head.append(script);
    try {
        if (archive) {
            // Start both downloads together, but wait for the layout before
            // the archive can measure its stage or allocate a WebGL buffer.
            await new Promise((resolve, reject) => {
                const sheet = document.createElement('link');
                sheet.rel = 'stylesheet';
                sheet.href = '/css/research-lab.css';
                sheet.onload = resolve;
                sheet.onerror = reject;
                document.head.append(sheet);
            });
        }
        await ready;
        if (!archive) document.body.classList.add('on-shift');
        const controller = await import(script.href);
        if (!archive) controller.mount();
        document.body.classList.remove('lab-loading');
        document.getElementById('shiftError').remove();
    } catch (error) {
        await ready;
        console.error(error);
        const failure = document.getElementById('shiftError');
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
