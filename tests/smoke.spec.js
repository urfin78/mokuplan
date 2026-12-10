// Smoke tests for Mokuplan.
// Drives the app through the test hook attached when ?__test=1 is set.
// Each test loads a fresh page so global state stays isolated.
// Shared fixtures: serve Three.js from a per-worker cache instead of the CDN
const { test, expect } = require('./fixtures');
const fs = require('fs');
const path = require('path');

const TEST_URL = '/index.html?__test=1';

async function gotoApp(page) {
    await page.goto(TEST_URL);
    // The hook fires app-ready *after* applyTranslations + animate are wired up.
    await page.waitForFunction(() => !!window.__app, null, { timeout: 10000 });
}

test('every default ADD_TYPES primitive can be added', async ({ page }) => {
    await gotoApp(page);

    const types = await page.evaluate(() => window.__app.ADD_TYPES.slice());
    expect(types.length).toBeGreaterThan(0);

    // Add one of each via the same code path the toolbar uses.
    await page.evaluate((types) => {
        types.forEach((t) => {
            const mesh = window.__app.makeDefaultForType(t);
            window.__app.addPiece(mesh);
        });
    }, types);

    const result = await page.evaluate(() => ({
        count: window.__app.pieces.length,
        types: window.__app.pieces.map((p) => p.userData.type)
    }));

    expect(result.count).toBe(types.length);
    expect(result.types).toEqual(types);
});

test('Cut Joint Pyramid Frustum + Dowel survives save/reload via csgOps', async ({ page }) => {
    await gotoApp(page);

    // Set up: a Pyramid Frustum at origin, a Dowel running through it.
    const before = await page.evaluate(() => {
        const target = window.__app.makeDefaultForType('Pyramid Frustum');
        window.__app.addPiece(target);
        target.position.set(0, 40, 0);
        target.updateMatrixWorld(true);

        const tool = window.__app.makeDefaultForType('Dowel');
        window.__app.addPiece(tool);
        // Place dowel so its long axis pierces the frustum vertically.
        tool.position.set(0, 40, 0);
        tool.rotation.set(0, 0, 0);
        tool.updateMatrixWorld(true);

        window.__app.performCut(target, tool);

        const cut = window.__app.pieces.find((p) => p.userData.csgModified);
        return {
            notches: cut ? cut.userData.notches : null,
            csgOpsLen: cut && cut.userData.csgOps ? cut.userData.csgOps.length : 0,
            csgOpHasLocal: cut && cut.userData.csgOps ? !!cut.userData.csgOps[0].tool.local : false
        };
    });

    expect(before.notches).toBe(1);
    expect(before.csgOpsLen).toBe(1);
    expect(before.csgOpHasLocal).toBe(true);

    // Save → restore from the serialized JSON (round-trip in-memory).
    const after = await page.evaluate(() => {
        const json = window.__app.serializeScene();
        window.__app.restoreScene(json);
        const cut = window.__app.pieces.find((p) => p.userData.csgModified);
        return {
            notches: cut ? cut.userData.notches : null,
            csgOpsLen: cut && cut.userData.csgOps ? cut.userData.csgOps.length : 0,
            type: cut ? cut.userData.type : null
        };
    });

    expect(after.type).toBe('Pyramid Frustum');
    expect(after.notches).toBe(1);
    expect(after.csgOpsLen).toBe(1);
});

test('switching language to DE updates a visible toolbar string', async ({ page }) => {
    await gotoApp(page);

    const enText = await page.evaluate(() => {
        window.__app.setLanguage('en');
        const el = document.querySelector('[data-i18n="toolbar.add"]');
        return el ? el.textContent.trim() : null;
    });
    expect(enText).not.toBeNull();

    const deText = await page.evaluate(() => {
        window.__app.setLanguage('de');
        const el = document.querySelector('[data-i18n="toolbar.add"]');
        return el ? el.textContent.trim() : null;
    });
    expect(deText).not.toBeNull();
    expect(deText).not.toBe(enText);
    // Sanity: confirm the dictionary actually returned the German string.
    const deDirect = await page.evaluate(() => window.__app.t('toolbar.add'));
    expect(deText).toBe(deDirect);
});

test('workshop sheet has four views and one parts row per piece, in EN and DE', async ({ page }) => {
    await gotoApp(page);

    const result = await page.evaluate(() => {
        const app = window.__app;
        app.setLanguage('en');
        const board = app.makeDefaultForType('Board');
        // Labels come from user input and loaded files; they must never be parsed as HTML.
        board.userData.label = '<b>Top</b>';
        app.addPiece(board);
        app.addPiece(app.makeDefaultForType('Dowel'));
        const sheet = app.buildWorkshopSheet();
        const en = {
            views: sheet.querySelectorAll('.sheet-view').length,
            images: Array.from(sheet.querySelectorAll('.sheet-view img')).map((img) => img.src.slice(0, 22)),
            rows: sheet.querySelectorAll('tbody tr').length,
            thumbs: sheet.querySelectorAll('tbody img').length,
            firstLabel: sheet.querySelector('tbody tr td:nth-child(4)').textContent,
            injected: sheet.querySelectorAll('tbody b').length,
            heading: sheet.querySelector('h2').textContent,
            expected: app.t('sheet.partsList')
        };
        app.setLanguage('de');
        const de = { heading: app.buildWorkshopSheet().querySelector('h2').textContent, expected: app.t('sheet.partsList') };
        return { en, de };
    });

    expect(result.en.views).toBe(4);
    expect(result.en.images).toEqual(Array(4).fill('data:image/png;base64,'));
    expect(result.en.rows).toBe(2);
    expect(result.en.thumbs).toBe(2);
    expect(result.en.firstLabel).toBe('<b>Top</b>');
    expect(result.en.injected).toBe(0);
    expect(result.en.heading).toBe(result.en.expected);
    expect(result.de.heading).toBe(result.de.expected);
    expect(result.de.heading).not.toBe(result.en.heading);
});

test('workshop sheet merges identical parts into one row', async ({ page }) => {
    await gotoApp(page);

    const cells = await page.evaluate(() => {
        const app = window.__app;
        const add = (type, label, dims) => {
            const mesh = app.makeDefaultForType(type);
            mesh.userData.label = label;
            Object.assign(mesh.userData, dims);
            app.addPiece(mesh);
        };
        add('Dowel', 'Pin A');
        // Same board, lying differently in the model.
        add('Board', 'Apron Front', { w: 240, h: 60, d: 18 });
        add('Dowel', 'Pin B');
        add('Dowel', 'Pin C');
        add('Board', 'Apron Left', { w: 18, h: 60, d: 240 });
        // A miter ties the board to its axis, so it stays separate from the plain board.
        // The same miter on the other end is the same part, turned by 180°.
        add('Board', 'Rafter', { w: 240, h: 60, d: 18, angleStart: 45 });
        add('Board', 'Rafter B', { w: 240, h: 60, d: 18, angleEnd: 45 });
        const rows = app.buildWorkshopSheet().querySelectorAll('tbody tr');
        return Array.from(rows).map((r) => [r.children[0].textContent, r.children[2].textContent, r.children[3].textContent]);
    });

    expect(cells).toEqual([
        ['1', '3×', 'Pin'],
        ['2', '2×', 'Apron'],
        ['3', '2×', 'Rafter']
    ]);
});

test('offscreen sheet render leaves renderer, scene and selection untouched', async ({ page }) => {
    await gotoApp(page);

    const result = await page.evaluate(() => {
        const app = window.__app;
        const THREE = app.THREE;
        app.addPiece(app.makeDefaultForType('Dowel'));
        // addPiece selects the piece, so its material carries the selection color.
        const piece = app.makeDefaultForType('Board');
        app.addPiece(piece);
        const snapshot = () => ({
            size: app.renderer.getSize(new THREE.Vector2()).toArray(),
            ratio: app.renderer.getPixelRatio(),
            clear: app.renderer.getClearColor(new THREE.Color()).getHex(),
            visible: app.scene.children.map((c) => c.visible),
            childCount: app.scene.children.length,
            pieceChildren: piece.children.length,
            color: piece.material.color.getHex()
        });
        const before = snapshot();
        const cam = new THREE.OrthographicCamera(-200, 200, 150, -150, 0.1, 5000);
        cam.position.set(0, 0, 1000);
        cam.lookAt(0, 0, 0);
        cam.updateMatrixWorld();
        const url = app.renderViewToDataURL(cam, 300, 200, { clean: true });
        app.renderViewToDataURL(cam, 300, 200, { clean: true, only: piece });
        return { before, after: snapshot(), prefix: url.slice(0, 22), length: url.length };
    });

    expect(result.after).toEqual(result.before);
    expect(result.prefix).toBe('data:image/png;base64,');
    expect(result.length).toBeGreaterThan(1000);
});

