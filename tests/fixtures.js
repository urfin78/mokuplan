// Shared Playwright fixtures for every spec under tests/.
// Each test gets a fresh browser context, and with it an empty HTTP cache, so
// without this every test fetched Three.js from cdnjs again, and any slow fetch
// timed out page.goto(). The `context` fixture below answers CDN requests from
// a cache that lives as long as the worker process: one fetch per worker.
// The bytes are passed on unchanged, so the import map's SRI hashes still
// check them.
const base = require('@playwright/test');

const CDN_URL = /^https:\/\/cdnjs\.cloudflare\.com\//;

// url -> Promise of { status, contentType, body }; a promise, so requests
// that arrive while the first fetch is still running wait for it
const cdnCache = new Map();

function fetchOnce(route) {
    const url = route.request().url();
    if (!cdnCache.has(url)) {
        const pending = route.fetch().then(async (response) => {
            const entry = {
                status: response.status(),
                contentType: response.headers()['content-type'] || 'application/javascript',
                body: await response.body()
            };
            // Keep only good answers: a failed fetch is tried again by the next test
            if (!response.ok()) cdnCache.delete(url);
            return entry;
        });
        pending.catch(() => cdnCache.delete(url));
        cdnCache.set(url, pending);
    }
    return cdnCache.get(url);
}

const test = base.test.extend({
    context: async ({ context }, use) => {
        await context.route(CDN_URL, async (route) => {
            let entry;
            try {
                entry = await fetchOnce(route);
            } catch (err) {
                // Fail the request like a network error instead of leaving it pending
                await route.abort('failed');
                return;
            }
            // The module scripts load cross-origin with an integrity hash, so the
            // browser needs the CORS header; content-encoding is left out because
            // route.fetch() already returns the decoded body
            await route.fulfill({
                status: entry.status,
                contentType: entry.contentType,
                headers: { 'access-control-allow-origin': '*' },
                body: entry.body
            });
        });
        await use(context);
        // A handler still waiting on the CDN when the test ends must not fail it
        await context.unrouteAll({ behavior: 'ignoreErrors' });
    }
});

module.exports = { test, expect: base.expect };
