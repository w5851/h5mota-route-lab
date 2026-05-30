# AnonStory Structure Analysis

Date: 2026-05-28

Source: local user-provided archive `<local-archive>\AnonStory.zip`.

Temporary extraction: `target/anonstory/raw/` under this repo. This directory is ignored and should not be committed.

## Project Shape

- Archive root: `Fin 一日登天！`.
- Tower id: `AnonStory`.
- Title/version: `一日登天！` / `Ver 2.10.3`.
- Runtime mode: `main.js` has `useCompress = false`, so the uncompressed `project/*.js` and `project/floors/*.js` files are authoritative.
- Active floor count from `data.main.floorIds`: 111.
- Floor JS files in archive: 114. Not every floor file is active.
- Enemy definitions: 274.
- Item definitions: 191.
- Initial hero from `data.firstData.hero`: hp 100, atk 1, def 0, mdef 0.

The existing public-project structure notes apply: `data.js`, `maps.js`, `enemys.js`, `items.js`, `functions.js`, and active floor files can be loaded with the restricted assignment-object adapter pattern.

## Current V1 Adapter Result

The current `convert` command is still Shadow001-specific:

- `Easy` tries to read `MT1`, which AnonStory does not provide.
- `Normal` maps to `MT2` and converts 11 placed monsters, but finds no goal action.
- `Hard` maps to `MT0` and converts 11 placed monsters, but finds no goal action.

Both converted reports are intentionally rejected by the Rust solver with `expected exactly one goal action, found 0`.

The scan also exposed a general compatibility issue: H5Mota enemy `special` can be either a number or an array. The adapter now normalizes both forms for special detection.

## Special 21 Findings

AnonStory keeps the standard "退化" meaning for special 21:

- `functions.js` subtracts `enemy.atkValue` from hero atk after battle.
- `functions.js` subtracts `enemy.defValue` from hero def after battle.
- Both are clamped at zero.

This is the opposite of Shadow001's benchmark trick. Shadow001 uses `atkValue = -1`, so subtracting it increases attack by 1. AnonStory's placed special-21 enemies use positive values.

Only two enemy definitions contain special 21:

- `E668` / `龙崽`: `special: [18, 21, 25]`, `atkValue = 9999`, `defValue = 9999`.
- `E768` / `新敌人Q`: `special: [21]`, `atkValue = 1`, `defValue = 1`.

Placed special-21 monsters:

- `MT76`: ten `E668` tiles. They also have special 18 and 25, and the enemy definition contains an `afterBattle` loss event. This is a spatial/event puzzle, not a freely sortable conversion set.
- `KL9`: one `E768` tile at `(6,8)`. The floor has 16 monsters total, 15 of which have other complex specials. The win action is attached to afterBattle at `(6,4)`, not to the special-21 monster.

## Pure-Conversion Applicability

Current `ConversionAssignmentSolver` does not apply to AnonStory.

The Shadow001 assumptions fail in four separate ways:

- Non-goal fights are not all `atk_delta = +1`; AnonStory special 21 decreases atk/def.
- There is no isolated floor where all relevant monsters are freely reorderable special-21 conversion actions.
- The goal is not a single terminal conversion monster in the scanned special-21 regions.
- AnonStory heavily customizes battle and event behavior in `functions.js`, so the Rust ordinary H5Mota damage formula is not sufficient for general route validation.

## What Still Transfers

The existing docs and V1 architecture are still useful as a reconnaissance layer:

- The project-file layout model transfers directly.
- The `maps[tile] -> enemyId -> enemys[enemyId]` resolution is valid.
- `special 21` can still be detected by reading `functions.js` and enemy fields.
- Unsupported events should be preserved explicitly instead of silently ignored.

The missing piece is not "better Hungarian matching"; it is a scanner/interpreter layer that can detect whether a local region satisfies the conversion-solver contract before solving it.

## Recommended Next Step

Add an adapter `scan` command before attempting AnonStory solving:

- Input: project root or zip.
- Output: JSON report of active floors, placed enemies, special distributions, event counts, goal locations, enemy-local afterBattle events, and candidate pure-conversion regions.
- Candidate contract: uniform conversion delta, no enemy-local lose/win side effects, no unsupported specials, known entry/exit/goal semantics, and a documented reason if rejected.

After that, AnonStory can serve as a negative/control benchmark for "do not over-apply Shadow001 pure conversion assumptions".