test('x-ray mode makes unselected pieces see-through and restores them', async ({ page }) => {
    await gotoApp(page);

    const result = await page.evaluate(() => {
        const app = window.__app;
        const target = app.makeDefaultForType('Board');
        app.addPiece(target);
        // The selected piece stays opaque, so select another one far out of view.
        const other = app.makeDefaultForType('Board');
        other.position.x += 3000;
        app.addPiece(other);
        app.frameToObject(target);
        const centerPixel = () => {
            app.forceRender();
            const gl = app.renderer.getContext();
            const px = new Uint8Array(4);
            gl.readPixels(gl.drawingBufferWidth >> 1, gl.drawingBufferHeight >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
            return Array.from(px).slice(0, 3);
        };
        const button = document.getElementById('btn-xray');
        const off = centerPixel();
        button.click();
        const on = centerPixel();
        button.click();
        return { off, on, restored: centerPixel() };
    });

    // The light background shows through, which raises the wood's low blue channel.
    expect(result.on[2]).toBeGreaterThan(result.off[2] + 20);
    expect(result.restored).toEqual(result.off);
});

test('workshop sheet gives enclosed parts a detail view and restores materials', async ({ page }) => {
    await gotoApp(page);

    const result = await page.evaluate(() => {
        const app = window.__app;
        const base = { notches: 0, csgModified: false, rx: 0, ry: 0, rz: 0 };
        app.restoreScene(JSON.stringify({
            pieces: [
                { ...base, type: 'Board', id: 1, label: 'Block', px: 0, py: 100, pz: 0, w: 200, h: 200, d: 200 },
                { ...base, type: 'Dowel', id: 2, label: 'Hidden Pin', px: 0, py: 100, pz: 0, r: 5, h: 30 },
                { ...base, type: 'Board', id: 3, label: 'Far Block', px: 800, py: 100, pz: 0, w: 200, h: 200, d: 200 }
            ],
            groups: []
        }));
        // restoreScene replaces the pieces array, so __app.pieces is stale here: walk the scene.
        const materialState = () => {
            const state = [];
            app.scene.traverse((o) => {
                if (o.isMesh && o.userData.type) {
                    state.push([o.material.uuid, o.material.color.getHex(), o.material.opacity, o.castShadow, o.children.length]);
                }
            });
            return state;
        };
        const before = materialState();
        const sheet = app.buildWorkshopSheet();
        return {
            details: Array.from(sheet.querySelectorAll('.sheet-detail figcaption')).map((c) => c.textContent),
            others: sheet.querySelectorAll('.sheet-other').length,
            before,
            after: materialState()
        };
    });

    expect(result.details).toHaveLength(1);
    expect(result.details[0]).toContain('Pos. 2 ');
    expect(result.others).toBe(0);
    expect(result.before).toHaveLength(3);
    expect(result.after).toEqual(result.before);
});

test('workshop sheet gives a dowel flush in a through hole a detail view, not a rod sticking out', async ({ page }) => {
    await gotoApp(page);

    const details = await page.evaluate(() => {
        const app = window.__app;
        const base = { notches: 0, csgModified: false, rx: 0, ry: 0, rz: 0 };
        const hole = { op: 'subtract', tool: { type: 'Dowel', local: true, px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0, r: 5, h: 240 } };
        const drilled = { ...base, type: 'Board', w: 200, h: 200, d: 200, notches: 1, csgModified: true, csgOps: [hole] };
        app.restoreScene(JSON.stringify({
            pieces: [
                { ...drilled, id: 1, label: 'Block', px: 0, py: 100, pz: 0 },
                // Ends flush with both faces: only its round ends show
                { ...base, type: 'Dowel', id: 2, label: 'Flush Pin', px: 0, py: 100, pz: 0, r: 5, h: 200 },
                { ...drilled, id: 3, label: 'Far Block', px: 800, py: 100, pz: 0 },
                // Sticks out 100 mm at both ends: plainly visible
                { ...base, type: 'Dowel', id: 4, label: 'Long Rod', px: 800, py: 100, pz: 0, r: 5, h: 400 }
            ],
            groups: []
        }));
        return Array.from(app.buildWorkshopSheet().querySelectorAll('.sheet-detail figcaption')).map((c) => c.textContent);
    });

    expect(details).toHaveLength(1);
    expect(details[0]).toContain('Pos. 2 ');
});

test('workshop sheet draws miters and angled cuts, but no page without any', async ({ page }) => {
    await gotoApp(page);

    const result = await page.evaluate(() => {
        const app = window.__app;
        app.setLanguage('en');
        const base = { notches: 0, csgModified: false, rx: 0, ry: 0, rz: 0, px: 0, py: 0, pz: 0 };
        const cut = (id, label, py, tool) => ({
            ...base, type: 'Board', id, label, py, w: 300, h: 100, d: 18, notches: 1, csgModified: true,
            csgOps: [{ op: 'subtract', tool: { local: true, pz: 0, rx: 0, ry: 0, ...tool } }]
        });
        app.restoreScene(JSON.stringify({
            pieces: [
                { ...base, type: 'Board', id: 1, label: 'Rafter', w: 240, h: 60, d: 18, angleStart: 45 },
                cut(2, 'Corner', 200, { type: 'Board', px: 150, py: 50, rz: Math.PI / 4, w: 100, h: 100, d: 30 }),
                cut(3, 'Notch', 400, { type: 'Board', px: 0, py: 50, rz: 0, w: 50, h: 40, d: 30 }),
                cut(4, 'Hole', 600, { type: 'Dowel', px: 0, py: 0, rx: Math.PI / 2, rz: 0, r: 30, h: 40 })
            ],
            groups: []
        }));
        const sheet = app.buildWorkshopSheet();
        const figures = Array.from(sheet.querySelectorAll('.sheet-cuts .sheet-cut'));
        const withCuts = {
            captions: figures.map((f) => f.querySelector('figcaption').textContent),
            miterText: Array.from(figures[0].querySelectorAll('svg text')).map((el) => el.textContent),
            cutRows: Array.from(figures[1].querySelectorAll('tbody tr')).map((r) => Array.from(r.children).map((c) => c.textContent))
        };
        app.restoreScene(JSON.stringify({
            pieces: [{ ...base, type: 'Board', id: 1, label: 'Plain', w: 240, h: 60, d: 18 }],
            groups: []
        }));
        return { withCuts, plainPages: app.buildWorkshopSheet().querySelectorAll('.sheet-cuts').length };
    });

    // The square notch and the round hole need no angle, so they get no drawing.
    expect(result.withCuts.captions).toHaveLength(2);
    expect(result.withCuts.captions[0]).toContain('Rafter');
    expect(result.withCuts.captions[1]).toContain('Corner');
    expect(result.withCuts.miterText).toEqual(expect.arrayContaining([
        '45°', '90°', 'Top 180 mm', 'Bottom 240 mm', '60 mm', 'Start 45° · saw 45°', 'End 90°'
    ]));
    expect(result.withCuts.cutRows).toEqual([['A', '45°', '100 mm', '229.3 / 100', '300 / 29.3']]);
    expect(result.plainPages).toBe(0);
});

test('workshop sheet prints a shape with many angled edges as a full-size template', async ({ page }) => {
    await gotoApp(page);

    const result = await page.evaluate(() => {
        const app = window.__app;
        app.setLanguage('en');
        // Seven diamond notches along the top edge make 14 angled edges.
        const csgOps = [-120, -80, -40, 0, 40, 80, 120].map((px) => ({
            op: 'subtract',
            tool: { type: 'Board', local: true, px, py: 50, pz: 0, rx: 0, ry: 0, rz: Math.PI / 4, w: 30, h: 30, d: 30 }
        }));
        app.restoreScene(JSON.stringify({
            pieces: [{
                type: 'Board', id: 1, label: 'Crest', px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0,
                w: 300, h: 100, d: 18, notches: csgOps.length, csgModified: true, csgOps
            }],
            groups: []
        }));
        const sheet = app.buildWorkshopSheet();
        const tiles = Array.from(sheet.querySelectorAll('.sheet-templates .sheet-template-tile'));
        return {
            contours: sheet.querySelectorAll('.sheet-cuts .sheet-contour').length,
            cutTables: sheet.querySelectorAll('.sheet-cuts table').length,
            heads: tiles.map((tile) => tile.querySelector('.sheet-template-head span').textContent),
            sizes: tiles.map((tile) => {
                const svg = tile.querySelector(':scope > svg');
                return [svg.getAttribute('width'), svg.getAttribute('height'), svg.getAttribute('viewBox')];
            }),
            lines: tiles.map((tile) => tile.querySelectorAll(':scope > svg > line').length > 0)
        };
    });

    expect(result.contours).toBe(1);
    expect(result.cutTables).toBe(0);
    expect(result.heads).toEqual(['Pos. 1 · Crest · sheet 1 of 2', 'Pos. 1 · Crest · sheet 2 of 2']);
    // Real millimeters on both sides, so the print comes out at 1:1. Sheet 2 starts one sheet
    // minus the overlap further along.
    expect(result.sizes).toEqual([
        ['186mm', '116mm', '-8 0 186 116'],
        ['186mm', '116mm', '162 0 186 116']
    ]);
    expect(result.lines).toEqual([true, true]);
});

test('template print fits each template on A4, turned if that helps, and offers A3 only for those A4 splits', async ({ page }) => {
    await gotoApp(page);

    const result = await page.evaluate(() => {
        const app = window.__app;
        app.setLanguage('en');
        const notches = (xs, py, size) => xs.map((px) => ({
            op: 'subtract',
            tool: { type: 'Board', local: true, px, py, pz: 0, rx: 0, ry: 0, rz: Math.PI / 4, w: size, h: size, d: 30 }
        }));
        const board = (id, label, w, h, csgOps) => ({
            type: 'Board', id, label, px: 0, py: id * 400, pz: 0, rx: 0, ry: 0, rz: 0,
            w, h, d: 18, notches: csgOps.length, csgModified: true, csgOps
        });
        app.restoreScene(JSON.stringify({
            pieces: [
                // Too long for A4 and A3: split either way, into fewer sheets on A3
                board(1, 'Crest', 3400, 300, notches([-1500, -1000, -500, 0, 500, 1000, 1500], 150, 150)),
                // Too wide for A4, fits turned
                board(2, 'Gable', 200, 100, notches([-60, -20, 20, 60], 50, 30)),
                // Too long for A4 either way, fits A3 turned
                board(3, 'Arch', 300, 100, notches([-120, -80, -40, 0, 40, 80, 120], 50, 30)),
                // 256 mm with its margin: fits A4 turned, as the compact print leaves nearly the whole page
                board(4, 'Apron', 240, 60, notches([-90, -60, -30, 0, 30, 60, 90], 30, 20))
            ],
            groups: []
        }));
        const tiles = (el) => Array.from(el.querySelectorAll('.sheet-template-tile')).map((tile) => {
            const svg = tile.querySelector(':scope > svg');
            return {
                head: tile.querySelector('.sheet-template-head span').textContent,
                controlLine: tile.querySelectorAll('.sheet-template-head svg').length,
                size: [svg.getAttribute('width'), svg.getAttribute('height'), svg.getAttribute('viewBox')],
                lines: svg.querySelectorAll(':scope > line').length
            };
        });
        const a4 = app.buildTemplatePrint('A4');
        const a3 = app.buildTemplatePrint('A3', app.templatesWantingA3());
        return {
            wantA3: app.templatesWantingA3(),
            a4Title: a4.querySelector('h2').textContent,
            a4Style: a4.querySelector('style'),
            a4ControlLines: a4.querySelectorAll('.sheet-template-foot svg').length,
            a4: tiles(a4),
            a3Title: a3.querySelector('h2').textContent,
            a3Style: a3.querySelector('style').textContent,
            a3: tiles(a3)
        };
    });

    expect(result.wantA3).toEqual([1, 3]);
    expect(result.a4Title).toBe('Full-size templates · A4');
    // A4 is the page size anyway, A3 overrides it for its own print job
    expect(result.a4Style).toBeNull();
    expect(result.a3Style).toBe('@page { size: A3 portrait; margin: 12mm; }');
    expect(result.a3Title).toBe('Full-size templates · A3');

    // Turned a quarter turn, the gable is 116 mm wide and fits one A4 sheet. A template on one
    // sheet is only as wide as it is, so narrow ones sit side by side.
    const gable = result.a4.filter((tile) => tile.head.includes('Gable'));
    expect(gable).toEqual([{ head: 'Pos. 2 · Gable', controlLine: 0, size: ['116mm', '216mm', '-8 0 116 216'], lines: gable[0].lines }]);
    expect(result.a4.filter((tile) => tile.head.includes('Apron')).map((tile) => [tile.head, tile.size]))
        .toEqual([['Pos. 4 · Apron', ['76mm', '256mm', '-8 0 76 256']]]);
    // One control line for the whole job, at the end, none per sheet
    expect(result.a4ControlLines).toBe(1);
    expect(gable[0].lines).toBeGreaterThan(0);
    // The arch needs two A4 sheets either way, but one A3 sheet turned
    expect(result.a4.filter((tile) => tile.head.includes('Arch')).map((tile) => tile.head))
        .toEqual(['Pos. 3 · Arch · sheet 1 of 2', 'Pos. 3 · Arch · sheet 2 of 2']);
    const arch = result.a3.filter((tile) => tile.head.includes('Arch'));
    expect(arch.map((tile) => [tile.head, tile.size])).toEqual([['Pos. 3 · Arch', ['116mm', '316mm', '-8 0 116 316']]]);
    // The crest still needs several sheets on A3, but fewer than on A4, and no sheet limit applies
    const crestA3 = result.a3.filter((tile) => tile.head.includes('Crest'));
    expect(crestA3).toHaveLength(14);
    expect(crestA3[0].size).toEqual(['273mm', '316mm', '-8 0 273 316']);
    expect(result.a4.filter((tile) => tile.head.includes('Crest')).length).toBeGreaterThan(14);
});

test('workshop sheet draws rows with the same outline once and asks to print their template per part', async ({ page }) => {
    await gotoApp(page);

    const result = await page.evaluate(() => {
        const app = window.__app;
        app.setLanguage('en');
        const notches = [-120, -80, -40, 0, 40, 80, 120].map((px) => ({
            op: 'subtract',
            tool: { type: 'Board', local: true, px, py: 50, pz: 0, rx: 0, ry: 0, rz: Math.PI / 4, w: 30, h: 30, d: 30 }
        }));
        // Half a hole in each of two layers glued together: the same outline, the groove on
        // the front of one layer and on the back of the other
        const layer = (id, pz) => {
            const csgOps = notches.concat([{
                op: 'subtract',
                tool: { type: 'Dowel', local: true, px: 0, py: 0, pz, rx: 0, ry: 0, rz: 0, r: 3, h: 120 }
            }]);
            return {
                type: 'Board', id, label: 'Crest ' + id, px: 0, py: 0, pz: id * 40, rx: 0, ry: 0, rz: 0,
                w: 300, h: 100, d: 18, notches: csgOps.length, csgModified: true, csgOps
            };
        };
        app.restoreScene(JSON.stringify({ pieces: [layer(1, 9), layer(2, -9)], groups: [] }));
        const sheet = app.buildWorkshopSheet();
        return {
            captions: Array.from(sheet.querySelectorAll('.sheet-cuts .sheet-contour figcaption')).map((c) => c.textContent),
            holes: Array.from(sheet.querySelectorAll('.sheet-cuts .sheet-contour .sheet-cuts-hint')).map((p) => p.textContent).filter((s) => s.startsWith('Holes')),
            heads: Array.from(sheet.querySelectorAll('.sheet-template-head span')).map((s) => s.textContent)
        };
    });

    expect(result.captions).toEqual(['Pos. 1–2 · 2× Crest · 300 x 100 x 18 mm']);
    expect(result.holes).toHaveLength(1);
    expect(result.holes[0]).toContain('Pos. 1: Ø6 as a groove 3 mm deep on the drawn side');
    expect(result.holes[0]).toContain('Pos. 2: Ø6 as a groove 3 mm deep on the back');
    expect(result.heads).toEqual(['Pos. 1–2 · Crest · sheet 1 of 2 · print 2×', 'Pos. 1–2 · Crest · sheet 2 of 2 · print 2×']);
});

test('workshop sheet shows a detail repeated at several places once', async ({ page }) => {
    await gotoApp(page);

    const result = await page.evaluate(() => {
        const app = window.__app;
        app.setLanguage('en');
        const base = { notches: 0, csgModified: false, rx: 0, ry: 0, rz: 0 };
        app.restoreScene(JSON.stringify({
            pieces: [
                { ...base, type: 'Board', id: 1, label: 'Block', px: 0, py: 100, pz: 0, w: 200, h: 200, d: 200 },
                { ...base, type: 'Dowel', id: 2, label: 'Hidden Pin', px: 0, py: 100, pz: 0, r: 5, h: 30 },
                { ...base, type: 'Board', id: 3, label: 'Block', px: 800, py: 100, pz: 0, w: 200, h: 200, d: 200 },
                { ...base, type: 'Dowel', id: 4, label: 'Hidden Pin', px: 800, py: 100, pz: 0, r: 5, h: 30 }
            ],
            groups: []
        }));
        const sheet = app.buildWorkshopSheet();
        return {
            details: Array.from(sheet.querySelectorAll('.sheet-detail figcaption')).map((c) => c.textContent),
            letters: Array.from(sheet.querySelectorAll('.sheet-first svg text')).map((s) => s.textContent).filter((s) => /^[A-Z]$/.test(s))
        };
    });

    expect(result.details).toHaveLength(1);
    expect(result.details[0]).toBe('Detail A: Pos. 2 enlarged, the same at the 2 places marked A in the isometric view');
    // Both places are marked on the isometric view with the same letter
    expect(result.letters).toEqual(['A', 'A']);
});

test('workshop sheet draws holes into cut outlines and lists bought parts without a bar', async ({ page }) => {
    await gotoApp(page);

    const result = await page.evaluate(() => {
        const app = window.__app;
        app.setLanguage('en');
        const tool = (t) => ({ op: 'subtract', tool: { local: true, px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0, ...t } });
        app.restoreScene(JSON.stringify({
            pieces: [{
                type: 'Board', id: 1, label: 'Corner', px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0,
                w: 300, h: 100, d: 18, notches: 5, csgOps: [
                    tool({ type: 'Board', px: 150, py: 50, rz: Math.PI / 4, w: 100, h: 100, d: 30 }),
                    // Through the thickness
                    tool({ type: 'Dowel', px: -100, rx: Math.PI / 2, r: 4, h: 40 }),
                    // Along the face, centred on the front face: half a hole, as in one of two glued layers
                    tool({ type: 'Dowel', px: -50, pz: 9, r: 3, h: 120 }),
                    // Along the face, inside the wood
                    tool({ type: 'Dowel', px: 0, r: 2, h: 120 }),
                    // Blind hole from the back
                    tool({ type: 'Dowel', px: -120, pz: -9, rx: Math.PI / 2, r: 2, h: 10 })
                ], csgModified: true
            }, {
                type: 'Board', id: 2, label: 'Lid', px: 0, py: 200, pz: 0, rx: 0, ry: 0, rz: 0,
                w: 340, h: 20, d: 100, notches: 0, csgModified: false, price: 3.5, priceMode: 'fixed', bought: true
            }],
            groups: []
        }));
        const sheet = app.buildWorkshopSheet();
        const figure = sheet.querySelector('.sheet-cuts .sheet-cut');
        const stock = sheet.querySelector('.sheet-stock');
        const blocks = stock.querySelectorAll('.sheet-stock-profile');
        return {
            cutRows: Array.from(figure.querySelectorAll('tbody tr')).map((r) => Array.from(r.children).map((c) => c.textContent)),
            holeText: figure.querySelector('.sheet-cuts-hint').textContent,
            circles: figure.querySelectorAll('svg circle').length,
            hiddenCircles: figure.querySelectorAll('svg circle[stroke-dasharray]').length,
            dashedLines: figure.querySelectorAll('svg line[stroke-dasharray]').length,
            bars: Array.from(stock.querySelectorAll('.sheet-stock-bar .sheet-stock-bar-text')).map((el) => el.textContent),
            bought: blocks[blocks.length - 1].textContent
        };
    });

    // The round cuts leave the straight cut's outline alone and come back as holes
    expect(result.cutRows).toEqual([['A', '45°', '100 mm', '229.3 / 100', '300 / 29.3']]);
    expect(result.holeText).toBe('Holes, centre from the lower left corner: Ø8 at 50 / 50; ' +
        'Ø6 as a groove 3 mm deep on the drawn side, from 100 / 0 to 100 / 100; ' +
        'Ø4 drilled along the face from 150 / 0 to 150 / 100; Ø4 at 30 / 50, 5 mm deep from the back');
    expect(result.circles).toBe(2);
    expect(result.hiddenCircles).toBe(1);
    // Axes of the groove and the hidden bore, plus the two sides of the hidden bore
    expect(result.dashedLines).toBe(4);
    // Nothing to cut for a bought part: one line, no bar
    expect(result.bars).toHaveLength(1);
    expect(result.bars[0]).toContain('Corner');
    expect(result.bought).toMatch(/^Bought ready-made, nothing to cut[A-Z] · Pos\. \d Lid \(340\)$/);
});

test('workshop sheet has a drilling plan with chains of dimensions and depths', async ({ page }) => {
    await gotoApp(page);

    const result = await page.evaluate(() => {
        const app = window.__app;
        app.setLanguage('en');
        const board = (id, label, size, tools) => ({
            type: 'Board', id, label, px: id * 300, py: 0, pz: 0, rx: 0, ry: 0, rz: 0, ...size,
            notches: tools.length, csgModified: true, price: 0, priceMode: 'fixed',
            csgOps: tools.map((tool) => ({ op: 'subtract', tool: { local: true, px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0, ...tool } }))
        });
        const dowel = (tool) => ({ type: 'Dowel', r: 3, ...tool });
        app.restoreScene(JSON.stringify({
            pieces: [
                // Two through holes from the top
                board(1, 'Strip', { w: 180, h: 20, d: 20 }, [dowel({ px: -60, h: 22 }), dowel({ px: 60, h: 22 })]),
                // A blind hole into the bottom end and one into the end face
                board(2, 'Post', { w: 20, h: 198, d: 20 }, [dowel({ py: -85, h: 32 }), dowel({ px: 5, py: 89, rz: Math.PI / 2, h: 14 })]),
                // At a slant: not drawn
                board(3, 'Slant', { w: 100, h: 20, d: 100 }, [dowel({ rz: 0.3, h: 40 })]),
                // A straight cut too: the cut drawing shows its holes, if any
                board(4, 'Notched', { w: 200, h: 40, d: 20 }, [{ type: 'Board', py: 20, w: 40, h: 20, d: 30 }, dowel({ h: 50 })])
            ],
            groups: []
        }));
        const sheet = app.buildWorkshopSheet();
        const figures = Array.from(sheet.querySelectorAll('.sheet-drill .sheet-drill-part'));
        const of = (label) => figures.find((f) => f.querySelector('figcaption').textContent.includes(label));
        const texts = (f) => Array.from(f.querySelectorAll('svg text')).map((el) => el.textContent);
        const notes = (f) => Array.from(f.querySelectorAll('.sheet-cuts-hint')).map((el) => el.textContent);
        return {
            count: figures.length,
            notched: !!of('Notched'),
            strip: { texts: texts(of('Strip')), notes: notes(of('Strip')), circles: of('Strip').querySelectorAll('g > circle').length, sketches: of('Strip').querySelectorAll('svg image').length, faces: of('Strip').querySelectorAll('svg polygon').length },
            post: { texts: texts(of('Post')), notes: notes(of('Post')) },
            slant: notes(of('Slant'))
        };
    });

    expect(result.count).toBe(3);
    expect(result.notched).toBe(false);
    expect(result.strip.circles).toBe(2);
    // One sketch of the part as built per face, with the face laid over it
    expect(result.strip.sketches).toBe(1);
    expect(result.strip.faces).toBe(1);
    expect(result.strip.texts).toEqual(expect.arrayContaining(['Face 1', 'A', 'B', '30', '120', '180', '10', '20']));
    expect(result.strip.texts.filter((s) => s === '30')).toHaveLength(2);
    expect(result.strip.notes).toEqual(['A, B: Ø6, through']);
    // The long face lies flat with the hole 10 mm from the top end; the bottom end shows the foot hole
    expect(result.post.texts).toEqual(expect.arrayContaining(['Face 1', 'Face 2', 'A · 12 deep', 'B · 30 deep', '188', '198']));
    expect(result.post.notes).toEqual(['A: Ø6, 12 mm deep · B: Ø6, 30 mm deep']);
    expect(result.slant).toEqual(['Not drawn here, being at a slant or at an edge of the part: 1']);
});

test('tall add menu stays inside the window and scrolls to its last item', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 500 });
    await gotoApp(page);
    // A long list of custom templates makes the menu taller than the window
    await page.evaluate(() => {
        const templates = [];
        for (let i = 1; i <= 20; i++) templates.push({ name: 'Board ' + i, type: 'Board', w: 100 * i, h: 20, d: 50 });
        localStorage.setItem('woodmodeler_templates', JSON.stringify(templates));
    });
    await page.locator('#add-dropdown > button').click();

    const menuFits = () => page.locator('#add-dropdown .add-menu').evaluate((menu) => ({
        bottom: menu.getBoundingClientRect().bottom,
        windowHeight: window.innerHeight,
        scrolls: menu.scrollHeight > menu.clientHeight
    }));
    const small = await menuFits();
    expect(small.scrolls).toBe(true);
    expect(small.bottom).toBeLessThanOrEqual(small.windowHeight);

    // The limit follows the window while the menu is open
    await page.setViewportSize({ width: 1280, height: 400 });
    const smaller = await menuFits();
    expect(smaller.bottom).toBeLessThanOrEqual(smaller.windowHeight);

    const lastItem = page.locator('#add-dropdown .add-menu-item').last();
    await lastItem.scrollIntoViewIfNeeded();
    const box = await lastItem.boundingBox();
    expect(box.y + box.height).toBeLessThanOrEqual(smaller.windowHeight);
});

