# h5mota-route-lab

Route optimization and replay research for classic H5 Mota towers.

## Scope

This project starts with classic H5Mota-compatible towers: deterministic stats, monsters, items, doors, keys, shops, floor transitions, and simple events. Arbitrary custom JavaScript plugins are out of scope for the first milestone.

## Architecture

- `crates/mota-core`: shared IR, state model, actions, route evaluation contracts.
- `crates/mota-solvers`: solver traits and early algorithm modules.
- `src`: CLI entry point for smoke runs and later batch experiments.
- `tools/h5mota-adapter`: TypeScript-side adapter for H5Mota project data and browser/runtime integration.
- `docs/research`: research notes, algorithm map, and H5Mota scope notes.
- `docs/dev/active`: executable development task lists.

## Initial Commands

```powershell
cargo test
cargo run -- --smoke
cargo run -- solve --ir target/shadow001/Easy.ir.json
cd tools/h5mota-adapter
npm install
npm run build
node dist/cli.js convert --project ..\..\examples\h5mota\Shadow001\raw --difficulty Easy --out ..\..\target\shadow001\Easy.ir.json
```

Current machine note: `cargo` was not on PATH when this scaffold was created, so Rust compilation still needs a local Rust toolchain check.

## V1 Status

V1 targets the public `Shadow001` conversion tower fixture. The TypeScript adapter converts H5Mota project JS files into route-lab JSON IR, and Rust consumes that IR with a deterministic evaluator plus an exact conversion-assignment solver.
