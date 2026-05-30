# AnonStory Route Algorithm Plan

Date: 2026-05-28

Scope: `AnonStory` first partition, active floors `MT0..MT25` with no active `MT1`.

## Problem Boundary

AnonStory is not a pure conversion tower. The first partition has equipment, shops, skills, custom battle formulas, event-side map mutation, direct movement, floor fly, and a terminal score formula:

```text
score = hero.hp + hero.money * 1000 + item:yellowKey * 1000000
```

The current user-provided benchmark route is `Expert`, ends at `MT25 (6,11)`, and is reported to be 21 HP short of the target state with 2 yellow keys retained. The observed shop/equipment order should be treated as fixed for the first solver:

1. `item:freezeBadge`
2. `item:I351`
3. `equip:S2`
4. `shop:umiri1`
5. `unEquip:0`
6. `shop:umiri1`
7. `equip:S4`
8. `equip:E1`

## Design Principle

For this scale, the route solver should be replay-first and optimization-second.

Every candidate route must be checked by a deterministic evaluator before it is considered an improvement. For AnonStory, the evaluator needs to model a supported subset of this tower's custom runtime instead of assuming ordinary H5Mota damage or Shadow001-style conversion semantics.

The optimizer should start from the supplied route and search near it. Full global exact search over all visible objects is not practical as the first step: the first partition has hundreds of placed monsters/items, nonlocal equipment effects, resource gates, and scripted state changes.

## Engine-Structure Study Gate

Studying the sample project's H5Mota runtime is not optional for AnonStory-scale optimization. It is a direct dependency of the evaluator and route generator.

The useful engine targets are:

- `libs/control.js`: replay action consumption, blocked movement, `move:x:y`, replay pause/resume, and route serialization.
- `libs/events.js`: battle/open-door/item/change-floor event order and callback timing.
- `libs/maps.js`: passability, direct-move BFS, trigger semantics, and mutable map blocks.
- `project/functions.js`: AnonStory-specific battle formulas, auto-clean hooks, score/event logic, shop/equipment/skill behavior.
- `project/floors/*.js`: local first-arrive, after-battle, after-open-door, and terminal scoring events.

This study should happen before widening search. Without it, a route that looks feasible in an abstract graph can fail official replay because movement actions can trigger adjacent cells, direct moves are conditional on the mutable map, and AnonStory event hooks can hide/open/clean tiles outside the visible route action.

The practical split is:

- Use official runtime traces as regression fixtures for action-boundary truth.
- Encode only the engine subset needed for `MT0..MT25` into the deterministic evaluator.
- Keep unsupported semantics explicit in the report, and validate any improved candidate through the official runtime before treating it as a real route.

## State Model

Initial state should include:

- Hero stats: `hp`, `atk`, `def`, `mdef`, `money`, `exp`, `lv`, `mana`.
- Inventory: keys, consumables, equipment, and relevant permanent items.
- Flags used by battle, shop, skill, and terminal events.
- Current floor/position/direction.
- Cleared or mutated map cells.
- Fixed policy slots: shop order, equipment order, and initially fixed skill choices.

For search, keep the full replay state in the evaluator, but project it into smaller dominance keys inside each optimization window.

## Algorithm Route

### Phase 1: Route-Guided Replay

Implement a deterministic replay that can consume the decoded route and reproduce:

- Ordinary movement, `moveDirectly`, floor fly, stairs, doors, items, and fights.
- AnonStory battle damage from `functions.js` for specials observed in `MT0..MT25`.
- Battle rewards, exp thresholding, and score computation.
- The fixed shop/equipment sequence from the route.

Validation target: replay the supplied route to the same terminal score or at least the same pre-`MT25` state.

### Phase 2: Window Exact Search

Use the supplied route as a baseline and optimize local windows:

- Choose windows by route index, floor region, or dependency cut points.
- Freeze the prefix state and suffix contract.
- Reorder fight/item actions inside the window while preserving hard reachability and resource constraints.
- Use exact DP or restricted decision diagram search for each window.

This is the most likely path to closing a small gap such as 21 HP, because it can find local order improvements while keeping the runtime model manageable.

### Phase 3: Beam / Restricted DD Over Regions

Run beam search over reachable object frontiers inside the three accepted regions:

- `MT0..MT7`: park.
- `MT8..MT15`: street / LiveHouse.
- `MT16..MT25`: mountain.

Dominance should compare states only under the same or compatible cleared-set abstraction. A practical dominance key can include current resources, equipment mode, key counts, and coarse progress markers. The exact full cleared bitset can be retained inside each beam state for replay validation.

This is less exact than window search but can discover route changes that cross small local windows.