test('cutting plan assigns every part to a lettered piece of stock', async ({ page }) => {
    await gotoApp(page);

    const result = await page.evaluate(() => {
        const app = window.__app;
        app.setLanguage('en');
        const add = (type, label, dims) => {
            const mesh = app.makeDefaultForType(type);
            mesh.userData.label = label;
            Object.assign(mesh.userData, dims);
            app.addPiece(mesh);
        };
        for (let i = 0; i < 8; i++) add('Board', 'Rail', { w: 340, h: 47, d: 13.5 });
        // Shorter than the strip is wide: still sawn from the 13.5 × 47 strip
        add('Board', 'Block', { w: 47, h: 30, d: 13.5 });
        add('Board', 'Long rail', { w: 1200, h: 47, d: 13.5 });
        add('Dowel', 'Pin', { r: 3, h: 60 });
        add('Dowel', 'Pin', { r: 3, h: 60 });
        // Ripped to an odd width, sawn from 12 × 50 stock
        add('Board', 'Batten', { w: 265, h: 12, d: 37.2 });
        add('Board', 'Batten', { w: 265, h: 12, d: 37.2 });
        app.setStockSettings([
            { profile: '13.5x47', length: 1000, kerf: 3 },
            { profile: '12x50', name: 'Batten stock', length: 600, kerf: 4, parts: ['12x37.2'] }
        ]);
        const plan = app.buildStockPlan().map((entry) => ({
            key: entry.profile.key,
            bars: entry.bars.map((bar) => ({
                index: bar.index,
                length: bar.length,
                parts: bar.parts.map((p) => p.length),
                rest: bar.rest,
                oversize: bar.oversize
            }))
        }));
        const sheet = app.buildWorkshopSheet();
        return {
            plan,
            summary: Array.from(sheet.querySelectorAll('.sheet-first .sheet-stock-summary li')).map((li) => Array.from(li.children).map((c) => c.textContent)),
            barDrawings: sheet.querySelectorAll('.sheet-stock .sheet-stock-bar').length,
            fromStock: Array.from(sheet.querySelectorAll('.sheet-parts tbody tr')).map((r) => r.lastElementChild.textContent),
            saved: app.serializeStock()
        };
    });

    const regular = (index) => ({ index, length: 1000, parts: [340, 340], rest: 314, oversize: false });
    expect(result.plan).toEqual([
        { key: '12x50', bars: [{ index: 0, length: 600, parts: [265, 265], rest: 62, oversize: false }] },
        { key: '13.5x47', bars: [
            { index: 1, length: 1000, parts: [340, 340, 30], rest: 281, oversize: false },
            regular(2), regular(3), regular(4),
            { index: 5, length: 1200, parts: [1200], rest: 0, oversize: true }
        ] },
        { key: 'R6', bars: [{ index: 6, length: 1000, parts: [60, 60], rest: 874, oversize: false }] }
    ]);
    expect(result.summary).toEqual([
        ['A', '1× Batten stock 12×50×600 mm'],
        ['B–E', '4× Strip 13.5×47×1000 mm'],
        ['F', '1× Strip 13.5×47×1200 mm'],
        ['G', '1× Dowel rod Ø6×1000 mm']
    ]);
    // Bars C–E of the 13.5 × 47 strip are identical and share one drawing
    expect(result.barDrawings).toBe(5);
    // Rail, Block, Long rail, Pin, Batten
    expect(result.fromStock).toEqual(['B–E', 'B', 'F', 'G', 'A']);
    expect(result.saved).toEqual([
        { profile: '12x50', name: 'Batten stock', length: 600, kerf: 4, parts: ['12x37.2'] },
        { profile: '13.5x47', length: 1000, kerf: 3 }
    ]);
});

