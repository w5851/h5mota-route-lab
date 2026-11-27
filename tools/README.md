# Tools

This directory contains local helper scripts and the TypeScript H5Mota adapter.

## Adapter

`h5mota-adapter` is the main tool package. It handles:

- H5Mota project conversion to route-lab IR.
- `.h5route` decoding.
- Static trace and partial deterministic replay reports.
- Official browser-runtime probes and runtime traces.
- Window search, closure-window ranking, and restricted beam diagnostics.

See `h5mota-adapter/README.md` for command-level details.

## Helper Scripts

- `local-h5mota-server.mjs`: static local server for ignored H5Mota runtime/project copies.
- `start-anonstory-server.ps1`: starts the local AnonStory runtime fixture server.
- `pokemon-demo-*.mjs` and `pokemon-demo-*.ps1`: focused PokemonDemo route-search/materialization helpers.
- [battle-diff.mjs](battle-diff.mjs): compare two lists of encounters by floor, coordinates, enemy ID and visit number. Accepts original-runtime fight logs, search ledgers, adapter window IR, and static traces. Common prefix, missing/extra encounters and comparable fields are reported separately. Static enemy interactions do not establish damage or victory.

```powershell
node tools/battle-diff.mjs target/pokemon-max/valid355/online.json target/pokemon-max/valid357/online.json --out target/dsh-route-audit/battles-355-to-357.json
node tools/battle-diff.mjs target/pokemon-max/valid357/search.json target/pokemon-max/valid357/online.json --align right-tail --out target/dsh-route-audit/battles-model-to-engine.json
```

`--align right-tail` explicitly compares a suffix ledger with the same number of **last** encounters on the right; the skipped count is recorded. The default compares both complete lists. Read `matched`, `onlyLeft`, `onlyRight` and coverage per field before interpreting the damage delta. Comparing two model files cannot establish runtime correctness.

## Output Policy

- Script outputs should default to `target/`.
- Do not write downloaded tower projects, runtime copies, or bulk reports into tracked directories unless they are intentionally curated fixtures.
