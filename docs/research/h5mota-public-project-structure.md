# H5Mota Public Project Structure Recon

Date: 2026-05-27

Scope: read-only reconnaissance of public H5Mota tower pages and one downloadable conversion-tower sample.

## Public Entry Points

- Game list: `https://h5mota.com/play/#/`
- Tower page example: `https://h5mota.com/tower/?name=Shadow001`
- Game runtime example: `https://h5mota.com/games/Shadow001/`
- Official zip pattern for a tower with `link = /games/<name>/`: `https://h5mota.com/games/<name>/<name>.zip`

The tower page is a Vite/Vue SPA with server-side JSON embedded in `<script data-ssr="tower" type="application/json">`. That JSON exposes tower metadata such as `title`, `name`, `link`, tags, author, records, comments, and related towers.

## Runtime Load Model

For `Shadow001`, `main.js` contains:

- `this.version = "2.8.2"` initially, later overwritten to `main.version = 8105`.
- `this.useCompress = true`.
- `this.pureData = ["data", "enemys", "icons", "maps", "items", "functions", "events", "plugins"]`.
- `this.loadList = ["loader", "control", "utils", "items", "icons", "maps", "enemys", "events", "actions", "data", "ui", "extensions", "core"]`.

With `useCompress = true`, runtime loads:

- `project/project.min.js`
- `project/floors.min.js`
- `libs/libs.min.js`

The same tower also exposes uncompressed project files, which are better for route-lab parsing:

- `project/data.js`
- `project/enemys.js`
- `project/items.js`
- `project/icons.js`
- `project/maps.js`
- `project/functions.js`
- `project/events.js`
- `project/plugins.js`
- `project/floors/<floorId>.js`

## Data Shape

Project files are JavaScript assignments, not JSON:

- `data.js`: `var data_<uuid> = { ... }`
- `enemys.js`: `var enemys_<uuid> = { ... }`
- `items.js`: `var items_<uuid> = { ... }`
- `maps.js`: `var maps_<uuid> = { ... }`
- floor files: `main.floors.<floorId> = { ... }`

For tooling, the first adapter can evaluate these files in a restricted JavaScript VM and extract the assigned object. Later, a safer parser can strip the known assignment wrapper and parse the object literal with a JS parser.

## Important Tables

- `data.firstData.hero`: initial hero status and location.
- `data.values`: global constants such as gem values, potion values, status effects, movement speed.
- `data.flags`: global feature flags.
- `data.main.floorIds`: active floor list. Ignore sample floors in a downloaded template unless referenced here.
- `maps`: numeric tile id to class/id mapping, for example tile `201` maps to `{ cls: "enemys", id: "greenSlime" }`.
- `icons`: material sprite index mappings.
- `items`: item metadata and item effects as JS snippets or event arrays.
- `enemys`: monster stats, special flags, custom fields.
- floor files: map matrix plus floor-local events such as `firstArrive`, `afterBattle`, `events`, `changeFloor`, `beforeBattle`, `afterGetItem`.

## Shadow001 Findings

`Shadow001` is the public tower "红宝石转换塔", tagged as `转换塔`.

- Active floors: `MT0`, `MT1`, `MT2`.
- Floor size: `13 x 13`.
- Difficulty labels: `Easy`, `Normal`, `Hard`.
- Difficulty dispatch:
  - `MT0.firstArrive` checks `flag:hard`.
  - `Easy` moves to `MT1`.
  - `Normal` moves to `MT2`.
  - `Hard` stays on `MT0`.
- Placed monsters:
  - `MT0`: 37 monsters.
  - `MT1`: 12 monsters.
  - `MT2`: 18 monsters.
- Every monster definition has `special: [21]` and `atkValue: -1`.
- In this tower's `functions.js`, special 21 means after battle:
  - `hero.atk -= enemy.atkValue`
  - `hero.def -= enemy.defValue`
  - stats are clamped at zero.
- Therefore `atkValue = -1` is an attack-conversion rule: each fought monster increases attack by 1.

This sample is small, public, and structurally clean enough to become the first conversion-route benchmark.

## Adapter Implications

Initial H5Mota adapter should:

- Fetch or read `data.js` first and extract `floorIds`.
- Load `maps.js` before interpreting floor `map` numeric tiles.
- Convert placed tiles with `maps[tile].cls == "enemys"` into fight actions.
- Preserve coordinates and floor ids in action labels.
- Read `firstArrive` to handle difficulty dispatch and initial stat overrides.
- Recognize unsupported event entries explicitly instead of silently ignoring them.
- For conversion towers, detect enemy special 21 and extract `atkValue` / `defValue`.

## Safety Boundary

- Only public URLs were fetched.
- No login state or private account state was used.
- Official zip and raw tower files are local fixtures and are git-ignored.
- Do not redistribute downloaded tower packages unless permission is confirmed.

