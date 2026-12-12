(() => {
    'use strict';
    const byId = id => document.getElementById(id);
    const toggle = byId('mobileToggle');
    const menu = byId('mobileMenu');

    function setMenu(open) {
        menu.classList.toggle('is-open', open);
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
        if (open) menu.querySelector('a').focus({ preventScroll: true });
    }
    toggle.addEventListener('click', () => setMenu(!menu.classList.contains('is-open')));
    document.addEventListener('click', event => {
        if (!toggle.contains(event.target)) setMenu(false);
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && menu.classList.contains('is-open')) {
            setMenu(false);
            toggle.focus();
        }
    });
    document.addEventListener('focusin', event => {
        if (!menu.contains(event.target) && !toggle.contains(event.target)) setMenu(false);
    });
    window.matchMedia('(max-width: 820px)').addEventListener('change', () => setMenu(false));

    const photo = byId('campaign');
    const counter = byId('photoIndex');
    const shots = [
        [photo.src, photo.alt],
        ['/assets/fuse-block.webp', 'Close-up of the proposed FUSE block on roasted coffee beans'],
        ['/assets/fuse-beaker.webp', 'A FUSE concept block beside a glass beaker of coffee'],
    ];
    let current = 0;
    let requested = 0;
    async function showPhoto(step) {
        const index = (requested + step + shots.length) % shots.length;
        requested = index;
        const next = new Image();
        next.src = shots[index][0];
        try {
            await next.decode();
        } catch {
            if (requested === index) {
                counter.textContent = 'Photo unavailable';
                requested = current;
            }
            return;
        }
        if (requested !== index) return;
        current = index;
        photo.alt = shots[index][1];
        photo.src = next.src;
        counter.textContent = String(index + 1).padStart(2, '0') + ' / 03';
        photo.classList.add('reveal');
    }
    photo.addEventListener('animationend', () => photo.classList.remove('reveal'));
    byId('previousPhoto').addEventListener('click', () => showPhoto(-1));
    byId('nextPhoto').addEventListener('click', () => showPhoto(1));
    document.querySelector('.gallery').addEventListener('keydown', event => {
        if (event.key === 'ArrowLeft') showPhoto(-1);
        if (event.key === 'ArrowRight') showPhoto(1);
    });

    const range = byId('doseRange');
    function updateAmount() {
        byId('doseValue').textContent = range.value + ' g';
        byId('concentration').textContent = range.valueAsNumber / 0.25 + ' g/l';
        range.setAttribute('aria-valuetext', range.value + ' grams');
    }
    range.addEventListener('input', updateAmount);
    updateAmount();

    function openComparison() {
        if (location.hash === '#comparison') byId('comparison').open = true;
    }
    window.addEventListener('hashchange', openComparison);
    openComparison();

    const dialog = byId('waitlistModal');
    const form = byId('waitlistForm');
    const submit = byId('submitBtn');
    const error = byId('formError');
    const success = byId('successMessage');
    const label = submit.firstChild;
    const original = label.textContent;
    window.openWaitlist = () => {
        setMenu(false);
        dialog.showModal();
        if (success.hidden) form.elements.fullName.focus();
        else success.focus();
    };
    document.querySelectorAll('[data-updates]').forEach(trigger => {
        trigger.addEventListener('click', window.openWaitlist);
    });
    dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => {
        if (event.target !== dialog) return;
        const rect = dialog.getBoundingClientRect();
        if (
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
        )
            dialog.close();
    });
    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (submit.disabled) return;
        const data = Object.fromEntries(new FormData(form));
        data.email = data.email.trim().toLowerCase();
        data.fullName = data.fullName.trim();
        data.consentToContact = form.elements.consentToContact.checked;
        error.textContent = '';
        submit.disabled = true;
        label.textContent = 'Sending…';
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 12000);
        try {
            const response = await fetch('/api/signup', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data),
                signal: controller.signal,
            });
            const result = await response.json().catch(() => null);
            if (!response.ok || !result?.message) {
                error.textContent =
                    response.status === 429
                        ? 'Too many requests. Please wait a few minutes before trying again.'
                        : response.status === 400
                          ? 'Check your name, email, interest and consent, then try again.'
                          : 'Research signups are temporarily unavailable. Please try again later.';
                return;
            }
            form.reset();
            form.hidden = true;
            byId('signupIntro').hidden = true;
            dialog.setAttribute('aria-labelledby', 'successTitle');
            success.hidden = false;
            if (dialog.open) success.focus();
        } catch {
            error.textContent =
                'We couldn’t confirm your signup. Check your connection and try again.';
        } finally {
            clearTimeout(timeout);
            submit.disabled = false;
            label.textContent = original;
        }
    });

    byId('share').addEventListener('click', async () => {
        const url = document.querySelector('link[rel="canonical"]').href;
        try {
            if (navigator.share) await navigator.share({ title: document.title, url });
            else {
                await navigator.clipboard.writeText(url);
                byId('shareStatus').textContent = 'Link copied.';
            }
        } catch (err) {
            if (err.name !== 'AbortError') byId('shareStatus').textContent = url;
        }
    });
})();
