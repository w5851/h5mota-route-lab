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

## Local Runtime And Window IR Update

2026-05-30 update: the project no longer depends on an external AnonStory server executable for official-runtime checks. The ignored local runtime copy is served by:

```powershell
powershell -ExecutionPolicy Bypass -File tools\start-anonstory-server.ps1
```

Default validation target:

- `http://127.0.0.1:1055/`
- `http://127.0.0.1:1055/editor.html`

Health checks already verified:

- `/`
- `/editor.html`
- `/__all_floors__.js?id=MT0`

The first candidate action IR has been extracted from the validated full debug replay:

```powershell
node tools\h5mota-adapter\dist\cli.js extract-window-ir `
  --replay examples\h5mota\AnonStory\routes\AnonStory_20260528204550.replay.debug-0-2565.json `
  --out examples\h5mota\AnonStory\routes\AnonStory_20260528204550.window-ir.json
```

Current IR statistics:

- Total candidate actions: `586`.
- Optimizable candidate actions: `535`.
- Region `MT0..MT7`: `261` actions, `256` optimizable.
- Region `MT8..MT15`: `160` actions, `130` optimizable.
- Region `MT16..MT25`: `165` actions, `149` optimizable.
- Effects: `battle=372`, `itemEffect=152`, `door=9`, `itemPickup=2`.
- Fixed policy: `event-input=25`, `fixed-shop-policy=21`, `fixed-equipment-order=4`, `fixed-route-choice=1`.

The first window evaluator skeleton is available as `evaluate-window`. It freezes a prefix state from replay debug snapshots and reports the baseline fight/item/door sequence, resource deltas, key changes, and score contribution for a selected window. It does not reorder actions and does not generate `.h5route`.

Late MT23..MT24 smoke command:

```powershell
node tools\h5mota-adapter\dist\cli.js evaluate-window `
  --window-ir examples\h5mota\AnonStory\routes\AnonStory_20260528204550.window-ir.json `
  --replay examples\h5mota\AnonStory\routes\AnonStory_20260528204550.replay.debug-0-2565.json `
  --region MT16..MT25 `
  --floor MT23,MT24 `
  --start-action 2028 `
  --end-action 2537 `
  --optimizable-only `
  --out target\window-eval\anonstory-mt23-mt24-2028-2537.json
```

Smoke result:

- Selected `36` actions: `35` battles and `1` yellow door.
- Frozen prefix: before action `2028`, `MT23 (6,10)`, `hp=14257`, `money=298`, `yellowKey=0`, equipment `S4`.
- Baseline window delta: `hp=+11096`, `money=+522`, `exp=+289`, `atk=+26`, `def=+32`, `mdef=+72`, `yellowKey=+1`.
- Terminal-score contribution of this baseline window delta: `1533096`.

Evaluator boundary:

- The current report is action-boundary based. Deltas can include auto-clean, adjacent pickup, delayed event, or map-mutation side effects that occur at the same replay boundary.
- This is sufficient for picking candidate windows and auditing yellow-key pressure, but not sufficient to accept reordered candidates.
- The next evaluator step should replay candidate permutations against the deterministic state model, then send survivors through official `runtime-trace`.

See also: `docs/research/anonstory-engine-semantics-for-evaluator.md`.

## Restricted Exact Search Skeleton

2026-05-30 follow-up: `search-window` adds the first local exact-search skeleton. It uses the same frozen prefix and selected window as `evaluate-window`, then runs exact DP over all action subsets under `baseline-delta-v0`.

Current model:

- State: `hp`, `money`, `exp`, `atk`, `def`, `mdef`, `yellowKey`.
- Action effect: observed replay-boundary delta for the selected fight/item/door action.
- Gates: `hp > 0`, nonnegative yellow keys, and nonnegative money.
- Objective reported now: feasible full-order count, best minimum HP along the order, final projected terminal-score component.

Focused MT23 smoke:

```powershell
node tools\h5mota-adapter\dist\cli.js search-window `
  --window-ir examples\h5mota\AnonStory\routes\AnonStory_20260528204550.window-ir.json `
  --replay examples\h5mota\AnonStory\routes\AnonStory_20260528204550.replay.debug-0-2565.json `
  --region MT16..MT25 `
  --floor MT23 `
  --start-action 2028 `
  --end-action 2103 `
  --optimizable-only `
  --max-actions 8 `
  --out target\window-search\anonstory-mt23-2028-2103.delta-search.json
```

Result:

- Selected `7` actions.
- Prefix: `MT23 (6,10)`, before action `2028`, `hp=14257`, `money=298`, `yellowKey=0`.
- Feasible full permutations under the delta gates: `2520`.
- Binding key gate: `yellowDoor` action `2030` cannot occur before action `2028`, because the prefix has no yellow key and the observed action `2028` boundary provides the `+1` key.
- Best-min-HP order is the baseline order under this model; projected final for the small window is `hp=11500`, `money=380`, `yellowKey=0`, score component `391500`.

Engineering implication:

This is useful progress toward local exact search because the DP/search shell, frozen-prefix contract, action selection, and resource gates now exist. It is not yet sufficient for finding the `~21 HP` improvement, because replay-boundary deltas make final HP order-independent except for feasibility. The next required replacement is the action evaluator: battle actions must call or port the AnonStory damage formula using current candidate stats, while item/door/map mutations remain explicitly modeled or rejected.

## Formula-Damage Window Search Update

`search-window --model formula-damage-v0` now replaces battle HP deltas with recomputed AnonStory damage under candidate-order stats. It still keeps non-damage replay-boundary side effects attached to the original action, so it is a candidate-ranking model rather than an acceptance verifier.

Command shape:

```powershell
node tools\h5mota-adapter\dist\cli.js search-window `
  --window-ir examples\h5mota\AnonStory\routes\AnonStory_20260528204550.window-ir.json `
  --replay examples\h5mota\AnonStory\routes\AnonStory_20260528204550.replay.debug-0-2565.json `
  --project examples\h5mota\AnonStory\raw `
  --model formula-damage-v0 `
  --objective score `
  --region MT16..MT25 `
  --floor MT24 `
  --start-action 2441 `
  --end-action 2498 `
  --optimizable-only `
  --max-actions 8 `
  --out target\window-search\anonstory-mt24-2441-2498.formula-search.json
