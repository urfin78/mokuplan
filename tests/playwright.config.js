// Playwright config for the smoke tests.
// Serves the repo root via http-server so module-style script loads behave the
// same as in the deployed GitHub Pages site.
const { defineConfig, devices } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const PORT = 4173;
const REPO_ROOT = path.resolve(__dirname, '..');
// CI installs http-server under .github/node_modules. npx only looks in the
// node_modules above the working directory, not in PATH, so it downloaded
// http-server again on every run; call the installed binary when it exists.
const HTTP_SERVER_BIN = path.join(REPO_ROOT, '.github', 'node_modules', '.bin', 'http-server');
const HTTP_SERVER = fs.existsSync(HTTP_SERVER_BIN) ? `"${HTTP_SERVER_BIN}"` : 'npx http-server';

module.exports = defineConfig({
    testDir: '.',
    timeout: 30 * 1000,
    fullyParallel: false,
    reporter: [['list'], ['html', { open: 'never', outputFolder: path.join(REPO_ROOT, 'playwright-report') }]],
    // WebGL renders are not byte-identical across runs; allow a small per-pixel
    // RGB tolerance and a small fraction of differing pixels before failing.
    expect: {
        toHaveScreenshot: {
            maxDiffPixelRatio: 0.01,
            threshold: 0.2,
            animations: 'disabled'
        }
    },
    use: {
        baseURL: `http://127.0.0.1:${PORT}`,
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure',
        video: 'off',
        viewport: { width: 1280, height: 720 }
    },
    projects: [
        { name: 'chromium', use: { ...devices['Desktop Chrome'] } }
    ],
    webServer: {
        command: `${HTTP_SERVER} "${REPO_ROOT}" -p ${PORT} -c-1 --silent`,
        port: PORT,
        reuseExistingServer: !process.env.CI,
        timeout: 30 * 1000
    }
});