test('parts split from one piece of stock stay on it, with the offcut from the saved length', async ({ page }) => {
    await gotoApp(page);

    const result = await page.evaluate(() => {
        const app = window.__app;
        app.setLanguage('en');
        const source = { sourceId: 'plank-1', sourceLabel: 'Plank 2000', sourceLength: 1000, sourceKerf: 3, sourcePrice: 0, sourcePriceMode: 'fixed' };
        [['Shelf', 400], ['Side', 300]].forEach(([label, w]) => {
            const mesh = app.makeDefaultForType('Board');
            Object.assign(mesh.userData, source, { label, w, h: 20, d: 100 });
            app.addPiece(mesh);
        });
        // Same cross-section without a source: planned onto its own piece of stock
        const loose = app.makeDefaultForType('Board');
        Object.assign(loose.userData, { label: 'Loose', w: 500, h: 20, d: 100 });
        app.addPiece(loose);
        // Bought ready-made: a piece of stock of its own size, not packed onto a trade length
        const bought = app.makeDefaultForType('Board');
        Object.assign(bought.userData, { label: 'Lid', w: 340, h: 20, d: 100, price: 3.5, priceMode: 'fixed', bought: true });
        app.addPiece(bought);
        // The source fields survive a save/load round trip
        app.restoreScene(app.serializeScene());
        const plan = app.buildStockPlan();
        return {
            bars: plan[0].bars.map((bar) => ({ length: bar.length, parts: bar.parts.map((p) => p.length), rest: bar.rest })),
            panel: Array.from(document.querySelectorAll('#object-list-items .stock-group')).map((h) => [h.textContent, h.title])
        };
    });

    expect(result.bars).toEqual([
        { length: 1000, parts: [400, 300], rest: 294 },
        { length: 340, parts: [340], rest: 0 },
        { length: 2000, parts: [500], rest: 1497 }
    ]);
    expect(result.panel).toEqual([
        ['▸ A · Plank 2000', 'A · Plank 2000\n2 parts · offcut 294'],
        ['▸ B · Board 20×100×340 mm', 'B · Board 20×100×340 mm\n1 part'],
        ['▸ C · Board 20×100×2000 mm', 'C · Board 20×100×2000 mm\n1 part · offcut 1497']
    ]);
});

test('stock packing finds the optimum best fit decreasing misses, and the cheapest mix of lengths', async ({ page }) => {
    await gotoApp(page);

    const result = await page.evaluate(() => {
        const app = window.__app;
        const items = (lengths) => lengths.map((length, i) => ({ length, pos: i + 1 }));
        const bars = (packed) => ({
            optimal: packed.optimal,
            bars: packed.bars.map((bar) => [bar.length, bar.price, bar.parts.map((p) => p.length), bar.rest])
        });
        return {
            // Best fit decreasing needs 3 pieces of stock here: 500+400, 300+300+300, 200
            single: bars(app.packStock(items([500, 400, 300, 300, 300, 200]), [{ length: 1000, price: null }], 0)),
            // 3 × 1000 costs 9, 2000 + 1000 costs 7
            mixed: bars(app.packStock(items([900, 900, 400]), [{ length: 1000, price: 3 }, { length: 2000, price: 4 }], 3)),
            offers: [app.parseStockOffers('2000 = 3,90; 1000'), app.parseStockOffers('2000 mm @ €4.5'), app.parseStockOffers('abc'), app.parseStockOffers('')]
        };
    });

    expect(result.single).toEqual({ optimal: true, bars: [[1000, null, [500, 300, 200], 0], [1000, null, [400, 300, 300], 0]] });
    expect(result.mixed).toEqual({ optimal: true, bars: [[2000, 4, [900, 900], 194], [1000, 3, [400], 597]] });
    expect(result.offers).toEqual([
        [{ length: 1000, price: null }, { length: 2000, price: 3.9 }],
        [{ length: 2000, price: 4.5 }],
        null,
        []
    ]);
});

