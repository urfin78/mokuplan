# Writing Mokuplan models by hand or with an AI

This guide is everything needed to write a working `.woodmodel.json` from a description, without reading `index.html`. Give it to an AI together with:

- [`woodmodel.schema.json`](../woodmodel.schema.json): the file format (fields, types, required keys)
- [`examples/dowel-bench.woodmodel.json`](../examples/dowel-bench.woodmodel.json): the worked example below
- optionally [`examples/stool.woodmodel.json`](../examples/stool.woodmodel.json) for more joints (chamfers, tapered legs, colors)

The schema says *which* fields exist. This guide says what the numbers mean in space, which the schema can't.

## 1. Coordinates

- All sizes and positions are in **millimeters**. Angles in `rx/ry/rz` are in **radians**. Miter angles (`angleStart`, `angleEnd`) are in **degrees**.
- **Y is up.** The floor is `y = 0`. X runs left to right and Z runs back to front (front is `+Z`).
- `px, py, pz` is the part's **origin in world space**, which is the center of its shape (see the table in section 2). It is not a corner.
- `rx, ry, rz` is a Three.js Euler rotation in `XYZ` order: the part is turned about Z first, then Y, then X (all about the world axes). Prefer a single non-zero angle in steps of 90°.

| Rotation | Local `+X` points to | Local `+Y` points to | Local `+Z` points to |
|---|---|---|---|
| none | `+X` | `+Y` | `+Z` |
| `rz = π/2` | `+Y` | `−X` | `+Z` |
| `ry = π/2` | `−Z` | `+Y` | `+X` |
| `rx = π/2` | `+X` | `+Z` | `−Y` |

Rule of thumb: build each part in its natural orientation, then turn it. Often you don't need to turn it at all, because a `Board` can have its long side on any axis (`w`, `h` or `d`). The cutting list sorts the three sizes and reads the two smallest as the cross-section, whichever axes they are on.

## 2. Shapes

Each shape is centered on its origin unless noted otherwise. "Local" means before rotation.

| `type` | Size fields | Local geometry |
|---|---|---|
| `Board` | `w, h, d`, optional `angleStart`, `angleEnd` | Box: `w` along X, `h` along Y, `d` along Z. Miters cut the end faces at −X (`angleStart`) and +X (`angleEnd`): the bottom face (−Y) keeps its full length `w`, the top face is shortened by `h / tan(angle)` at that end (angle < 90°) or lengthened (angle > 90°). 90° = square end, and then the field is left out. |
| `Dowel` | `r, h` | Cylinder of radius `r` and length `h` along **Y**. |
| `Tapered Leg` | `rTop, rBottom, h` | Cone frustum along Y: `rTop` at +Y, `rBottom` at −Y. |
| `Wedge` | `w, h, d` | Right triangle in the XY plane, extruded `d` along Z. Corners: (−w/2, −h/2), (+w/2, −h/2), (−w/2, +h/2), so the right angle sits at −X/−Y and the slope runs down from the top of the −X face to the +X end. Centered on its bounding box. |
| `L-Bracket` | `w, h, d` | L profile in the XY plane, extruded `d` along Z: a leg of length `w` along the bottom (−Y) and one of height `h` up the −X side. **The leg thickness is fixed at `0.3 × min(w, h)`** and cannot be set. Centered on its bounding box. |
| `Frustum Board` | `wTop, wBottom, h, d` | Trapezoid in the XY plane: `wTop` at +Y, `wBottom` at −Y, both centered on X, thickness `d` along Z. A width of 0 gives a triangle (gable). |
| `Pyramid Frustum` | `wTop, dTop, wBottom, dBottom, h` | Truncated pyramid along Y: a `wTop × dTop` rectangle at +Y, `wBottom × dBottom` at −Y. `wTop = dTop = 0` gives a pointed pyramid (roof). |
| `Frame` | `wOuter, hOuter, dOuter, frameThickness, barThickness, gridX, gridY` | An **upright** window frame in the XY plane, depth `dOuter` along Z. Top and bottom rails run the full width, the stiles fit between them. `gridX − 1` vertical and `gridY − 1` horizontal bars, with centers evenly spaced across the inner opening. `frameThickness` is capped at `min(wOuter, hOuter)/2 − 0.5`. Lay it flat with `rx = π/2`. |

