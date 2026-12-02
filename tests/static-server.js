// Minimal static file server for the Playwright web server.
// Serves the repo root on 127.0.0.1 with caching off, which is all the tests
// need; it replaces http-server, whose dependencies pulled in deprecated
// packages. Usage: node tests/static-server.js <port>
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.argv[2]) || 4173;

const TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon'
};

function send(res, status, type, body) {
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    res.end(body);
}

const server = http.createServer((req, res) => {
    let pathname;
    try {
        pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    } catch (err) {
        send(res, 400, 'text/plain', 'Bad request');
        return;
    }
    if (pathname.endsWith('/')) pathname += 'index.html';
    const file = path.join(ROOT, pathname);
    // Never serve anything outside the repo root
    if (file !== ROOT && !file.startsWith(ROOT + path.sep)) {
        send(res, 403, 'text/plain', 'Forbidden');
        return;
    }
    fs.readFile(file, (err, data) => {
        if (err) {
            send(res, 404, 'text/plain', 'Not found');
            return;
        }
        send(res, 200, TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', data);
    });
});

server.listen(PORT, '127.0.0.1');