### Phase 4: Large Neighborhood Search

Use simulated annealing or large-neighborhood search as an outer loop:

- Mutate a route segment.
- Repair reachability with the graph/path layer.
- Optimize the mutated segment with Phase 2 window search.
- Accept by score delta and occasionally by temperature.

This matches the chat-log evidence that random/annealing methods find useful large-order changes, while local exact search provides controlled cooling.

### Phase 5: Route Fusion

After multiple good routes exist:

- Extract common or high-confidence precedence relations.
- Treat repeated relations as soft constraints first, not hard constraints.
- Search the remaining free actions with beam or restricted DD.
- Report route diffs: changed precedence, key route breakpoints, and score delta.

This directly reuses the route-fusion idea documented from the chat logs.

## Special Solvers

Keep Shadow001's assignment/Hungarian solver behind a structure detector. It should only run when a region satisfies a documented contract such as:

- Uniform conversion delta.
- No unsupported battle specials.
- No relevant spatial/resource constraints.
- A known terminal action.

For AnonStory, this detector should reject the first partition. Special solvers can still be useful for isolated substructures later, but they should not be the default strategy.

## Bounds And Proofs

Relaxed DD can provide optimistic upper bounds for a region, but only after the evaluator is reliable. Use it to measure the gap between the best known route and a relaxed bound, not as the first implementation target.

Exact global proof is a later milestone. The near-term practical goal is reproducible improvement against the supplied route.

## First Engineering Target

The next useful implementation milestone is:

1. Extend trace/replay until the supplied route reaches a reproducible pre-`MT25` state.
2. Compute the terminal score by injecting the known `MT25` event chain.
3. Freeze shop/equipment order.
4. Run window search around fights and key-consuming decisions near the current 21 HP gap.

The success criterion is not "prove optimal" yet; it is "find or reject a 21 HP improvement with a replay-verifiable route diff".

## Historical Replay Checkpoint

The first `replay-route` milestone provided a diagnostic evaluator for the supplied route. This section is retained as chronology; the replay gate has since been closed in the 2026-05-30 update below.

Current supported pieces:

- Static route trace as object stream.
- Gems, potions, tools, simple equipment actions, and a route-constrained shop/equipment policy.
- Cumulative level-up stat rewards.
- Simple `firstArrive` data effects.
- A partial AnonStory battle formula for the specials observed in `MT0..MT25`.

Current blocker for using it as a search evaluator:

- The first contradiction appears at route action `101`: modeled `redSlime` damage is `51`, but modeled HP is `48`.
- A focused debug mode now records selected action before/after snapshots via `replay-route --debug-actions <selector>`.
- The action `90-105` debug window confirms that the hidden `MT0 (6,8)` enemy is skipped correctly and that the modeled state immediately before action `101` is `hp=48, atk=3, def=1, mdef=3, exp=8, lv=1`.
- The adapter-decoded early route prefix was compared with the official runtime's `core.decodeRoute`; the decoded action sequence matches. The current divergence is in partial runtime simulation or runtime-boundary replay comparison, not in compact route decoding.

This contradiction has since been explained against the real H5Mota runtime as a trace position-stream error, not a battle formula error.

## Official Runtime Semantics Update

After adding an official browser-runtime probe, the first contradiction has been reclassified.

Official runtime checkpoints for the supplied route:

- After actions `0..100`: `MT2 (1,2)`, facing `down`, `hp=48, atk=3, def=1, mdef=3, money=8, exp=8, lv=1`.
- After actions `0..101`: `MT2 (2,2)`, facing `right`, same HP and combat stats.

The static trace had interpreted action `101` as fighting `MT2 (2,6) redSlime`. That is impossible under the official action boundary state. The blocker is therefore not the red-slime damage formula; it is the static trace's movement/event semantics.

Key engine contracts that affect AnonStory:

- Replay consumes one action through `control._doReplayAction`. Direction actions call `core.moveHero(action, core.replay)`.
- A blocked direction action still records the direction and may trigger the tile in front of the hero. Static trace cannot simply discard blocked movement without modeling `core.trigger`.
- `move:x:y` is a guarded direct-move action. It calls `core.canMoveDirectly(x, y)` and fails if the current mutable map cannot support that move. It must not be modeled as unconditional coordinate assignment.
- `moveDirectly` uses current mutable blocks and rejects many cells with event triggers, map damage, ambush, repulse, ski, disabled-block, and change-floor constraints.
- `moveOneStep` invokes auto events, item pickup, map damage, and `core.trigger(nowx, nowy, callback)` after coordinate update.
- AnonStory overrides after-change-floor, after-battle, and after-open-door hooks with an auto-clean plugin. This can mutate the map by automatically clearing simple reachable zero-damage monsters/items under `autoGem`/`autoEnemy`.