test('optimize proposes catalog stock and repacked split parts; apply saves it with the model', async ({ page }) => {
    await gotoApp(page);

    const result = await page.evaluate(() => {
        const app = window.__app;
        app.setLanguage('en');
        app.setStockCatalog([
            { profile: '12x50', name: 'Batten', offers: [{ length: 1000, price: 2.1 }, { length: 2000, price: 3.9 }] },
            { profile: 'R6', offers: [{ length: 1000, price: 1.2 }] }
        ]);
        const add = (type, label, dims) => {
            const mesh = app.makeDefaultForType(type);
            mesh.userData.label = label;
            Object.assign(mesh.userData, dims);
            app.addPiece(mesh);
        };
        // Two strip widths of one thickness: merged into 12 × 44 by default, which has no price
        for (let i = 0; i < 4; i++) add('Board', 'Rail', { w: 600, h: 12, d: 37.2 });
        for (let i = 0; i < 2; i++) add('Board', 'Post', { w: 700, h: 12, d: 44 });
        // Split from a 2000 mm plank, plus one more part of the same cross-section
        const source = { sourceId: 'plank-1', sourceLabel: 'Plank 2000', sourceLength: 2000, sourceKerf: 3, sourcePrice: 6, sourcePriceMode: 'fixed', price: 0 };
        add('Board', 'Shelf', Object.assign({}, source, { w: 400, h: 20, d: 100 }));
        add('Board', 'Side', Object.assign({}, source, { w: 300, h: 20, d: 100 }));
        add('Board', 'Loose', { w: 500, h: 20, d: 100, price: 2 });
        add('Dowel', 'Pin', { r: 3, h: 30, price: 0.2, bought: true });
        add('Dowel', 'Rod', { r: 3, h: 400 });
        app.restoreScene(app.serializeScene());
        const plan = () => app.buildStockPlan().map((entry) => [entry.profile.key, entry.bars.map((bar) => [bar.length, bar.price, bar.parts.map((p) => p.length)])]);
        const costs = () => Array.from(document.querySelectorAll('#cost-items .cost-row')).map((r) => r.textContent)
            .concat(document.getElementById('cost-total').textContent);
        const before = { plan: plan(), costs: costs() };
        app.openStockModal();
        app.optimizeStockDraft();
        const dialog = {
            proposal: document.querySelector('#stock-rows .stock-proposal').textContent,
            changes: Array.from(document.querySelectorAll('#stock-rows .stock-proposal-changes li')).map((li) => li.textContent),
            // Entries the proposal moved parts to are opened
            open: Array.from(document.querySelectorAll('#stock-rows details.stock-entry[open]')).map((d) => d.dataset.key),
            repack: document.querySelector('#stock-rows .stock-option input').checked
        };
        // Nothing is saved before Apply
        const unchanged = JSON.stringify(plan()) === JSON.stringify(before.plan);
        document.getElementById('stock-confirm').click();
        const sheet = app.buildWorkshopSheet();
        return {
            before, dialog, unchanged,
            after: { plan: plan(), costs: costs() },
            summary: Array.from(sheet.querySelectorAll('.sheet-first .sheet-stock-summary li')).map((li) => li.lastElementChild.textContent),
            saved: app.serializeStock(),
            options: app.serializeStockOptions()
        };
    });

    expect(result.before.plan).toEqual([
        ['12x44', [[2000, null, [700, 600, 600]], [2000, null, [700, 600, 600]]]],
        ['20x100', [[2000, null, [400, 300]], [2000, null, [500]]]],
        ['R6', [[30, null, [30]], [1000, 1.2, [400]]]]
    ]);
    expect(result.dialog).toEqual({
        proposal: 'Proposal: 4 pieces of stock · offcut 1570 mm · $9.00 + 1 without price, instead of 5 pieces of stock · offcut 3570 mm · $1.20 + 4 without price. Apply saves it.',
        changes: ['12 × 37.2 mm parts from 12 × 50 mm', '12 × 44 mm parts from 12 × 50 mm', 'Split parts packed freely'],
        open: ['12x50'],
        repack: true
    });
    expect(result.unchanged).toBe(true);
    expect(result.after.plan).toEqual([
        ['12x50', [[2000, 3.9, [700, 600, 600]], [2000, 3.9, [700, 600, 600]]]],
        ['20x100', [[2000, null, [500, 400, 300]]]],
        ['R6', [[30, null, [30]], [1000, 1.2, [400]]]]
    ]);
    // Stock with a price costs that price; without one, the parts' own prices count
    expect(result.after.costs).toEqual([
        'A · Batten 12×50×2000 mm$3.90',
        'B · Batten 12×50×2000 mm$3.90',
        'C · Board 20×100×2000 mm$8.00',
        'D · Dowel rod Ø6×30 mm$0.20',
        'E · Dowel rod Ø6×1000 mm$1.20',
        'Total: $17.20'
    ]);
    expect(result.summary).toEqual([
        '2× Batten 12×50×2000 mm · $7.80',
        '1× Board 20×100×2000 mm',
        '1× Dowel rod Ø6×30 mm',
        '1× Dowel rod Ø6×1000 mm · $1.20'
    ]);
    // Catalog offers are written into the file, so it plans the same elsewhere
    expect(result.saved).toEqual([
        { profile: '12x50', name: 'Batten', offers: [{ length: 1000, price: 2.1 }, { length: 2000, price: 3.9 }], parts: ['12x37.2', '12x44'] },
        { profile: 'R6', offers: [{ length: 1000, price: 1.2 }] }
    ]);
    expect(result.options).toEqual({ repackSplit: true });
});

test('stock dialog lists what to buy and moves parts to other stock', async ({ page }) => {
    await gotoApp(page);

    const result = await page.evaluate(() => {
        const app = window.__app;
        app.setLanguage('en');
        app.setStockCatalog([{ profile: '12x50', name: 'Batten', offers: [{ length: 2000, price: 3.9 }] }]);
        const add = (type, label, dims) => {
            const mesh = app.makeDefaultForType(type);
            mesh.userData.label = label;
            Object.assign(mesh.userData, dims);
            app.addPiece(mesh);
        };
        for (let i = 0; i < 3; i++) add('Board', 'Rail', { w: 600, h: 12, d: 37.2 });
        add('Board', 'Post', { w: 700, h: 12, d: 44 });
        app.restoreScene(app.serializeScene());
        app.openStockModal();
        const rows = () => document.getElementById('stock-rows');
        const heads = () => Array.from(rows().querySelectorAll('details.stock-entry')).map((d) => ({
            key: d.dataset.key,
            name: d.querySelector('.stock-entry-title strong').textContent,
            buy: d.querySelector('.stock-entry-buy').textContent,
            cost: d.querySelector('.stock-entry-cost').textContent,
            rest: d.querySelector('.stock-entry-rest').textContent
        }));
        const summary = () => rows().querySelector('.stock-summary').textContent;
        const first = { summary: summary(), heads: heads() };

        // Rails sawn from the catalog batten instead of the merged 12 × 44 strip
        const select = rows().querySelector('details[data-key="12x44"] .stock-part-row select');
        const options = Array.from(select.options).map((o) => o.textContent);
        select.value = '12x50';
        select.dispatchEvent(new Event('change'));
        const moved = {
            heads: heads(),
            open: Array.from(rows().querySelectorAll('details.stock-entry[open]')).map((d) => d.dataset.key)
        };

        // Lengths typed for the post's own size: the head and totals follow, the list becomes the project's
        const entry = rows().querySelector('details[data-key="12x44"]');
        const price = entry.querySelector('.stock-offer-price');
        price.value = '2.5';
        price.dispatchEvent(new Event('input'));
        const priced = {
            summary: summary(),
            cost: entry.querySelector('.stock-entry-cost').textContent,
            source: entry.querySelector('.stock-badge').textContent
        };
        document.getElementById('stock-confirm').click();
        return { first, options, moved, priced, saved: app.serializeStock() };
    });

    // Without entries the rails are ripped from the strip merged with the post
    expect(result.first.summary).toBe('Buy 2 pieces of stockno prices known yetoffcuts 1488 mm in total · proven best split');
    expect(result.first.heads).toEqual([
        { key: '12x44', name: 'Strip', buy: '2 × 2000 mm', cost: 'no price', rest: 'offcut 1488 mm' }
    ]);
    expect(result.options).toEqual([
        'Automatic: 12 × 44 mm', 'Own size: 12 × 37.2 mm', '12 × 50 mm · in catalog', 'Other cross-section…'
    ]);
    expect(result.moved.heads).toEqual([
        { key: '12x44', name: 'Strip', buy: '1 × 2000 mm', cost: 'no price', rest: 'offcut 1297 mm' },
        { key: '12x50', name: 'Batten', buy: '1 × 2000 mm', cost: '$3.90', rest: 'offcut 191 mm' }
    ]);
    expect(result.moved.open).toEqual(['12x50']);
    expect(result.priced).toEqual({
        summary: 'Buy 2 pieces of stock$6.40offcuts 1488 mm in total · proven best split',
        cost: '$2.50',
        source: 'Set in this project'
    });
    expect(result.saved).toEqual([
        { profile: '12x44', offers: [{ length: 2000, price: 2.5 }] },
        { profile: '12x50', name: 'Batten', offers: [{ length: 2000, price: 3.9 }], parts: ['12x37.2'] }
    ]);
});

test('optimize swaps project lengths without prices for the catalog, but keeps cheaper ones', async ({ page }) => {
    await gotoApp(page);

    const result = await page.evaluate(() => {
        const app = window.__app;
        app.setLanguage('en');
        app.setStockCatalog([
            { profile: '12x50', name: 'Batten', offers: [{ length: 1000, price: 2.1 }, { length: 2000, price: 3.9 }] },
            { profile: '20x100', name: 'Board', offers: [{ length: 2000, price: 5 }] }
        ]);
        // As saved before the catalog had prices: a length of its own, without one
        app.setStockSettings([
            { profile: '12x50', length: 2000, parts: ['12x37.2'] },
            { profile: '20x100', offers: [{ length: 2000, price: 4 }] }
        ]);
        const add = (label, dims) => {
            const mesh = app.makeDefaultForType('Board');
            mesh.userData.label = label;
            Object.assign(mesh.userData, dims);
            app.addPiece(mesh);
        };
        for (let i = 0; i < 4; i++) add('Rail', { w: 600, h: 12, d: 37.2 });
        add('Shelf', { w: 500, h: 20, d: 100 });
        app.restoreScene(app.serializeScene());
        const plan = () => app.buildStockPlan().map((entry) => [entry.profile.key, entry.bars.map((bar) => [bar.length, bar.price])]);
        const before = plan();
        app.openStockModal();
        app.optimizeStockDraft();
        const dialog = {
            changes: Array.from(document.querySelectorAll('#stock-rows .stock-proposal-changes li')).map((li) => li.textContent),
            open: Array.from(document.querySelectorAll('#stock-rows details.stock-entry[open]')).map((d) => d.dataset.key),
            badges: Array.from(document.querySelectorAll('#stock-rows details.stock-entry')).map((d) => d.querySelector('.stock-badge').textContent)
        };
        document.getElementById('stock-confirm').click();
        return { before, dialog, after: plan(), saved: app.serializeStock() };
    });

    expect(result.before).toEqual([
        ['12x50', [[2000, null], [2000, null]]],
        ['20x100', [[2000, 4]]]
    ]);
    expect(result.dialog).toEqual({
        changes: ['Batten 12 × 50 mm: lengths and prices from the stock catalog'],
        open: ['12x50'],
        badges: ['From the stock catalog', 'Set in this project']
    });
    expect(result.after).toEqual([
        ['12x50', [[2000, 3.9], [1000, 2.1]]],
        ['20x100', [[2000, 4]]]
    ]);
    // The catalog's lengths go into the file, so it plans the same elsewhere
    expect(result.saved).toEqual([
        { profile: '12x50', name: 'Batten', offers: [{ length: 1000, price: 2.1 }, { length: 2000, price: 3.9 }], parts: ['12x37.2'] },
        { profile: '20x100', offers: [{ length: 2000, price: 4 }] }
    ]);
});

test('optimize moves parts back to their own size when the catalog makes it cheaper', async ({ page }) => {
    await gotoApp(page);

    const result = await page.evaluate(() => {
        const app = window.__app;
        app.setLanguage('en');
        app.setStockCatalog([
            { profile: '13.5x40', name: 'Wide', offers: [{ length: 2000, price: 8.5 }] },
            { profile: '13.5x30', name: 'Narrow', offers: [{ length: 900, price: 3.45 }, { length: 2000, price: 5.5 }] }
        ]);
        // An earlier plan put the walls on the wide strip, while their own size still has a
        // project length without a price: neither going back nor the catalog lengths alone win
        app.setStockSettings([
            { profile: '13.5x30', length: 2000 },
            { profile: '13.5x40', parts: ['13.5x30'] }
        ]);
        for (const w of [200, 200, 173, 173]) {
            const mesh = app.makeDefaultForType('Board');
            Object.assign(mesh.userData, { label: 'Wall', w, h: 30, d: 13.5 });
            app.addPiece(mesh);
        }
        app.restoreScene(app.serializeScene());
        const plan = () => app.buildStockPlan().map((entry) => [entry.profile.key, entry.bars.map((bar) => [bar.length, bar.price])]);
        const before = plan();
        app.openStockModal();
        app.optimizeStockDraft();
        const changes = Array.from(document.querySelectorAll('#stock-rows .stock-proposal-changes li')).map((li) => li.textContent);
        document.getElementById('stock-confirm').click();
        return { before, changes, after: plan() };
    });

    expect(result.before).toEqual([['13.5x40', [[2000, 8.5]]]]);
    expect(result.changes).toEqual([
        'Narrow 13.5 × 30 mm: lengths and prices from the stock catalog',
        '13.5 × 30 mm parts from their own size'
    ]);
    expect(result.after).toEqual([['13.5x30', [[900, 3.45]]]]);
});

