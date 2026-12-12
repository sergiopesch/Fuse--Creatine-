# Developers Team — Tech Stack Documentation

## Frontend

| Technology    | Version | Purpose                                    |
| ------------- | ------- | ------------------------------------------ |
| HTML5         | -       | Page structure                             |
| CSS3          | -       | Styling (custom properties, grid, flexbox) |
| Vanilla JS    | ES2020+ | Interactive behavior                       |
| Chart.js      | 4.4.1   | Self-hosted console charts                 |
| WebP, WOFF2   | -       | Local concept imagery and typefaces        |
| Three.js      | 0.187.0 | Optional WebGL 2 scenes and GLB loading ([MIT](../../assets/vendor/three-LICENSE.txt)) |

## Backend

| Technology        | Version | Purpose                      |
| ----------------- | ------- | ---------------------------- |
| Node.js           | 24.x    | Runtime                      |
| Vercel Serverless | -       | API hosting                  |
| Upstash Redis     | -       | State storage, rate limiting |
| Vercel Blob       | -       | File storage                 |

## AI Integration

| Provider  | Model                     | Usage                                                |
| --------- | ------------------------- | ---------------------------------------------------- |
| OpenAI    | gpt-5-mini                | Public chat and optional internal synthesis              |
| Anthropic | claude-3.5-haiku / sonnet | Agent orchestration fallback and legacy chat support |

## Authentication

| Method   | Library         | Purpose                |
| -------- | --------------- | ---------------------- |
| WebAuthn | @simplewebauthn | Biometric passkey auth |
| Passkeys | Custom          | Cross-device auth      |

## CLI Tool

| Technology   | Version | Purpose             |
| ------------ | ------- | ------------------- |
| TypeScript   | 5.3+    | CLI source language |
| Commander.js | 12.x    | CLI framework       |
| chalk        | 4.x     | Terminal styling    |

## Deployment

| Service        | Purpose                            |
| -------------- | ---------------------------------- |
| Vercel         | Hosting, serverless functions, CDN |
| GitHub         | Source control                     |
| GitHub Actions | Lint, build, API, CLI and browser checks                    |

## Development Tools

| Tool     | Purpose         |
| -------- | --------------- |
| ESLint 10 | Code linting    |
| Prettier | Code formatting |
| Jest 30  | API and unit tests         |
| Express 5 | Local loopback server |
| Playwright, axe-core | Browser and accessibility checks |
| esbuild 0.28.2 | Bundle the product viewer and lab as ES modules with shared code |
| Blender 4.3+ | Optional [GLB exports and Cycles stills](../../README.md#regenerating-the-models) |
