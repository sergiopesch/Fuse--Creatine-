// The motion switch on the homepage is remembered here too. A saved choice
// wins over the system setting. js/pacing.js writes the same key.
const system = matchMedia('(prefers-reduced-motion: reduce)');

function saved() {
    try {
        return localStorage.getItem('fuse_motion');
    } catch {
        return null;
    }
}

// Same shape as a MediaQueryList, so renderers can read or watch it.
export const still = Object.assign(new EventTarget(), { matches: false });

function sync() {
    const choice = saved();
    const matches = choice === 'reduce' || choice === 'full' ? choice === 'reduce' : system.matches;
    document.documentElement.classList.toggle('still', matches);
    if (matches === still.matches) return;
    still.matches = matches;
    still.dispatchEvent(new Event('change'));
}
sync();
system.addEventListener('change', sync);
// Another tab can change the choice while the lab is open.
window.addEventListener('storage', event => {
    if (event.key === 'fuse_motion' || event.key === null) sync();
});