test('language and currency selects in the settings menu keep it open', async ({ page }) => {
    await gotoApp(page);
    await page.evaluate(() => window.__app.setLanguage('de'));
    const menu = page.locator('#settings-dropdown');
    await menu.locator('button').first().click();
    await expect(menu).toHaveClass(/\bopen\b/);
    // Clicking the select used to close the menu, and the select's list with it
    await page.locator('#lang-select').click();
    await expect(menu).toHaveClass(/\bopen\b/);
    await page.locator('#lang-select').selectOption('en');
    expect(await page.evaluate(() => window.__app.getLanguage())).toBe('en');
    await page.locator('#currency-select').click();
    await expect(menu).toHaveClass(/\bopen\b/);
    // A click outside still closes it
    await page.mouse.click(5, 400);
    await expect(menu).not.toHaveClass(/\bopen\b/);
});

test('surface colors: sides per shape, cut faces, save round trip and paint totals', async ({ page }) => {
    await gotoApp(page);
    const result = await page.evaluate(() => {
        const app = window.__app;
        app.setFinishes([
            { id: 'w', name: 'Pure white', hex: '#f1ece1', code: 'RAL 9010', kind: 'opaque', coverage: 10, coats: 2, packSize: 0.75, packPrice: 12 },
            { id: 'o', name: 'Oil', hex: '#b5651d', kind: 'glaze' }
        ]);
        const sides = {};
        app.ADD_TYPES.forEach((type) => {
            const m = app.makeDefaultForType(type);
            sides[type] = app.pieceSides(m);
            m.geometry.dispose();
        });
        // Default board: 100 x 20 x 50 mm
        const board = app.makeDefaultForType('Board');
        app.addPiece(board);
        const areas = app.pieceSideAreas(board);
        app.setPieceSideColors(board, ['top', 'front'], 'w');
        app.setPieceSideColors(board, ['end'], 'o');
        const painted = { color: !!board.geometry.attributes.color, vertexColors: board.material.vertexColors };
        const totals = app.finishTotals().map((x) => [x.finish.id, Math.round(x.area * 1e6), x.liters, x.packs, x.cost]);
        // A dowel through the board leaves cut faces that stay raw wood
        const dowel = app.makeDefaultForType('Dowel');
        app.addPiece(dowel);
        dowel.position.copy(board.position);
        dowel.updateMatrixWorld(true);
        app.performCut(board, dowel);
        const afterCut = app.pieceSides(board);
        const json = app.serializeScene();
        app.restoreScene(json);
        // restoreScene replaces the pieces array, so __app.pieces is stale here: walk the scene.
        const restored = app.scene.children.find((c) => c.userData && c.userData.type === 'Board');
        const sheet = app.buildWorkshopSheet();
        const finishPage = sheet.querySelector('.sheet-finishes');
        return {
            sides, areas, painted, totals, afterCut,
            saved: JSON.parse(json).pieces[0].colors,
            restored: {
                colors: restored.userData.colors,
                color: !!restored.geometry.attributes.color,
                vertexColors: restored.material.vertexColors
            },
            savedFinishes: app.serializeFinishes().map((f) => f.id),
            finishRows: finishPage ? finishPage.querySelectorAll('tbody tr').length : 0,
            partsHeader: Array.from(sheet.querySelectorAll('.sheet-parts th')).pop().textContent
        };
    });
    expect(result.sides).toEqual({
        'Board': ['top', 'bottom', 'front', 'back', 'start', 'end'],
        'Frustum Board': ['top', 'bottom', 'front', 'back', 'start', 'end'],
        'Pyramid Frustum': ['top', 'bottom', 'front', 'back', 'start', 'end'],
        'Frame': ['top', 'bottom', 'front', 'back', 'start', 'end', 'inner'],
        'Dowel': ['top', 'bottom', 'mantle'],
        'Wedge': ['bottom', 'front', 'back', 'start', 'end'],
        'L-Bracket': ['top', 'bottom', 'front', 'back', 'start', 'end', 'inner'],
        'Tapered Leg': ['top', 'bottom', 'mantle']
    });
    expect(result.areas).toEqual({ top: 5000, bottom: 5000, front: 2000, back: 2000, start: 1000, end: 1000 });
    expect(result.painted).toEqual({ color: true, vertexColors: true });
    // 0.007 m² x 2 coats / 10 m²/l = 0.0014 l: one 0.75 l can. The oil has no coverage.
    expect(result.totals).toEqual([['w', 7000, 0.0014, 1, 12], ['o', 1000, null, null, null]]);
    expect(result.afterCut).toEqual(['top', 'bottom', 'front', 'back', 'start', 'end', 'cut']);
    expect(result.saved).toEqual({ top: 'w', front: 'w', end: 'o' });
    expect(result.restored).toEqual({ colors: { top: 'w', front: 'w', end: 'o' }, color: true, vertexColors: true });
    expect(result.savedFinishes).toEqual(['w', 'o']);
    // Two colors plus the total row
    expect(result.finishRows).toBeGreaterThanOrEqual(3);
    expect(result.partsHeader).toBe('Surface');
});

test('ungrouping gives the parts their own colors back, not the selection tint', async ({ page }) => {
    await gotoApp(page);
    const result = await page.evaluate(() => {
        const app = window.__app;
        app.setFinishes([{ id: 'r', name: 'Red', hex: '#b03020', kind: 'opaque' }]);
        const base = { notches: 0, csgModified: false, rx: 0, ry: 0, rz: 0, w: 100, h: 20, d: 50, groupId: 'grp_1' };
        app.restoreScene(JSON.stringify({
            pieces: [
                { ...base, type: 'Board', id: 1, label: 'Raw', px: 0, py: 10, pz: 0 },
                { ...base, type: 'Board', id: 2, label: 'Painted', px: 200, py: 10, pz: 0, colors: { top: 'r' } }
            ],
            groups: [{ gId: 'grp_1', px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0 }]
        }));
        // restoreScene replaces the pieces and groups arrays, so read them fresh
        const parts = app.getPieces().slice();
        const look = () => parts.map((m) => [m.material.color.getHex(), m.material.emissive.getHex()]);
        const before = look();
        const group = parts[0].parent;
        app.selectGroup(group);
        const tinted = look();
        app.ungroup();
        return {
            before,
            tinted,
            after: look(),
            parents: parts.map((m) => m.parent === app.scene)
        };
    });
    expect(result.tinted).not.toEqual(result.before);
    expect(result.after).toEqual(result.before);
    expect(result.parents).toEqual([true, true]);
});

test('colors dialog adds a RAL color, saves it to the catalog and removing it clears the sides', async ({ page }) => {
    await gotoApp(page);
    await page.evaluate(() => {
        window.__app.setFinishCatalog([]);
        const board = window.__app.makeDefaultForType('Board');
        window.__app.addPiece(board);
        window.__app.openColorsModal();
    });
    const ral = page.locator('#colors-rows .colors-add input');
    await ral.fill('9010');
    await ral.press('Enter');
    await expect(page.locator('#colors-rows tbody tr')).toHaveCount(1);
    await expect(page.locator('#colors-rows tbody tr input[type="text"]').nth(1)).toHaveValue('RAL 9010');
    await page.locator('#colors-rows tbody tr button', { hasText: 'To catalog' }).click();
    await page.locator('#colors-confirm').click();
    const applied = await page.evaluate(() => {
        const app = window.__app;
        const f = app.getFinishes()[0];
        app.setPieceSideColors(app.pieces[0], ['top'], f.id);
        return {
            finish: [f.code, f.hex, f.kind, f.coats],
            catalog: app.getFinishCatalog().map((c) => c.code)
        };
    });
    expect(applied.finish).toEqual(['RAL 9010', '#f7f9ef', 'opaque', 2]);
    expect(applied.catalog).toEqual(['RAL 9010']);
    // Removing a color in use asks first and turns its sides back into raw wood
    page.once('dialog', (dialog) => dialog.accept());
    await page.evaluate(() => window.__app.openColorsModal());
    await page.locator('#colors-rows tbody tr button', { hasText: '×' }).first().click();
    await page.locator('#colors-confirm').click();
    const after = await page.evaluate(() => ({
        finishes: window.__app.getFinishes().length,
        colors: window.__app.pieces[0].userData.colors || null,
        catalog: window.__app.getFinishCatalog().length
    }));
    expect(after).toEqual({ finishes: 0, colors: null, catalog: 1 });
});

test('paint mode paints the clicked side, Shift+click the whole part', async ({ page }) => {
    await gotoApp(page);
    // Screen point of the centre of the board's top face
    const point = await page.evaluate(() => {
        const app = window.__app;
        app.setFinishes([{ id: 'r', name: 'Red', hex: '#a02020' }]);
        const board = app.makeDefaultForType('Board');
        app.addPiece(board);
        app.selectPiece(null);
        app.frameToObject(board);
        app.forceRender();
        app.enterPaintMode();
        const p = new app.THREE.Vector3(0, 20, 0).project(app.camera);
        const rect = app.renderer.domElement.getBoundingClientRect();
        return { x: rect.left + (p.x + 1) / 2 * rect.width, y: rect.top + (1 - p.y) / 2 * rect.height };
    });
    await expect(page.locator('#paint-palette button.active')).toContainText('Red');
    await page.mouse.click(point.x, point.y);
    expect(await page.evaluate(() => window.__app.pieces[0].userData.colors)).toEqual({ top: 'r' });
    await page.keyboard.down('Shift');
    await page.mouse.click(point.x, point.y);
    await page.keyboard.up('Shift');
    expect(await page.evaluate(() => Object.keys(window.__app.pieces[0].userData.colors).sort()))
        .toEqual(['back', 'bottom', 'end', 'front', 'start', 'top']);
    await page.keyboard.press('Escape');
    await expect(page.locator('#paint-palette')).not.toHaveClass(/\bopen\b/);
});

test('parts list counts parts turned by 180° as the same part', async ({ page }) => {
    await gotoApp(page);
    const rows = await page.evaluate(() => {
        const hole = (x) => [{ op: 'subtract', tool: { type: 'Dowel', local: true, px: x, py: 0, pz: 0, rx: 0, ry: 0, rz: 0, r: 3, h: 40 } }];
        const spec = (id, x, at) => ({
            type: 'Board', id, label: 'Post', notches: 1, csgModified: true, csgOps: hole(x),
            px: at, py: 10, pz: 0, rx: 0, ry: 0, rz: 0, w: 100, h: 20, d: 50
        });
        // The same board with its hole 30 mm left and 30 mm right of the middle: one turned by 180°
        window.__app.restoreScene(JSON.stringify({ pieces: [spec(1, 30, 0), spec(2, -30, 300)] }));
        const sheet = window.__app.buildWorkshopSheet();
        return Array.from(sheet.querySelectorAll('.sheet-parts tbody tr')).map((tr) => tr.querySelectorAll('td')[2].textContent);
    });
    expect(rows).toEqual(['2×']);
});

