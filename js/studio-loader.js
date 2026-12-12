// The photograph stays usable even if the browser cannot load the optional 3D scene.
(() => {
    const byId = id => document.getElementById(id);
    const modal = byId('blockStudio');
    const live = byId('liveShot');
    const hero = byId('hero');
    const photo = byId('campaign');
    const stage = byId('studioStage');
    const status = byId('studioStatus');
    const controls = byId('studioControls');
    const poster = byId('studioPoster');
    const plate = byId('coffeePlate');
    let studio;
    let pending;
    let failed = false;
    let usePlate = false;

    function showStill() {
        failed = true;
        live.classList.remove('ready');
        modal.classList.remove('interactive');
        controls.hidden = true;
        poster.hidden = false;
        status.textContent =
            'Showing the studio render. Interactive 3D is unavailable on this device.';
    }

    function position() {
        live.hidden = modal.open || !photo.src.endsWith('/fuse-coffee.webp');
        if (!studio || failed) return;
        studio.present(modal.open);
        modal.classList.toggle('interactive', modal.open);
        controls.hidden = !modal.open;
        poster.hidden = modal.open;
        if (modal.open) status.textContent = 'Drag to rotate or use the arrow keys';
    }

    function load() {
        if (!pending) {
            pending = import('/js/generated/studio.js')
                .then(module => module.createStudio(showStill))
                .then(viewer => {
                    studio = viewer;
                    position();
                })
                .catch(showStill);
        }
        return pending;
    }
    async function enhanceHero() {
        if (failed || usePlate) return;
        usePlate = true;
        plate.src = '/assets/models/coffee-studio.webp';
        try {
            await Promise.all([plate.decode(), load()]);
            if (studio && !failed) {
                live.classList.add('ready');
                studio.resize();
            }
        } catch {
            // If only the backdrop is unavailable the standalone viewer still works.
            live.classList.remove('ready');
        }
    }

    for (const trigger of document.querySelectorAll('[data-studio]')) {
        trigger.addEventListener('click', () => {
            if (!poster.hasAttribute('src')) poster.src = '/assets/models/block-800.webp';
            modal.showModal();
            position();
            load();
        });
    }
    byId('closeStudio').addEventListener('click', () => modal.close());
    modal.addEventListener('close', position);
    photo.addEventListener('load', () => {
        live.hidden = modal.open || !photo.src.endsWith('/fuse-coffee.webp');
        if (!live.hidden && studio) studio.resize();
    });
    if (
        !navigator.connection?.saveData &&
        matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)')
            .matches
    ) {
        hero.addEventListener('pointermove', enhanceHero, { once: true });
    }
    stage.addEventListener('dragstart', event => event.preventDefault());
})();
