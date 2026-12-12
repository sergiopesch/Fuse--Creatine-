#!/usr/bin/env node
'use strict';

const { randomUUID } = require('node:crypto');
const { setTimeout: wait } = require('node:timers/promises');

function testOrigin(args) {
    if (process.env.RUN_SIGNUP_INTEGRATION !== '1') {
        throw new Error(
            'This test writes a signup. Set RUN_SIGNUP_INTEGRATION=1 with isolated test storage.'
        );
    }
    const url = new URL(process.env.BASE_URL || 'http://127.0.0.1:3000');
    if (url.username || url.password || url.search || url.hash || url.pathname !== '/') {
        throw new Error('BASE_URL must be a bare origin.');
    }
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (!local && !args.includes('--allow-remote')) {
        throw new Error('Remote writes require --allow-remote and a staging HTTPS origin.');
    }
    if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) {
        throw new Error('Only loopback HTTP or HTTPS origins are supported.');
    }
    return url.origin;
}

async function run(args = []) {
    const origin = testOrigin(args);
    const token = process.env.ADMIN_TOKEN?.trim();
    if (!token || token.length < 32) throw new Error('Set a valid test ADMIN_TOKEN.');
    const attempts = Number(process.env.MAX_ATTEMPTS || 6);
    const timeout = Number(process.env.REQUEST_TIMEOUT_MS || 12000);
    if (
        !Number.isSafeInteger(attempts) ||
        attempts < 1 ||
        !Number.isSafeInteger(timeout) ||
        timeout < 1
    ) {
        throw new Error('MAX_ATTEMPTS and REQUEST_TIMEOUT_MS must be positive integers.');
    }

    const payload = {
        fullName: 'Integration Test',
        email: `test.${randomUUID()}@example.invalid`,
        mainInterest: 'Signup storage and admin retrieval test',
        policyVersion: 'v1.0',
        consentToContact: true,
    };
    const lookup = new URL('/api/admin-signups', origin);
    lookup.searchParams.set('email', payload.email);
    lookup.searchParams.set('limit', '1');

    async function request(url, options) {
        const response = await fetch(url, {
            ...options,
            cache: 'no-store',
            redirect: 'error',
            signal: AbortSignal.timeout(timeout),
        });
        if (!response.ok) throw new Error(`${url.pathname} returned HTTP ${response.status}.`);
        return response.json();
    }

    async function readSignups() {
        const page = await request(lookup, { headers: { Authorization: `Bearer ${token}` } });
        if (!Array.isArray(page.signups)) throw new Error('Unexpected signup list response.');
        return page.signups;
    }

    // Confirm admin access before creating any test data.
    if ((await readSignups()).length) throw new Error('Expected an empty test lookup.');
    await request(new URL('/api/signup', origin), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
    });

    for (let attempt = 1; attempt <= attempts; attempt++) {
        const rows = await readSignups();
        if (rows.some(row => Object.entries(payload).every(([key, value]) => row[key] === value))) {
            console.log('Signup and consent confirmed through the admin API.');
            return;
        }
        if (attempt < attempts) await wait(Math.min(1000 * 2 ** (attempt - 1), 8000));
    }
    throw new Error('The submitted signup and consent could not be verified.');
}

if (require.main === module) {
    run(process.argv.slice(2)).catch(error => {
        console.error('Integration test failed:', error.message);
        process.exitCode = 1;
    });
}

module.exports = { run };