test('workshop sheet adds a cut top view for parts under a top', async ({ page }) => {
    await gotoApp(page);
    const result = await page.evaluate(() => {
        const spec = (id, label, w, h, d, x, y, z) => ({
            type: 'Board', id, label, notches: 0, csgModified: false,
            px: x, py: y, pz: z, rx: 0, ry: 0, rz: 0, w, h, d
        });
        // A table: a top over four legs and two rails, which the plain top view cannot show
        const pieces = [spec(1, 'Top', 300, 20, 300, 0, 210, 0)];
        [[-130, -130], [130, -130], [-130, 130], [130, 130]].forEach(([x, z], i) => {
            pieces.push(spec(2 + i, 'Leg', 40, 200, 40, x, 100, z));
        });
        pieces.push(spec(6, 'Rail', 220, 60, 20, 0, 170, -130), spec(7, 'Rail', 220, 60, 20, 0, 170, 130));
        window.__app.setLanguage('en');
        window.__app.restoreScene(JSON.stringify({ pieces }));
        const sheet = window.__app.buildWorkshopSheet();
        return Array.from(sheet.querySelectorAll('.sheet-section figcaption')).map((c) => c.textContent);
    });
    // Cut right on top of legs and rails: the table top is taken away whole
    expect(result).toEqual(['Top view cut at 200 mm height: everything above taken away, cut faces dark (mm)']);
});

test('Japanese lantern example is joined without glue: joints fit, nothing overlaps, cuts survive save/reload', async ({ page }) => {
    await gotoApp(page);
    const model = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'examples', 'japanese-lantern.woodmodel.json'), 'utf8'));
    const lanternJson = JSON.stringify({ pieces: model.pieces, groups: model.groups || [], rulers: model.rulers || [] });
    const result = await page.evaluate((lanternJson) => {
        const app = window.__app;
        const THREE = app.THREE;
        // Signed volume of a closed mesh (divergence theorem)
        function volume(geo) {
            const p = geo.attributes.position;
            const idx = geo.index;
            const n = idx ? idx.count : p.count;
            const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
            let v = 0;
            for (let i = 0; i < n; i += 3) {
                a.fromBufferAttribute(p, idx ? idx.getX(i) : i);
                b.fromBufferAttribute(p, idx ? idx.getX(i + 1) : i + 1);
                c.fromBufferAttribute(p, idx ? idx.getX(i + 2) : i + 2);
                v += a.dot(b.cross(c)) / 6;
            }
            return v;
        }
        // Volume two meshes share
        function overlap(m1, m2) {
            return volume(m1.geometry) - volume(app.csgSubtract(m1, m2));
        }
        // The post as a plain blank at the same place
        function blankOf(post) {
            const ud = post.userData;
            const blank = new THREE.Mesh(new THREE.BoxGeometry(ud.w, ud.h, ud.d));
            post.updateMatrixWorld(true);
            post.matrixWorld.decompose(blank.position, blank.quaternion, blank.scale);
            return blank;
        }

        app.restoreScene(lanternJson);
        app.scene.updateMatrixWorld(true);
        const W = 240, H = 360, S = 30;
        const groove = S * 0.2, panelD = S * 0.3, floorT = S / 2, tenon = S / 2, tenonH = S / 3;
        const byLabel = {};
        app.getPieces().forEach((m) => { byLabel[m.userData.label] = m; });
        const posts = [1, 2, 3, 4].map((i) => byLabel['Post ' + i]);
        const others = app.getPieces().filter((m) => posts.indexOf(m) === -1);
        const sides = others.filter((m) => m.userData.type === 'Frame');

        let maxOverlap = 0;
        posts.forEach((p) => others.forEach((o) => { maxOverlap = Math.max(maxOverlap, Math.abs(overlap(p, o))); }));
        const blank = blankOf(posts[0]);
        const sideFill = sides.map((s) => overlap(s, blank)).filter((v) => v > 1e-3);
        const tenonBox = new THREE.Mesh(new THREE.BoxGeometry(2 * S, tenonH, 2 * S));
        posts[0].getWorldPosition(tenonBox.position);
        tenonBox.position.y = H - tenonH / 2;
        // Material taken off the post where the floor corner sits, and how much of it the floor fills
        const floorFill = overlap(byLabel.Floor, blank) - (S / 2) * (S / 2) * floorT;
        // What stands above the shoulder is exactly the tenon
        const tenonFill = overlap(posts[0], tenonBox) - tenon * tenon * tenonH;

        const before = {};
        app.getPieces().forEach((m) => { before[m.userData.label] = volume(m.geometry); });
        app.restoreScene(app.serializeScene());
        let reloadDiff = 0;
        app.getPieces().forEach((m) => { reloadDiff = Math.max(reloadDiff, Math.abs(volume(m.geometry) - before[m.userData.label])); });

        return {
            notches: posts.map((p) => p.userData.notches).concat([byLabel.Roof.userData.notches, byLabel.Floor.userData.notches]),
            allLocal: posts.concat([byLabel.Roof]).every((m) => m.userData.csgOps.every((op) => op.tool.local === true)),
            postCutsShared: posts.every((p) => JSON.stringify(p.userData.csgOps) === JSON.stringify(posts[0].userData.csgOps)),
            maxOverlap,
            floorFill,
            sideFill: sideFill.map((v) => v - groove * panelD * (H - 2 * S)),
            tenonFill,
            reloadCount: app.getPieces().length,
            reloadNotches: app.getPieces().reduce((sum, m) => sum + m.userData.notches, 0),
            reloadDiff
        };
    }, lanternJson);

    // 1 floor housing + 2 grooves + 4 shoulder cuts per post; 4 blind holes in the roof
    expect(result.notches).toEqual([7, 7, 7, 7, 4, 0]);
    expect(result.allLocal).toBe(true);
    expect(result.postCutsShared).toBe(true);
    expect(result.maxOverlap).toBeLessThan(0.1);
    expect(Math.abs(result.floorFill)).toBeLessThan(0.1);
    // Exactly the two panels next to the post reach into its grooves
    expect(result.sideFill.length).toBe(2);
    result.sideFill.forEach((v) => expect(Math.abs(v)).toBeLessThan(0.1));
    expect(Math.abs(result.tenonFill)).toBeLessThan(0.1);
    expect(result.reloadCount).toBe(10);
    expect(result.reloadNotches).toBe(4 * 7 + 4);
    expect(result.reloadDiff).toBeLessThan(0.01);
});

// A made-up assembly, hung into the list through the test hook: the list ships empty for now
async function addTestAssembly(page) {
    await page.evaluate(() => {
        window.__app.builtInAssemblies.push({
            key: 'test',
            nameKey: 'asm.section',
            params: [
                { name: 'width', labelKey: 'type.Board', default: 300, min: 50, max: 1000 },
                { name: 'joint', labelKey: 'type.Dowel', default: 'a', options: [
                    { value: 'a', labelKey: 'type.Wedge' },
                    { value: 'b', labelKey: 'type.Frame' }
                ] }
            ],
            validate: (p) => (p.width < 100 ? 'too narrow' : null),
            dims: (p) => p.width + ' mm',
            build: (p) => [
                { type: 'Board', w: p.width, h: 20, d: 40, px: 0, py: 10, pz: 0, labelKey: 'type.Board' },
                { type: 'Board', w: p.width, h: 20, d: 40, px: 0, py: 10, pz: 100, label: p.joint }
            ]
        });
    });
}

test('assemblies clamp and check their parameters and name their parts in the current language', async ({ page }) => {
    await gotoApp(page);
    await addTestAssembly(page);
    const result = await page.evaluate(() => {
        const app = window.__app;
        const asm = app.builtInAssemblies[app.builtInAssemblies.length - 1];
        app.setLanguage('de');
        // Within the range but rejected by validate(): nothing is inserted
        const rejected = app.addAssembly(asm, { width: 80 });
        const countAfterRejected = app.getPieces().length;
        // Out of range and an unknown choice: clamped to the maximum, the default choice
        const inserted = app.addAssembly(asm, { width: 5000, joint: 'zz' });
        return {
            rejected,
            countAfterRejected,
            inserted,
            parts: app.getPieces().map((m) => ({ label: m.userData.label, w: m.userData.w }))
        };
    });
    expect(result.rejected).toBe(false);
    expect(result.countAfterRejected).toBe(0);
    expect(result.inserted).toBe(true);
    expect(result.parts).toEqual([{ label: 'Brett', w: 1000 }, { label: 'a', w: 1000 }]);
});

test('assembly dialog shows what is wrong, inserts on Enter and closes on Escape', async ({ page }) => {
    await gotoApp(page);
    await page.evaluate(() => window.__app.setLanguage('en'));
    await addTestAssembly(page);
    const count = () => page.evaluate(() => window.__app.getPieces().length);

    await page.locator('#add-dropdown > button').click();
    const item = page.locator('#add-dropdown .add-menu-item').filter({ hasText: 'Assemblies' });
    await expect(item).toContainText('300 mm');
    await item.click();

    const modal = page.locator('#asm-modal');
    await expect(modal).toHaveClass(/open/);
    await expect(page.locator('#asm-param-width')).toHaveValue('300');
    await expect(page.locator('#asm-param-joint option')).toHaveText(['Wedge', 'Frame']);
    const error = page.locator('#asm-error');
    const confirm = page.locator('#asm-confirm');
    await expect(error).toBeHidden();

    await page.locator('#asm-param-width').fill('20');
    await expect(error).toHaveText('Board: between 50 and 1000 mm');
    await expect(confirm).toBeDisabled();
    await page.locator('#asm-param-width').fill('90');
    await expect(error).toHaveText('too narrow');
    // Enter does nothing while the input is wrong
    await page.locator('#asm-param-width').press('Enter');
    await expect(modal).toHaveClass(/open/);

    await page.locator('#asm-param-width').fill('400');
    await expect(error).toBeHidden();
    await expect(confirm).toBeEnabled();
    await page.locator('#asm-param-joint').selectOption('b');
    await page.locator('#asm-param-width').press('Enter');
    await expect(modal).not.toHaveClass(/open/);
    const parts = await page.evaluate(() => window.__app.getPieces().map((m) => ({ label: m.userData.label, w: m.userData.w })));
    expect(parts).toEqual([{ label: 'Board', w: 400 }, { label: 'b', w: 400 }]);

    await page.locator('#add-dropdown > button').click();
    await item.click();
    await expect(modal).toHaveClass(/open/);
    await page.locator('#asm-param-width').press('Escape');
    await expect(modal).not.toHaveClass(/open/);
    expect(await count()).toBe(2);
});

