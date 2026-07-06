# AnonStory Route Fixtures

## `AnonStory_20260528204550`

Source: local user-provided route file `<local-route>\AnonStory_20260528204550.h5route`.

Local raw copy:

- `AnonStory_20260528204550.h5route`

The raw `.h5route` file is git-ignored. The decoded JSON is retained as a route-lab fixture:

- `AnonStory_20260528204550.decoded.json`
- `AnonStory_20260528204550.score.json`

Decode command:

```powershell
node tools\h5mota-adapter\dist\cli.js decode-route `
  --route examples\h5mota\AnonStory\routes\AnonStory_20260528204550.h5route `
  --project examples\h5mota\AnonStory\raw `
  --out examples\h5mota\AnonStory\routes\AnonStory_20260528204550.decoded.json
```

Decoded metadata:

- Tower: `AnonStory`.
- Difficulty: `Expert`.
- Seed: `685780084`.
- Decoded route actions: 2566.

Action counts:

- Directions: `up=383`, `right=510`, `left=372`, `down=376`.
- Direct movement: `move=632`.
- Floor fly: `fly=147`.
- Choices/input: `choices=5`, `input=19`, `input2=21`, `no=7`.
- Equipment/shop/items: `shop=2`, `equip=3`, `unEquip=1`, `item=2`.
- Turns: `turn=86`.

Equipment and shop order observed from the route:

1. `item:freezeBadge` / 万用设置.
2. `item:I351` / 跳过剧情.
3. `equip:S2` / 普通吉他.
4. `shop:umiri1`.
5. `unEquip:0`.
6. `shop:umiri1`.
7. `equip:S4` / 奇奏吉他.
8. `equip:E1` / 普通耳饰.

Use this observed order as the first solver constraint for equipment/shop decisions.

## Local Runtime Server

AnonStory official-runtime validation is served from the ignored project-local runtime copy:

```powershell
powershell -ExecutionPolicy Bypass -File tools\start-anonstory-server.ps1
```

Default URLs:

- `http://127.0.0.1:1055/`
- `http://127.0.0.1:1055/editor.html`

Known health checks:

- `/` returns `200`.
- `/editor.html` returns `200`.
- `/__all_floors__.js?id=MT0` returns `200`.

Do not commit the runtime copy, raw project export, zip files, or `.h5route` files. They remain git-ignored under `examples/h5mota/AnonStory/`.

## Scoring Target

The first-partition score is defined in `MT25` after the boss/ending event:

```text
score = hero.hp + hero.money * 1000 + item:yellowKey * 1000000
```

The user-provided target note for this route:

- Objective is highest score after clearing `MT25` and entering the `MT26` transition event.
- Boss-before condition: clear all monsters before fighting the boss.
- Current route is 21 HP short of the target state with 2 yellow keys retained.

This should be treated as the first benchmark target for the `MT0..MT25` deterministic simulator.

## Static Trace Findings

Trace command:

```powershell
node tools\h5mota-adapter\dist\cli.js trace-route `
  --project examples\h5mota\AnonStory\raw `
  --decoded-route examples\h5mota\AnonStory\routes\AnonStory_20260528204550.decoded.json `
  --out examples\h5mota\AnonStory\routes\AnonStory_20260528204550.trace.json
```

Latest static trace summary:

- Trace events: `2290`.
- Recognized fights from route movement: `348`.
- Recognized item pickups from route movement: `185`.
- Direct movement actions: `632`.
- Floor fly actions: `147`.
- Coalesced direct movement actions: `17`.
- Blocked direction inputs under conservative static passability: `448`.
- Final action-boundary position: `MT24 (6,11)`, facing `down`. This is the pre-settle boundary after stepping onto the final stair; the delayed `changeFloor` to `MT25` is not represented as a new route action boundary.
- The decoded route reaches the `MT24 -> MT25` entry stair but does not contain the `MT25 -> MT26` boss/score event chain.

Terminal event evidence:

- `MT25` event `6,7` gates the boss approach with `status:exp < 656`; in the low-exp branch it calls `core.checkMonster(["MT0", "MT2", ..., "MT24"])` and reports remaining monsters.
- `MT25` event `0,2` contains the score prompt and the `changeFloor` to `MT26`.
- The score formula is `hero.hp + hero.money * 1000 + item:yellowKey * 1000000`.

The current monster coverage field in the trace is a static approximation from placed enemy tiles and route-recognized fights. It is useful for diagnostics, but not yet authoritative for AnonStory because skills, events, floor mutations, and the custom runtime can remove or alter monsters outside this partial interpreter.

## Baseline Replay V0

Replay command:

```powershell
node tools\h5mota-adapter\dist\cli.js replay-route `
  --project examples\h5mota\AnonStory\raw `
  --decoded-route examples\h5mota\AnonStory\routes\AnonStory_20260528204550.decoded.json `
  --out examples\h5mota\AnonStory\routes\AnonStory_20260528204550.replay.json
```

Current replay scope:

- Consumes the decoded route through the static trace event stream.
- Applies modeled item effects for standard/custom gems and potions that use simple `core.values.* * ratio` formulas.
- Applies modeled ordinary key/tool/equipment pickups.
- Applies a subset of AnonStory battle logic for specials observed in `MT0..MT25`: `1, 4, 7, 8, 9, 12, 13, 28, 64, 65`.
- Applies cumulative `levelUp` stat rewards without consuming `status:exp`, matching the `MT25` `status:exp < 656` gate.
- Applies simple event data effects: `if`, `switch`, `setValue`, `hide`, `openDoor`, and route-observed choice/shop inputs needed by this route.
- Models H5Mota equipment semantics for fixed-value and percentage buff effects.
- Freezes route-observed equipment/shop order.

Current replay result is validated for the supplied route baseline:

- Final settled position is `MT25 (6,11)`.
- `exact=false`.
- `exact=false` now means unsupported dialog/UI side effects remain recorded; the official final route state fields listed below match.
- Benchmark score estimate is `2825732`.

The terminal `MT25 -> MT26` score event is now exposed as `terminalScore` in replay output and as a standalone score report.

Score report command:

```powershell
node tools\h5mota-adapter\dist\cli.js score-replay `
  --replay examples\h5mota\AnonStory\routes\AnonStory_20260528204550.replay.debug-0-2565.json `
  --out examples\h5mota\AnonStory\routes\AnonStory_20260528204550.score.json
```

The report verifies the event structure in `MT25` event `0,2`:

- Score formula: `hero.hp + hero.money * 1000 + item:yellowKey * 1000000`.
- Recording the score applies `status:hp += (status:money*1000)` and `status:hp += (item:yellowKey*1000000)`.
- The event then changes floor to `MT26 (6,11)`, facing `up`.
- The supplied route does not reach `0,2`; this report applies the verified event formula to the validated `MT25 (6,11)` replay state.

## Replay Debug Checkpoint

`replay-route` supports focused snapshots for selected action indices:

```powershell
node tools\h5mota-adapter\dist\cli.js replay-route `
  --project examples\h5mota\AnonStory\raw `
  --decoded-route examples\h5mota\AnonStory\routes\AnonStory_20260528204550.decoded.json `
  --out examples\h5mota\AnonStory\routes\AnonStory_20260528204550.replay.debug-90-105.json `
  --debug-actions 90-105
```

Historical audited details around the original trace contradiction:

- `MT0 (6,8)` is hidden by `firstArrive` and the partial replay correctly skips the static-trace enemy event there.
- Before action `101`, the modeled state is `hp=48, atk=3, def=1, mdef=3, exp=8, lv=1`.
- Action `101` is `MT2 (2,6) redSlime`; modeled damage is `51`, producing `hp=-3`.
- The official runtime's `core.decodeRoute` was checked against the adapter for the early prefix and matches the adapter-decoded route. The current blocker is therefore not the route-string decoder.

