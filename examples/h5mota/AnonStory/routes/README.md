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