test('frame of four rails: every corner joint fits, parts merge on the sheet, cuts survive save/reload', async ({ page }) => {
    await gotoApp(page);
    const result = await page.evaluate(() => {
        const app = window.__app;
        const THREE = app.THREE;
        app.setLanguage('en');
        function volume(geo) {
            const p = geo.attributes.position;
            const idx = geo.index;
            const n = idx ? idx.count : p.count;
            const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
            let v = 0;
            for (let i = 0; i < n; i += 3) {
                a.fromBufferAttribute(p, idx ? idx.getX(i) : i);
                b.fromBufferAttribute(p, idx ? idx.getX(i + 1) : i + 1);
                c.fromBufferAttribute(p, idx ? idx.getX(i + 2) : i + 2);
                v += a.dot(b.cross(c)) / 6;
            }
            return v;
        }
        function overlap(m1, m2) {
            return volume(m1.geometry) - volume(app.csgSubtract(m1, m2));
        }
        // A dowel 0.05 mm thinner at the same place: the BSP leaves slivers where a dowel's wall
        // lies exactly on the wall of its hole, so the fit is measured with a little play
        function thinDowel(d) {
            const ud = d.userData;
            const thin = new THREE.Mesh(new THREE.CylinderGeometry(ud.r - 0.05, ud.r - 0.05, ud.h, 32));
            d.updateMatrixWorld(true);
            d.matrixWorld.decompose(thin.position, thin.quaternion, thin.scale);
            thin.updateMatrixWorld(true);
            return thin;
        }
        const asm = app.builtInAssemblies.find((a) => a.key === 'frame');
        const W = 400, H = 300, R = 45, T = 20;
        const out = {};
        ['miter', 'halfLap', 'dowel'].forEach((joint) => {
            app.restoreScene(JSON.stringify({ pieces: [], groups: [], rulers: [] }));
            const inserted = app.addAssembly(asm, { width: W, height: H, railWidth: R, thickness: T, joint });
            app.scene.updateMatrixWorld(true);
            const all = app.getPieces();
            const members = all.filter((m) => m.userData.type === 'Board');
            const dowels = all.filter((m) => m.userData.type === 'Dowel');
            const box = new THREE.Box3();
            all.forEach((m) => box.expandByObject(m));
            let maxOverlap = 0;
            members.forEach((m, i) => {
                members.slice(i + 1).forEach((o) => { maxOverlap = Math.max(maxOverlap, Math.abs(overlap(m, o))); });
                dowels.forEach((d) => { maxOverlap = Math.max(maxOverlap, Math.abs(overlap(m, thinDowel(d)))); });
            });
            // The members fill the outer size minus the opening, less the holes
            const wood = members.reduce((s, m) => s + volume(m.geometry), 0);
            const holes = members.reduce((s, m) => s + m.userData.w * m.userData.h * m.userData.d, 0) - wood;
            const sheet = app.buildWorkshopSheet();
            const before = all.map((m) => volume(m.geometry));
            app.restoreScene(app.serializeScene());
            out[joint] = {
                inserted,
                size: box.getSize(new THREE.Vector3()).toArray().map((v) => Math.round(v * 100) / 100),
                notches: all.map((m) => m.userData.notches),
                bought: dowels.every((d) => d.userData.bought === true),
                maxOverlap,
                frameWood: (joint === 'dowel' ? wood + holes : wood) - (W * H - (W - 2 * R) * (H - 2 * R)) * T,
                parts: Array.from(sheet.querySelector('tbody').querySelectorAll('tr')).map((r) => r.children[2].textContent + ' ' + r.children[3].textContent),
                drillPages: sheet.querySelectorAll('.sheet-drill').length,
                reloadDiff: Math.max(...app.getPieces().map((m, i) => Math.abs(volume(m.geometry) - before[i])))
            };
        });
        out.tooNarrow = asm.validate({ width: 400, height: 300, railWidth: 20, thickness: 20, joint: 'dowel' });
        out.noOpening = asm.validate({ width: 100, height: 300, railWidth: 45, thickness: 20, joint: 'miter' });
        out.rejected = app.addAssembly(asm, { railWidth: 20, joint: 'dowel' });
        return out;
    });

    ['miter', 'halfLap', 'dowel'].forEach((joint) => {
        const r = result[joint];
        expect(r.inserted).toBe(true);
        expect(r.size).toEqual([400, 300, 20]);
        expect(r.maxOverlap).toBeLessThan(0.1);
        expect(Math.abs(r.frameWood)).toBeLessThan(0.1);
        expect(r.reloadDiff).toBeLessThan(0.01);
    });
    expect(result.miter.notches).toEqual([0, 0, 0, 0]);
    expect(result.miter.parts).toEqual(['2× Rail', '2× Stile']);
    // Front half off the rails, back half off the stiles, at both ends
    expect(result.halfLap.notches).toEqual([2, 2, 2, 2]);
    expect(result.halfLap.parts).toEqual(['2× Rail', '2× Stile']);
    // 45 mm rails take two 8 mm pins per corner
    expect(result.dowel.notches).toEqual([4, 4, 4, 4, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(result.dowel.bought).toBe(true);
    expect(result.dowel.parts).toEqual(['2× Rail', '2× Stile', '8× Dowel']);
    expect(result.dowel.drillPages).toBe(1);
    expect(result.tooNarrow).toBe('Rail width (mm): at least 27 mm');
    expect(result.noOpening).toBe('Outer width (mm): at least 110 mm');
    expect(result.rejected).toBe(false);
});

test('leg-and-apron base: legs and aprons fit, holes take the pins, parts merge on the sheet', async ({ page }) => {
    await gotoApp(page);
    const result = await page.evaluate(() => {
        const app = window.__app;
        const THREE = app.THREE;
        app.setLanguage('en');
        function volume(geo) {
            const p = geo.attributes.position;
            const idx = geo.index;
            const n = idx ? idx.count : p.count;
            const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
            let v = 0;
            for (let i = 0; i < n; i += 3) {
                a.fromBufferAttribute(p, idx ? idx.getX(i) : i);
                b.fromBufferAttribute(p, idx ? idx.getX(i + 1) : i + 1);
                c.fromBufferAttribute(p, idx ? idx.getX(i + 2) : i + 2);
                v += a.dot(b.cross(c)) / 6;
            }
            return v;
        }
        function overlap(m1, m2) {
            return volume(m1.geometry) - volume(app.csgSubtract(m1, m2));
        }
        // Same mesh at the same place, built from other geometry
        function placed(m, geo) {
            const copy = new THREE.Mesh(geo);
            m.updateMatrixWorld(true);
            m.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale);
            copy.updateMatrixWorld(true);
            return copy;
        }
        // A pin 0.05 mm thinner: the BSP leaves slivers where its wall lies on the wall of its hole
        const thin = (d) => placed(d, new THREE.CylinderGeometry(d.userData.r - 0.05, d.userData.r - 0.05, d.userData.h, 32));
        const blank = (m) => placed(m, new THREE.BoxGeometry(m.userData.w, m.userData.h, m.userData.d));
        const asm = app.builtInAssemblies.find((a) => a.key === 'base');
        const out = {};
        [
            { key: 'twoPins', p: { width: 600, depth: 400, height: 450 } },
            { key: 'onePin', p: { width: 500, depth: 700, height: 300, apronHeight: 30, apronThickness: 20, legSize: 35, apronInset: 0 } }
        ].forEach(({ key, p }) => {
            app.restoreScene(JSON.stringify({ pieces: [], groups: [], rulers: [] }));
            const inserted = app.addAssembly(asm, p);
            app.scene.updateMatrixWorld(true);
            const all = app.getPieces();
            const boards = all.filter((m) => m.userData.type === 'Board');
            const dowels = all.filter((m) => m.userData.type === 'Dowel');
            const box = new THREE.Box3();
            all.forEach((m) => box.expandByObject(m));
            let maxOverlap = 0;
            boards.forEach((m, i) => {
                boards.slice(i + 1).forEach((o) => { maxOverlap = Math.max(maxOverlap, Math.abs(overlap(m, o))); });
                dowels.forEach((d) => { maxOverlap = Math.max(maxOverlap, Math.abs(overlap(m, thin(d)))); });
            });
            // Every pin lies wholly in the blanks of the two parts it joins, half in each
            const pinFill = dowels.map((d) => {
                const shares = boards.map((m) => overlap(d, blank(m))).filter((v) => v > 1e-3);
                return { parts: shares.length, rest: Math.abs(shares.reduce((s, v) => s + v, 0) - volume(d.geometry)) };
            });
            const sheet = app.buildWorkshopSheet();
            const before = all.map((m) => volume(m.geometry));
            app.restoreScene(app.serializeScene());
            out[key] = {
                inserted,
                size: box.getSize(new THREE.Vector3()).toArray().map((v) => Math.round(v * 100) / 100),
                notches: boards.map((m) => m.userData.notches),
                pins: dowels.length,
                bought: dowels.every((d) => d.userData.bought === true),
                maxOverlap,
                pinParts: [...new Set(pinFill.map((f) => f.parts))],
                pinRest: Math.max(...pinFill.map((f) => f.rest)),
                parts: Array.from(sheet.querySelector('tbody').querySelectorAll('tr')).map((r) => r.children[2].textContent + ' ' + r.children[3].textContent),
                drillPages: sheet.querySelectorAll('.sheet-drill').length,
                reloadDiff: Math.max(...app.getPieces().map((m, i) => Math.abs(volume(m.geometry) - before[i])))
            };
        });
        const defaults = { width: 600, depth: 400, height: 450, legSize: 45, apronHeight: 80, apronThickness: 20, apronInset: 5 };
        out.thinLegs = asm.validate(Object.assign({}, defaults, { legSize: 35 }));
        out.narrow = asm.validate(Object.assign({}, defaults, { width: 200, legSize: 80 }));
        out.low = asm.validate(Object.assign({}, defaults, { height: 90 }));
        return out;
    });

    ['twoPins', 'onePin'].forEach((key) => {
        const r = result[key];
        expect(r.inserted).toBe(true);
        expect(r.bought).toBe(true);
        expect(r.maxOverlap).toBeLessThan(0.1);
        expect(r.pinParts).toEqual([2]);
        expect(r.pinRest).toBeLessThan(0.1);
        expect(r.drillPages).toBe(1);
        expect(r.reloadDiff).toBeLessThan(0.01);
    });
    // 80 mm aprons take two 8 mm pins per joint: four holes in each leg, four in each apron
    expect(result.twoPins.size).toEqual([600, 450, 400]);
    expect(result.twoPins.notches).toEqual([4, 4, 4, 4, 4, 4, 4, 4]);
    expect(result.twoPins.pins).toBe(16);
    expect(result.twoPins.parts).toEqual(['4× Leg', '2× Long apron', '2× End apron', '16× Dowel']);
    // 30 mm aprons take one 8 mm pin
    expect(result.onePin.size).toEqual([500, 300, 700]);
    expect(result.onePin.notches).toEqual([2, 2, 2, 2, 2, 2, 2, 2]);
    expect(result.onePin.pins).toBe(8);
    expect(result.thinLegs).toBe('Leg size (mm): at least 40 mm');
    expect(result.narrow).toBe('Width (mm): at least 212 mm');
    expect(result.low).toBe('Height (mm): at least 100 mm');
});