That contradiction has been closed by the later runtime-trace alignment work and is kept here as historical debugging context.

## Official Runtime Probe Checkpoint

`runtime-probe` now records official browser-runtime state at route action boundaries while the local tower is served at `http://127.0.0.1:1055/`.

Observed official checkpoints:

- `runtime-0-100.json`: after actions `0..100`, official state is `MT2 (1,2)`, facing `down`, with `hp=48, atk=3, def=1, mdef=3, money=8, exp=8, lv=1`.
- `runtime-0-101.json`: after actions `0..101`, official state is `MT2 (2,2)`, facing `right`, with the same combat stats and HP.

This disproves the earlier static-trace interpretation that action `101` fights `MT2 (2,6) redSlime`. The first contradiction is therefore a trace position-stream error, not a battle-damage error.

Important official semantics found in `libs/control.js`, `libs/events.js`, `libs/maps.js`, and AnonStory `project/functions.js`:

- Direction actions call `core.moveHero(action, core.replay)`. If the next tile is not passable, the engine still records the direction and may trigger the front tile if `core.canMoveHero()` allows it.
- `move:x:y` is not a raw coordinate assignment. Replay calls `core.canMoveDirectly(x, y)` and then `core.moveDirectly(x, y, ignoreSteps)`; failure makes the replay action invalid.
- `moveDirectly` uses BFS over the current mutable map, disabled blocks, map damage, ambush/repulse data, and `changeFloor`/event triggers. The route-lab static trace must not treat it as unconditional teleport.
- Moving one step runs `moveOneStep`: it checks auto events, item pickup, map damage, block events, and then invokes `core.trigger(nowx, nowy, callback)`.
- AnonStory's auto-clean plugin can remove simple zero-damage monsters/items after battle/open-door/change-floor events when `autoGem` or `autoEnemy` flags are active. This is another reason static placed-tile coverage is only diagnostic.

Next trace/evaluator milestone:

1. Use official runtime probes as the source of truth for action-boundary position and coarse state.
2. Rework static trace so movement, blocked movement, `move:x:y`, `no`, and event-trigger handling follow the official engine contracts above.
3. Only after trace positions align with official checkpoints should the partial evaluator's battle and resource calculations be used for search.

## Runtime Trace Fixture

`runtime-trace` exports official action-boundary states for a route prefix. Current fixtures:

- `AnonStory_20260528204550.runtime-trace-0-105.json`
- `AnonStory_20260528204550.runtime-trace-0-200.json`
- `AnonStory_20260528204550.runtime-trace-0-500.json`
- Command: `node tools\h5mota-adapter\dist\cli.js runtime-trace --url http://127.0.0.1:1055/ --decoded-route examples\h5mota\AnonStory\routes\AnonStory_20260528204550.decoded.json --end-action 105 --out examples\h5mota\AnonStory\routes\AnonStory_20260528204550.runtime-trace-0-105.json`
- Result: `106` official boundaries, no replay error, final prefix state `MT2 (4,2)`, facing `right`, `hp=48`.

The static trace now also emits `boundaries` for each decoded action. Its replay-boundary movement model includes:

- No-pass enemy/door triggers from the adjacent cell.
- Cells hidden by `firstArrive` `hide` actions.
- Delayed `changeFloor` when stepping onto stairs.
- Delayed `fly:` landing, because `flyTo` calls `core.changeFloor`.
- H5Mota replay coalescing of consecutive `move:x:y` actions.

Validation against `runtime-trace-0-500` now reports no position or direction divergence for all official boundaries with a non-null `floorId`: `496` matched boundaries and `5` skipped opening-menu boundaries. This makes the static trace suitable for the next replay-gate task: comparing hero stats, inventory, and event-side map mutations against the official runtime over longer prefixes.

## Validated Replay Checkpoint

2026-05-30 update: the supplied route now replays to the official pre-`MT25` state.

Validation source:

- Official runtime prefix: `AnonStory_20260528204550.runtime-trace-0-1500.json`.
- Official runtime resumed suffix: `target/runtime-probe/trace-1501-2565.json`, resumed from `target/runtime-probe/locate-1500.checkpoint.json`.
- Static replay fixture: `AnonStory_20260528204550.replay.debug-0-2565.json`.

Strict comparison result for action boundaries `1239..2565`:

- Checked `1082` official boundaries.
- Skipped official boundaries with active event dialogs, replay animation, and non-final coalesced `move:x:y` groups.
- Matched floor, `x/y`, base `hp/atk/def/mdef/money/exp/lv/mana`, core inventory, and equipped items.
- Remaining known mismatch class: `251` direction-only differences, mostly from `moveDirectly`; current route resources still match, but a route generator should preserve or recompute direction carefully.

Official final state and static replay final state now agree:

- Position: `MT25 (6,11)`, facing `down`.
- Base stats: `hp=39732`, `atk=273`, `def=270`, `mdef=681`, `money=786`, `exp=656`, `lv=6`.
- Inventory/equipment: `yellowKey=2`, constants `I351/freezeBadge/book/fly`, equipment `S4,E1`.
- Score estimate: `39732 + 786*1000 + 2*1000000 = 2825732`.

`exact=false` remains because the adapter still records unsupported UI/dialog side effects. For the current benchmark route, those unsupported records no longer contradict the official replay state fields listed above.

## Window IR Fixture

`extract-window-ir` derives the first route-search action surface from the validated debug replay:

```powershell
node tools\h5mota-adapter\dist\cli.js extract-window-ir `
  --replay examples\h5mota\AnonStory\routes\AnonStory_20260528204550.replay.debug-0-2565.json `
  --out examples\h5mota\AnonStory\routes\AnonStory_20260528204550.window-ir.json
```

Current artifact:

- `AnonStory_20260528204550.window-ir.json`

Current statistics:

- Total candidate actions: `586`.
- Optimizable candidate actions: `535`.
- Region `MT0..MT7`: `261` actions, `256` optimizable.
- Region `MT8..MT15`: `160` actions, `130` optimizable.
- Region `MT16..MT25`: `165` actions, `149` optimizable.
- Effect counts: `battle=372`, `itemEffect=152`, `door=9`, `itemPickup=2`.
- Fixed-policy counts: `event-input=25`, `fixed-shop-policy=21`, `fixed-equipment-order=4`, `fixed-route-choice=1`.

The first search evaluator is intentionally a baseline window reporter, not a route generator:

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

- Selected actions: `36`.
- Floors: `MT23=16`, `MT24=20`.
- Effects: `battle=35`, `door=1`.
- Frozen resource prefix: before action `2028`, `hp=14257`, `money=298`, `yellowKey=0`, equipment `S4`. Route-repair starts from the previous action boundary hero position `MT23 (6,9)`, facing `right`; the event/tile snapshot for action `2028` is the target cell `MT23 (6,10)`.
- Baseline window delta: `hp=+11096`, `money=+522`, `exp=+289`, `atk=+26`, `def=+32`, `mdef=+72`, `yellowKey=+1`.
- Window score contribution under the terminal score formula: `1533096`.

Important limitation: per-action resource deltas are action-boundary deltas from replay snapshots. They are useful for deciding local search windows, but can include event, pickup, auto-clean, or delayed state changes adjacent to the visible battle/door/item effect. Reordered candidates must still pass deterministic evaluator and then official runtime trace validation before they count as route improvements.

## Restricted Window Search Skeleton

