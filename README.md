<h1><img src="docs/logo/mokuplan-logo.png" alt="Mokuplan" width="360"></h1>

Plan your next woodworking project in 3D, then take the dimensions, parts list and costs into the workshop. Free and open source, and it runs in your browser with nothing to install.

**[▶ Try it live](https://urfin78.github.io/mokuplan/)**

![The modeler showing a stool in the 3D view, with the object list, editable dimensions and cost summary in the side panel](docs/screenshots/main-window.png)

## What you can do

### See inside your construction

X-Ray mode makes every piece transparent, so you can check where dowels sit inside legs and aprons. Show Overlaps highlights pieces that intersect by accident.

![X-Ray view of a stool showing the dowels inside the legs and aprons](docs/screenshots/xray.png)

### Cut joints

Subtract one piece from another to carve notches and dowel holes. Here, two boards were cut into each other to make a cross-lap joint, and the upper board is lifted to show both notches.

![Two boards with matching notches for a cross-lap joint](docs/screenshots/cross-lap-joint.png)

### Start from a template

The `+ Add` menu has one entry per basic shape. Size a piece the way you use it, such as a batten or a dowel pin, and keep it with **Save as Template** in the side panel; it then appears in the menu under My Templates.

Assemblies build a common part of many projects from a few dimensions, with the joints already cut:

- **Frame of four rails** for a picture frame, a mirror or a door, with mitered, half-lapped or dowelled corners.
- **Leg-and-apron base** for a table, a stool or a bench: four square legs and four aprons, set back from the faces of the legs.

Dowelled joints bring the pins as bought parts and the holes for them, so the workshop sheet has a drilling plan.

### Take a plan into the workshop

File → Print Workshop Sheet prints everything you need to build the model on A4, or saves it as a PDF through your browser's print dialog:

- **Views with dimensions:** front, side, top and isometric views, true to scale with a scale bar.
- **Hidden parts:** top views cut open under a roof or a table top, and detail views of parts you cannot see from outside, such as dowels in their holes. A detail that repeats at every corner is drawn once.
- **Parts list:** numbered, with pictures and the stock each part is sawn from. Parts that are the same when turned round share one row.
- **Angled cuts:** mitered boards with their saw settings, boards with a few angled cuts as an outline with a table of the cuts, and holes with diameter, position and depth.
- **Full-size templates** for shapes you saw with a jigsaw, spread over several sheets if needed.
- **Drilling plan** for posts and rails held with dowels: each face with a hole drawn to scale, with dimensions to the hole centres and a sketch that shows which face is meant.
- **Shopping list and cutting plan:** the stock to buy with prices, and every piece of stock to scale with its parts and the offcut.

To print only the templates at full size, use File → Print Templates 1:1. Each template fits on as few sheets as possible, turned if that helps, and Mokuplan offers A3 where it saves sheets.

| Views with dimensions | Parts list |
| --- | --- |
| ![Workshop sheet with four dimensioned views of a stool](docs/screenshots/workshop-views.png) | ![Parts list with pictures, quantities and dimensions](docs/screenshots/workshop-parts.png) |
| **Hidden parts** | **Cutting plan** |
| ![Top view of a stool cut open under the seat, with the aprons and legs numbered, and an enlarged detail of the dowels at one corner](docs/screenshots/workshop-details.png) | ![Cutting plan with each piece of stock to scale, its parts and the offcut](docs/screenshots/workshop-stock.png) |
| **Angled cuts** | **Drilling plan** |
| ![Drawings of a seat with chamfered corners and a table of its cuts, and of an apron with an arch to saw with a jigsaw](docs/screenshots/workshop-cuts.png) | ![Drilling plan of an apron with a dowel hole in each end, drawn to scale with chains of dimensions and a sketch of where the face sits on the stool](docs/screenshots/workshop-drilling.png) |

### Buy the right wood

Mokuplan works out which stock to buy while you model. The side panel groups the parts by piece of stock, such as "A · Strip 12×44×2000 mm", with the parts cut from it and the offcut.

- **Stock catalog:** enter the lengths and prices you can buy in File → Stock Catalog, for example `12x50: 1000 = 2.10; 2000 = 3.90`. The plan then picks the cheapest mix of lengths, or the least wood when there are no prices. Without a catalog, stock is 2000 mm long (dowel rod 1000 mm).
- **Shopping list:** File → Stock Material lists what to buy, such as "Strip 10 × 40 mm: 2 × 2000 mm, €6.40, offcut 1856 mm". Open a line to see its cutting plan and to choose which stock each part is sawn from.
- **Find a cheaper plan** suggests other cross-sections to rip parts from, other lengths, and repacking split parts, and shows what changes before you apply it.
- **Split with saw kerf:** divide a board or dowel into parts, with the material lost to each cut accounted for.
- **Bought parts:** mark a part such as a dowel pin as bought ready-made, so it is not sawn from stock.
- **Costs:** set a fixed or per-mm price per piece; stock and paint prices count too, and the total updates as you go.
- **Cut list:** download dimensions, notch counts and costs as CSV.

### Paint and finish

Every side of a part can get its own color: a birdhouse white outside and raw inside, a stool with an oiled seat and painted legs. Pick a color per side under Surface in the side panel, or switch on the brush in the toolbar and click the sides in the 3D view (Shift+click paints the whole part). The sides belong to the part, so they stay put when you turn it.

File → Colors holds the paints, glazes and oils of the project, from RAL Classic, your own colors or the color catalog. Give a color its coverage, coats, can size and price, and the workshop sheet works out the area, the cans to buy and their cost.

![Surfaces page of the workshop sheet with the paint and oil to buy for a stool and the painted sides of each part](docs/screenshots/workshop-surfaces.png)

## Get started

1. Open the [live app](https://urfin78.github.io/mokuplan/), or download `index.html` and open it in a modern browser. It needs an internet connection to load Three.js.
2. Add pieces with `+ Add`.
3. Click a piece to edit its dimensions, position and rotation in the side panel, or drag it in the 3D view.
4. Save your project from the **File** menu. Less frequent actions such as Cut Joint and Split are in the **Tools** menu.

### Examples

Download a model and open it with **File → Load**:

- [`examples/stool.woodmodel.json`](examples/stool.woodmodel.json): a four-legged stool with tapered legs, aprons and dowels, an oiled seat and painted legs. Its chamfered seat, arched aprons and dowel holes show angled cuts, a template and a drilling plan on the workshop sheet. Turn on X-Ray to see the dowels inside.
- [`examples/japanese-lantern.woodmodel.json`](examples/japanese-lantern.woodmodel.json): a Japanese lantern that holds together without glue, with housings, grooves and tenons.

![Japanese lantern example](docs/screenshots/lantern.png)

### Let an AI write a model

Give the AI [`docs/model-authoring.md`](docs/model-authoring.md) together with `woodmodel.schema.json` and [`examples/dowel-bench.woodmodel.json`](examples/dowel-bench.woodmodel.json). The guide explains the coordinates, how each shape is built and how joints are cut, and ends with a prompt template.

## All features

<details>
<summary><strong>Shapes and editing</strong></summary>

- Shapes in the `+ Add` menu: Board (with miters at either end), Round Rod, Truncated Cone, Wedge, Frame (outer frame with grid bars, for window frames, shoji or lattice) and Pyramid Frustum (4-sided). Files can also hold Frustum Boards and L-Brackets, which the menu no longer offers.
- Edit dimensions, position, rotation and label in the side panel
- Optional miter angles on each board end face, for picture frames or rafter tops
- Snap mode with face contact, edge alignment and dowel axis snapping; falls back to a 10 mm grid
- Duplicate pieces
- Group several pieces so they move and snap as a unit; groups persist in save files
- Split a board or dowel by number of parts or by target length, with configurable saw kerf
- Cut joints with CSG boolean subtraction
- Undo and redo

</details>

<details>
<summary><strong>View and measure</strong></summary>

- 3D view with orbit, pan and zoom
- X-Ray mode, 3D labels and overlap detection
- Two-click ruler with total distance and per-axis components; rulers can be deleted one at a time or all at once
- Auto-resizing grid that adapts to your model

</details>

<details>
<summary><strong>Templates and assemblies</strong></summary>

- Custom templates stored in your browser, with JSON export and import; a model never depends on them, since it keeps the shape and size of every piece itself
- Assemblies with their joints already cut: a frame of four rails with mitered, half-lapped or dowelled corners, and a dowelled leg-and-apron base

</details>

<details>
<summary><strong>Workshop sheet</strong></summary>

- Front, side, top and isometric views with overall dimensions; the true-to-scale views and the cut drawings carry a scale bar that stays right when the print is shrunk to fit the page
- Top views cut open where a roof or top hides parts, with the parts numbered and chains of dimensions to their edges
- Detail views of hidden parts with the numbers of the parts around them, including dowels whose ends sit flush in a through hole; a repeating detail is drawn once and marked at each place in the isometric view
- Numbered parts list; identical parts, including boards with swapped miter angles and parts that are the same turned by 180°, share one row
- Mitered boards as a profile with end angles, saw settings and top and bottom lengths; boards with a few angled cuts as an outline with a table of the cuts
- Holes marked with diameter and position, and with depth and side where they do not go through; parts with the same outline and holes share one drawing and template
- Full-size templates for shapes with many angled edges, with the number of copies to print
- Drilling plan per face with chains of dimensions from a marked corner, a list of diameters and depths, and an isometric sketch of the face on the part; bought parts are included, since you still drill them
- Stock list on page 1, a "From stock" column in the parts list, and a to-scale cutting plan; bought parts are listed in one line
- Print Templates 1:1: each template in one piece on A4 if it fits, turned if need be, tiled otherwise; narrow templates share a sheet; A3 offered as a second print job where it splits a template less; also covers parts too long for the workshop sheet's templates

</details>

<details>
<summary><strong>Stock and costs</strong></summary>

- Object list and cost summary grouped by piece of stock (A, B, …), collapsible
- Split parts stay on the stock they were split from, with the offcut worked out from its length and the kerf
- Parts are packed onto the lengths the stock is sold in, per cross-section; strips of the same thickness are cut from one strip in the widest size; the stock dialog says when it cannot prove a plan optimal
- Stock catalog with lengths and prices per cross-section, kept in the browser, with JSON export and import (`.woodstock.json`); saving a project writes the catalog lengths it uses into the file, so it plans the same on another computer
- Stock dialog as a shopping list with a cutting plan per stock, a "Sawn from" choice per part size (automatic, its own size, or any stock it fits in), and name, length, price and kerf fields; values from the catalog show greyed out until you change them, Reset goes back to them, and Save to catalog keeps them for all projects
- Find a cheaper plan proposes catalog cross-sections, catalog lengths and prices instead of the project's, and repacking split parts
- Parts can be marked as bought ready-made, so they are not sawn from stock
- Fixed or per-mm prices, currency selector and live cost summary
- CSV cut list with dimensions, types, notch counts and costs

</details>

<details>
<summary><strong>Colors</strong></summary>

- Colors per side of a part (top and bottom, front and back, start and end, the curved face of a dowel, the inner faces of a frame, and the faces left by a cut), set in the side panel or with the brush in the 3D view
- Project colors (paint or glaze/oil) with RAL Classic picker, coverage, coats, can size and price
- Color catalog kept in the browser
- Colored views, a Surface column and a Surfaces page with areas, cans and costs on the workshop sheet

</details>

<details>
<summary><strong>Files</strong></summary>

- Save and load projects as `.woodmodel.json`; a loaded project opens centered and zoomed to fit
- PNG export of the current view

</details>

The UI is available in English and German. The language is detected from your browser and can be changed in the Settings menu. All dimensions are in millimeters.

## Controls

| Action | Input |
| --- | --- |
| Move a piece | Drag |
| Move a piece vertically | Shift+drag |
| Select several pieces | Ctrl+click |
| Duplicate | Ctrl+D |
| Undo / redo | Ctrl+Z / Ctrl+Shift+Z |
| Set the orbit pivot | Double-click a piece |
| Recenter on the model | Double-click empty space |
| Focus the selection | F |
| Cancel a ruler measurement | Esc |
| Paint a whole part (brush on) | Shift+click |
| Stop painting | Esc |

## Your data

Projects are saved as files on your computer, and custom templates, the stock catalog and the color catalog stay in your browser's local storage.

## Development

[![Schema validation](https://github.com/urfin78/mokuplan/actions/workflows/schema.yml/badge.svg?branch=main)](https://github.com/urfin78/mokuplan/actions/workflows/schema.yml) [![JS syntax](https://github.com/urfin78/mokuplan/actions/workflows/js-syntax.yml/badge.svg?branch=main)](https://github.com/urfin78/mokuplan/actions/workflows/js-syntax.yml) [![Playwright smoke](https://github.com/urfin78/mokuplan/actions/workflows/playwright.yml/badge.svg?branch=main)](https://github.com/urfin78/mokuplan/actions/workflows/playwright.yml) [![Consistency lint](https://github.com/urfin78/mokuplan/actions/workflows/consistency-lint.yml/badge.svg?branch=main)](https://github.com/urfin78/mokuplan/actions/workflows/consistency-lint.yml) [![Visual regression](https://github.com/urfin78/mokuplan/actions/workflows/visual-regression.yml/badge.svg?branch=main)](https://github.com/urfin78/mokuplan/actions/workflows/visual-regression.yml)

This project was fully created using [Claude Code](https://claude.ai/claude-code) by Anthropic.

The app is a single `index.html` with no build step, no framework and no local toolchain.

- [Three.js](https://threejs.org/) 0.187.0, loaded as an ES module via CDN and pinned with SRI hashes
- Inline CSG (Constructive Solid Geometry) implementation based on the Evan Wallace csg.js algorithm

### CI

Five GitHub Actions workflows run on every push to `main` and on pull requests:

- **Schema validation:** the files in `examples/` are validated against `woodmodel.schema.json` and `woodtemplates.schema.json` (`ajv`, via `.github/scripts/validate-schema.js`).
- **JS syntax:** the inline module script in `index.html` is extracted and parsed with `node --check`.
- **Playwright smoke:** headless Chromium runs smoke tests against the app, reaching into it through `window.__app`, a hook attached only with `?__test=1`. Specs import `test` and `expect` from `tests/fixtures.js`, which fetches Three.js from the CDN once per worker and serves it from memory after that.
- **Consistency lint:** `.github/scripts/consistency-lint.mjs` checks that every translation key exists in every language, that every `ADD_TYPES` entry, `nameKey` and static `data-i18n*` attribute resolves, and that the `type` enums in both schemas equal `ADD_TYPES`.
- **Visual regression:** Playwright compares a canvas screenshot per shape plus one CSG cut (`tests/visual.spec.js`) against the baselines under `tests/visual.spec.js-snapshots/`.

Manual workflows (`workflow_dispatch`):

- **Update visual baselines** regenerates the visual-regression baselines and opens a PR with the new PNGs.
- **Update README screenshots** regenerates `docs/screenshots/` through `tests/readme-screenshots.spec.js` and opens a PR.
- **Auto Release** derives the version bump from commit subjects since the last tag (`feat:` minor, `type!:` or `BREAKING CHANGE` in the subject major, anything else patch), creates a GitHub Release and deploys `index.html` to `gh-pages`.

The CI tooling lives in [`.github/package.json`](.github/package.json), so it stays out of the application code. All workflows run with a read-only `GITHUB_TOKEN` by default; only the jobs that push or open PRs ask for write access. Dependabot ([`.github/dependabot.yml`](.github/dependabot.yml)) opens weekly grouped PRs for the GitHub Actions and the CI tooling. Three.js is loaded through the CDN import map, which Dependabot does not see, so it is bumped by hand.

## License

This project is licensed under the [MIT License](LICENSE).

The "Mokuplan" name and logo are not covered by the MIT license and may not be used to identify other products. The logo was created with Google Gemini (gemini-3-pro-image) and edited by hand.
