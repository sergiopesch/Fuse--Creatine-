const { test, expect } = require('@playwright/test');

const failuresByPage = new WeakMap();
test.beforeEach(async ({ page, baseURL }) => {
    const failures = [];
    failuresByPage.set(page, failures);
    page.on('pageerror', error => failures.push(error.message));
    page.on('response', response => {
        if (response.status() >= 400 && !response.url().includes('/api/')) {
            failures.push(response.url());
        }
    });
    await page.route('**/*', route => {
        if (new URL(route.request().url()).origin === baseURL) return route.continue();
        failures.push('Unexpected external request: ' + route.request().url());
        return route.abort();
    });
});

test.afterEach(async ({ page }) => {
    expect(failuresByPage.get(page)).toEqual([]);
});

// Compare resource budgets and lazy loading across development and hashed builds.
function assetPath(pathname) {
    return pathname.replace(/^\/static\/[a-f0-9]{20}\//, '/');
}

module.exports = { test, expect, assetPath };