```

Current focused results:

- `MT23 2028..2103`: formula baseline final HP `10006`; best final HP `10035`; model improvement `+29 HP`. Best order: `2061,2028,2030,2057,2086,2059,2103`.
- `MT24 2441..2498`, `--objective score`: formula baseline final HP `24591`; best final HP `24860`; model improvement `+269 HP`; retained yellow keys `2`. Best score order: `2453,2441,2449,2451,2498,2485,2476,2478`. This order lowers the minimum in-window HP by `537`, so it needs a survival-margin check in segment replay.
- `MT24 2441..2498`, `--objective min-hp`: best final HP `24823`; model improvement `+232 HP`; retained yellow keys `2`; minimum in-window HP improves by `868`. Best min-HP order: `2453,2441,2449,2476,2451,2498,2485,2478`.

Side-effect audit:

`search-window` now emits `sideEffectAudit` and accepts `--side-effects boundary|strict|attributed-v0`. The default `boundary` mode preserves the previous behavior and explicitly labels actions whose replay-boundary deltas include side effects that are not yet recomputed by the formula evaluator. `strict` mode rejects high-risk formula candidates where battle actions carry boundary-bound HP, key, or stat effects. `attributed-v0` accepts only residual side effects that are exactly explained by static item-effect attribution.

Current audit results:

- `MT23 2028..2103`: `strictEligible=false`, with `4` high-risk actions. The key examples are action `2028` carrying `+1` yellow key, actions `2057`/`2061` carrying `+250`/`+500` HP side effects, and action `2086` carrying stat gains.
- `MT24 2441..2498`: `strictEligible=false`, with `7` high-risk actions. Action `2476` carries `+3500` HP and `+1` yellow key, action `2485` carries `+1000` HP plus stat gains, and action `2453` carries `+500` HP.
- The MT24 strict run currently finds no full candidate. This is the correct conservative outcome: the promising score/min-HP candidates depend on boundary-bound side effects and must not be accepted before item pickup, auto-clean, battle reward/stat, and map mutations are detached from replay-boundary deltas.

The audit now decomposes each selected action into:

- `visibleDelta`: the currently modeled visible effect. For battle this is recomputed damage plus ordinary money/exp reward.
- `residualBoundaryDelta`: the remaining replay-boundary delta that still needs an explicit source before deterministic acceptance.
- `sideEffectAttribution`: a static hint, available when `--project examples\h5mota\AnonStory\raw` is supplied. It currently scans for simplified auto-gem candidate items near battle boundaries, computes their item-effect deltas, and marks whether the residual is exactly explained.

Focused residual totals:

- `MT23 2028..2103`: residual `hp=+750`, `atk=+4`, `def=+6`, `mdef=+12`, `yellowKey=+1`.
- `MT24 2441..2498`: residual `hp=+5000`, `atk=+12`, `def=+10`, `mdef=+18`, `yellowKey=+1`.

The static attribution pass is now window-aware: after an action residual is exactly explained, the attributed item positions are treated as consumed for later actions in the same selected baseline window. This avoids accepting a window by assigning the same potion/gem/key to multiple battle residuals.

Current `attributed-v0` smoke results:

- `MT23 2028..2103`: full window succeeds; best order `2061,2028,2030,2057,2086,2059,2103`; model improvement `+29 HP`; attributed residuals include `yellowKey@5,11`, `yellowPotion@7,5`, `I353@8,4`, `greenPotion@9,9`, `I357@11,9`, `I356@11,6`, and `I358@11,4`.
- `MT24 2441..2498`: full window succeeds; best score order `2453,2441,2449,2451,2498,2485,2476,2478`; model improvement `+269 HP`; retained yellow keys `2`; no duplicate attributed item positions.
- MT24's min-HP diagnostic candidate remains `2453,2441,2449,2476,2451,2498,2485,2478`, with model improvement `+232 HP` and minimum in-window HP delta `+868`.

This is stronger than the earlier boundary-side-effect model, but it is not route acceptance. The attribution still uses a simplified local passability scan rather than the full mutable map, official callback timing, or repaired movement/direct-move route. Candidate routes remain provisional until deterministic segment replay and official `runtime-trace` pass.

`search-window` now also writes a `segmentReplay` block for the chosen order. This is the first report-level step toward deterministic segment replay:

- It evaluates the selected best order, best-min-HP order, and optional `--order` in sequence from the frozen prefix state.
- It emits explicit transitions instead of a single fused battle delta: recomputed `battle`, `attributedItem`, `door`, `itemEffect`, `itemPickup`, or fallback `actionDelta`.
- In `attributed-v0`, each attributed item transition shows the item id, floor, coordinate, delta, and resources after pickup.
- It tracks a lightweight mutable cleared-cell set for the selected abstract window. Each consumed battle/item/door cell is recorded as `clearedCell`, and the summary reports duplicate cleared cells.
- It now validates attributed item pickups against the static project tile before applying them, and validates door id plus key balance before applying a door transition. In `attributed-v0`, exact door residuals are decomposed into item pickups rather than left as fused boundary deltas.
- It now validates selected `itemEffect` and `itemPickup` actions against the static project tile before applying their observed item delta.
- It reports `cleanWithinSegmentModel`, which is true only if the transition trace has no residual-boundary transitions, failures, duplicate cleared cells, or unvalidated generic transitions.

Current smoke evidence:

- MT24 `segmentReplay.best` for the score order emits `8` battle transitions and `10` attributed item transitions; final resources match `search.final` (`hp=24860`, `yellowKey=2`), clears `18` cells, and reports no duplicate cleared cells.
- MT23 `segmentReplay.best` now emits `6` battle transitions, `9` attributed item transitions, and `1` door transition; final resources match `search.final` (`hp=10035`, `yellowKey=0`), clears `16` cells, and reports no duplicate cleared cells. The yellow door action `2030` is split into a pure `yellowKey=-1` door open plus attributed pickups `I361@9,11` and `I359@11,11`.
- A selected-item smoke on MT0 action `25` validates `redPotion@MT0:11,5` and emits one `itemEffect` transition with `source=validated-selected-item-pickup`.
- MT0 action `25`, MT23 `2028..2103`, and MT24 `2441..2498` all report `cleanWithinSegmentModel=true` under `formula-damage-v0 --side-effects attributed-v0`.

`runtimePreflight` now carries those clean orders toward the next stage without changing their status:

- MT23 `2028..2103`: clean `best` / `bestMinHp` order `2061,2028,2030,2057,2086,2059,2103`; suggested trace range `2028..2103`.
- MT24 `2441..2498`: clean score order `2453,2441,2449,2451,2498,2485,2476,2478`; clean min-HP order `2453,2441,2449,2476,2451,2498,2485,2478`; suggested trace range `2441..2498`.
- `routeRepairInputs` converts each clean order into ordered interaction targets. Battle and door cells are marked `blocked-front-tile`, explicit item cells are `enter-cell`, and attributed pickups are `auto-attributed-pickup`.
- `routeRepairInputs` now also carries the frozen `startPosition` and static `approachOptions` for each `blocked-front-tile` target. An approach option is an adjacent standing cell plus facing direction, with static passability and a reason. Current focused smokes report `7/7` MT23 blocked interactions with approach options and `14` passable approaches; MT24 reports `8/8` and `16`; the MT0 selected-item smoke stays as one `enter-cell`.
- `routeRepairInputs[*].plan` adds a `static-bfs-v0` audit from the frozen start position through the ordered interactions. It is same-floor and static-map only, but it already separates "segment model clean" from "path-repair plausible". Current MT23 and MT24 score candidates are not path-plausible under this audit: MT23 best/best-min-HP have `6` static BFS blockers, and MT24 score/min-HP/checked candidates have `14`. MT0 action `25` is complete.
- `search.staticRepairableBest` feeds that audit back into small-window full-order selection. For MT23 `2028..2103`, `168/2520` full orders are complete under `static-bfs-v0`; the best static-repairable order is `2057,2028,2030,2059,2061,2086,2103`, with `+4 HP` in the current formula model. For MT24 `2441..2498`, `0/40320` full orders complete, so the current isolated window cannot produce a spatial handoff even though the resource-optimal order is attractive.
- The MT23 handoff now carries `routeActionDraft` from `static-bfs-actions-v0`: `71` cardinal draft actions, derived from `64` BFS movement steps and `7` blocked-front trigger actions. This is the first decoded-route-splice precursor, but it remains `readyForDecodedRouteSplice=false` until the preserve/interleave stream is deterministically replayed and direction/path behavior is validated. The repair start is now taken from the previous route action boundary (`MT23 (6,9)`, facing `right`) instead of the action's event/tile target (`MT23 (6,10)`).
- With `--decoded-route`, the report also emits a `decodedRouteSpliceDraft` for that handoff. The current MT23 draft would replace actions `2028..2103` inclusive: `76` baseline decoded actions become `71` replacement actions, changing route length from `2566` to `2561`. The draft is explicitly non-closed: the selected window has `7` interactions but the inclusive range contains `69` unselected decoded actions. `--spliced-decoded-out` refuses this by default; `--allow-open-splice` is diagnostic only. A diagnostic replay reaches `MT25 (6,11)` but scores only `1444743`, retains `1` yellow key, and has `exp=469 < 656`, proving this open splice is not a candidate for official runtime trace.
- `decodedRouteSpliceDraft.closureAnalysis` now classifies the missing work inside a non-closed range. For MT23 `2028..2103`, the unselected decoded actions are `directMove=31`, `direction=24`, `fly=10`, `turn=3`, and `no=1`, with the first missing action at `2029` and the last at `2102`. Because the missing set includes movement and replay-control actions, the report recommends `preserve-and-interleave-repair` before any official runtime handoff.
- `decodedRouteSpliceDraft.preserveInterleaveDraft` turns that recommendation into a concrete report-only sketch. In the current MT23 smoke, `candidate-order-prefix-v0` preserves the `69` unselected actions, drops the `7` selected original actions, inserts the `71` candidate static-BFS actions at the first selected slot, and emits a `140` action segment. This keeps all baseline `move:` / `fly:` / `turn` / `no` work visible, but remains `readyForDeterministicReplay=false` because the inserted skeleton has not been reconciled with those preserved replay-control actions.
- `preserveInterleaveDraft.conflictAudit` is the first repair-evaluator worklist. It classifies preserved baseline actions as `must-preserve`, `needs-repair`, or `maybe-reusable`. For MT23 `2028..2103`, the audit is `blocking`: candidate skeleton `MT23 (6,9) -> MT23 (7,4)` is followed by preserved baseline action `2029 move:7:11`, and preserved decisions are `must-preserve=14`, `needs-repair=31`, `maybe-reusable=24`. The next implementation should consume this worklist to decide which direct moves can be recomputed, which floor-control actions must remain timed, and which cardinal actions can be reused after position replay.
- `conflictAudit.directMoveRepairAudit` now consumes the first part of that worklist with `static-bfs-after-skeleton-v0`. Starting from the candidate skeleton end `MT23 (7,4)`, it finds preserved direct move `2029 move:7:11` reachable in `9` static steps, then `2031 move:9:11` reachable in `2` static steps, then stops at `2032 fly:MT21`. This confirms the immediate direct moves are not the first blocker under static geometry; the next blocker is floor/control timing around `fly:MT21`.
- `conflictAudit.controlBoundaryAudit` now splits the preserved interval at replay-control boundaries. For MT23 `2028..2103`, it reports `14` `fly`/`turn`/`no` boundaries and `15` segments. Segment `0` is static-auditable and contains the two checked direct moves; the following segments are tagged as `needs-landing-evidence` after `fly:` or `needs-control-timing` after `turn`/`no`. This gives the next repair evaluator a sequence of floor/control slices instead of one unresolved interval.
- Landing evidence from replay debug snapshots is now attached to preserved `fly:` boundaries when available. For `2032 fly:MT21`, the first target-floor snapshot is action `2033 move:7:9`, `changeFloor/before`, at `MT21 (11,11)` facing right, so segment `1` is marked `landing-evidence-available`. This is the handoff point for continuing static direct-move audit on the MT21 slice.
- Per-segment `static-bfs-segment-v0` now runs wherever a segment has a concrete start position. MT23 results: segment `0` reaches `2029 move:7:11` and `2031 move:9:11`; segment `1` starts from `MT21 (11,11)` and blocks on `2033 move:7:9`; segment `3` blocks on `2036 move:1:7`; segment `4` reaches `2041 move:3:10`. The new blockers show where static map assumptions diverge from baseline fly/direct-move semantics and where official/runtime-derived landing or passability modeling is needed next.
- Blocked direct moves now include static failure diagnostics. The first blocker, `2033 move:7:9`, can reach only `2` static cells from `MT21 (11,11)`; closest reachable cell is `MT21 (10,11)`, the target `MT21 (7,9)` is `empty` but unreached, and target neighbors show `E455`, `autotile8`, and unreached passable cells. This narrows the next semantic gap to mutable floor state after `fly:MT21`, especially hidden/opened/auto-cleaned cells and runtime `canMoveDirectly` behavior.
- Static direct-move checks now attach replay-debug `baselineEvidence` from action boundaries. For the current MT23 blockers, deterministic replay boundaries prove that baseline action `2033 move:7:9` reaches `MT21 (7,9)` with `changeFloor,directMove`, and `2036 move:1:7` reaches `MT17 (1,7)` with `changeFloor,directMove,item`. This evidence does not accept the candidate route, but it rules out a simple "target is impassable" explanation and points to dynamic direct-move/fly/mutable-map semantics that the repair evaluator must model.
- The direct-move audit now turns that evidence into `repairClassification`. A blocked direct move whose baseline boundary reaches the declared target is `blocked-but-baseline-reached-target`, severity `needs-runtime-semantics`; blocked checks without such proof remain `needs-route-repair`. The current MT23 segment `1` audit has `baselineEvidenceCount=1`, `blockedButBaselineReachedCount=1`, and `blockedWithoutBaselineReachCount=0`, so the next implementation should reproduce runtime `moveDirectly` / mutable-map passability for this slice before changing the route order again.
- `failureDiagnostics` now compares `runtimeDirectMoveStatic` with `eventClearedRelaxed`. The first approximates `maps.canMoveDirectlyArray` on static floor data by rejecting un-cleared trigger cells; the second treats item/enemy/door-like event cells as already cleared. For `2033 move:7:9`, only the relaxed model reaches `MT21 (7,9)`, and the relaxed path crosses `redPriest@10,10` and `E453@9,9`. For `2036 move:1:7`, the relaxed model reaches the target through several MT17 event cells including `blueGateKeeper@10,9`, `E452@8,10`, `redWizard@5,10`, and `skeletonCaptain@4,8`. This makes the next engineering step explicit: recover or model baseline mutable cleared cells for preserved directMove slices.
- Baseline mutable cleared-cell evidence is now wired into that audit. `search-window` derives `replay-debug-cleared-cells-v0` from debug effects before each preserved direct move, and newly generated replay debug fixtures add `state.mapState.clearedCells` / `state.mapState.hiddenCells`. When candidate-cleared static BFS fails but adding those baseline map cells succeeds, the check is classified as `baseline-mutable-reachable`.
- Current focused validation: with `target/runtime-probe/AnonStory_20260528204550.replay.debug-mapstate-0-2565.json`, the MT23 preserve/interleave direct-move audit checks `31` preserved direct moves and reaches all `31`; `22` are `baseline-mutable-reachable`. `2033 move:7:9` depends on `redPriest@MT21:10,10` from action `2009` and `E453@MT21:9,9` from action `1989`. `2036 move:1:7` is also resolved once full `mapState` evidence is available, so it is no longer the active directMove blocker.
- The delayed floor-context repair class is now explicitly report-only. `2089 move:5:2` is one `baseline-floor-context-reachable` example: replay debug shows this action's `directMove/before` snapshot at `MT22 (1,11)` and boundary target `MT22 (5,2)`, while the preserve/interleave repair context was still `MT23`. The report applies `2` such checks as `apply-replay-debug-direct-move-context-v0`, keeping them diagnostic-only but no longer treating them as the active readiness blocker.
- Replay-debug control timing evidence is now attached to preserved `turn` / `no` boundaries. In the MT23 report, `2034 turn:down`, `2045 no`, `2047 turn`, and `2064 turn:down` each provide a boundary position, so segment statuses are `static-auditable=1`, `landing-evidence-available=10`, and `control-timing-evidence-available=4`.
- `preserved-cardinal-position-replay-v0` now consumes the next part of that worklist. Inside each control-boundary segment, passable cardinal steps update position normally; blocked-front cardinal actions use replay boundary evidence such as `enemy` or `blockedMove` and keep the hero at the boundary position. Current MT23 validation checks all `24` preserved cardinal actions, resolves all `24`, and classifies `15` as preserved front interactions rather than passable movement.
- `deterministic-item-map-replay-v0` now consumes the auto-attributed pickup handoff. Current MT23 validation checks `9` auto-attributed pickups, reaches all `9` route-repair legs, matches all `9` expected static item tiles, and finds `0` duplicate cleared cells. This removes the abstract item/map blocker at the report layer.
- `preserve-interleave-segment-replay-v0` now aggregates those report-layer checks for the full preserve/interleave stream. Current MT23 validation checks `140` actions (`71` replacement static-BFS actions plus `69` preserved originals) and passes replacement static plan, direct-move evidence, control-boundary evidence, cardinal-position evidence, and item-map evidence with `0` blockers.
- `--materialize-preserve-interleave` now turns that report-layer stream into a concrete decoded route artifact under `target/`. Current MT23 materialization writes `2630` actions with `materializedActionCount=140` and `materializedNetActionDelta=+64`.
- This is still not official route acceptance. Deterministic `replay-route` on `target/window-search/anonstory-mt23-2028-2103.preserve-interleave.decoded.json` reaches `MT25 (6,11)`, but estimates score `2824380`, below the baseline `2825732`. The next route-repair step is to diagnose that score/resource regression before any official runtime callback-order validation.
- `search-window --materialized-replay` now turns that deterministic replay comparison into a formal `materializedReplayGate`. For the current MT23 materialized route, the gate is `rejected`: route length delta `+64`, before-segment resource delta `0`, segment-end HP delta `-1352`, final score delta `-1352`, battleDamage delta `+1352`, and battle/item counts unchanged. The key interpretation is that the preserve/interleave materialization preserves completion and non-HP resources, but triggers selected MT23 fights before the baseline stat-gain order. The next search gate must score the full preserve/interleave interval rather than only selected fight/item/door actions.
- `search.staticRepairableBest.fullIntervalGate` now mirrors that decision at the candidate handoff and also has a pre-materialization timing estimate. Before deterministic materialized replay exists, `pre-materialization-selected-battle-timing-v0` rejects front-loaded preserve/interleave orders when selected battle damage rises under candidate stats. Current MT23 status is already `rejected` before materialization: selected-window HP says `+4`, but selected battle damage is `+1490`; materialized replay then confirms the full-route score delta is `-1352`. Regional beam/restricted DD must therefore include full preserve/interleave interval scoring in the objective or keep this order as diagnostic-only.
- `search.staticRepairableAcceptedBest` is now the field for downstream search to consume. It is chosen only from static-BFS-complete orders whose full-interval gate is not rejected and whose objective improvement is positive. Current focused scans have no improving accepted handoff: MT23 positive diagnostic windows are rejected by timing-damage gates, MT24 positive selected-window slices are path-incomplete under `static-bfs-v0`, and the accepted static slices found so far are baseline-order no-ops with `0` HP gain. Subsequent work should search a different order/window or make the full preserve/interleave interval scorer part of candidate generation.
- `scan-window-boundaries` is the reproducible boundary-search wrapper around `search-window`. It enumerates consecutive candidate windows from `window-ir`, runs the existing deterministic/report-layer gates for each slice, and summarizes selected-window score, static-BFS completion, full-interval gate state, and accepted handoff availability. Current bounded MT22/MT23/MT24 smoke (`target/window-search/anonstory-mt22-mt24-window-boundary-scan.json`) scans `8` windows, finds `3` static-BFS complete diagnostics, and finds `0` improving accepted handoffs. The scanner now accepts `--skip-windows <n>` and reports `totalCandidateWindows`, `nextSkipWindows`, and `exhausted`, so MT16..MT25 can be scanned in reproducible batches with the same selection and `--max-windows`. Each window row includes `windowOrdinal`, which is the stable global ordinal used by `--skip-windows`, so batch outputs can be merged before comparing diagnostics. Larger scans should still be backed by a cheaper full-interval scorer before widening aggressively.
- Batched MT22/MT23/MT24 short-window sweep is complete for `minActions=4,maxActions=5,startAction=2013,endAction=2498`: `77/77` windows covered, `0` accepted handoffs, `16` static-complete diagnostic windows, and `39` windows with positive selected-window HP. The strongest selected-window signal is `+288 HP` at `windowOrdinal=53` (`2406..2441`), but its static-repairable best is still `0 HP`; the strongest late MT24 selected signal is `+225 HP` at `2472..2498` / `2476..2498`, again without improving accepted handoff. This closes the current short-window batch as diagnostic evidence and points the next step toward different window boundaries/lengths or full preserve/interleave interval scoring inside enumeration.
- Longer MT23/MT24 tail windows (`startAction=2350,endAction=2498`) were also checked at lengths 6, 7, and 8. They strengthen the selected-window signal but still do not produce an improving accepted handoff: len6 max selected HP is `+307` at `2406..2449`, len7 max selected HP is `+317` at `2406..2451`, and len8 max selected HP remains `+317` around `2387..2451` / `2406..2453`; all three scans have `0` accepted handoffs and `0` static-repairable HP gain. This suggests the next useful evaluator increment is not blindly lengthening the local window, but scoring the full preserve/interleave interval or cutting windows at route/control boundaries that include the stat-gain timing being disturbed.
- Scanner reports now expose `bestSelected`, `bestSelectedStaticGap`, and per-row `selectedStaticHpGap`. These fields make the false-positive pattern machine-readable: for the len6 MT24 tail scan, `bestSelected` and `bestSelectedStaticGap` both point to `2406..2449`, where selected-window HP is `+307` but static-repairable HP is `0`. Use this gap to prioritize full-interval scorer work and to avoid promoting selected-window-only improvements.
- The same scan rows now include selected-best battle timing diagnostics. For len6 `2406..2449`, `selectedBestBattleDamageDelta=-307`, so the selected-window gain is real inside the abstract battle model, not just a reporting arithmetic artifact. However `selectedBestTimingRiskCount=2` and static-repairable HP remains `0`, so the candidate still needs full preserve/interleave scoring and route/control-boundary feasibility before it can be considered for materialization.
- Selected-best route-repair diagnostics are now also exposed in scan rows. For len6 `2406..2449`, `selectedBestRoutePlanComplete=false`, `selectedBestRoutePlanBlockerCount=8`, and `selectedBestTransitionKinds={battle=6,attributedItem=5}`. This classifies the current blocker as route-plan infeasibility for the selected best order; static-repairable orders exist only as zero-HP baseline-compatible fallbacks.
- The scanner now records `selectedBestRoutePlanFirstBlockerAction` and a short `selectedBestRoutePlanBlockerExamples` list. For len6 `2406..2449`, the first blocker is action `2423`, followed by blocker examples around `2423`, `2441`, and `2449` where static BFS cannot reach either a passable adjacent approach or the attributed item target. This gives the next boundary-selection step concrete anchors for route/control-aware window cuts.
- Batch summaries now aggregate `topSelectedRoutePlanFirstBlockers`. In the len6 MT24 tail scan, the most frequent first blocker is `2453` (`count=5`) but it has no positive selected/static gap; the high-value blocker is `2423` (`count=4`, `maxSelectedStaticHpGap=307`, representative window `2406..2449`). Route/control-aware boundary work should prioritize windows that explain `2423` and its associated `2441/2449` reachability failures.
- `scan-window-boundaries --decoded-route` now adds a decoded interval audit to each window row. For len6 `2406..2449`, the optimizer window contains only `6` selected battle actions but spans `44` decoded route actions: `38` unselected actions, `35` direction actions, `4` direct moves, and `5` turns (`controlCount=9`). This confirms the selected-window false positive is crossing a large preserve/interleave interval; the next search layer should cut by route/control boundaries or score the whole decoded interval.
- Decoded interval prefilters are now available: `--max-decoded-actions`, `--max-decoded-unselected`, `--max-decoded-control`, and `--max-decoded-direct-move`. On the MT23/MT24 len6 tail scan, filtering to `control=0,directMove=0` leaves only `5/17` eligible windows; the best selected signal becomes `+57 HP` at `2367..2423`, but it still spans `57` decoded actions and `51` unselected direction actions. Adding `--max-decoded-unselected 20` leaves `0` eligible windows. This is evidence that the tail region lacks a short route-local window under the current selected-action model.
- A smaller route-local scan over the same tail (`minActions=2,maxActions=5,maxDecodedControl=0,maxDecodedDirectMove=0,maxDecodedUnselected=20`) leaves `17/78` eligible windows. It still finds `0` accepted handoffs; the best selected signal is `+35 HP` at `2406..2423` with `18` decoded actions and `15` unselected direction actions, but route repair remains incomplete and the first blocker is still action `2423`. This narrows the next engineering target from generic window length to the reachability/map-state model around `2423`.
- Route repair plans now emit `dependencyHints` with model `selected-cleared-cell-unlock-v0`, and scanner rows expose a bounded `selectedBestRoutePlanDependencyHints` projection. The hint enumerates lower actionIndex selected interactions in the same window, groups their cleared cells, and tests the smallest action sets that would make an otherwise blocked route leg reachable under the same `static-bfs-v0` assumptions. Focused `MT24 2406..2423` validation shows the current false-positive chain directly: abstract best order `2423,2412,2406` gives selected-window `+35 HP`, but action `2423` needs `2406+2412` cleared first for both the battle approach and the attributed item target, while `2412` needs `2406` first. The only static-repairable order is therefore `2406,2412,2423`, with `0` HP/score gain. Treat these hints as dependency/pruning signals for local exact search or beam ordering; they are not route acceptance and still require deterministic materialization plus official runtime trace.
- Static-repairable enumeration now consumes that same reachability signal as `static-bfs-prefix-v0` pruning. During full-order search, each tentative action is converted to its action-local segment transitions and appended to a maintained static route prefix; if any battle/door approach or selected/attributed item target is unreachable from the prefix state, the branch is pruned before full-order scoring. The report records this as `search.staticRepairableBest.prefixPruning`, and scanner rows project it as `staticBestPrefixCheckedCount`, `staticBestPrefixPrunedCount`, `staticBestPrefixAcceptedCount`, and `staticBestPrefixTopPrunedActions`. Focused `MT24 2406..2423` now checks `6` prefixes, prunes `3`, and fully scores only the one static-repairable full order `2406,2412,2423`; the selected-window `+35 HP` remains visible for diagnostics, but the static handoff is the zero-gain reachable order. This is the first step toward using route dependencies inside exact search rather than only after the fact.
- Scan reports now aggregate route-prefix pruning directly as `summary.staticPrefixPruning`, and rows expose the frozen start as `prefixStartPosition` plus `prefixStartsOnSelectedFloor`. `--same-floor-only` filters candidate windows whose selected actions span multiple floors, while `prefixStartFloorMismatchWindows` catches the remaining case where the selected actions are same-floor but the frozen prefix has not landed on that floor yet. MT23/MT24 tail len6 with `control=0,directMove=0,sameFloorOnly=true` leaves `4/17` windows after floor/decoded filtering, still with `0` accepted handoffs and `3` static-complete zero-gain diagnostics. Prefix pruning checks `186` prefixes, prunes `78`, and accepts `108`; top pruned actions are `2423`, `2430`, `2387`, and `2412`. The strongest selected signal is `2367..2423` at `+57 HP`, but static-repairable HP is `0`; one same-floor window (`2354..2406`) still starts from MT23, so floor-context/landing boundaries remain a route-cut issue rather than a battle-order issue.
- `--require-prefix-on-selected-floor` is now the stricter route-local selector. It uses replay debug action-boundary positions before each candidate window to require that the frozen prefix has already landed on the single selected action floor, and it records filtered windows as `prefixFloorFilteredWindows`. On the same MT23/MT24 tail len6 slice with `sameFloorOnly=true`, `requirePrefixOnSelectedFloor=true`, `control=0`, and `directMove=0`, the candidate set reduces to `3/17` windows: `9` floor-filtered, `1` prefix-floor-filtered, and `4` decoded-filtered. The scan still finds `0` accepted handoffs; all `3` static-complete diagnostics are zero-gain, and prefix pruning checks `180` prefixes while pruning `72`. The best selected-only signal remains `2367..2423` at `+57 HP`, but the static route-local handoff is still `0`. This makes the next implementation target explicit: either move the full preserve/interleave interval scorer into route-local enumeration, or build dependency-closure windows that include enough prerequisite clearing without front-loading battles before their stat/item timing.
- Scanner reports now condense route dependency hints into `selectedBestDependencyClosureSuggestions` per row and `summary.topDependencyClosureSuggestions` across a scan. These fields turn lower-action clearing requirements into compact work items such as `2423 <- 2367,2406,2412` or `2423 <- 2406,2412`, with the representative window and selected/static HP gap attached. This is the first machine-readable input for dependency-closure window cuts and restricted DD seeds; it remains diagnostic until the resulting window is scored with full preserve/interleave timing and deterministic/runtime validation.
- `derive-closure-windows` materializes those scan-level work items into `dependency-closure-window-v0` specs. For the MT23/MT24 tail len6 report, it emits `6` complete MT24 closure windows under `target/window-search/anonstory-mt23-mt24-tail-len6.closure-windows.json`. Direct closure checks confirm the same false-positive boundary in a more actionable form: `2367..2423` has selected HP `+57`, but static-repairable order `2367,2379,2387,2406,2412,2423` has `0` gain; `2406..2423` has selected HP `+35`, but static-repairable order `2406,2412,2423` has `0` gain. This closes the immediate dependency-closure audit for the current tail slice and points the next implementation toward full preserve/interleave interval scoring or a restricted DD objective that charges prerequisite timing.
- `evaluate-closure-windows` is the batch evaluation layer for those specs. It runs each recommended closure range through `search-window` and summarizes selected, static-repairable, and accepted handoffs. Current MT23/MT24 tail batch attempts all `6` closure windows, fails `0`, finds `6` static-complete windows, and finds `0` accepted handoffs. This turns the manual closure checks into a reproducible prefilter: dependency-closure windows are useful restricted-DD seeds, but this tail slice still needs a full preserve/interleave interval objective before any route materialization.
- `--action-set` now lets `evaluate-window` / `search-window` select exact window-ir actions instead of every action in a continuous range. `evaluate-closure-windows` uses this by default, making dependency closures a restricted action-set search rather than a range search with incidental selected actions. The current MT24 action-set batch still has `6/6` static-complete and `0` accepted. The strongest restricted signal is `2367,2406,2412,2423`: selected HP `+53`, static-repairable order `2367,2406,2412,2423`, static gain `0`, and full-interval gate `rejected` with `battleDamageDelta=16`. This confirms the next restricted-DD layer must price timing cost even when the action set is exact.
- Action-set closure evaluation now exposes `restrictedSearchCost` as the first concrete objective input for restricted DD / beam: `routeFeasibilityHpLoss` and `routeFeasibilityScoreLoss` compare abstract selected gain to static-repairable gain, while `fullIntervalTimingPenalty` records positive battle-damage penalty from a rejected pre-materialization full-interval gate. Current MT24 priority remains `closure-2-2423`, with `routeFeasibilityHpLoss=53`, `routeFeasibilityScoreLoss=53`, `fullIntervalTimingPenalty=16`, and blocker class `route-feasibility-and-timing`. This should be treated as the cost vector to minimize before widening beyond the tail slice.
- `rank-closure-queue` turns closure-eval rows into a `restricted-closure-queue-v0` work queue for the next restricted DD / beam layer. It drops zero-cost no-ops and ranks remaining rows by selected signal, route-feasibility loss, full-interval timing penalty, and a penalty for lacking an accepted handoff. Current MT24 tail queue has `4` items and `2` skipped no-ops; the top item is `closure-2-2423` with `priorityScore=147` (`53 + 53 + 16 + 25`). This queue is still diagnostic and should feed the next search layer, not route materialization.
- `expand-restricted-queue` is the first small expansion step over that queue. It adds bounded in-range optimizable actions to a queue action set and reruns `search-window` for each superset. For top item `closure-2-2423`, the only optional in-range actions are `2379` and `2387`; the top-1 expansion checks `4` variants and finds `0` accepted handoffs. Adding `2379` removes the timing penalty and raises selected HP to `+57`, but static-repairable gain remains `0`; adding `2387` alone makes the action set non-static-repairable. This confirms the next restricted-DD objective must search order/timing beyond simple local superset expansion.
- Full queued expansion over all `4` MT24 tail items checks `10` variants and still finds `0` accepted handoffs. Source summaries show best static-repairable HP gain remains `0` for every queue item. The best cost reduction is only `8` priority points from adding `2379` to `closure-2-2423` or `closure-6-2412`, which removes timing penalty but does not create route-feasible gain. This closes the simple bounded-superset branch for the current tail slice.
- `expand-restricted-queue --context-actions` widens the diagnostic expansion pool to same-floor optimizable actions around the queue range. For `closure-2-2423`, `contextActions=2` extends the extra candidates from in-range `2379,2387` to `2354,2361,2379,2387,2430,2441` and records context range `2354..2441` in each row. The bounded top-item smoke with `maxAddedActions=1` checks `7` variants and still finds `0` accepted handoffs; the `maxAddedActions=2` smoke checks `22` variants, also `0` accepted and `0` failed. The best selected-only signal grows to `+310 HP` for `+2387-2441`, but this worsens priority because it is not route-feasible. The best cost reduction remains `+2379` at only `8` points, with static-repairable HP still `0`. This is negative evidence for further simple context widening and positive evidence that the next search layer needs a route-feasible order/timing objective, not larger supersets.
- `restricted-beam-queue` is now the first implementation of that route-feasible queue driver. It starts from `restricted-closure-queue-v0`, expands one same-floor context action per depth, and keeps a bounded frontier sorted by route-feasibility HP loss, full-interval timing penalty, accepted-handoff penalty, and static-repairable HP gain. The report also records score deltas/losses and `beamCostComponents`; score loss is audit evidence for later multi-resource weighting, not a separate charge in the current HP/timing cost. The audited MT24 top-item smoke (`contextActions=2`, `beamWidth=2`, `maxDepth=2`) writes `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-beam-top1-context2-depth2-audited.json`: `16` states, `0` accepted, `0` failed. The best beam-cost state is `closure-2-2423:d1:2379`, with selected HP/score `+57`, static-repairable HP/score `0`, route-feasibility HP/score loss `57`, gate `accepted`, timing penalty `0`, and beam cost `82 = 57 + 0 + 25 + 0 - 0`. The base state is worse at `94 = 53 + 16 + 25 + 0 - 0`, with gate `rejected` and `battleDamageDelta=16`. This is a working restricted beam control layer, but the current tail slice still has no positive route-feasible handoff; next work should improve full preserve/interleave scoring or move to another queue slice, not promote a route.
- The full MT24 tail queue has now been checked with the same audited bounded beam settings. `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-beam-top4-context2-depth2-audited.json` covers all `4` queue items with `49` evaluated states, `0` accepted, and `0` failed. Source summaries still report `bestStaticBestHpDelta=0` for every item. Best per-source states are `closure-2-2423:d1:2379` (selected `+57`, cost `82`), `closure-4-2423:d0:base` (selected `+35`, cost `60`), `closure-6-2412:d1:2379` (selected `+19`, cost `44`), and `closure-3-2412:d0:base` (selected `+5`, cost `30`). This closes the current MT24 tail queue under the first audited beam objective: the driver can remove timing penalty from some seeds, but static-repairable gain remains zero. The next search move should be a stronger preserve/interleave interval scorer or a new MT16..MT25 slice, not larger context around this same tail queue.
- Closure floor metadata is now action-set aware. `derive-closure-windows` records closure floors from the closure action set, while the continuous `recommendedSearchWindow` keeps its own range floors; `evaluate-closure-windows` uses closure floors in action-set mode and range floors only with `--use-range`. This prevents an MT16 action-set closure from inheriting `MT17..MT20` floors merely because its decoded route interval crosses those floors, and keeps restricted queue/beam context expansion local to the selected action floor.
- A first non-tail MT16 comparison slice has been run. Strict route-local decoded filters over `1583..2124` and then MT16 alone leave `0` eligible windows, so the slice is not naturally route-local under the current selected-action model. The diagnostic scan `target/window-search/anonstory-mt16-len3-6.scan.json` removes those decoded filters and checks `42` MT16 windows: `35` have static-complete diagnostic orders, `0` have accepted handoffs. The largest selected/static gap is `+703 HP` at `1583..1632`, but static gain is `0` and the first route blocker is `1630`; the best selected row `1719..1903` spans `185` decoded actions with `182` unselected actions, `81` control actions, and `51` direct moves.
- MT16 dependency closure and queue evidence is also negative. `target/window-search/anonstory-mt16-len3-6.closure-windows.json` emits `12` specs; `target/window-search/anonstory-mt16-len3-6.closure-eval-actionset.json` has `accepted=0`, `failed=2`, and `staticComplete=7`. The queue has `7` items, all correctly scoped to `MT16` after the floor fix. Top item `closure-10-1719` is selected-only (`+332 HP`, route-feasibility loss `332`, static missing penalty in beam), while `closure-3-1719` has static-complete zero gain but a high full-interval timing penalty (`386`).
- The bounded MT16 beam smoke `target/window-search/anonstory-mt16-len3-6.restricted-beam-top2-context1-depth1-audited.json` evaluates `7` states with `0` accepted and `0` failed. Best beam-cost state remains `closure-10-1719:d0:base`, cost `457 = 332 route loss + 0 timing + 25 accepted penalty + 100 static-missing - 0 static-gain`; `closure-3-1719` remains cost `535`, and adding `1886` worsens its timing penalty to `1409`. This makes MT16 a stronger false-positive example than the MT24 tail, not a route candidate; do not deepen this beam before adding a stronger full preserve/interleave interval scorer or selecting a shorter route/control-bounded slice.
- `search-window` now exposes `search.staticRepairableTimingBest` as the first timing-aware static-BFS candidate selector. It is chosen from complete static-BFS orders by preferring candidates whose pre-materialization full-interval gate is not rejected, then by lower positive `battleDamageDelta`, then by the normal objective. Existing `staticRepairableBest` remains objective-best, and `staticRepairableAcceptedBest` remains the only positive handoff candidate. Closure/queue/beam cost calculation now uses `staticRepairableTimingBest` when available, so larger restricted searches can avoid selecting a high-objective order with worse interval timing if a lower-timing static order exists.
- Focused validation of the timing-aware selector did not change the current negative conclusions. `target/window-search/anonstory-mt23-mt24-tail-len6.closure-eval-actionset.timing-aware.json` and `.restricted-queue.timing-aware.json` reproduce the MT24 queue (`closure-2-2423` remains top with route loss `53`, timing `16`, priority `147`). `target/window-search/anonstory-mt16-len3-6.closure-eval-actionset.timing-aware.json` and `.restricted-queue.timing-aware.json` reproduce the MT16 queue (`closure-10-1719` remains top with priority `689`; `closure-3-1719` remains timing `386`). A focused `search-window` artifact, `target/window-search/anonstory-mt16-closure-3-1719.timing-aware.search.json`, shows both `staticRepairableBest` and `staticRepairableTimingBest` for the same order because no lower-timing complete alternative exists in that tiny action set. The next scorer step should therefore target larger restricted action sets or a cheaper interval scorer over preserved interactions, not re-run the same tiny closures.
- Timing-aware cost is now auditable from every restricted-search layer. Closure eval rows carry `timingBestOrder`, timing-best deltas/gate fields, and `restrictedSearchCost.sourceCandidate`; queue rows carry `restrictedSearchCostSource`; beam states carry `timingBestOrder`, timing-best deltas/gate fields, and `beamCostComponents.sourceCandidate`. The MT24 audit run writes `target/window-search/anonstory-mt23-mt24-tail-len6.closure-eval-actionset.timing-aware.audit.json`, `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-queue.timing-aware.audit.json`, and `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-beam-top1-context1-depth1-timing-audit.json`. The top beam state remains `closure-2-2423:d1:2379`, with `sourceCandidate=staticRepairableTimingBest`, route loss `57`, timing `0`, accepted penalty `25`, and cost `82`; the `d1:2387` state documents the static-missing case explicitly with `sourceCandidate=staticRepairableBest` and `staticMissingPenalty=100`. This does not produce a route candidate, but it removes ambiguity about which static candidate feeds the beam cost.
- Summary-level timing audit fields now make larger beam reports comparable without scanning every state. Closure and queue summaries aggregate `restrictedSearchCostSources`, while beam summaries aggregate `beamCostSourceCandidates` and `timingBestDifferentCount`. The MT24 top4 bounded run `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-beam-top4-context2-depth2-timing-summary.json` evaluates `49` states with `0` accepted and `0` failed. Its cost sources are `staticRepairableTimingBest=31` and `staticRepairableBest=18`, with `timingBestDifferentCount=0`. Per-source best costs remain `82`, `60`, `44`, and `30`, and every source still has best static HP gain `0`. The useful new signal is not a route candidate; it shows that many context expansions lose complete static/timing candidates and should be pruned or recut rather than explored more deeply.
- `restricted-beam-queue --prune-static-missing` now turns that signal into a frontier control. Child states with `staticMissingPenalty>0` are kept in the report as `status=pruned`, but are not allowed into the next beam frontier; base states remain evaluated for source-level audit. The MT24 top4 rerun `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-beam-top4-context2-depth2-prune-static-missing.json` records `49` states total, with `31` ok and `18` pruned, `0` accepted, and `0` failed. Best costs by source remain `82`, `60`, `44`, and `30`, so the pruning removes only already-known static-missing branches in this slice. This is a useful control for larger restricted beams, not evidence of a route improvement.
- `restricted-beam-queue --max-states` is now the budget guard for deeper or broader beams, and reports `stateBudgetExhausted` when the cap is reached. An uncapped MT24 top4 depth3 run did not finish within the current 5-minute command budget. The bounded top1 depth3 check `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-beam-top1-context2-depth3-prune-static-missing.json` evaluates `23` records (`16` ok, `7` pruned, `0` accepted) and still prefers `closure-2-2423:d1:2379` at cost `82`; a depth3 selected-only spike reaches `+310` HP but costs `335`. The capped top4 depth3 run `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-beam-top4-context2-depth3-max60-prune-static-missing.json` records `60` states (`39` ok, `21` pruned, `0` accepted), hits `stateBudgetExhausted=true`, and keeps the same best source costs `82/60/44/30`. This closes the current MT24 tail for deeper bounded beam under this objective; further progress should change the action-set cut or scorer, not simply increase depth.
- The first changed action-set cut is now implemented with `derive-closure-windows --include-context-actions-in-set`. When enabled, `--context-actions` adds same-floor optimizable context actions directly to `closureActionIndices`, while the original dependency closure is preserved as `dependencyClosureActionIndices`. The MT24 context-2 artifact `target/window-search/anonstory-mt23-mt24-tail-len6.closure-windows.context2-actionset.json` emits `6` complete MT24 windows with action sets from `6` to `10` actions. This confirms the selector can form larger restricted action sets without widening across floors or altering fixed shop/equipment/event policy.
- The context-2 action-set evaluation is still negative. `target/window-search/anonstory-mt23-mt24-tail-len6.closure-eval-context2-actionset.timing-aware.json` attempts all `6` windows, fails `2` under `--max-actions 8`, has `2` static-complete windows, and has `0` accepted handoffs. The top selected signal is `closure-4-2423` with selected HP `+288`, but static/timing gain is still `0`; the best static-complete row remains zero-gain. The ranked queue has `4` items, headed by `closure-4-2423` with route-feasibility loss `288`, not a positive route candidate.
- The corresponding context-2 action-set beam also stays closed. `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-beam-context2-actionset-top4-depth2-prune-static-missing.json` evaluates `26` records (`12` ok, `9` pruned, `5` failed on 9-action branches, `0` accepted) and does not exhaust its state budget. The best state is the base `closure-3-2412` action set at cost `60`, selected HP `+35`, static HP `0`. This changed cut is useful evidence, but it does not justify further blind depth/context increases; next progress should be a cheaper preserve/interleave scorer or a different route/control-bounded slice.
- `search.staticRepairableSummary` now records the full static-BFS complete-order distribution: checked/complete order counts, full-interval gate accepted/rejected counts, positive objective counts, positive accepted counts, and timing-penalty bounds. The field is also surfaced into scan and closure-eval rows. This is the first cheap scorer diagnostic that separates "static route orders exist but are all zero-gain" from "positive static orders exist but fail full-interval timing."
- The new summary closes the current MT24 tail more sharply. `target/window-search/anonstory-mt23-mt24-tail-len6-route-local.static-summary.scan.json` searches the same `3` route-local windows and finds `0` accepted; the windows have `6`, `10`, and `15` static-complete full orders, but `staticRepairablePositiveObjectiveCount=0` and `staticRepairablePositiveAcceptedCount=0` in every row. `target/window-search/anonstory-mt23-mt24-tail-len6.closure-eval-context2-actionset.static-summary.json` gives the same result for larger action sets: `closure-3-2412` has `15` complete orders and `closure-4-2423` has `63`, yet both have `positiveObjectiveCount=0`. This means the current tail is not primarily blocked by timing rejection of positive static orders; route-feasible static ordering itself loses the selected-only HP gain.
- `scan-window-boundaries` now also aggregates that distribution at summary level as `staticRepairableDistribution`. The full MT16..MT25 same-floor/no-control/no-directMove small-window scan `target/window-search/anonstory-mt16-mt25-no-control-len2-4.static-distribution.scan.json` checks `27` eligible windows out of `441` candidates. It finds `20` windows with static-complete diagnostics and `29` complete full orders in total, but `totalPositiveObjectiveOrders=0` and `totalPositiveAcceptedOrders=0`. The largest selected/static gap is MT22 `2191..2200`, selected `+74 HP`, static `0`, first blocker `2200`. This is a useful stopping condition for continuous route-local selected-action windows: the next MT16..MT25 search layer should form non-contiguous dependency action sets or regional restricted-DD states rather than continuing to enumerate consecutive same-floor windows of this class.
- `evaluate-closure-windows` now carries the same distribution summary, so dependency action-set batches can be classified without ad hoc scripts. Deriving from the full MT16..MT25 no-control scan with `--include-context-actions-in-set` emits `target/window-search/anonstory-mt16-mt25-no-control-len2-4.dependency-actionsets.json` with `8` non-contiguous dependency action sets over MT20/MT21/MT22/MT24. The eval artifact `target/window-search/anonstory-mt16-mt25-no-control-len2-4.dependency-actionsets.distribution-eval.json` attempts all `8`, has `6` static-complete rows, `0` accepted, and `11` static-complete full orders total. Its `totalPositiveObjectiveOrders=0`, so these single-closure dependency sets are still zero-gain. The next region-level step should combine multiple dependency closures in one restricted-DD state or introduce a different action-set generator, rather than ranking these single closures deeper.
- `derive-closure-windows --combine-windows <n> --max-combined-actions <n>` is the first bounded regional action-set combiner. It unions same-floor closure work items, records `combinedFrom`, and keeps the original per-closure specs in the same report. The MT16..MT25 full-scan pairwise artifact `target/window-search/anonstory-mt16-mt25-no-control-len2-4.dependency-combos.json` starts from `8` closure work items and emits `10` windows, including `2` pairwise combos under `--combine-windows 2 --max-combined-actions 8`. Evaluating it as `target/window-search/anonstory-mt16-mt25-no-control-len2-4.dependency-combos.eval.json` attempts all `10`, fails `0`, finds `8` static-complete rows, and still finds `0` accepted handoffs. The distribution has `36` static-complete full orders, `17` gate-accepted orders, `19` gate-rejected orders, and `totalPositiveObjectiveOrders=0`. The strongest combo is MT24 `combo-1-closure-1-2412+closure-7-2379` over `2361..2423`: selected HP `+79`, static HP `0`, and route-feasibility loss `79`. This closes the simple pairwise dependency-combo branch; the next regional layer must carry preserve/interleave costs through state expansion or use a broader generator than blocker-hint unions.
- `evaluate-closure-windows` now exposes preserve/interleave repair readiness at row and summary level. Each row mirrors the `search-window` `preserveInterleaveDraft.conflictAudit.routeRepairReadiness` stage, deterministic replay readiness, preserved action counts, direct-move blockers, cardinal-position blockers, item-map blockers, and deterministic segment replay counters. Re-evaluating `target/window-search/anonstory-mt16-mt25-no-control-len2-4.dependency-combos.eval.json` shows `8` rows with readiness and `0` deterministic-replay-ready rows. The stage distribution is `blocked-cardinal-position=7` and `needs-cardinal-position-replay=1`; direct-move blockers and item-map blockers are both `0`, while cardinal direction blockers total `7`. This narrows the next materialization blocker: the pairwise combo branch is not waiting on more closure union, but on stronger preserved cardinal-position replay inside preserve/interleave repair.
- Preserved cardinal replay now records `positionDivergence` for each direction check whose static predicted end position disagrees with replay-debug boundary evidence. This is report-only evidence: the check can still be `blocked`, and deterministic replay readiness remains false. In `target/window-search/anonstory-mt16-mt25-combo-closure-3-2423.readiness.search.json`, action `2414 down` predicts MT24 `(1,10)` from candidate static position `(1,9)`, while replay boundary evidence says the official preserved route is at `(1,8)` after the same action; the blocked tile is `autotile:autotile2`, and the divergence distance is `2`. The refreshed combo eval aggregates `totalCardinalPositionDivergence=38`; `closure-3-2423` has `7` divergences across `7` checked directions, and `closure-4-2200` has `11` across `22`. The next repair layer should classify these divergences before any route materialization, rather than treating replay boundary evidence as an automatic snap-to-pass.
- Cardinal divergence is now classified. Each divergence has a `classification` with `kind`, `severity`, and `repairHint`; audit and closure summaries aggregate `classificationCounts`, `severityCounts`, blocked/passable divergence counts, and max distance. The current MT16..MT25 combo eval is cleanly classified: all `38` divergences are `same-floor-offset`, all have severity `needs-route-repair`, `7` are blocked divergences, `31` are passable divergences, and max same-floor distance is `14`. The representative `closure-3-2423` search has first divergence `2407 left`, distance `4`, and the later blocker `2414 down`, distance `2`; both are same-floor offsets. This rules out cross-floor/control-boundary semantics as the immediate blocker for this branch and points the next route-repair increment toward rerouting preserved ordinary directions from the candidate skeleton end position.
- Preserved cardinal reroute now has a report-only prefix audit. `cardinalRerouteAudit` targets the first divergence's replay boundary position and runs same-floor static BFS from the candidate skeleton end position using candidate-cleared cells plus baseline mutable cells before the divergence action. It does not update cardinal replay state or accept the candidate. For `closure-3-2423`, the reroute from MT24 `(6,8)` to the replay boundary after `2407 left`, MT24 `(3,6)`, is reachable with `9` replacement directions, compared with `1` preserved prefix action. The refreshed combo eval aggregates `totalCardinalRerouteAudits=11`, `totalCardinalRerouteReachable=11`, and `totalCardinalRerouteBlocked=0`. This means the current same-floor offsets are geometrically repairable under static BFS; the next implementation step should splice these reroute prefixes into preserve/interleave segment replay and then re-evaluate deterministic replay readiness.
- The reroute prefix is now wired into `deterministicSegmentReplayAudit` as `reroutePrefixReplay`. This sub-report aggregates reachable prefix reroutes, replacement step counts, preserved prefix counts, and net route-length delta, but intentionally leaves the main `replayable` flag unchanged because the remaining preserved directions after the first divergence target have not been replayed. The representative `closure-3-2423` report has `reroutePrefixReplay.readyForNextSegmentReplay=true`, `replacementStepCount=9`, `netStepDelta=8`, while the main segment replay blocker remains `checkedDirections=7, preservedDirections=21, blockedDirections=1`. The MT16..MT25 combo eval aggregates `totalReroutePrefixReplayAudits=11`, all reachable, with `96` replacement steps and net `+80` steps. This is the materialization input for the next repair pass, not an official trace handoff.
- Reroute suffix replay is now recorded as report-layer evidence. `cardinalRerouteAudit.suffixReplay` starts at the first divergence replay boundary target and replays the remaining preserved directions with the same static cardinal model; `reroutePrefixReplay` aggregates suffix ready/blocked counts. For `closure-3-2423`, the suffix from MT24 `(3,6)` checks all remaining `20` directions with `0` blocked directions and ends at MT24 `(6,8)`, but it still reports `9` position divergences, so the report remains diagnostic-only. The full combo eval has `11/11` suffix replays ready, `249` suffix directions checked, `0` suffix blocked directions, and `127` suffix position divergences. This clears the report-layer geometry blocker, while preserving the hard gate that only materialized deterministic replay plus official runtime trace can accept a route.
- `preserveInterleaveDraft.rerouteMaterializationDraft` is the first concrete segment-action draft derived from reroute evidence. It rewrites the report-layer segment action stream by replacing reachable preserved cardinal prefixes with reroute replacement actions, records action counts and net action delta, and keeps blockers for missing deterministic replay and official trace. In the representative `closure-3-2423` report, the draft turns the `37`-action preserve/interleave segment into a `45`-action draft by replacing one preserved direction with `9` reroute directions. The full combo eval now reports `8` materialization drafts, `10` applied reroutes, `1` skipped reroute, and net `+81` actions. Multi-prefix materialization is report-only and still must feed deterministic replay before decoded-route file emission.
- The first reroute materialization replay gate is now implemented for diagnostic decoded routes. `--materialize-reroute-draft` writes the reroute-materialized action stream under `target/`, and `--materialized-replay` compares its deterministic replay against the baseline with explicit boundary-presence checks. The representative `closure-3-2423` route has `45` materialized segment actions, `+20` route actions versus the replaced interval, deterministic score `2825732`, and full-interval gate `scoreDelta=0`. This is useful because it proves the repaired direction segment can preserve baseline resources, but it is not an improvement signal: the best static-repairable order remains baseline order with `0` gain, so official runtime trace is still deferred.
- `preserveInterleaveDraft.conflictAudit.routeRepairReadiness` now records the report-layer state explicitly. Current MT23 report: `stage=needs-route-materialization`, `deterministicReplayReady=true`, `deterministicSegmentReplay.checkedActionCount=140`, `deterministicSegmentReplay.blockerCount=0`, `directMove.checkedCount=31`, `controlTimingPolicy.appliedCount=4`, `cardinalPositionReplay.checkedDirectionCount=24`, `itemMapReplay.autoAttributedPickupCount=9`, and `itemMapReplay.blockedCount=0`. This is the handoff for the next route-repair implementation step, not a route acceptance gate.

The preflight intentionally reports `routeGenerationReady=false` and `officialRuntimeTraceReady=false`. The blockers are missing route-segment generation, path/direction repair, blocked-move repair, direct-move repair, and fly/no handling. This prevents a clean abstract segment from being mistaken for an official replay candidate.
- MT24 `segmentReplay.checkedOrder` for the min-HP order remains feasible with final `hp=24823`, retained `2` yellow keys, and minimum HP `23247`.

This still does not prove route reachability. It is a structured audit artifact so the next implementation can replace `attributedItem` transitions with deterministic item/door/map-mutation replay and then hand the surviving candidate to official runtime validation.

Interpretation:

- The MT23 result crosses the user's reported `~21 HP` gap in the model, but not yet in an official route.
- The MT24 score result is larger and keeps `2` yellow keys, and its observed residuals are now exactly item-attributed in the selected window, but it still needs real reachability and event validation.
- The formula model currently has a baseline HP gap against replay snapshots, so the next gate is a deterministic segment replay that can apply the proposed order with explicit item/door/map mutations before official `runtime-trace`.

Explicit order checks:

`search-window --order <idx,idx,...>` now evaluates a specified candidate order under the same selected window and model, emitting a `checkedOrder` block. This is useful for carrying a selected candidate forward even when the search objective changes.

MT24 checked candidates:

- Score candidate `2453,2441,2449,2451,2498,2485,2476,2478`: feasible; final HP `24860`; improvement `+269 HP`; minimum in-window HP delta `-537`; retained yellow keys `2`.
- Min-HP candidate `2453,2441,2449,2476,2451,2498,2485,2478`: feasible; final HP `24823`; improvement `+232 HP`; minimum in-window HP delta `+868`; retained yellow keys `2`.

Next implementation gate:

The explicit-order interface should remain stable while the evaluator beneath it improves. The next replacement is to evaluate checked orders by applying battle, item, door, and auto-clean/map mutations from mutable map state rather than accepting statically attributed item transitions. In parallel, the route generator can start consuming the MT23 `staticRepairableBest` handoff; MT24 should first be revisited with spatial constraints or a different window boundary before route generation is attempted.
