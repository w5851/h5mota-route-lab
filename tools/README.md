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

## Output Policy

- Script outputs should default to `target/`.
- Do not write downloaded tower projects, runtime copies, or bulk reports into tracked directories unless they are intentionally curated fixtures.
