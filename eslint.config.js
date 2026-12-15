const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
    { ignores: ['dist/**', 'cli/dist/**', 'js/generated/**', 'assets/**', '.vercel/**', 'coverage/**'] },
    js.configs.recommended,
    {
        files: ['**/*.js'],
        languageOptions: { sourceType: 'commonjs' },
        rules: {
            'no-unused-vars': [
                'warn',
                {
                    argsIgnorePattern: '^_',
                    varsIgnorePattern: '^_',
                    caughtErrorsIgnorePattern: '^_',
                },
            ],
            'no-prototype-builtins': 'warn',
            'prefer-const': 'warn',
            'no-var': 'error',
            eqeqeq: ['warn', 'always', { null: 'ignore' }],
            'no-eval': 'error',
            'no-implied-eval': 'error',
            'no-new-func': 'error',
            'no-script-url': 'error',
            'no-control-regex': 'off',
            'no-case-declarations': 'warn',
        },
    },
    { files: ['**/*.js'], ignores: ['js/**/*.js', 'graphics/**/*.js'], languageOptions: { globals: globals.node } },
    {
        files: ['js/**/*.js'],
        languageOptions: {
            sourceType: 'script',
            globals: { ...globals.browser, Chart: 'readonly' },
        },
    },
    { files: ['graphics/**/*.js', 'js/wheel.js'], languageOptions: { sourceType: 'module', globals: globals.browser } },
    { files: ['e2e/*.js'], languageOptions: { globals: globals.browser } },
    { files: ['js/dashboard.js'], languageOptions: { globals: { BiometricAuth: 'readonly' } } },
    { files: ['js/*-auth.js'], languageOptions: { globals: { module: 'readonly' } } },
    {
        files: ['api/**/__tests__/**/*.js', '**/*.test.js'],
        languageOptions: { globals: globals.jest },
    },
];