`search-window` performs an exact DP over a small selected window under the first deterministic `baseline-delta-v0` model:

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

Smoke result:

- Selected actions: `7`.
- Full feasible permutations under resource/key gates: `2520`.
- Prefix: before action `2028`, `hp=14257`, `money=298`, `yellowKey=0`.
- Binding gate: `yellowDoor` action `2030` cannot be first because it would make `yellowKey=-1`.
- Baseline and best-min-HP order are currently the same under `baseline-delta-v0`.
- Final under this small window: `hp=11500`, `money=380`, `yellowKey=0`, score projection `391500`.

This is exact only within the replay-delta model. It does not recompute battle damage after stat-changing reorder, and therefore should be treated as the resource-gate/search skeleton that the AnonStory battle-formula evaluator will plug into next.

`search-window` also supports an early formula-damage mode:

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

Current `formula-damage-v0` behavior:

- Recomputes battle damage from the modeled AnonStory formula using candidate-order stats.
- Keeps non-damage replay-boundary side effects attached to the original action.
- Emits `sideEffectAudit` so each action that carries boundary-bound HP, key, or stat effects is visible before a candidate is promoted.
- Supports `--side-effects strict`, which rejects high-risk formula candidates instead of carrying those side effects through the model.
- Supports `--side-effects attributed-v0`, which accepts only residual side effects exactly explained by static item-effect attribution.
- Still does not recompute auto-clean, route movement, direction, direct movement, or map reachability.
- Uses `--objective score` by default, matching the terminal score target; `--objective min-hp` is available as a survival-margin diagnostic.

Focused smoke results:

- `MT23 2028..2103`: baseline formula HP `10006`, best formula HP `10035`, improvement `+29 HP`; best order `2061,2028,2030,2057,2086,2059,2103`.
- `MT24 2441..2498`, score objective: baseline formula HP `24591`, best formula HP `24860`, improvement `+269 HP`; yellow keys remain `2`; best order `2453,2441,2449,2451,2498,2485,2476,2478`; this reduces the minimum in-window HP by `537`.
- `MT24 2441..2498`, min-HP diagnostic: best formula HP `24823`, improvement `+232 HP`; minimum in-window HP improves by `868`; best order `2453,2441,2449,2476,2451,2498,2485,2478`.

These are candidate signals only. The formula model still has a known baseline gap against replay-boundary HP, so any route change must next be replayed by a deterministic segment evaluator and then validated with official `runtime-trace`.

Side-effect audit smoke:

- `MT23 2028..2103`: `sideEffectAudit.strictEligible=false`, with `4` high-risk actions. The risks include the yellow-key boundary on action `2028`, HP side effects on actions `2057` and `2061`, and stat changes on battle actions such as `2086`.
- `MT24 2441..2498`: `sideEffectAudit.strictEligible=false`, with `7` high-risk battle actions. The largest boundary-bound effects are action `2476` carrying `+3500` HP and `+1` yellow key, action `2485` carrying `+1000` HP, and action `2453` carrying `+500` HP.
- Running the same MT24 window with `--side-effects strict` currently finds no complete candidate, which is expected until battle-adjacent item/auto-clean/stat/map effects are modeled explicitly.

The audit now also decomposes each battle action into `visibleDelta` and `residualBoundaryDelta`. For a battle, `visibleDelta` is damage plus ordinary money/exp reward; the residual is the part that must be explained by modeled after-battle rewards, auto-gem pickup, adjacent item pickup, or floor events before a candidate can become acceptance-grade.

Current residual totals:

- `MT23 2028..2103`: `hp=+750`, `atk=+4`, `def=+6`, `mdef=+12`, `yellowKey=+1`.
- `MT24 2441..2498`: `hp=+5000`, `atk=+12`, `def=+10`, `mdef=+18`, `yellowKey=+1`.

When `--project examples\h5mota\AnonStory\raw` is supplied, risky actions also include a static `sideEffectAttribution` hint. This is not validation; it is a worklist for the next evaluator increment. The current attribution pass scans reachable nearby auto-gem items with a simplified passability model, treats already explained item positions as consumed inside the selected window, and accepts only exact item-effect sums in `attributed-v0`.

`attributed-v0` smoke:

- `MT23 2028..2103` succeeds with `side-effects=attributed-v0`; best order `2061,2028,2030,2057,2086,2059,2103`, model improvement `+29 HP`, and no duplicate attributed item positions.
- `MT24 2441..2498` succeeds with `side-effects=attributed-v0`; best score order `2453,2441,2449,2451,2498,2485,2476,2478`, model improvement `+269 HP`, retained yellow keys `2`, and no duplicate attributed item positions.
- The MT24 score order still reduces the minimum in-window HP by `537`; the min-HP candidate remains `2453,2441,2449,2476,2451,2498,2485,2478`, with `+232 HP` and minimum HP delta `+868`.

These attributed runs are stronger than boundary-mode hints, but they are still not accepted route improvements. The attribution model does not yet prove movement/path reachability, official callback timing, mutable-map state, or direction repair. The next acceptance gate is deterministic segment replay with explicit battle/item/door/map mutations, followed by official `runtime-trace`.

`search-window` now emits `segmentReplay` as the first explicit transition trace for those candidates:

- MT24 score candidate `segmentReplay.best`: `8` recomputed `battle` transitions and `10` explicit `attributedItem` transitions; final resources match `search.final` (`hp=24860`, `yellowKey=2`).
- MT23 score candidate `segmentReplay.best`: `6` recomputed `battle` transitions, `9` explicit `attributedItem` transitions, and `1` door transition; final resources match `search.final` (`hp=10035`, `yellowKey=0`).
- With `--order 2453,2441,2449,2476,2451,2498,2485,2478`, `segmentReplay.checkedOrder` records the safer MT24 min-HP candidate separately; it remains feasible with final `hp=24823`, `yellowKey=2`, and minimum in-window HP `23247`.
- Each transition now carries a `clearedCell` when it consumes a battle/item/door cell. The segment summary reports no duplicate cleared cells for the current MT23 and MT24 smokes: MT24 clears `18` cells, MT23 clears `16` cells.
- `attributedItem` transitions now validate that the static tile at the attributed coordinate is still the expected item id before applying the delta. They are reported with `source=validated-static-item-pickup`.
- The MT23 yellow-door transition now validates the static door tile and the candidate yellow-key balance, then splits the boundary effect into one `door` transition and two validated attributed pickups. Action `2030` consumes `yellowKey=-1` as `source=validated-door-open`; `I361@MT23:9,11` contributes `def=+8`; `I359@MT23:11,11` contributes `atk=+4`, `def=+4`, `mdef=+12`.
- Selected item actions now validate the static item tile before applying their observed item delta. A smoke on MT0 action `25` validates `redPotion@MT0:11,5` and reports `source=validated-selected-item-pickup`.
- `segmentReplay.summary.cleanWithinSegmentModel` is now the local cleanliness gate. It is `true` only when there are no fused residual-boundary transitions, no failed transitions, no duplicate cleared cells, and no unvalidated generic transitions. Current clean smokes: MT0 action `25`, MT23 `2028..2103`, and MT24 `2441..2498`.
- `runtimePreflight` carries clean candidates forward into the next route-generation stage. For MT24 `2441..2498`, it reports both the score order `2453,2441,2449,2451,2498,2485,2476,2478` and the min-HP order `2453,2441,2449,2476,2451,2498,2485,2478` as clean. It also records that route generation and official trace are not ready until path/direction, blocked-move, direct-move, and fly/no repair exist.
- `runtimePreflight.routeRepairInputs` now converts each clean candidate into ordered interactions for the future path repair pass. MT24 score/min-HP candidates each produce `18` interactions: `8` `blocked-front-tile` battle targets and `10` `auto-attributed-pickup` item targets. MT23 produces `16` interactions: `7` `blocked-front-tile` battle/door targets and `9` `auto-attributed-pickup` item targets. The MT0 selected-item smoke produces one `enter-cell` item target.
- Each route-repair input now records the frozen `startPosition`. `blocked-front-tile` interactions also include static `approachOptions`: adjacent cells from which the target can be faced, the required direction, a passability flag, and the reason. Latest smoke counts: MT23 has `7/7` blocked interactions with approach options and `14` passable approaches; MT24 has `8/8` and `16` passable approaches; MT0 action `25` remains a single `enter-cell` selected-item interaction.
- Example MT23 yellow-door action `2030` approach options include passable candidates from `MT23 (9,11)` facing left and `MT23 (7,11)` facing right, while `MT23 (8,12)` and `MT23 (8,10)` are blocked by `autotile2`. These hints are inputs for path repair, not proof that a full route segment is replayable.
- `routeRepairInputs[*].plan` now runs a first `static-bfs-v0` audit over each clean candidate. It walks same-floor static map paths from the frozen start position through the interaction list, using cells cleared earlier in the segment. Current path audit results:
  - MT23 `2028..2103`: `complete=false`; the best/best-min-HP order has `6` static BFS blockers, starting with action `2061` being unreachable before earlier local clearing.
  - MT24 `2441..2498`: `complete=false`; score, min-HP, and checked-order candidates each have `14` static BFS blockers, starting with action `2453` being unreachable from the frozen prefix.
  - MT0 action `25`: `complete=true`; one selected-item interaction, `0` movement steps because the frozen prefix already stands on `MT0 (11,5)`.