Updated engineering implication:

The next implementation should not continue tuning the battle evaluator around the first contradiction. It should first build either:

1. An official-runtime action-boundary trace exporter that records every action boundary from the browser runtime, or
2. A static trace rewrite that follows the official movement and event contracts closely enough to match those exported checkpoints.

The practical path is to do both in that order: export official boundary traces as regression fixtures, then refactor the static trace until its positions and coarse state match. Only then should window search or DD-based optimization consume the partial evaluator.

## Static Trace Alignment Check

The adapter now has two boundary streams:

- `runtime-trace`: official browser-runtime action boundaries.
- `trace-route.boundaries`: static trace action boundaries.

The first official fixture is `AnonStory_20260528204550.runtime-trace-0-105.json`. It confirms no replay error for actions `0..105` and ends at `MT2 (4,2)`, `hp=48`.

Static trace was updated to model the replay-boundary movement rules that have already shown up in the supplied route:

- Enemies and doors are no-pass triggers: they are fought/opened from the adjacent cell, and the hero enters the cleared cell on a later movement action.
- Cells hidden by `firstArrive` `hide` actions are treated as removed in the static trace.
- Stair `changeFloor` is delayed to the next replay boundary instead of being applied in the same direction action boundary.
- `fly:` is also delayed, because AnonStory `flyTo` calls `core.changeFloor`.
- Consecutive `move:x:y` actions are coalesced the same way as H5Mota `_replayAction_moveDirectly`: only the last consecutive target is executed.

This moved the static trace from early divergence to confirmed prefix alignment:

- `runtime-trace-0-105`: all official boundaries with non-null `floorId` match static floor, coordinate, and direction.
- `runtime-trace-0-500`: `496` official floor-bearing boundaries match; the only skipped boundaries are the `5` opening-menu actions where official `floorId` is null.

For the solver architecture, this confirms that reading the original runtime is the correct source of truth for replay semantics. The next gate is no longer map-position alignment for the first 500 actions; it is stat/inventory/map-mutation alignment over longer prefixes, especially around auto-clean, shops, equipment, and the late `MT24 -> MT25` settle boundary.

## Replay Gate Update: Baseline Closed

2026-05-30 update: the supplied `Expert` route is now reproducible to the official pre-`MT25` state.

The adapter changes needed for this closure were:

- Action-boundary debug snapshots, so delayed level-up rewards and no-event movement boundaries can be compared at the same granularity as the official runtime.
- H5Mota-style equipment handling: fixed values mutate base status, percentages mutate buff flags, and equipped items leave inventory.
- Minimal event-side map mutation in static trace: triggered `hide` and `openDoor` actions update trace passability.
- Route-observed `choices:1` handling for the `E1` purchase, so the purchase occurs at the official choice boundary rather than being backfilled at `equip:E1`.
- Conservative passability for unknown nonzero tiles.
- End-of-route pending `changeFloor` settlement, producing final `MT25 (6,11)` instead of the pre-settle `MT24 (6,11)` boundary.

Current validated baseline:

- Official final state: `MT25 (6,11)`, `hp=39732`, `atk=273`, `def=270`, `mdef=681`, `money=786`, `exp=656`, `lv=6`, `yellowKey=2`, equipment `S4,E1`.
- Static replay final state matches those fields.
- Score: `2825732`.
- Score event report: `examples/h5mota/AnonStory/routes/AnonStory_20260528204550.score.json`.
- Boundary comparison checked `1082` official boundaries from `1239..2565` after skipping active event dialogs, replay animation, and non-final coalesced direct moves.
- Direction-only differences remain for some `moveDirectly` boundaries; these do not affect the reproduced baseline resources but should be handled before emitting modified route files.

The score event report verifies `MT25` event `0,2`: recording the result adds `money*1000` and `yellowKey*1000000` to HP, then changes floor to `MT26 (6,11)` facing `up`. The supplied route still stops at the `MT25` entry state, so the report applies the verified event formula to that state and marks this in warnings.

This is enough to move the solver work from replay-gating into local route optimization. The next engineering target is:

1. Build the first candidate action IR from the validated route: fights, items, doors, fly/direct-move separators, shop/equipment fixed points.
2. Implement a window evaluator that freezes a prefix state and replays a local reordered segment, initially without generating a new `.h5route`.
3. Start with narrow windows around late `MT23..MT24` fights and yellow-key decisions, because the user target is a small HP gap while retaining `2` yellow keys.
