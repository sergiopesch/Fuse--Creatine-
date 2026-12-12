// Only public pages on the production site load the optional Vercel scripts.
(() => {
    if (
        !['fusecreatine.com', 'www.fusecreatine.com', 'fuse-creatine.vercel.app'].includes(
            location.hostname
        )
    )
        return;
    const allowed = () => window.FuseConsent?.hasConsent('analytics');
    let started = false;
    function start() {
        if (started || !allowed()) return;
        started = true;
        for (const [key, path] of [
            ['va', 'insights'],
            ['si', 'speed-insights'],
        ]) {
            const queue = key + 'q';
            window[key] = function () {
                (window[queue] ||= []).push(arguments);
            };
            // Already-loaded scripts must also respect a later withdrawal.
            window[key]('beforeSend', event => (allowed() ? event : null));
            const script = document.createElement('script');
            script.src = '/_vercel/' + path + '/script.js';
            document.head.append(script);
        }
    }
    document.addEventListener('fuseConsentUpdate', start);
    start();
})();
