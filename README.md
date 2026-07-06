# h5mota-route-lab

Route optimization and replay research for classic H5 Mota towers.

## Project Map

- `crates/mota-core`: shared IR, state model, actions, route evaluation contracts.
- `crates/mota-solvers`: solver traits and early algorithm modules.
- `src`: Rust CLI entry point for smoke runs and route-lab IR solving.
- `tools/h5mota-adapter`: TypeScript adapter for H5Mota data, route decoding, replay diagnostics, and window-search reports.
- `tools`: local helper scripts for serving H5Mota fixtures and running focused experiments.
- `examples`: small public fixtures plus retained route-lab JSON fixtures.
- `docs`: research notes, active task records, and project decision context.
- `target`: generated build output and experiment reports; keep it untracked.

See also:

- `docs/README.md` for the documentation index.
- `examples/README.md` for fixture and generated-artifact rules.
- `tools/README.md` for helper scripts and adapter entry points.

## Scope

This project starts with classic H5Mota-compatible towers: deterministic stats, monsters, items, doors, keys, shops, floor transitions, and simple events. Arbitrary custom JavaScript plugins are out of scope for the first milestone.

## Current Main Line

- `Shadow001` is the first small conversion-tower benchmark.
- `AnonStory` is the current complex route-replay and route-search research fixture.
- Search output under `target/window-search` is diagnostic unless it has passed deterministic replay and, where needed, official runtime trace validation.
- Long-running implementation notes live in `docs/dev/active/2026-05-27_route-solver-mvp.md`; use the latest entries there as the source of truth for what is still blocked.

## Common Commands

```powershell
cargo test
cargo run -- --smoke
cargo run -- solve --ir target/shadow001/Easy.ir.json
cd tools/h5mota-adapter
npm install
npm run build
node dist/cli.js convert --project ..\..\examples\h5mota\Shadow001\raw --difficulty Easy --out ..\..\target\shadow001\Easy.ir.json
```

Adapter diagnostics are documented in `tools/h5mota-adapter/README.md`.

## Local Data Policy

Do not commit downloaded H5Mota runtime copies, raw tower exports, zip files, `.h5route` files, `node_modules`, `dist`, or `target` reports. Keep generated experiment artifacts in `target/` unless they are intentionally promoted to a small, stable fixture under `examples/`.

## V1 Status

V1 targets the public `Shadow001` conversion tower fixture. The TypeScript adapter converts H5Mota project JS files into route-lab JSON IR, and Rust consumes that IR with a deterministic evaluator plus an exact conversion-assignment solver.
