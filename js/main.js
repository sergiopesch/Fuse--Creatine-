(() => {
    'use strict';
    const byId = id => document.getElementById(id);
    const toggle = byId('mobileToggle');
    const menu = byId('mobileMenu');

    const narrow = window.matchMedia('(max-width: 820px)');
    function setMenu(open) {
        const main = narrow.matches;
        menu.classList.toggle('is-open', open);
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-controls', main ? 'mobileMenu' : 'preferences');
        toggle.setAttribute(
            'aria-label',
            (open ? 'Close ' : 'Open ') + (main ? 'menu' : 'settings')
        );
        if (open)
            menu.querySelector(main ? 'a' : 'button:not([hidden])')?.focus({ preventScroll: true });
    }
    setMenu(false);
    toggle.addEventListener('click', () => setMenu(!menu.classList.contains('is-open')));
    document.addEventListener('click', event => {
        if (!menu.classList.contains('is-open') || toggle.contains(event.target)) return;
        if (!menu.contains(event.target) || event.target.closest('a')) setMenu(false);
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
    narrow.addEventListener('change', () => setMenu(false));

    const range = byId('doseRange');
    const cupSize = byId('cupSize');
    function updateAmount() {
        byId('doseValue').textContent = range.value + ' g';
        const ml = Number(cupSize.value);
        const y = 90 - ml / 5;
        byId('coffeeLevel').setAttribute('y', y);
        byId('coffeeLine').setAttribute('transform', 'translate(0 ' + (y - 42) + ')');
        byId('cupCaption').textContent = ml + ' ml';
        byId('concentration').textContent =
            Number(((range.valueAsNumber * 1000) / ml).toFixed(1)) + ' g/l';
        range.setAttribute('aria-valuetext', range.value + ' grams');
    }
    cupSize.addEventListener('change', updateAmount);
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
