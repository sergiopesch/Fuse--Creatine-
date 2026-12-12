// Optional features subscribe to fuseConsentUpdate and check hasConsent before use.
(function () {
    'use strict';

    const STORAGE_KEY = 'fuse_cookie_consent';
    const VERSION = '2.0';
    const LIFETIME = 365 * 24 * 60 * 60 * 1000;
    const OPTIONAL = {
        analytics: {
            name: 'Analytics and performance',
            description: 'Allow Vercel to measure page visits and loading times.',
        },
        functional: {
            name: 'Dashboard preferences',
            description: 'Remember your dashboard layout on this device.',
        },
    };

    function valid(consent) {
        if (consent?.version !== VERSION || consent.categories?.necessary !== true) return false;
        const now = Date.now();
        const start = Date.parse(consent.timestamp);
        const end = Date.parse(consent.expiresAt);
        return (
            start <= now &&
            now < end &&
            end - start <= LIFETIME &&
            Object.keys(OPTIONAL).every(key => typeof consent.categories[key] === 'boolean')
        );
    }

    function load() {
        try {
            const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
            return valid(saved) ? saved : null;
        } catch {
            return null;
        }
    }

    class ConsentManager {
        constructor() {
            this.consent = load();
        }

        init() {
            document.addEventListener('click', event => {
                if (event.target.closest('[data-cookie-preferences], .cookie-preferences-link')) {
                    event.preventDefault();
                    this.showPreferencesModal();
                }
            });
            // Other tabs and restored history entries must respect a withdrawn choice.
            window.addEventListener('storage', event => {
                if (event.key === STORAGE_KEY || event.key === null) this.refresh();
            });
            window.addEventListener('pageshow', event => {
                if (event.persisted) this.refresh();
            });
            this.update('init');
        }

        refresh() {
            this.consent = load();
            this.hidePreferencesModal();
            this.update('refresh');
        }

        hasValidConsent() {
            return valid(this.consent);
        }

        hasConsent(category) {
            if (category === 'necessary') return true;
            return (
                Object.hasOwn(OPTIONAL, category) &&
                this.hasValidConsent() &&
                this.consent.categories[category] === true
            );
        }

        update(type) {
            clearTimeout(this.expiration);
            if (this.hasValidConsent()) {
                this.hideBanner();
                // setTimeout takes a signed 32-bit delay, shorter than the consent lifetime.
                const remaining = Date.parse(this.consent.expiresAt) - Date.now();
                this.expiration = setTimeout(
                    () => {
                        if (this.hasValidConsent()) this.update('check');
                        else this.refresh();
                    },
                    Math.min(remaining, 2147483647)
                );
            } else if (!document.body.hasAttribute('data-consent-settings-only')) {
                this.showBanner();
            }

            document.dispatchEvent(
                new CustomEvent('fuseConsentUpdate', {
                    detail: { type, consent: this.consent },
                })
            );
        }

        saveConsent(categories, type) {
            const now = Date.now();
            this.consent = {
                version: VERSION,
                timestamp: new Date(now).toISOString(),
                expiresAt: new Date(now + LIFETIME).toISOString(),
                categories: { necessary: true, ...categories },
            };
            try {
                localStorage.setItem(STORAGE_KEY, JSON.stringify(this.consent));
            } catch {
                // Honour the current choice in memory, even with blocked or full storage.
                this.removeStoredChoice();
            }
            this.hidePreferencesModal();
            this.update(type);
        }

        removeStoredChoice() {
            try {
                localStorage.removeItem(STORAGE_KEY);
            } catch {
                // Storage may be unavailable in private browsing.
            }
        }

        resetConsent() {
            this.removeStoredChoice();
            this.consent = null;
            this.hidePreferencesModal();
            this.update('reset');
        }

        acceptAll() {
            this.saveConsent({ analytics: true, functional: true }, 'all');
        }

        rejectNonEssential() {
            this.saveConsent({ analytics: false, functional: false }, 'essential-only');
        }

        showBanner() {
            if (this.bannerElement) return;
            const banner = document.createElement('aside');
            banner.id = 'cookie-consent-banner';
            banner.className = 'consent-banner';
            banner.setAttribute('aria-label', 'Cookie choices');
            banner.innerHTML = `
                <div class="consent-summary">
                    <span>Allow optional cookies?</span>
                    <button type="button" data-action="customize" data-cookie-preferences
                        aria-haspopup="dialog">Settings</button>
                </div>
                <p>For analytics and dashboard preferences.</p>
                <div class="consent-actions">
                    <button type="button" data-action="reject-non-essential">Reject all</button>
                    <button type="button" data-action="accept-all">Accept all</button>
                </div>`;
            banner
                .querySelector('[data-action="reject-non-essential"]')
                .addEventListener('click', () => this.rejectNonEssential());
            banner
                .querySelector('[data-action="accept-all"]')
                .addEventListener('click', () => this.acceptAll());
            document.body.appendChild(banner);
            this.bannerElement = banner;
        }

        hideBanner() {
            this.bannerElement?.remove();
            this.bannerElement = null;
        }

        showPreferencesModal() {
            if (this.modalElement) return;
            const modal = document.createElement('dialog');
            modal.id = 'cookie-preferences-modal';
            modal.className = 'consent-modal';
            modal.setAttribute('aria-labelledby', 'consent-title');
            modal.setAttribute('data-lenis-prevent', '');
            const options = Object.entries(OPTIONAL)
                .map(
                    ([key, category]) => `
                <label class="consent-option">
                    <span>
                        <strong>${category.name}</strong>
                        <span>${category.description}</span>
                    </span>
                    <input type="checkbox" data-category="${key}"
                        ${this.hasConsent(key) ? 'checked' : ''}>
                </label>`
                )
                .join('');
            modal.innerHTML = `
                <div class="consent-panel">
                    <div class="consent-summary">
                        <h2 id="consent-title">Cookie settings</h2>
                        <button type="button" class="consent-close" aria-label="Close settings">×</button>
                    </div>
                    <p>Essential storage keeps sign-ins secure and remembers your choices for up to a year.
                        <a href="/privacy#cookies">Privacy policy</a></p>
                    ${options}
                    <div class="consent-actions">
                        <button type="button" data-action="reject-all">Reject all</button>
                        <button type="button" data-action="save-preferences">Save choices</button>
                    </div>
                </div>`;
            modal.addEventListener('click', event => {
                if (event.target === modal || event.target.closest('a, .consent-close')) {
                    modal.close();
                }
            });
            modal.addEventListener('close', () => {
                modal.remove();
                this.modalElement = null;
            });
            modal
                .querySelector('[data-action="reject-all"]')
                .addEventListener('click', () => this.rejectNonEssential());
            modal
                .querySelector('[data-action="save-preferences"]')
                .addEventListener('click', () => {
                    const categories = {};
                    for (const input of modal.querySelectorAll('[data-category]')) {
                        categories[input.dataset.category] = input.checked;
                    }
                    this.saveConsent(categories, 'custom');
                });
            this.modalElement = modal;
            document.body.appendChild(modal);
            modal.showModal();
        }

        hidePreferencesModal() {
            this.modalElement?.close();
        }
    }

    // Loaded with defer, before scripts that depend on saved permissions.
    window.FuseConsent = new ConsentManager();
    window.FuseConsent.init();
})();