Placing parts on each other comes down to adding half sizes:

- A part standing on the floor: `py = h/2` (for a Board, Dowel, Tapered Leg and Frustum shapes, `h` is the local Y size).
- B lying flush on A: `py_B = py_A + hA/2 + hB/2`.
- A side panel flush with the end of a top of length `L`: `px = ±(L/2 − t/2)`, where `t` is the panel thickness.

Parts must **not overlap**, except a dowel or tenon inside a hole that was cut for it.

## 3. Joints: cuts (`csgOps`)

A part's `csgOps` is a list of shapes subtracted from it, in order. Each entry is `{ "op": "subtract", "tool": { … } }`. A tool is written like a part (`type`, its size fields, `px…rz`), with one difference:

- **Always set `"local": true`.** The tool's position and rotation are then in the part's own frame: relative to the part's origin, before the part is rotated. A cut written this way moves and turns with the part. Without `local`, the coordinates are read as world space, which only old files do.

When a part has cuts, also set `"csgModified": true` and `"notches": <number of cuts>`.

Typical tools:

| Joint | Tool |
|---|---|
| Drilled hole, dowel hole | `Dowel` with `r` = hole radius; turn it (`rz = π/2`, `rx = π/2`) to drill along X or Z |
| Mortise, groove, rebate, halving joint, notch | `Board` the size of the removed wood |
| Chamfer, slanted cut | `Board` turned 45° (or by the cut angle) about the edge |
| Tapered hole | `Tapered Leg` |

Rules that keep the result clean and the workshop sheet correct:

1. **Let a tool reach 0.5 mm past every face it opens.** A tool face that lies exactly on a part face leaves paper-thin walls or gaps. Example: a 12 mm deep hole from below in an 18 mm board: tool `h = 12.5`, centered at local `y = −9 + 12/2 − 0.25 = −3.25`, so it runs from −9.5 to +3.
2. **The hole and the part going into it are separate.** A dowel joint needs a `Dowel` part *and* a hole cut in **both** parts it joins. The holes are as deep as the dowel's ends reach.
3. **Identical parts get identical cuts.** If two parts are mirror images of each other (left and right side), build one, give the other the same `csgOps`, and turn it into place (for example `ry = π`) instead of mirroring the cut coordinates. Only then does the parts list merge them into one row ("2 ×").
4. **Holes for the drilling plan:** a `Board` whose cuts are all `Dowel`/`Tapered Leg` tools, set `local`, running parallel to one of the board's axes, entirely inside the face they open on, gets its own drilling page on the workshop sheet. Holes at a slant or breaking into an edge are only counted.

## 4. The rest of a piece

| Field | What to put |
|---|---|
| `id` | Unique integer, 1 … n |
| `label` | Name in the parts list, e.g. `"Side Left"`. Identical parts may share a label. |
| `price`, `priceMode` | `"fixed"`: `price` is the cost of the part. `"per_mm"`: the cost is `price × h`, so use it only for `Dowel` and `Tapered Leg`, where `h` is the length. Leave `price: 0` if unknown; the stock dialog can price the wood per length instead. |
| `bought` | `true` for parts bought ready-made (dowels, turned legs, brackets). They are never cut from stock. |
| `colors` | Optional finish per side: `{ "top": "<finish id>", … }`. Sides of a box: `top`/`bottom` (±Y), `front`/`back` (±Z), `start`/`end` (−X/+X). Round shapes: `top`, `bottom`, `mantle`. The id must be in the file's `finishes` array. |
| `groupId` | Optional: `"grp_1"` etc. to move the parts together in the app. The group needs an entry in `groups`. Give groups **zero rotation**. The parts' `px…rz` stay in world coordinates. |
| `sourceId`, `sourcePrice`, `sourcePriceMode`, `sourceLabel` | `null`/`0`. Only the app's Split Piece tool fills them in. |

