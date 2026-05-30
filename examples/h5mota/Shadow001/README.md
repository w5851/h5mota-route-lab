# Shadow001: 红宝石转换塔

Public H5Mota sample used for route-lab format reconnaissance.

## Source

- Tower page: `https://h5mota.com/tower/?name=Shadow001`
- Game entry: `https://h5mota.com/games/Shadow001/`
- Official zip pattern observed from the tower page bundle: `https://h5mota.com/games/Shadow001/Shadow001.zip`

## Local Files

Downloaded local fixture files are intentionally git-ignored:

- `raw/`: selected public runtime/project files fetched directly from the game URL.
- `Shadow001.zip`: official downloadable package.
- `zip-extracted/`: temporary extraction directory, if present.

Do not commit the downloaded tower package or extracted assets unless redistribution permission is confirmed.

## Observed Structure

- Running page loads `index.html`, `main.js`, third-party libs, then project data.
- `main.js` sets `useCompress = true`, so the browser loads `project/project.min.js` and `project/floors.min.js` at runtime.
- Uncompressed project files are also publicly readable:
  - `project/data.js`
  - `project/enemys.js`
  - `project/items.js`
  - `project/icons.js`
  - `project/maps.js`
  - `project/functions.js`
  - `project/events.js`
  - `project/plugins.js`
  - `project/floors/MT0.js`
  - `project/floors/MT1.js`
  - `project/floors/MT2.js`
- Official zip contains the full offline package: `project`, `libs`, `_server`, editor support files, and auxiliary Windows tools.

## Route-Lab Relevance

- `data.main.floorIds = ["MT0", "MT1", "MT2"]`.
- Each active floor is `13 x 13`.
- Difficulty selection maps to `Easy`, `Normal`, and `Hard`.
- `MT0.firstArrive` dispatches by `flag:hard`:
  - `hard == 1` changes to `MT1`.
  - `hard == 2` changes to `MT2`.
  - otherwise stays on `MT0`.
- Placed monster counts:
  - `MT0` / Hard: 37 monsters.
  - `MT1` / Easy: 12 monsters.
  - `MT2` / Normal: 18 monsters.
- All monster definitions have `special: [21]` and `atkValue: -1`.
- In this tower's `project/functions.js`, special 21 is "退化": after battle, `hero.atk -= enemy.atkValue` and `hero.def -= enemy.defValue`. Because `atkValue = -1`, every fought monster increases attack by 1.

This makes Shadow001 a good first benchmark for conversion-style route ordering before handling full H5Mota event semantics.

