# Examples And Fixtures

This directory contains small stable inputs and selected route-lab fixtures.

## Contents

- `minimal_tower.json`: smallest local JSON example for smoke-level experiments.
- `h5mota/Shadow001`: public conversion-tower fixture notes.
- `h5mota/AnonStory`: local complex-tower fixture notes and selected decoded/replay JSON fixtures.
- `h5mota/huaxia`: local 华夏之战 project Recon notes; raw files stay git-ignored until a route fixture exists.
- `h5mota/PokemonDemo`: retained demo route artifacts used by helper scripts.

## Fixture Rules

- Keep small, stable JSON fixtures here when they are needed to reproduce a documented behavior.
- Keep raw tower projects, downloaded runtime copies, archives, `.h5route` files, and bulk generated reports out of git.
- Put new experimental outputs under `target/` first. Promote only the minimum reproducible fixture back into `examples/`.
- Add or update a local README when promoting a new fixture so the source, command, and acceptance status are clear.

## Current Fixture Roles

- `Shadow001`: verifies H5Mota data conversion and conversion-assignment solving.
- `AnonStory`: verifies decoded-route replay, official runtime alignment, route-window search, and non-regression gates.
- `PokemonDemo`: supports route materialization and demo helper scripts.