At the top level of the file: `version: 3`, `name`, `created` (ISO timestamp), `pieces`, `groups` (may be `[]`), `rulers` (may be `[]`). `finishes`, `stock` and `stockOptions` are optional. Without `stock`, the cutting plan uses 2000 mm lengths (1000 mm for round stock).

## 5. Worked example: a bench joined with dowels

[`examples/dowel-bench.woodmodel.json`](../examples/dowel-bench.woodmodel.json): a 400 × 200 mm top (18 mm thick) on two side panels 300 mm high, with two Ø8 × 30 dowels per joint.

- **Top:** `Board w=400 h=18 d=200`, sits on the sides: `py = 300 + 18/2 = 309`.
- **Sides:** `Board w=18 h=300 d=200` standing on the floor: `py = 150`, flush with the ends of the top: `px = ±(400/2 − 18/2) = ±191`. Both have the same cuts, so the parts list shows "2 × Side".
- **Dowels:** `Dowel r=4 h=30`, 12 mm in the top and 18 mm in the side. Bottom end at 300 − 18 = 282, so `py = 282 + 15 = 297`, at `px = ±191`, `pz = ±60`. `bought: true`.
- **Holes in the top** (local frame of the top, whose bottom face is at `y = −9`): `Dowel r=4 h=12.5` at `x = ±191, y = −3.25, z = ±60`. It runs from −9.5 (0.5 mm past the bottom face) to +3 (12 mm deep).
- **Holes in each side** (local frame of the side, whose top face is at `y = +150`): `Dowel r=4 h=18.5` at `x = 0, y = 141.25, z = ±60`. It runs from 132 (18 mm deep) to 150.5 (0.5 mm past the top face).

```json
{
  "type": "Board", "id": 2, "label": "Side Left",
  "notches": 2, "csgModified": true,
  "csgOps": [
    { "op": "subtract", "tool": { "type": "Dowel", "local": true,
      "px": 0, "py": 141.25, "pz": -60, "rx": 0, "ry": 0, "rz": 0, "r": 4, "h": 18.5 } },
    { "op": "subtract", "tool": { "type": "Dowel", "local": true,
      "px": 0, "py": 141.25, "pz": 60, "rx": 0, "ry": 0, "rz": 0, "r": 4, "h": 18.5 } }
  ],
  "price": 0, "priceMode": "fixed", "groupId": "grp_1",
  "px": -191, "py": 150, "pz": 0, "rx": 0, "ry": 0, "rz": 0,
  "w": 18, "h": 300, "d": 200
}
```

## 6. Checking the result

1. Validate the file against [`woodmodel.schema.json`](../woodmodel.schema.json) (any JSON Schema draft-07 validator).
2. Open `index.html`, load the file (File → Open) and check:
   - The parts list: are identical parts merged into one row? If not, their cuts or sizes differ.
   - X-ray view: are the holes where the dowels are, and is there no overlap?
   - The workshop sheet: does the drilling plan show every hole with its depth?
3. Tell the AI what went wrong in those terms ("the dowel sticks 6 mm out of the top", "left and right side are listed separately").

## Prompt template

> You write model files for Mokuplan, a 3D woodworking modeler. Follow `docs/model-authoring.md` exactly; the file format is `woodmodel.schema.json`, an example is `examples/dowel-bench.woodmodel.json`.
> Build: *<description, main sizes, wood cross-sections you have, joints you want>*.
> First list the parts with sizes and positions and show the calculation for each position and each cut. Then output the complete `.woodmodel.json`.

Asking for the calculation first catches most mistakes (wrong half sizes, holes that miss) before any JSON is written.
