const { defineConfig } = require('@playwright/test');

const baseURL = 'http://127.0.0.1:3199';

module.exports = defineConfig({
    testDir: './e2e',
    // On hosted runners, avoid running the lab and homepage software
    // renderers on the same CPUs at once. Surface failures on the commit.
    workers: process.env.CI ? 1 : 2,
    reporter: process.env.CI ? [['list'], ['github']] : 'list',
    forbidOnly: !!process.env.CI,
    use: {
        baseURL,
        reducedMotion: 'reduce',
        launchOptions: {
            executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
            args: ['--enable-unsafe-swiftshader'],
        },
    },
    projects: [
        { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
        { name: 'mobile', use: { viewport: { width: 390, height: 844 } } },
    ],
    webServer: {
        command:
            process.env.FUSE_TEST_BUILD === '1'
                ? 'node scripts/dev.js --built'
                : 'node scripts/dev.js',
        url: baseURL,
        env: {
            PORT: '3199',
            NODE_ENV: 'test',
            UPSTASH_REDIS_KV_REST_API_URL: '',
            UPSTASH_REDIS_KV_REST_API_TOKEN: '',
            BLOB_READ_WRITE_TOKEN: '',
            OPENAI_API_KEY: '',
            ANTHROPIC_API_KEY: '',
        },
    },
});