- `search.staticRepairableBest` now feeds the path audit back into full-order selection for small windows:
  - MT23 `2028..2103`: checked `2520` full orders, found `168` complete static-BFS orders. Best static-repairable order is `2057,2028,2030,2059,2061,2086,2103`, final `hp=10010`, model improvement `+4 HP`, and `plan.complete=true` with `65` static movement steps.
  - MT24 `2441..2498`: checked `40320` full orders and found `0` complete static-BFS orders, so this window needs either a different window boundary or a search model with explicit spatial reachability before it can provide a route-repair handoff.
- The MT23 `staticRepairableBest` preflight now includes `plan.routeActionDraft`: `static-bfs-actions-v0` emits `71` draft cardinal actions (`64` BFS movement steps plus `7` blocked-front trigger actions). The draft still has `readyForDecodedRouteSplice=false` because the preserve/interleave action stream has not been deterministically replayed or runtime-traced.
- When `search-window` is also given `--decoded-route examples\h5mota\AnonStory\routes\AnonStory_20260528204550.decoded.json`, the report now includes `decodedRouteSpliceDraft` for the MT23 handoff. Current draft replaces actions `2028..2103` inclusive: `76` original actions become `71` replacement actions, so the decoded route length would change from `2566` to `2561` (`netActionDelta=-5`). It remains `readyForRuntimeTrace=false`.
- `decodedRouteSpliceDraft` now records whether the selected window is closed over the replacement range. MT23 `2028..2103` is not closed: only `7` actions are selected and `69` original decoded actions in the same inclusive range are unselected, including `move:`, `fly:`, `turn`, and `no` actions. `--spliced-decoded-out` now refuses this by default; `--allow-open-splice` can still write a diagnostic temporary route under `target/`.
- `decodedRouteSpliceDraft.closureAnalysis` makes the non-closed reason machine-readable. Current MT23 counts are unselected `directMove=31`, `direction=24`, `fly=10`, `turn=3`, and `no=1`; the report suggests `preserve-and-interleave-repair` rather than replacing the whole interval with the static-BFS skeleton.
- `decodedRouteSpliceDraft.preserveInterleaveDraft` now materializes the first report-only repair sketch. For MT23 `2028..2103`, `candidate-order-prefix-v0` preserves the `69` unselected decoded actions, drops the `7` selected originals, inserts `71` candidate static-BFS actions at action `2028`, and produces a `140` action segment. Its class counts are `direction=95`, `directMove=31`, `fly=10`, `turn=3`, `no=1`. The current report-layer evidence marks `readyForDeterministicReplay=true`, but no decoded route file or official runtime trace has been produced from it.
- `preserveInterleaveDraft.conflictAudit` marks the sketch as `blocking`: the static skeleton starts at `MT23 (6,9)` and ends at `MT23 (7,4)`, but the first preserved baseline action is `2029 move:7:11`. Preserved action decisions are `must-preserve=14` (`fly:` / `turn` / `no`), `needs-repair=31` (`move:x:y`), and `maybe-reusable=24` cardinal actions. This is now the worklist for a real repair evaluator.
- `conflictAudit.directMoveRepairAudit` now checks preserved direct moves until the next replay-control boundary. From the candidate skeleton end `MT23 (7,4)`, `2029 move:7:11` is statically reachable in `9` steps, then `2031 move:9:11` is reachable in `2` steps; the audit stops at `2032 fly:MT21`. This reduces one local uncertainty but still does not make the segment deterministic-replay-ready.
- `conflictAudit.controlBoundaryAudit` splits the preserved interval into `15` segments separated by `14` control boundaries. Later boundary examples include `2034 turn:down`, `2035 fly:MT17`, `2040 fly:MT23`, `2045 no`, and `2047 turn`. With the current map-state replay, segment statuses are `static-auditable=1`, `landing-evidence-available=10`, and `control-timing-evidence-available=4`.
- Replay debug landing evidence is now attached when available. For `2032 fly:MT21`, the evidence comes from action `2033 move:7:9`, snapshot `changeFloor/before`, landing at `MT21 (11,11)` facing right; segment `1` is now `landing-evidence-available`.
- Segments with a start position now include `directMoveRepairAudit`. The original static-map audit exposed blockers at `2033 move:7:9` and `2036 move:1:7`; with the regenerated map-state debug replay those are now explained by baseline mutable-map cells. The current MT23 preserve/interleave report checks `31` preserved direct moves and reaches all `31`.
- Blocked direct moves now carry `failureDiagnostics`. For `2033 move:7:9`, static BFS from `MT21 (11,11)` reaches only `2` cells; the closest reachable cell is `MT21 (10,11)`, target `MT21 (7,9)` is `empty` but unreached, and target neighbors include `E455@7,10`, `autotile8@7,8`, `greenPotion@6,9`, and empty `8,9`. This is the concrete mismatch to investigate against runtime `canMoveDirectly` / mutable map state.
- Direct-move checks now also carry `baselineEvidence` from replay debug boundaries. Current MT23 evidence shows that the baseline deterministic replay did reach the declared targets for the static blockers: `2033 move:7:9` ends at `MT21 (7,9)` with `changeFloor,directMove`, and `2036 move:1:7` ends at `MT17 (1,7)` with `changeFloor,directMove,item`. The directMove snapshots around those actions can still report the pre-move landing position, so use boundary position as the replay reachability clue; it is still not official runtime acceptance.
- Direct-move checks now classify the repair outcome. Segment `1`'s former blocker `2033 move:7:9` is now `baseline-mutable-reachable`: candidate-cleared static BFS fails, but adding replay-derived baseline-cleared cells makes the preserved direct move reachable. The cells used are `redPriest@MT21:10,10` cleared at action `2009` and `E453@MT21:9,9` cleared at action `1989`.
- `failureDiagnostics.runtimeDirectMoveStatic` and `eventClearedRelaxed` now compare static runtime-like direct-move passability with a relaxed "event cells already cleared" model. For `2033 move:7:9`, runtime-static still cannot reach beyond `2` cells, while relaxed reachability reaches the target through blockers `redPriest@MT21:10,10` and `E453@MT21:9,9`. For `2036 move:1:7`, relaxed reachability also succeeds through a longer chain including `blueGateKeeper@MT17:10,9`, `E452@MT17:8,10`, `redWizard@MT17:5,10`, and `skeletonCaptain@MT17:4,8`. This points to missing baseline mutable-map cleared state as the direct repair input.
- Baseline mutable-map evidence is currently derived from debug effects and, for newly generated debug replays, `state.mapState.clearedCells` / `state.mapState.hiddenCells` before the preserved direct-move action. The map-state replay used for the current validation is `target/runtime-probe/AnonStory_20260528204550.replay.debug-mapstate-0-2565.json`.
- `2036 move:1:7` is now `baseline-mutable-reachable` under the map-state replay; the previous `redWizard@MT17:5,10` blocker came from a single relaxed path without the full mutable map-state source. The current aggregate is `31/31` preserved direct moves reachable, with `22` classified as `baseline-mutable-reachable`.
- The remaining non-ordinary direct-move class is floor-context repair. `2089 move:5:2` is one `baseline-floor-context-reachable` example: replay debug shows `directMove/before` at `MT22 (1,11)` and boundary target `MT22 (5,2)`, while the repair audit context was still `MT23`. The report applies `2` such cases with `apply-replay-debug-direct-move-context-v0`; this is still diagnostic evidence, not route acceptance.
- The report now includes `preserveInterleaveDraft.conflictAudit.routeRepairReadiness`. Current MT23 stage is `needs-route-materialization`: direct moves are no longer blocked (`31/31` reachable), floor-context evidence is applied to `2` checks, replay-debug control timing evidence is applied to `4` segments, and `preserved-cardinal-position-replay-v0` resolves all `24` preserved cardinal actions. Of those cardinal actions, `15` are replay-boundary front interactions such as `enemy` or `blockedMove`, not ordinary movement into a passable cell.
- `deterministic-item-map-replay-v0` validates the `9` auto-attributed pickups for the MT23 candidate: all `9` have reachable route-repair legs, all `9` match the expected static item tile, and there are no duplicate cleared cells. `preserve-interleave-segment-replay-v0` then aggregates the full `140` action stream and reports `replayable=true` with `0` blockers.
- `--materialize-preserve-interleave` now writes the guarded preserve/interleave decoded route to `target/window-search/anonstory-mt23-2028-2103.preserve-interleave.decoded.json`: route length `2630`, `materializedActionCount=140`, `materializedNetActionDelta=+64`. Deterministic `replay-route` reaches `MT25 (6,11)` but estimates score `2824380`, below the baseline `2825732`; this materialized candidate is therefore not accepted and must not be promoted to official runtime trace.
- `--materialized-replay target\window-search\anonstory-mt23-2028-2103.preserve-interleave.replay.debug-2020-2185.json` now adds a formal `materializedReplayGate` to `search-window` reports. Current MT23 gate status is `rejected`: before-segment resource delta is `0`, segment-end/final HP delta is `-1352`, non-HP resources are unchanged, battle/item counts are unchanged, and score delta is `-1352`. This records the regression as a search/evaluator gate, not just an ad hoc target diagnostic.
- The same decision is now attached directly to `search.staticRepairableBest.fullIntervalGate`. Without `--materialized-replay`, the pre-materialization timing gate already rejects the current MT23 order: selected-window net HP is `+4`, but selected battle damage is `+1490` because selected fights are front-loaded before preserved stat gains. With materialized replay evidence, the gate reports `scoreDelta=-1352`, `hpDelta=-1352`, and `battleDamageDelta=1352`. This means the static-repairable `+4 HP` handoff is useful as a diagnostic order, but must not be promoted to official runtime trace or regional search acceptance.
- `search.staticRepairableAcceptedBest` now reports the stricter downstream handoff: full-interval gate not rejected and positive objective improvement. For MT23 `2028..2103`, it is currently absent: although `168` full orders are complete under `static-bfs-v0`, none produce a positive accepted handoff after the full-interval pre-gate.
- Focused short-window scans under `target/window-search/scan-*.json` found no improving accepted handoff in the tested MT22/MT23/MT24 slices. MT23 `2028..2061` and `2057..2103` have positive diagnostic HP but are rejected by pre-gate damage (`+813` and `+537` selected battle damage). MT24 positive selected-window slices such as `2451..2498` are path-incomplete under `static-bfs-v0`; other accepted slices only preserve baseline order with `0` HP gain.
- `scan-window-boundaries` now makes those scans reproducible. The smoke output `target/window-search/anonstory-mt22-mt24-window-boundary-scan.json` scans `8` bounded windows over MT22/MT23/MT24, finds `3` static-BFS complete diagnostic windows, and finds `0` improving `staticRepairableAcceptedBest` handoffs. Use `--skip-windows <n>` with the same selection and `--max-windows` to continue later batches; each report writes `nextSkipWindows` for the next batch and `exhausted` when the selection is fully scanned. Each row also writes `windowOrdinal`, so multiple batch files can be merged and sorted deterministically.
- Completed batched sweep for the same MT22/MT23/MT24 selection (`minActions=4,maxActions=5,startAction=2013,endAction=2498`): `77/77` windows covered, `0` improving accepted handoffs, `16` static-complete diagnostics, and `39` positive selected-window candidates. Best selected-window HP was `+288` at `windowOrdinal=53` (`2406..2441`), but static-repairable HP remained `0`, so this is not a route candidate.
- Longer tail scans over `startAction=2350,endAction=2498` also remain diagnostic-only. Len6 reaches max selected HP `+307` (`2406..2449`), len7 reaches `+317` (`2406..2451`), and len8 remains `+317` around `2387..2451` / `2406..2453`; all have `0` accepted handoffs and `0` static-repairable HP gain. Do not promote these selected-window candidates to route generation; the next search increment needs full preserve/interleave interval scoring or route/control-boundary windows.
- Scan summaries now include `bestSelected` and `bestSelectedStaticGap`, and rows include `selectedStaticHpGap`. The len6 tail scan records `selectedStaticHpGap=307` for `2406..2449`, making the selected-window false positive explicit.
- Rows also include selected-best battle timing diagnostics. For len6 `2406..2449`, `selectedBestBattleDamageDelta=-307` and `selectedBestTimingRiskCount=2`; this confirms the abstract selected-window battle model sees lower damage, while the route-feasible/static-repairable handoff still has no HP improvement.
- Selected-best route-repair fields show why that order cannot move forward: `selectedBestRoutePlanComplete=false`, `selectedBestRoutePlanBlockerCount=8`, and `selectedBestTransitionKinds={battle=6,attributedItem=5}` for `2406..2449`.
- The same row now records `selectedBestRoutePlanFirstBlockerAction=2423` and blocker examples for `2423`, `2441`, and `2449`, where static BFS cannot reach the required approach or attributed item targets.
- The scan summary also aggregates `topSelectedRoutePlanFirstBlockers`. For the len6 tail scan, `2453` is most frequent but has `maxSelectedStaticHpGap=0`; `2423` is the high-value blocker with `count=4` and `maxSelectedStaticHpGap=307`.
- With `--decoded-route`, scan rows include `decodedInterval`. For `2406..2449`, the row shows `44` decoded route actions for only `6` selected battles, with `38` unselected actions, `4` direct moves, `5` turns, and `controlCount=9`; this is a preserve/interleave interval, not a closed local reorder window.
- Decoded interval filters can be applied before running each expensive search. In the MT23/MT24 len6 tail, `--max-decoded-control 0 --max-decoded-direct-move 0` leaves `5/17` windows; adding `--max-decoded-unselected 20` leaves `0`, so there is no short route-local len6 window in this tail slice.
- With smaller route-local windows (`minActions=2,maxActions=5,maxDecodedControl=0,maxDecodedDirectMove=0,maxDecodedUnselected=20`), `17/78` windows survive and none are accepted. The best selected signal is `+35 HP` at `2406..2423`, but the first route-plan blocker remains `2423`.
- Route-repair plans now include `dependencyHints` (`selected-cleared-cell-unlock-v0`), and scan rows expose `selectedBestRoutePlanDependencyHints`. Focused `MT24 2406..2423` output explains the `+35 HP` false positive: selected best order `2423,2412,2406` is blocked because `2423` requires cells cleared by both `2406` and `2412`, and `2412` requires cells cleared by `2406`. The route-feasible order is `2406,2412,2423`, which has `0` HP/score improvement, so this slice should be used as a dependency/pruning example rather than a route candidate.
- `static-bfs-prefix-v0` now applies that reachability logic during `staticRepairableBest` full-order enumeration. In the same `2406..2423` focused run, the static-repairable search checks `6` route prefixes, prunes `3`, and fully scores only `1` complete order. Scanner rows expose this as `staticBestPrefixCheckedCount`, `staticBestPrefixPrunedCount`, `staticBestPrefixAcceptedCount`, and `staticBestPrefixTopPrunedActions`; the top pruned actions are `2423` and `2412`, matching the dependency hints.
- Scanner summaries now aggregate prefix pruning as `staticPrefixPruning`, and rows include `prefixStartPosition` / `prefixStartsOnSelectedFloor`. A same-floor MT23/MT24 tail len6 scan (`2350..2498`, `control=0,directMove=0,sameFloorOnly=true`) leaves `4/17` windows, finds `0` accepted handoffs, and records prefix pruning `checked=186, pruned=78, accepted=108`; top pruned actions are `2423`, `2430`, `2387`, and `2412`. The best selected window is `2367..2423` at `+57 HP`, but static-repairable HP remains `0`. One same-floor action window still starts from MT23 before entering MT24, so route-local cuts must respect prefix landing/floor-context, not only selected action floors.
- Adding `--require-prefix-on-selected-floor` to that same tail scan filters the prefix-floor mismatch before `search-window`. The candidate set becomes `3/17` searched windows after `9` floor skips, `1` prefix-floor skip, and `4` decoded-interval skips. It still finds `0` accepted handoffs; all `3` static-complete diagnostics are zero-gain, with prefix pruning `checked=180, pruned=72, accepted=108`. The best selected-only signal remains `2367..2423` at `+57 HP`, while the route-local static handoff remains `0`, so the next useful search layer must either score the full preserve/interleave interval during enumeration or cut dependency-closure windows that include the required clearing order.
- The same scan now writes dependency-closure summaries for the selected-best route blockers. Row-level `selectedBestDependencyClosureSuggestions` converts dependency hints into compact work items, and summary-level `topDependencyClosureSuggestions` aggregates them. Current examples include `2423 <- 2367,2406,2412` for window `2367..2423` (`+57 HP` selected/static gap) and `2423 <- 2406,2412` / `2412 <- 2406` for window `2379..2430` (`+35 HP` selected/static gap). These are inputs for dependency-closure window cuts or restricted DD seeds, not route acceptance.
- `derive-closure-windows` converts those summary work items into `dependency-closure-window-v0` specs under `target/window-search/anonstory-mt23-mt24-tail-len6.closure-windows.json`. Current output emits `6` complete MT24 closure windows. Direct `search-window` checks confirm the boundary: closure `2367..2423` still has selected HP `+57` but static-repairable HP `0`, and closure `2406..2423` still has selected HP `+35` but static-repairable HP `0`. Dependency closure explains which actions must be grouped; it does not by itself create a positive accepted route candidate.
- `evaluate-closure-windows` now batch-runs those closure specs through `search-window` and writes `target/window-search/anonstory-mt23-mt24-tail-len6.closure-eval.json`. Current batch result: `6` attempted, `0` failed, `6` static-complete, `0` accepted. The best selected row remains `2367..2423` at `+57 HP`, but best static-repairable gain remains `0`; every row's `nextAction` points to full preserve/interleave interval cost inside restricted search instead of route materialization.
- `--action-set` is now available for `evaluate-window` / `search-window`, and `evaluate-closure-windows` uses it by default. The action-set batch `target/window-search/anonstory-mt23-mt24-tail-len6.closure-eval-actionset.json` searches only each closure's action indices instead of the full continuous range. Current result is still `6` attempted, `0` failed, `6` static-complete, `0` accepted. The strongest restricted signal is action set `2367,2406,2412,2423`: selected HP `+53`, static order `2367,2406,2412,2423`, static gain `0`, and full-interval gate `rejected` with `battleDamageDelta=16`.
- The action-set closure report now writes `restrictedSearchCost`: route-feasibility loss from selected to static-repairable gain, plus full-interval timing penalty from the pre-gate. Current priority row is `closure-2-2423`, with `routeFeasibilityHpLoss=53`, `routeFeasibilityScoreLoss=53`, `fullIntervalTimingPenalty=16`, and blocker class `route-feasibility-and-timing`. This is the cost signal for the next restricted DD / beam objective.
- `rank-closure-queue` converts that closure-eval report into `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-queue.json`. Current queue has `4` work items, `0` accepted candidates, and `2` zero-cost no-op rows skipped. Top queue item is still `closure-2-2423` / action set `2367,2406,2412,2423`, with `priorityScore=147` from selected signal `53`, route-feasibility loss `53`, timing penalty `16`, and missing-accepted handoff penalty `25`.
- `expand-restricted-queue` tests small supersets of queue action sets. Current top-item expansion writes `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-expansion-top1.json`, adding optional in-range actions `2379` and `2387` around `closure-2-2423`. It checks `4` variants and finds `0` accepted handoffs. Best diagnostic variant adds `2379`: selected HP becomes `+57`, timing penalty drops to `0`, and priority improves from `147` to `139`, but static-repairable gain remains `0`. Adding `2387` alone removes the static-repairable handoff.
- Expanding all `4` queued MT24 items writes `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-expansion-top4.json`: `10` variants, `0` accepted, and all source summaries still have best static-repairable HP gain `0`. The best cost reduction is still only `8` priority points (`closure-2-2423+2379`; also mirrored by `closure-6-2412+2379`), so bounded superset expansion is not enough.
- `expand-restricted-queue --context-actions <n>` now widens each queue item's extra-action pool by same-floor optimizable window-ir actions before and after the item's current range. A conservative top-item smoke writes `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-expansion-top1-context2-add1.json` with `contextActions=2`, `maxAddedActions=1`: the extra candidates become `2354,2361,2379,2387,2430,2441`, covering context range `2354..2441`; it checks `7` variants, finds `0` accepted, and still has best static-repairable HP gain `0`. The larger `maxAddedActions=2` smoke writes `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-expansion-top1-context2-add2.json`: `22` variants, `0` accepted, `0` failed. Its best selected-only variant `+2387-2441` reaches `+310 HP` but worsens priority to `435`; the best cost reduction remains only `+2379` at `8` points. Do not continue this branch by simply increasing context radius; the next useful layer is a restricted DD/beam objective that prices route-feasible ordering and full-interval timing.
- `restricted-beam-queue` is the first bounded driver for that objective. It expands queue states one same-floor context action at a time, runs each state through `search-window`, and ranks the frontier by route-feasibility HP loss, full-interval timing penalty, accepted-handoff penalty, and static-repairable HP gain rather than selected-only HP. The audited smoke writes `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-beam-top1-context2-depth2-audited.json` with `maxQueueItems=1`, `contextActions=2`, `beamWidth=2`, and `maxDepth=2`: `16` states evaluated, `0` accepted, `0` failed. Reports now expose `beamCostComponents`, score deltas/losses, and full-interval gate fields. Best beam-cost state is `closure-2-2423:d1:2379`, with selected HP/score `+57`, static-repairable HP/score `0`, route-feasibility HP/score loss `57`, gate `accepted`, timing penalty `0`, and beam cost `82 = 57 + 0 + 25 + 0 - 0`; base remains `94 = 53 + 16 + 25 + 0 - 0` with gate `rejected` and `battleDamageDelta=16`. This proves the driver is no longer chasing selected-only spikes such as `+2387-2441`, but this MT24 tail slice still has no positive route-feasible handoff.
- Running the same audited beam over all `4` queued MT24 tail items writes `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-beam-top4-context2-depth2-audited.json`: `49` states, `0` accepted, `0` failed. Every source summary still has `bestStaticBestHpDelta=0`. Best per-source states are `closure-2-2423:d1:2379` (selected `+57`, cost `82`), `closure-4-2423:d0:base` (selected `+35`, cost `60`), `closure-6-2412:d1:2379` (selected `+19`, cost `44`), and `closure-3-2412:d0:base` (selected `+5`, cost `30`). All retain static-repairable HP `0`; the beam only reduces timing penalties. Treat this MT24 tail queue as exhausted under the current bounded beam objective.
- `derive-closure-windows` / `evaluate-closure-windows` now keep action-set floor scope separate from the continuous recommended range. Action-set mode uses the closure action floors, while `--use-range` uses the range floors. This matters for MT16, where closure actions are on `MT16` but the decoded route interval crosses later floors; queue/beam context should not expand across those floors for a local action-set search.
- MT16 has a first comparison artifact set outside the MT24 tail. Strict route-local decoded filters leave no eligible MT16 windows, so `target/window-search/anonstory-mt16-len3-6.scan.json` is explicitly diagnostic without those decoded filters. It scans `42` windows, finds `35` static-complete diagnostics, and finds `0` accepted handoffs. The largest selected/static gap is `+703 HP` at `1583..1632` with static gain `0` and first blocker `1630`; best selected row `1719..1903` spans `185` decoded actions, including `182` unselected, `81` control, and `51` directMove actions.
- MT16 dependency closure outputs are `target/window-search/anonstory-mt16-len3-6.closure-windows.json`, `target/window-search/anonstory-mt16-len3-6.closure-eval-actionset.json`, and `target/window-search/anonstory-mt16-len3-6.restricted-queue.json`. The eval result is `12` attempted, `2` failed full-order searches, `7` static-complete diagnostics, and `0` accepted. Queue top item `closure-10-1719` is selected-only (`+332 HP`, route loss `332`); `closure-3-1719` is static-complete zero-gain with timing penalty `386`.
- The bounded MT16 beam smoke `target/window-search/anonstory-mt16-len3-6.restricted-beam-top2-context1-depth1-audited.json` evaluates `7` states with `0` accepted and `0` failed. Best state is still `closure-10-1719:d0:base`, beam cost `457 = 332 route loss + 0 timing + 25 accepted penalty + 100 static-missing - 0 static-gain`; adding context does not create a positive static-repairable handoff. Treat MT16 as negative evidence for selected-only search and as motivation for a stronger full preserve/interleave interval scorer before deeper beam.
- `search-window` now emits `search.staticRepairableTimingBest`, a timing-aware static-BFS candidate chosen by pre-materialization full-interval gate status and battle-damage timing penalty before the normal objective. Queue/beam cost calculation uses this candidate when present. The focused timing-aware artifacts are `target/window-search/anonstory-mt23-mt24-tail-len6.closure-eval-actionset.timing-aware.json`, `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-queue.timing-aware.json`, `target/window-search/anonstory-mt16-len3-6.closure-eval-actionset.timing-aware.json`, and `target/window-search/anonstory-mt16-len3-6.restricted-queue.timing-aware.json`. They keep the same negative conclusion as the prior queues: no accepted handoff, and no lower-timing complete alternative inside these tiny action sets.
- Timing-aware audit fields are now visible in route-search artifacts. The MT24 audit set is `target/window-search/anonstory-mt23-mt24-tail-len6.closure-eval-actionset.timing-aware.audit.json`, `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-queue.timing-aware.audit.json`, and `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-beam-top1-context1-depth1-timing-audit.json`. Closure rows expose `timingBestOrder` and `restrictedSearchCost.sourceCandidate`; queue rows expose `restrictedSearchCostSource`; beam states expose `beamCostComponents.sourceCandidate`. Current top beam state remains `closure-2-2423:d1:2379`, cost `82`, `accepted=0`.
- Summary-level timing audit fields are available in `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-beam-top4-context2-depth2-timing-summary.json`. This top4 run evaluates `49` states with `0` accepted; `beamCostSourceCandidates` reports `31` states using `staticRepairableTimingBest` and `18` using `staticRepairableBest`, with `timingBestDifferentCount=0`. The latter are static-missing diagnostics and should be pruned or recut before deeper search.
- `restricted-beam-queue --prune-static-missing` keeps static-missing child states in the report as `status=pruned` but prevents them from entering the next frontier. The MT24 pruned artifact is `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-beam-top4-context2-depth2-prune-static-missing.json`: `49` state records, `31` ok, `18` pruned, `0` accepted, and unchanged best source costs `82/60/44/30`.
- `restricted-beam-queue --max-states` caps deeper beam runs and reports `stateBudgetExhausted`. MT24 top1 depth3 with pruning writes `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-beam-top1-context2-depth3-prune-static-missing.json`: `23` records, `16` ok, `7` pruned, `0` accepted. MT24 top4 depth3 with `--max-states 60` writes `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-beam-top4-context2-depth3-max60-prune-static-missing.json`: `60` records, `39` ok, `21` pruned, `0` accepted, `stateBudgetExhausted=true`. Best source costs stay `82/60/44/30`, so the current tail remains exhausted under this objective.
- `derive-closure-windows --include-context-actions-in-set` now turns `--context-actions` into a true larger restricted action set instead of only widening the recommended range. It adds same-floor optimizable context actions and records the original dependency closure separately as `dependencyClosureActionIndices`. The MT24 context-2 artifact `target/window-search/anonstory-mt23-mt24-tail-len6.closure-windows.context2-actionset.json` emits `6` complete MT24 windows with action-set sizes `6..10`.
- Evaluating that larger action-set cut writes `target/window-search/anonstory-mt23-mt24-tail-len6.closure-eval-context2-actionset.timing-aware.json`: `6` attempted, `2` failed under the current `--max-actions 8` cap, `2` static-complete, and `0` accepted. Ranking writes `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-queue-context2-actionset.timing-aware.json` with `4` queue items; top item `closure-4-2423` has selected `+288` but static-repairable gain `0`, so it is still route-feasibility loss, not a route candidate.
- The corresponding pruned beam `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-beam-context2-actionset-top4-depth2-prune-static-missing.json` evaluates `26` records: `12` ok, `9` pruned, `5` failed because depth-2 branches exceeded `8` actions, `0` accepted, and `stateBudgetExhausted=false`. Best beam cost is the base `closure-3-2412` state at cost `60` with selected `+35` and static `0`; the larger action-set cut therefore does not reopen this MT24 tail under the current evaluator budget.
- Static-repairable distribution summaries are now available as `search.staticRepairableSummary` and are mirrored into scan / closure-eval rows. The route-local MT24 scan `target/window-search/anonstory-mt23-mt24-tail-len6-route-local.static-summary.scan.json` still searches only `3` windows, with `0` accepted. Those windows have `6`, `10`, and `15` static-complete full orders, but all three have `staticRepairablePositiveObjectiveCount=0` and `staticRepairablePositiveAcceptedCount=0`. The context-2 closure eval `target/window-search/anonstory-mt23-mt24-tail-len6.closure-eval-context2-actionset.static-summary.json` confirms the same boundary at larger action-set sizes: `closure-3-2412` has `15` complete orders and `closure-4-2423` has `63`, but both have no positive static objective order. This classifies the tail as zero-gain under route-feasible static ordering, not a case where positive static orders are merely rejected by the timing gate.
- Scan summaries now aggregate the same counts under `staticRepairableDistribution`. The MT16..MT25 full same-floor/no-control/no-directMove small-window scan `target/window-search/anonstory-mt16-mt25-no-control-len2-4.static-distribution.scan.json` checks `27` eligible windows from `441` candidates: `20` have static-complete diagnostics, total static-complete full orders are `29`, and both `totalPositiveObjectiveOrders` and `totalPositiveAcceptedOrders` are `0`. The largest selected/static gap is MT22 `2191..2200`, selected `+74 HP`, static `0`, first blocker `2200`. Treat this as closure of the consecutive route-local small-window branch for MT16..MT25; next search should use dependency action sets or region-level restricted DD rather than more same-class continuous windows.
- Closure-eval summaries now carry the same distribution fields. The full-region dependency action-set pass derives `target/window-search/anonstory-mt16-mt25-no-control-len2-4.dependency-actionsets.json` from that scan and evaluates it as `target/window-search/anonstory-mt16-mt25-no-control-len2-4.dependency-actionsets.distribution-eval.json`: `8` dependency action sets, `6` static-complete rows, `0` accepted, `11` static-complete full orders, and `totalPositiveObjectiveOrders=0`. The best selected/static gap remains MT22 `2191,2200` at `+74` selected and `0` static. These single dependency closures are useful blocker evidence, but not yet the regional restricted-DD state space.
- `derive-closure-windows --combine-windows 2 --max-combined-actions 8` can union same-floor dependency closures into a bounded regional action set. The full MT16..MT25 pairwise pass writes `target/window-search/anonstory-mt16-mt25-no-control-len2-4.dependency-combos.json`: `8` input closures become `10` windows, including `2` pairwise combos. Evaluating it as `target/window-search/anonstory-mt16-mt25-no-control-len2-4.dependency-combos.eval.json` gives `10` attempted, `0` failed, `8` static-complete rows, `0` accepted, `36` static-complete full orders, and `totalPositiveObjectiveOrders=0`. The largest selected/static gap is MT24 `2361..2423`, selected `+79`, static `0`. Pairwise closure combos therefore remain diagnostic-only; do not promote them to route generation.
- The same combo eval now includes `summary.preserveInterleaveReadiness`. It reports `8` rows with readiness, `deterministicReplayReadyCount=0`, stages `blocked-cardinal-position=7` and `needs-cardinal-position-replay=1`, with `totalDirectMoveBlocked=0` and `totalItemMapBlocked=0`. The next route-repair blocker is preserved cardinal-position replay, not direct-move reachability or item-map replay.
- Preserved cardinal replay now reports `positionDivergence` when static repaired position differs from replay boundary position. The representative search artifact `target/window-search/anonstory-mt16-mt25-combo-closure-3-2423.readiness.search.json` shows action `2414 down` predicting MT24 `(1,10)` while replay boundary evidence is `(1,8)`, then blocking on `autotile:autotile2`. The refreshed combo eval summary reports `totalCardinalPositionDivergence=38`. Treat this as route-repair evidence only; it does not make any combo route-ready.
- Divergences are now classified. In the refreshed combo eval, all `38` are `same-floor-offset` with severity `needs-route-repair`; `7` are blocked and `31` are passable. This means the current repair target is rerouting preserved ordinary direction runs from the candidate skeleton end position, not cross-floor/control callback semantics.
- `cardinalRerouteAudit` now checks a report-only static-BFS prefix reroute to the first divergence replay boundary. The current combo eval has `11/11` reroutes reachable and `0` blocked. For `closure-3-2423`, the first reroute replaces the one-action preserved prefix `2407 left` with `9` directions from MT24 `(6,8)` to `(3,6)`. This is not accepted yet; it is the next materialization input.
- `deterministicSegmentReplayAudit.reroutePrefixReplay` now summarizes those reachable prefixes inside segment replay evidence. The combo eval has `11/11` reachable prefix replays, `96` replacement steps, and net `+80` steps. Main segment replay remains not replayable until the remaining preserved directions after the reroute target are replayed.
- `cardinalRerouteAudit.suffixReplay` now replays the remaining preserved directions after the reroute target. The combo eval has `11/11` suffix replays ready, `249` suffix directions checked, and `0` suffix blocked directions; `closure-3-2423` checks all remaining `20` directions after MT24 `(3,6)`. This is still report-only because position divergences remain and no concrete decoded route has been deterministic-replayed.
- `rerouteMaterializationDraft` now materializes reachable non-overlapping reroute prefixes into the report-layer segment actions. `closure-3-2423` changes from `37` to `45` segment actions, net `+8`. The combo eval reports `8` drafts, `10` applied reroutes, `1` skipped reroute, and net `+81` actions across `10` attempted windows with `0` accepted. This is a decoded-route segment draft input only; no route file or official trace is emitted.
- `target/window-search/anonstory-mt16-mt25-combo-closure-3-2423.reroute-materialized.decoded.json` is the first reroute-materialized decoded route diagnostic. It is produced with `--materialize-reroute-draft`, has `materializationMode=preserve-interleave-reroute-materialization-draft-v0`, and replays deterministically to the baseline score `2825732`. The gated report `target/window-search/anonstory-mt16-mt25-combo-closure-3-2423.reroute-materialized.gated.search.json` records `scoreDelta=0`, `battleDamageDelta=0`, and zero deltas at the checked compare points. This artifact proves non-regression for a repaired baseline-order segment, not an accepted optimization.
- A diagnostic replay of that open MT23 splice reaches `MT25 (6,11)` but is not acceptable: estimated score `1444743`, retained yellow keys `1`, and `exp=469 < 656`. This confirms the open splice dropped necessary route work and must not be promoted to official runtime trace.

This is still an abstract segment replay over selected actions, not a generated or official route. Its purpose is to make the candidate's battle and attributed item usage auditable before the next evaluator replaces static attribution with real item/door/map mutation replay.

Explicit candidate orders can be checked with `--order`. This keeps the exhaustive search summary in the report and adds a `checkedOrder` block for the specified sequence:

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
  --order 2453,2441,2449,2476,2451,2498,2485,2478 `
  --out target\window-search\anonstory-mt24-2441-2498.minhp-order-check.json
```

Checked-order smoke:

- Score candidate order `2453,2441,2449,2451,2498,2485,2476,2478`: feasible; final HP `24860`; improvement `+269 HP`; minimum in-window HP delta `-537`; yellow keys `2`.
- Min-HP candidate order `2453,2441,2449,2476,2451,2498,2485,2478`: feasible; final HP `24823`; improvement `+232 HP`; minimum in-window HP delta `+868`; yellow keys `2`.
