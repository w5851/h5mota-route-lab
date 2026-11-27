# h5mota-adapter

TypeScript-side adapter for H5Mota project data.

The first target is not arbitrary site automation. It is a narrow converter:

1. Read H5Mota-style project data.
2. Normalize floors, maps, monsters, items, doors, and simple events.
3. Emit route-lab IR JSON.
4. Optionally call the original runtime for route replay verification.

## Single-floor resource analysis

Build with `npm run build` in this package. From the repository root:

```powershell
node tools/h5mota-adapter/dist/cli.js floor-resources --project examples/h5mota/PokemonDemo/runtime/mota-js --floor WildArea --start-x 0 --start-y 0 --max-depth 6 --prefix-depth 6 --out target/dsh-route-audit/wildarea-resources.json
node tools/h5mota-adapter/dist/cli.js floor-resources --project examples/h5mota/AnonStory/raw --floor MT0 --start-x 6 --start-y 11 --max-depth 15 --out target/dsh-route-audit/anonstory-mt0-resources.json
node --test tools/h5mota-adapter/test/floorResources.test.mjs
```

Supply an actual entrance coordinate for the scenario. For each item tile and each physical exit/shop, the report gives the minimum number of battles and one witness (indices into `enemies`). These are exact for the stated static map even if mask enumeration is capped. In complete kill-count layers, it reports maximum base XP, maximum base gold and the maximum simultaneously reachable copies of each item type. These separate maxima need not occur together. `--prefix-depth K` optionally exports all outgoing fights, accessible shops and item counts at each fully analyzed mask before kill K. Check `coverage.lastCompleteDepth >= K-1` before using that graph. The default mask budget is 50,000 cumulative masks; partial layers are not reported.

The model uses four-way movement and permanently removable enemies. Items are walkable, unknown tiles and doors are closed, and an exit/shop can be approached but not crossed. A conditional shop is a static interaction hint. Keys, dynamic events, equipment bonuses, survival, quick shops and returning from other floors need tower-specific rules. This output alone is not an upper bound on a game with extra ways to reach cells. See the [two-tower audit](../../docs/research/pokemon-dsh-route-audit.md).

## V1 CLI

```powershell
npm install
npm run build
node dist/cli.js convert --project ..\..\examples\h5mota\Shadow001\raw --difficulty Easy --out ..\..\target\shadow001\Easy.ir.json
```

Supported V1 difficulties are `Easy`, `Normal`, and `Hard` for the `Shadow001` conversion-tower fixture.

Route files can be decoded with:

```powershell
node dist/cli.js decode-route --route ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.h5route --project ..\..\examples\h5mota\AnonStory\raw --out ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.decoded.json
```

AnonStory route diagnostics:

```powershell
node dist/cli.js trace-route --project ..\..\examples\h5mota\AnonStory\raw --decoded-route ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.decoded.json --out ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.trace.json
node dist/cli.js replay-route --project ..\..\examples\h5mota\AnonStory\raw --decoded-route ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.decoded.json --out ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.replay.json
```

Focused replay debug snapshots can be emitted with `--debug-actions`:

```powershell
node dist/cli.js replay-route --project ..\..\examples\h5mota\AnonStory\raw --decoded-route ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.decoded.json --out ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.replay.debug-90-105.json --debug-actions 90-105
```

The debug block records before/after state for selected trace events, including base stats, real equipment-adjusted stats, inventory, flags, hidden-cell status, and modeled battle damage.

`replay-route` is currently a diagnostic partial evaluator, not an exact runtime replacement.

Official runtime boundary probes can be produced against a running local H5Mota page:

```powershell
node dist/cli.js runtime-probe `
  --url http://127.0.0.1:1055/ `
  --decoded-route ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.decoded.json `
  --end-action 100 `
  --out ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.runtime-0-100.json
```

This command uses the original browser runtime as the semantic oracle. It starts the game with the route metadata, replays actions `0..endAction`, and records `core.status.hero`, inventory, equipment, flags, replay status, and replay errors. Use it to audit static trace or evaluator changes before trusting optimizer output.

For a sequence of official action boundaries, use:

```powershell
node dist/cli.js runtime-trace `
  --url http://127.0.0.1:1055/ `
  --decoded-route ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.decoded.json `
  --end-action 105 `
  --out ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.runtime-trace-0-105.json
```

`runtime-trace` records every consumed route action in the requested prefix, including position, stats, inventory, equipment, selected flags, replay counters, and the last route actions recorded by the official runtime. Pass `--include-flags` only for small ranges; full flag dumps are large.

When auditing `trace-route` against `runtime-trace`, compare action-boundary states instead of settled visual states. H5Mota replay can delay `changeFloor` and `fly:` landing until the next replay consumption, and `_replayAction_moveDirectly` coalesces consecutive `move:x:y` actions before executing the last target. The static trace models these rules because otherwise route positions drift even when the decoded route is correct.

Window search fixtures can be derived from a full debug replay:

```powershell
node dist/cli.js extract-window-ir `
  --replay ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.replay.debug-0-2565.json `
  --out ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.window-ir.json
```

`evaluate-window` reports a selected baseline window without generating a route:

```powershell
node dist/cli.js evaluate-window `
  --window-ir ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.window-ir.json `
  --replay ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.replay.debug-0-2565.json `
  --region MT16..MT25 `
  --floor MT23,MT24 `
  --start-action 2028 `
  --end-action 2537 `
  --optimizable-only `
  --out ..\..\target\window-eval\anonstory-mt23-mt24-2028-2537.json
```

`search-window` runs exact DP over a small selected window under `baseline-delta-v0`. This is a resource/key-gate search skeleton; it does not recompute battle damage after reordering and is not an acceptance-grade route verifier.

```powershell
node dist/cli.js search-window `
  --window-ir ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.window-ir.json `
  --replay ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.replay.debug-0-2565.json `
  --region MT16..MT25 `
  --floor MT23 `
  --start-action 2028 `
  --end-action 2103 `
  --optimizable-only `
  --max-actions 8 `
  --out ..\..\target\window-search\anonstory-mt23-2028-2103.delta-search.json
```

To recompute battle damage under candidate-order stats, add the local raw project and formula model:

```powershell
node dist/cli.js search-window `
  --window-ir ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.window-ir.json `
  --replay ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.replay.debug-0-2565.json `
  --project ..\..\examples\h5mota\AnonStory\raw `
  --model formula-damage-v0 `
  --objective score `
  --region MT16..MT25 `
  --floor MT24 `
  --start-action 2441 `
  --end-action 2498 `
  --optimizable-only `
  --max-actions 8 `
  --out ..\..\target\window-search\anonstory-mt24-2441-2498.formula-search.json
```

`formula-damage-v0` is still a candidate-ranking model. It recomputes battle damage, but does not yet recompute movement, direction, auto-clean, or full map reachability. `--objective score` is the default route-optimization objective; `--objective min-hp` can be used to prefer safer in-window survival margins.

Search reports include `sideEffectAudit`. In the default `--side-effects boundary` mode, non-damage replay-boundary side effects remain attached to their original action and are flagged per action. Use `--side-effects strict` to reject high-risk formula candidates where a battle also carries HP side effects, key deltas, or stat deltas that the evaluator has not explicitly modeled yet. Use `--side-effects attributed-v0` to accept only residuals exactly explained by static item-effect attribution.

For battle actions, the audit now emits `visibleDelta` and `residualBoundaryDelta`. The visible part is recomputed battle damage plus ordinary money/exp reward; the residual part is the worklist for the next deterministic evaluator increment. When `--project` is supplied, `sideEffectAttribution` adds static hints for nearby auto-gem candidate items and computes their item-effect deltas. Exact attributed matches can be used by `attributed-v0`; attributed item positions are consumed within the selected baseline window so the same item cannot explain multiple residuals. This is still not a replacement for movement/path replay or official runtime trace.

Reports also include `segmentReplay`. This is an explicit transition trace for the selected best order, best-min-HP order, and optional `--order` check. In `attributed-v0`, battle damage and attributed item pickups are emitted as separate transitions:

- `battle`: recomputed damage plus ordinary money/exp reward.
- `attributedItem`: a stat/key/HP item attributed to the battle residual.
- `door`, `itemEffect`, `itemPickup`, or `actionDelta`: directly modeled non-battle action deltas.

`segmentReplay` is still an abstract window replay. It makes side-effect usage auditable, but it does not prove route movement, path repair, official event timing, or direct-move feasibility.

The segment evaluator now tracks a lightweight mutable cleared-cell set while applying a candidate. Each transition may include `clearedCell`, and `segmentReplay.summary` reports transition kind counts, cleared-cell count, and duplicate cleared cells. A duplicate means the abstract candidate attempted to consume or clear the same selected cell twice and must not be promoted.

`segmentReplay.summary.cleanWithinSegmentModel` is the machine-readable local gate. It is `true` only when the segment has no fused `residualBoundary` transitions, no failures, no duplicate cleared cells, and no unvalidated generic transitions. A clean segment is still not an accepted route; it is the correct input class for deterministic path/route replay and official `runtime-trace`.

Reports also include `runtimePreflight`, which carries clean candidate orders forward without pretending they are already replayable routes. It records:

- clean candidate names and orders (`best`, `bestMinHp`, and optional `checkedOrder`);
- `routeRepairInputs`, an ordered interaction list for each clean candidate;
- a suggested action range for later runtime tracing;
- blockers such as missing route generation, path/direction repair, blocked-move repair, direct-move repair, and fly/no handling;
- concrete next steps before official `runtime-trace`.

Each route-repair interaction is a battle, door, or item target with floor coordinate and trigger type:

- `blocked-front-tile`: battle/door cells triggered from an adjacent position.
- `enter-cell`: explicitly selected item cells.
- `auto-attributed-pickup`: currently attributed item pickups that must later be justified by deterministic map/event replay.

Each clean candidate also records the frozen `startPosition`. For `blocked-front-tile` interactions, the report now includes static `approachOptions`: adjacent standing cells, the direction needed to face the target, a passability flag, and the static reason such as `empty`, `item:<id>`, `cleared-in-segment`, or a blocking tile class. These are route-repair hints only. They do not run BFS, do not prove direct-move feasibility, and do not replace official runtime validation.

`routeRepairInputs[*].plan` adds the first static path-repair audit. The `static-bfs-v0` planner walks from the frozen start position through the ordered interactions on the same floor, using static floor maps plus cells cleared earlier in the abstract segment. It chooses a reachable approach for `blocked-front-tile` targets, reports movement steps and risks, and marks the plan incomplete when no static path exists. This is still an audit artifact: an incomplete plan blocks route generation, while a complete plan still needs decoded-route emission, direct-move/fly/no handling, deterministic replay, and official `runtime-trace`.

Search reports also include `search.staticRepairableBest` when `--project` is available and the selected window is small enough for full permutation audit. This secondary candidate is the best full order that passes both the deterministic segment model and `static-bfs-v0`; when present, it is also emitted as `segmentReplay.staticRepairableBest` and a `runtimePreflight.routeRepairInputs` entry. This gives the next route-repair stage a spatially plausible handoff without changing the primary resource-optimal `best` result.

`search.staticRepairableBest.prefixPruning` records `static-bfs-prefix-v0`, the first route-aware pruning layer inside that full permutation audit. Before a tentative action is allowed into a static-repairable prefix, its action-local battle/item/door transitions are converted to route-repair interactions and checked against the current same-floor static BFS prefix state. Unreachable prefixes are pruned immediately and summarized by `checkedPrefixes`, `prunedPrefixes`, `acceptedPrefixes`, and `prunedByAction`. This is a search constraint for static-repairable candidates only; primary `search.bestOrder` still reports the abstract selected-window optimum for diagnostics.

Complete static repair plans include `routeActionDraft`. The `static-bfs-actions-v0` draft lowers each BFS leg into cardinal route actions and represents each `blocked-front-tile` trigger as one final cardinal direction action into the target tile. Drafts deliberately keep `readyForDecodedRouteSplice=false`: they do not handle direct-move/fly/no repair, direction-only quirks, auto-attributed pickup replacement, or official callback timing.

Pass `--decoded-route <route.json>` to include `decodedRouteSpliceDraft` in the report. This computes the original inclusive action range, replacement action list, net route-length delta, and before/after context for the `staticRepairableBest` candidate. It is report-only and keeps `readyForRuntimeTrace=false` until the replacement has passed deterministic replay and official runtime trace.

`decodedRouteSpliceDraft.closureAnalysis` summarizes why a draft is or is not replaceable as a closed decoded-route span. It counts selected, unselected, and in-range decoded action classes, keeps examples of unselected actions, and suggests either `closed-window-search` or `preserve-and-interleave-repair`. For the current MT23 `2028..2103` handoff, the unselected actions are `directMove=31`, `direction=24`, `fly=10`, `turn=3`, and `no=1`, so the suggested next step is `preserve-and-interleave-repair`.

`decodedRouteSpliceDraft.preserveInterleaveDraft` is the first report-only shape for that next step. The current `candidate-order-prefix-v0` strategy drops the selected original actions, inserts the full candidate static-BFS skeleton once at the first selected slot, and preserves all unselected decoded actions in their original order. It keeps `readyForDeterministicReplay=false` because spatial conflicts between the inserted skeleton and preserved `move:` / `fly:` / `turn` / `no` actions are not resolved yet.

`preserveInterleaveDraft.conflictAudit` classifies preserved baseline actions by repair burden. `must-preserve` covers replay-control/floor-control actions such as `fly:`, `turn`, and `no`; `needs-repair` covers `move:x:y` direct moves that depend on the candidate position and mutable map; `maybe-reusable` covers ordinary cardinal actions that still need deterministic position replay. For MT23 `2028..2103`, the audit is `blocking`: the inserted skeleton ends at `MT23 (7,4)`, while the first preserved baseline action is `2029 move:7:11`; decision counts are `must-preserve=14`, `needs-repair=31`, and `maybe-reusable=24`.

`conflictAudit.directMoveRepairAudit` runs a narrow static check for preserved `move:x:y` actions after the candidate skeleton. It starts from the skeleton end position, uses the static floor map plus candidate-cleared cells, and stops at `fly:` / `turn` / `no` boundaries. Current MT23 evidence checks two direct moves before the first preserved `fly:`: `2029 move:7:11` is statically reachable from `MT23 (7,4)` in `9` steps, `2031 move:9:11` is reachable in `2` steps, then the audit stops at `2032 fly:MT21`.

`conflictAudit.controlBoundaryAudit` splits preserved baseline actions into segments at `fly:` / `turn` / `no` boundaries. This turns the remaining repair work into floor/control slices instead of one opaque 69-action interval. For MT23 `2028..2103`, it finds `14` boundaries and `15` segments; the current map-state replay marks `1` segment as `static-auditable`, `10` as `landing-evidence-available`, and `4` as `control-timing-evidence-available`.

When replay debug snapshots contain landing evidence for a preserved `fly:`, the boundary and following segment now record it. For `2032 fly:MT21`, the baseline landing evidence is action `2033 move:7:9`, snapshot kind `changeFloor/before`, at `MT21 (11,11)` facing right; the following segment is therefore marked `landing-evidence-available`.

Segments with a concrete start position now run their own `static-bfs-segment-v0` direct-move audit. In the current MT23 report, segment `0` reaches both `2029 move:7:11` and `2031 move:9:11`; segment `1` starts from the `MT21 (11,11)` landing evidence but cannot statically reach `2033 move:7:9`; segment `3` similarly blocks on `2036 move:1:7`; segment `4` reaches `2041 move:3:10`.

Blocked segment checks include `failureDiagnostics`. For `2033 move:7:9`, static BFS from `MT21 (11,11)` reaches only `2` cells, with closest reachable cell `MT21 (10,11)`, while target `MT21 (7,9)` is `empty` but unreached. Target-neighbor probes show `E455` at `(7,10)`, `autotile8` at `(7,8)`, and unreached passable cells at `(6,9)` / `(8,9)`. This points to missing dynamic map/cleared-state semantics after the `fly:` landing, not to target-cell passability alone.

Direct-move checks also attach `baselineEvidence` from replay debug action boundaries when available. This distinguishes static repair failure from baseline replay behavior: `2033 move:7:9` and `2036 move:1:7` are static-BFS blockers in the repair sketch, but their baseline boundaries reach the declared targets (`MT21 (7,9)` and `MT17 (1,7)`) with `changeFloor,directMove` event kinds. Snapshot positions may still show the pre-move landing cell, so the boundary position is the stronger deterministic-replay reachability clue; it is not official runtime acceptance.

Each check now emits `repairClassification`, and each audit summarizes `baselineEvidenceCount`, `blockedButBaselineReachedCount`, and `blockedWithoutBaselineReachCount`. A blocked check with a matching baseline boundary is classified as `blocked-but-baseline-reached-target` with severity `needs-runtime-semantics`; this means the next repair step is to model runtime `moveDirectly` / mutable map semantics or validate the slice against official runtime, not to reject the candidate as spatially impossible.

`failureDiagnostics` now includes two direct-move reachability comparisons. `runtimeDirectMoveStatic` approximates `maps.canMoveDirectlyArray` by rejecting un-cleared trigger cells on the static floor map. `eventClearedRelaxed` then treats item/enemy/door-like event cells as if the baseline mutable map had already cleared them. For `2033 move:7:9`, the runtime-static check still reaches only `2` cells, but the relaxed check reaches the target through `redPriest@MT21:10,10` and `E453@MT21:9,9`; for `2036 move:1:7`, the relaxed check also reaches the target through a longer chain of event cells. That makes the next implementation boundary concrete: direct-move repair needs a mutable cleared-map source, not another static route-order tweak.

Direct-move audits now consume a first baseline mutable-map evidence source. `search-window` derives `replay-debug-cleared-cells-v0` from replay debug effects and, for newly generated debug replays, `state.mapState.clearedCells` / `state.mapState.hiddenCells` before each preserved `move:x:y` action. If static BFS fails with only candidate-cleared cells but succeeds after adding those baseline map cells, the check is classified as `baseline-mutable-reachable` and records the exact cells used.

Current MT23 validation:

- `2033 move:7:9` is `baseline-mutable-reachable`; it depends on baseline-cleared `redPriest@MT21:10,10` from action `2009` and `E453@MT21:9,9` from action `1989`.
- `2036 move:1:7` is also `baseline-mutable-reachable` once `mapState` evidence is available; the earlier `redWizard@MT17:5,10` path was an artifact of inspecting one relaxed path without the full mutable map-state source.
- The next newly exposed case is `2089 move:5:2`: it is reachable only as `baseline-floor-context-reachable`, because replay debug shows the action settles to `MT22 (1,11)` before `moveDirectly` runs even though the repair audit's current context was still `MT23`. This points to delayed change-floor/fly landing modeling, not same-floor passability.

With the mapState debug replay `target/runtime-probe/AnonStory_20260528204550.replay.debug-mapstate-0-2565.json`, the current MT23 preserve/interleave direct-move audit checks `31` preserved direct moves and reaches all `31`: `22` through baseline mutable-map cells, `2` through baseline floor-context evidence, and the remainder through candidate-cleared static BFS.

`preserved-cardinal-position-replay-v0` then replays preserved cardinal direction actions inside each control-boundary segment. Physical movement steps use static passability plus candidate-cleared and replay-derived baseline cells; blocked-front route actions use replay boundary evidence such as `enemy` or `blockedMove` and keep the hero at the boundary position. Current MT23 validation checks all `24` preserved cardinal actions: `24` are position-resolved, `0` are blocked, and `15` are preserved front interactions.

`deterministic-item-map-replay-v0` validates the auto-attributed pickup handoff against route-repair reachability, static item tiles, and cleared-cell uniqueness. Current MT23 validation checks `9` auto-attributed pickups: all `9` are reachable, all `9` match the expected static item tile, and there are no duplicate cleared cells. This removes the abstract item/map blocker at the report layer, but it still does not execute full H5Mota callbacks.

`preserve-interleave-segment-replay-v0` aggregates the report-layer evidence for the full preserve/interleave action stream. Current MT23 validation checks `140` actions: `71` replacement static-BFS actions and `69` preserved original actions. Its checks pass for replacement static plan, direct-move evidence, control-boundary evidence, cardinal-position evidence, and item-map evidence.

`preserveInterleaveDraft.conflictAudit.routeRepairReadiness` summarizes the next repair stage. Current MT23 output is `stage=needs-route-materialization`, `deterministicReplayReady=true`, `deterministicSegmentReplay.checkedActionCount=140`, `deterministicSegmentReplay.blockerCount=0`, `directMove.checkedCount=31`, `controlTimingPolicy.appliedCount=4`, `cardinalPositionReplay.checkedDirectionCount=24`, `itemMapReplay.autoAttributedPickupCount=9`, and `itemMapReplay.blockedCount=0`. This machine-readable gate is report-only.

Pass `--materialize-preserve-interleave` with `--spliced-decoded-out` to write the guarded preserve/interleave segment instead of the replacement-only open splice. Current MT23 materialization writes `target/window-search/anonstory-mt23-2028-2103.preserve-interleave.decoded.json` with `2630` actions, `materializationMode=preserve-interleave-segment-actions-v0`, `materializedActionCount=140`, and `materializedNetActionDelta=+64`. Deterministic `replay-route` runs to `MT25 (6,11)` but is not accepted: terminal score estimate is `2824380`, below the baseline `2825732`, so this candidate must not be sent to official runtime trace yet.

Pass `--materialized-replay <replay.json>` back into `search-window` after deterministic replay to add `materializedReplayGate`. This gate compares the baseline replay with the materialized replay at the segment boundary and final score. The current MT23 gate rejects the preserve/interleave materialization: before-segment delta is zero, segment-end and final HP are `-1352`, score is `2824380` vs baseline `2825732`, and battle/item counts are unchanged. The report sets `acceptedForOfficialRuntimeTrace=false`, so the next search gate must score the full preserve/interleave interval before official `runtime-trace`.

When `search.staticRepairableBest` exists, the same result is mirrored into `search.staticRepairableBest.fullIntervalGate`. Before materialized replay is available, the field uses `pre-materialization-selected-battle-timing-v0`: it compares selected battle damage under the candidate order with the baseline action damage and rejects front-loaded preserve/interleave candidates whose selected battles get materially worse. Current MT23 evidence is already rejected before materialization: selected-window net HP is `+4`, but selected battle damage is `+1490`. With `--materialized-replay`, the gate switches to stronger deterministic replay evidence: `scoreDelta=-1352`, `hpDelta=-1352`, and `battleDamageDelta=1352`. Downstream beam/restricted-DD or route-repair stages must treat a rejected `fullIntervalGate` as a blocker even if `static-bfs-v0` and report-layer segment replay are clean.

`search.staticRepairableAcceptedBest` is the stricter handoff for later search stages. It is selected only from static-repairable candidates whose `fullIntervalGate` is not rejected and whose objective improvement is positive. Current MT23 has `168` static-BFS complete orders, but none produce a positive accepted handoff after the pre-materialization full-interval gate. Focused MT22/MT23/MT24 short-window scans also found no improving accepted handoff: some windows only preserve baseline order with `0` HP gain, while the positive selected-window candidates are either path-incomplete or rejected by timing damage.

`search.staticRepairableSummary` now summarizes the whole static-BFS complete candidate distribution, not only `staticRepairableBest` / `staticRepairableTimingBest`. It records complete-order counts, full-interval gate accepted/rejected counts, positive objective counts, positive accepted counts, and timing-penalty bounds. This distinguishes two cases that look similar from the best row alone: "route-feasible orders exist but all are zero-gain" versus "positive static orders exist but are rejected by timing."

`scan-window-boundaries` also aggregates those row fields into `summary.staticRepairableDistribution`. The MT16..MT25 no-control small-window scan `target/window-search/anonstory-mt16-mt25-no-control-len2-4.static-distribution.scan.json` checks `27` same-floor/no-directMove windows from `441` candidates. It finds `20` static-complete windows and `29` static-complete full orders, but `totalPositiveObjectiveOrders=0` and `totalPositiveAcceptedOrders=0`. The largest zero-positive selected/static gap is MT22 `2191..2200` at selected `+74 HP`, static `0`, first blocker `2200`.

`evaluate-closure-windows` exposes the same aggregate for dependency action-set batches. The full MT16..MT25 dependency pass `target/window-search/anonstory-mt16-mt25-no-control-len2-4.dependency-actionsets.distribution-eval.json` evaluates `8` action sets derived from scan blockers, finds `6` static-complete rows and `11` static-complete full orders, and still reports `totalPositiveObjectiveOrders=0`. This means the single-closure selector is still diagnostic; region-level restricted DD needs to combine multiple dependency closures or use a broader action-set generator.

`derive-closure-windows --combine-windows <n> --max-combined-actions <n>` combines same-floor closure work items into bounded regional action sets. The generated combo rows keep `combinedFrom` for audit and are still selector work items, not accepted routes. The full MT16..MT25 pairwise run `target/window-search/anonstory-mt16-mt25-no-control-len2-4.dependency-combos.json` emits `10` windows from `8` input closures, with `2` pairwise combos. Its evaluation `target/window-search/anonstory-mt16-mt25-no-control-len2-4.dependency-combos.eval.json` attempts all `10`, fails `0`, finds `8` static-complete rows, and still has `0` accepted handoffs. The distribution has `36` static-complete full orders but `totalPositiveObjectiveOrders=0`; the best combo signal is MT24 `2361..2423`, selected `+79 HP`, static `0`.

Closure evaluation rows also mirror `search-window` preserve/interleave repair readiness when a decoded-route splice draft is available. The row field is `preserveInterleaveRepairReadiness`; the batch aggregate is `summary.preserveInterleaveReadiness`. On the same MT16..MT25 pairwise combo eval, `8` rows have readiness, `deterministicReplayReadyCount=0`, `stageCounts={blocked-cardinal-position:7, needs-cardinal-position-replay:1}`, and both `totalDirectMoveBlocked` and `totalItemMapBlocked` are `0`. This identifies preserved cardinal-position replay as the next materialization blocker.

`search-window` cardinal replay checks now include `positionDivergence` when the static repaired position after a preserved direction step differs from replay boundary evidence. This is diagnostic-only and does not change `outcome` or `deterministicReplayReady`. For `target/window-search/anonstory-mt16-mt25-combo-closure-3-2423.readiness.search.json`, action `2414 down` predicts MT24 `(1,10)`, replay boundary evidence is MT24 `(1,8)`, and the check remains blocked by `autotile:autotile2`. The combo eval summary aggregates this as `totalCardinalPositionDivergence=38`.

`positionDivergence.classification` now records whether the mismatch is a same-floor offset, same-floor direction mismatch, cross-floor boundary, or missing-boundary evidence. Summary fields aggregate classifications, severities, blocked/passable divergence counts, and max distance. The current MT16..MT25 combo eval has `same-floor-offset=38`, `needs-route-repair=38`, `totalCardinalPositionDivergenceBlocked=7`, `totalCardinalPositionDivergencePassable=31`, and `maxCardinalPositionDivergenceDistance=14`. This keeps the next repair step scoped to ordinary direction rerouting from the candidate skeleton end position.

`cardinalRerouteAudit` is the first report-only ordinary-direction reroute check. It runs static BFS from the candidate skeleton end position to the replay boundary target of the first preserved-cardinal divergence and records replacement directions plus step delta. It does not mutate segment replay state or accept a route. Current MT16..MT25 combo eval reports `totalCardinalRerouteAudits=11`, `totalCardinalRerouteReachable=11`, and `totalCardinalRerouteBlocked=0`; `closure-3-2423` needs a `9`-step reroute prefix to replace the first preserved direction.

`deterministicSegmentReplayAudit.reroutePrefixReplay` carries those reachable prefixes into the segment replay report. It records audit/reachable/blocked counts, replacement step count, preserved prefix action count, net step delta, and `readyForNextSegmentReplay`. It does not change the main `replayable` flag. The current combo eval reports `totalReroutePrefixReplayAudits=11`, `totalReroutePrefixReplayReachable=11`, `totalReroutePrefixReplayBlocked=0`, `totalReroutePrefixReplacementSteps=96`, and `totalReroutePrefixNetStepDelta=80`.

`cardinalRerouteAudit.suffixReplay` replays the remaining preserved directions after the reroute target in the same report-layer model. `reroutePrefixReplay` aggregates suffix counts as `totalRerouteSuffixReplayReady`, `totalRerouteSuffixReplayBlocked`, `totalRerouteSuffixReplayCheckedDirections`, `totalRerouteSuffixReplayBlockedDirections`, and `totalRerouteSuffixReplayPositionDivergence`. Current MT16..MT25 combo eval reports `11` suffix replays ready, `0` blocked, `249` checked directions, and `127` remaining position divergences. This is materialization evidence, not route acceptance.

`preserveInterleaveDraft.rerouteMaterializationDraft` rewrites the report-layer segment action array with reachable reroute prefixes. It records `actions`, `actionCounts`, applied/skipped reroute counts, and net action delta, while keeping deterministic replay and official trace blockers. The materializer applies multiple non-overlapping prefixes in preserved-segment order and skips only invalid or overlapping ranges. Current MT16..MT25 combo eval reports `totalRerouteMaterializationDrafts=8`, `totalRerouteMaterializationApplied=10`, `totalRerouteMaterializationSkipped=1`, and `totalRerouteMaterializationNetActionDelta=81`. This is still a concrete segment-action draft, not route acceptance.

Use `scan-window-boundaries` to make that boundary search reproducible. It enumerates consecutive candidate windows from `window-ir`, calls `search-window` for each slice, and reports selected-window deltas, static-BFS completion, full-interval gate status, and `staticRepairableAcceptedBest` summaries:

```powershell
node dist/cli.js scan-window-boundaries `
  --window-ir ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.window-ir.json `
  --replay ..\..\target\runtime-probe\AnonStory_20260528204550.replay.debug-mapstate-0-2565.json `
  --decoded-route ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.decoded.json `
  --project ..\..\examples\h5mota\AnonStory\raw `
  --model formula-damage-v0 `
  --side-effects attributed-v0 `
  --objective score `
  --region MT16..MT25 `
  --floor MT22,MT23,MT24 `
  --start-action 2013 `
  --end-action 2498 `
  --optimizable-only `
  --min-actions 4 `
  --max-actions 5 `
  --skip-windows 0 `
  --max-windows 8 `
  --same-floor-only `
  --require-prefix-on-selected-floor `
  --out ..\..\target\window-search\anonstory-mt22-mt24-window-boundary-scan.json
```

The current smoke scans `8` windows, finds `3` with static-BFS complete diagnostic orders, and finds `0` improving accepted handoffs. This command is intentionally bounded by `--max-windows`; use `--skip-windows <n>` with the same selection to continue the next batch without changing the ordering. The report summary includes `totalCandidateWindows`, `nextSkipWindows`, and `exhausted`, so the next batch should pass `--skip-windows <nextSkipWindows>` until `exhausted=true`. Each row also includes `windowOrdinal`, matching that same global enumeration, so batch outputs can be merged and sorted without relying on file names. `bestSelected` and `bestSelectedStaticGap` summarize the strongest selected-window signal and the largest gap between selected-window HP and static-repairable HP; row fields such as `selectedBestBattleDamageDelta`, `selectedBestTimingRiskCount`, `selectedBestRoutePlanComplete`, `selectedBestRoutePlanBlockerCount`, `selectedBestRoutePlanFirstBlockerAction`, `selectedBestRoutePlanBlockerExamples`, and `selectedBestRoutePlanDependencyHints` explain whether that selected signal comes from battle timing inside the abstract model or is blocked by route repair. `selectedBestRoutePlanDependencyHints` is a bounded projection of `routeRepairInputs[*].plan.dependencyHints`: it tests lower actionIndex selected actions whose cleared cells can unlock an otherwise unreachable leg under `static-bfs-v0`. `selectedBestDependencyClosureSuggestions` condenses those hints into row-level closure work items such as `2423 <- 2406,2412`; summary field `topDependencyClosureSuggestions` aggregates the strongest repeated shapes for dependency-closure window cuts or restricted DD seeds. These are selector hints only. Static-repairable rows also expose `staticBestPrefixCheckedCount`, `staticBestPrefixPrunedCount`, `staticBestPrefixAcceptedCount`, and `staticBestPrefixTopPrunedActions` from `static-bfs-prefix-v0`, so scans can show when route-prefix pruning collapses an abstract selected-window improvement to a baseline-order handoff. Summary field `staticPrefixPruning` aggregates those prefix counts and top pruned actions across the batch. Rows also include `prefixStartPosition` and `prefixStartsOnSelectedFloor`, because a window can contain same-floor selected actions while its frozen prefix is still on a previous floor. `--same-floor-only` filters windows whose selected actions span multiple floors; it does not prove that the prefix has already landed on that floor. `--require-prefix-on-selected-floor` is the stricter route-local selector: it uses replay boundary positions to skip same-floor selected-action windows whose frozen prefix has not yet landed on that floor, and records those skips in `prefixFloorFilteredWindows`. Summary field `topSelectedRoutePlanFirstBlockers` aggregates first blockers across the batch. When `--decoded-route` is supplied, rows also include `decodedInterval`, which counts how many decoded route actions, unselected actions, directions, direct moves, and control actions the selected optimizer window crosses. Decoded interval prefilters (`--max-decoded-actions`, `--max-decoded-unselected`, `--max-decoded-control`, `--max-decoded-direct-move`) skip windows before running `search-window`; summary fields `totalEligibleWindows`, `decodedFilteredWindows`, `floorFilteredWindows`, and `prefixFloorFilteredWindows` show how much was filtered. These are diagnostic fields for finding false positives, not acceptance gates. Larger regional scans should be batched or moved to a cheaper scorer before widening to MT16..MT25.

`replay-route` debug states now include `state.mapState.clearedCells` and `state.mapState.hiddenCells` for newly generated debug fixtures. Existing fixtures can still be analyzed through the fallback effect-derived evidence above.

Use `derive-closure-windows` after a scan with dependency hints to turn the scan summary into explicit dependency-closure window specs:

```powershell
node dist/cli.js derive-closure-windows `
  --scan ..\..\target\window-search\anonstory-mt23-mt24-tail-len6-route-local.scan.json `
  --window-ir ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.window-ir.json `
  --context-actions 0 `
  --out ..\..\target\window-search\anonstory-mt23-mt24-tail-len6.closure-windows.json
```

The output model is `dependency-closure-window-v0`. It emits selector work items with `closureActionIndices`, `contextStartAction/contextEndAction`, floors, effect counts, and a recommended `search-window` range. Current MT23/MT24 tail output emits `6` complete MT24 closure windows. The two most useful checks remain diagnostic-only: `2367..2423` has selected HP `+57`, but the best static-repairable order is `2367,2379,2387,2406,2412,2423` with `0` HP/score gain; `2406..2423` has selected HP `+35`, but the only static-repairable order is `2406,2412,2423` with `0` gain. Closure-window derivation is therefore a selector for restricted DD / beam seeds, not an acceptance gate.

Pass `--include-context-actions-in-set` when `--context-actions` should become part of the restricted action set instead of only widening `recommendedSearchWindow`. The flag adds same-floor `optimizable=true` context actions, records the original dependency closure as `dependencyClosureActionIndices`, and leaves the default output unchanged. The MT24 context-2 action-set artifact `target/window-search/anonstory-mt23-mt24-tail-len6.closure-windows.context2-actionset.json` still emits `6` complete windows; action sets range from `6` to `10` actions and remain scoped to `MT24`.

Pass `--combine-windows` after `--include-context-actions-in-set` when the next diagnostic should union multiple same-floor closure hints. `--max-combined-actions` is the practical guard before `evaluate-closure-windows --max-actions`; keep it low until the scorer is cheaper.

Use `evaluate-closure-windows` to batch-run those specs through `search-window` and aggregate selected/static/accepted handoffs:

```powershell
node dist/cli.js evaluate-closure-windows `
  --closure-windows ..\..\target\window-search\anonstory-mt23-mt24-tail-len6.closure-windows.json `
  --replay ..\..\target\runtime-probe\AnonStory_20260528204550.replay.debug-mapstate-0-2565.json `
  --project ..\..\examples\h5mota\AnonStory\raw `
  --decoded-route ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.decoded.json `
  --model formula-damage-v0 `
  --side-effects attributed-v0 `
  --objective score `
  --max-actions 8 `
  --out ..\..\target\window-search\anonstory-mt23-mt24-tail-len6.closure-eval.json
```

Current MT24 tail closure evaluation attempts all `6` windows, fails `0`, finds static-complete orders for all `6`, and finds `0` accepted handoffs. The best selected row is `2367..2423` at `+57 HP`, but its static-repairable best remains `0` HP/score. Every row's next action is to move full preserve/interleave interval cost into restricted search rather than materializing a route.

Evaluating the context-2 action-set artifact with `--max-actions 8` writes `target/window-search/anonstory-mt23-mt24-tail-len6.closure-eval-context2-actionset.timing-aware.json`: `6` attempted, `2` failed because the expanded action set exceeded `8` actions, `2` static-complete, and `0` accepted. The strongest selected row becomes `closure-4-2423` with selected `+288`, but static-repairable gain remains `0`; the best static-complete row is `closure-3-2412` with selected `+35`, static `0`, and timing-best `0`.

The static summary reruns are `target/window-search/anonstory-mt23-mt24-tail-len6.closure-eval-actionset.static-summary.json`, `target/window-search/anonstory-mt23-mt24-tail-len6.closure-eval-context2-actionset.static-summary.json`, and `target/window-search/anonstory-mt23-mt24-tail-len6-route-local.static-summary.scan.json`. In the route-local scan, the three searched windows have `6`, `10`, and `15` static-complete orders, but each has `staticRepairablePositiveObjectiveCount=0` and `staticRepairablePositiveAcceptedCount=0`. In the context-2 action-set eval, `closure-3-2412` has `15` complete orders and `closure-4-2423` has `63`; both still have `positiveObjectiveCount=0`. The current MT24 tail is therefore blocked by lack of route-feasible positive gain, not merely by timing-gate rejection of positive candidates.

`evaluate-window` and `search-window` also accept `--action-set <idx,idx,...>`. This selects exactly those window-ir actions while keeping optional `--start-action` / `--end-action` as context for decoded-route diagnostics. `evaluate-closure-windows` now uses action-set mode by default, so dependency-closure specs become true restricted action sets instead of continuous ranges that may include unrelated selected actions. Pass `--use-range` only to reproduce the older continuous-range diagnostic.

Current MT24 tail action-set closure evaluation still finds no accepted handoff: all `6` specs are static-complete, but accepted remains `0`. The strongest action-set signal is closure `2367,2406,2412,2423`: selected HP is `+53`, static-repairable order is `2367,2406,2412,2423`, static gain is `0`, and its full-interval gate is `rejected` with `battleDamageDelta=16`. This is the restricted-search form of the same timing-cost problem.

Action-set closure floor scope is intentionally narrower than the continuous recommended range. `derive-closure-windows` records closure floors from the closure action set, while `recommendedSearchWindow.floors` describes the continuous range. `evaluate-closure-windows` uses closure floors by default and only uses range floors with `--use-range`. This prevents a local action-set closure from expanding queue/beam context across unrelated floors when the decoded route interval crosses floor-control actions.

Closure evaluation rows now expose the objective losses needed by the next restricted search layer:

- `routeFeasibilityHpLoss` / `routeFeasibilityScoreLoss`: abstract selected-window gain minus static-repairable gain.
- `fullIntervalTimingPenalty`: positive battle-damage penalty from a rejected pre-materialization full-interval gate.
- `restrictedSearchCost.blockerClass`: `none`, `route-feasibility-loss`, `full-interval-timing`, or `route-feasibility-and-timing`.

Current action-set summary ranks `closure-2-2423` first for both losses: `routeFeasibilityHpLoss=53`, `routeFeasibilityScoreLoss=53`, and `fullIntervalTimingPenalty=16`. This is the concrete cost signal that restricted DD / beam should optimize against before any materialized replay.

`search-window` also reports `search.staticRepairableTimingBest` when at least one full static-BFS order exists. This candidate is selected by the pre-materialization full-interval timing gate first, then by the normal objective as a tie-breaker. It does not replace `staticRepairableBest`; it is the timing-aware cost input for queue/beam evaluation. Current MT24 and MT16 action-set closure validations produce the same queue ordering as before, because the available static-complete orders have no better timing-aware alternative, but the field is now available for larger restricted searches.

Timing-aware cost provenance is explicit in reports:

- Closure rows include `timingBestOrder`, `timingBestHpDelta`, `timingBestScoreDelta`, `timingBestGateStatus`, `timingBestBattleDamageDelta`, and `restrictedSearchCost.sourceCandidate`.
- Queue rows preserve that provenance as `restrictedSearchCostSource`.
- Beam states include timing-best fields plus `beamCostComponents.sourceCandidate`.
- Summaries aggregate the same provenance as `restrictedSearchCostSources` for closure/queue reports and `beamCostSourceCandidates` for beam reports. Beam summaries also record `timingBestDifferentCount`.

Use these fields before comparing queue or beam states. `staticBest*` remains the objective-best static candidate, while `timingBest*` is the candidate used for route-feasibility and timing cost when present.

Use `rank-closure-queue` to turn a closure-eval report into the next restricted DD / beam work queue:

```powershell
node dist/cli.js rank-closure-queue `
  --closure-eval ..\..\target\window-search\anonstory-mt23-mt24-tail-len6.closure-eval-actionset.json `
  --out ..\..\target\window-search\anonstory-mt23-mt24-tail-len6.restricted-queue.json
```

The output model is `restricted-closure-queue-v0`. It drops zero-cost no-op rows, keeps accepted candidates separate, and ranks remaining rows by `selectedHpDelta + routeFeasibilityHpLoss + fullIntervalTimingPenalty + acceptedPenalty`. Current MT24 tail output queues `4` items and skips `2` zero-cost no-ops. The top item is `closure-2-2423` / action set `2367,2406,2412,2423`, with `priorityScore=147` from `selectedHpDelta=53`, `routeFeasibilityHpLoss=53`, `fullIntervalTimingPenalty=16`, and `acceptedPenalty=25`.

Use `expand-restricted-queue` to test small action-set expansions around queue items:

```powershell
node dist/cli.js expand-restricted-queue `
  --queue ..\..\target\window-search\anonstory-mt23-mt24-tail-len6.restricted-queue.json `
  --window-ir ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.window-ir.json `
  --replay ..\..\target\runtime-probe\AnonStory_20260528204550.replay.debug-mapstate-0-2565.json `
  --project ..\..\examples\h5mota\AnonStory\raw `
  --decoded-route ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.decoded.json `
  --model formula-damage-v0 `
  --side-effects attributed-v0 `
  --objective score `
  --max-actions 8 `
  --max-queue-items 1 `
  --max-added-actions 2 `
  --context-actions 0 `
  --out ..\..\target\window-search\anonstory-mt23-mt24-tail-len6.restricted-expansion-top1.json
```

The first MT24 expansion checks the top queue item plus optional in-range actions `2379` and `2387`. It evaluates `4` variants and finds `0` accepted handoffs. Adding `2379` is the best diagnostic expansion: selected HP rises to `+57`, the timing penalty drops from `16` to `0`, and priority drops from `147` to `139`, but static-repairable gain remains `0`. Adding `2387` alone removes the static-repairable handoff entirely. The next restricted step still needs a real objective over route-feasible order, not route materialization.

Running the same expansion over all `4` queued MT24 items evaluates `10` variants and still finds `0` accepted handoffs. The best queue-level improvement remains `closure-2-2423+2379`, with only `8` priority points of cost reduction; `closure-6-2412+2379` has the same `8` point reduction. All source summaries keep `bestStaticBestHpDelta=0`, so bounded superset expansion does not solve the route-feasible zero-gain problem.

Use `--context-actions <n>` only for bounded diagnostics. It widens the extra-action pool to same-floor optimizable window-ir actions before and after each queue item's current range, then records `contextStartAction`, `contextEndAction`, and `extraActionCandidates` in the report. For top item `closure-2-2423`, `--context-actions 2 --max-added-actions 2` checks `22` variants over extra candidates `2354,2361,2379,2387,2430,2441`; it still finds `0` accepted handoffs and best static-repairable HP gain remains `0`. The selected-only `+2387-2441` variant reaches `+310 HP` but worsens priority, so do not increase context radius as the next main line. Move to restricted DD / beam scoring over route-feasible order and full-interval timing.

Use `restricted-beam-queue` for the first bounded queue driver over that cost signal:

```powershell
node dist/cli.js restricted-beam-queue `
  --queue ..\..\target\window-search\anonstory-mt23-mt24-tail-len6.restricted-queue.json `
  --window-ir ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.window-ir.json `
  --replay ..\..\target\runtime-probe\AnonStory_20260528204550.replay.debug-mapstate-0-2565.json `
  --project ..\..\examples\h5mota\AnonStory\raw `
  --decoded-route ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.decoded.json `
  --model formula-damage-v0 `
  --side-effects attributed-v0 `
  --objective score `
  --max-actions 8 `
  --max-queue-items 1 `
  --beam-width 2 `
  --max-depth 2 `
  --context-actions 2 `
  --out ..\..\target\window-search\anonstory-mt23-mt24-tail-len6.restricted-beam-top1-context2-depth2.json
```

The beam driver expands one same-floor context action at a time, keeps only the best bounded frontier, and ranks states by route-feasibility HP loss, full-interval timing penalty, accepted-handoff penalty, and static-repairable HP gain. It also writes `selectedScoreDelta`, `staticBestScoreDelta`, `routeFeasibilityScoreLoss`, `staticBestGateStatus`, `staticBestBattleDamageDelta`, and `beamCostComponents` so the objective can be audited from the report. Current beam cost does not charge score loss separately because AnonStory score loss is HP-equivalent in this local slice; the score fields are recorded for later multi-resource weighting.

The audited top-item smoke writes `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-beam-top1-context2-depth2-audited.json` and evaluates `16` states with `0` accepted and `0` failed. Its best beam-cost state is still `closure-2-2423:d1:2379`: selected HP/score `+57`, static-repairable HP/score `0`, route-feasibility HP/score loss `57`, gate `accepted`, timing penalty `0`, and beam cost `82 = 57 + 0 + 25 + 0 - 0`. The base state remains worse at `94 = 53 + 16 + 25 + 0 - 0`, with gate `rejected` and `battleDamageDelta=16`. This confirms the driver is steering away from selected-only HP spikes, but the current MT24 tail still has no route-feasible positive handoff.

The full MT24 tail queue smoke writes `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-beam-top4-context2-depth2-audited.json` with the same `contextActions=2`, `beamWidth=2`, and `maxDepth=2`, but `maxQueueItems=4`. It evaluates `49` states, with `0` accepted and `0` failed. Each source summary still has `bestStaticBestHpDelta=0`. Best per-source beam states are:

- `closure-2-2423:d1:2379`: selected HP `+57`, route loss `57`, timing `0`, cost `82`.
- `closure-4-2423:d0:base`: selected HP `+35`, route loss `35`, timing `0`, cost `60`.
- `closure-6-2412:d1:2379`: selected HP `+19`, route loss `19`, timing `0`, cost `44`.
- `closure-3-2412:d0:base`: selected HP `+5`, route loss `5`, timing `0`, cost `30`.

This closes the current MT24 tail queue under the audited bounded beam settings: it can reduce timing penalties, but it still cannot produce a positive static-repairable or accepted handoff. The next useful step is either a stronger full preserve/interleave interval scorer or applying the same queue/beam pipeline to a different MT16..MT25 slice.

The timing-summary rerun writes `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-beam-top4-context2-depth2-timing-summary.json`. It has the same `49` states and `0` accepted handoffs, but summary-level cost provenance shows `beamCostSourceCandidates={staticRepairableTimingBest:31, staticRepairableBest:18}` and `timingBestDifferentCount=0`. Treat `staticRepairableBest` source states in this report as static-missing diagnostics, not promising branches.

Pass `--prune-static-missing` to keep those diagnostics out of the next beam frontier:

```powershell
node dist/cli.js restricted-beam-queue `
  --queue ..\..\target\window-search\anonstory-mt23-mt24-tail-len6.restricted-queue.timing-aware.summary.json `
  --window-ir ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.window-ir.json `
  --replay ..\..\target\runtime-probe\AnonStory_20260528204550.replay.debug-mapstate-0-2565.json `
  --project ..\..\examples\h5mota\AnonStory\raw `
  --decoded-route ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.decoded.json `
  --model formula-damage-v0 `
  --side-effects attributed-v0 `
  --objective score `
  --max-actions 8 `
  --max-queue-items 4 `
  --beam-width 2 `
  --max-depth 2 `
  --max-states 60 `
  --context-actions 2 `
  --prune-static-missing `
  --out ..\..\target\window-search\anonstory-mt23-mt24-tail-len6.restricted-beam-top4-context2-depth2-prune-static-missing.json
```

The pruned run still records pruned states in `states` for audit, but excludes them from later frontiers. Current MT24 output has `49` state records: `31` ok, `18` pruned, `0` accepted, and `0` failed. Best source costs remain unchanged, so this option only removes static-missing branches in the current tail slice.

Use `--max-states <n>` for deeper or wider beams. The cap is checked before evaluating a new child state; the report writes `summary.stateBudgetExhausted=true` if the cap is reached. Current MT24 evidence:

- Top1 depth3 with pruning writes `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-beam-top1-context2-depth3-prune-static-missing.json`: `23` records, `16` ok, `7` pruned, `0` accepted.
- Top4 depth3 with `--max-states 60` writes `target/window-search/anonstory-mt23-mt24-tail-len6.restricted-beam-top4-context2-depth3-max60-prune-static-missing.json`: `60` records, `39` ok, `21` pruned, `0` accepted, and `stateBudgetExhausted=true`.

Neither depth3 run improves the current MT24 tail; best source costs remain `82/60/44/30`.

Pass `--spliced-decoded-out <route.json>` together with `--decoded-route` to write a temporary modified decoded route for deterministic replay. This output is intended for `target/` only. It includes splice metadata and remains blocked from official runtime trace until deterministic replay shows acceptable resources and the remaining route-generation blockers are cleared. By default the writer refuses non-closed splice ranges, where the replacement range contains decoded actions that were not part of the selected window. Use `--allow-open-splice` only for diagnostic replacement-only replay output; use `--materialize-preserve-interleave` only after `readyForDeterministicReplay=true`.

Use `--materialize-reroute-draft` only for the next diagnostic gate after `rerouteMaterializationDraft` exists. It writes the report-layer `rerouteMaterializationDraft.actions` instead of raw preserve/interleave actions, and records reroute applications, skipped prefixes, blockers, and limitations in `routeLabSplice.preserveInterleaveDraft.rerouteMaterializationDraft`. This mode is allowed before official route readiness because it is explicitly a deterministic replay input, not an accepted route. Current representative artifact `target/window-search/anonstory-mt16-mt25-combo-closure-3-2423.reroute-materialized.decoded.json` has `materializationMode=preserve-interleave-reroute-materialization-draft-v0`, `materializedActionCount=45`, `materializedNetActionDelta=+20`, `appliedRerouteCount=1`, and `skippedRerouteCount=0`.

After replaying that decoded route, pass the replay back with `--materialized-replay`. `materializedReplayGate` now marks missing compare-point debug boundaries as blockers instead of silently treating them as zero resources. The `closure-3-2423` reroute materialized replay reaches the same terminal score as baseline (`2825732`) and the gate reports `scoreDelta=0`, `battleDamageDelta=0`, and zero resource deltas at `beforeSegment`, `segmentEnd`, and `firstAfterSegment`. This proves the reroute materialization can be deterministic-replayed without resource regression for this baseline-order window; it does not prove a route improvement because the static-repairable objective gain is still `0` and there is no `staticRepairableAcceptedBest`.

For `formula-damage-v0`, segment replay now validates more than arithmetic:

- `attributedItem` checks that the static floor tile is still the expected item id before applying its item delta, then records `source=validated-static-item-pickup`.
- `door` checks that the static floor tile is the expected door id and that the candidate state has the required key. In `attributed-v0`, the door transition records only the key-consuming door open as `source=validated-door-open`; stat/key/HP residuals are split into attributed item pickups when exact static attribution is available.
- selected `itemEffect` / `itemPickup` actions check that the static floor tile is still the expected item id before applying the observed item delta, then record `source=validated-selected-item-pickup`.

If exact attribution is not available, door side effects remain boundary-bound and the candidate is rejected in `attributed-v0`. Door validation is still not full path or callback validation; it proves only the selected door tile, key balance, and attributed static pickups inside this abstract window.

Use `--order <idx,idx,...>` to evaluate a specific candidate order in addition to the exhaustive search summary:

```powershell
node dist/cli.js search-window `
  --window-ir ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.window-ir.json `
  --replay ..\..\examples\h5mota\AnonStory\routes\AnonStory_20260528204550.replay.debug-0-2565.json `
  --project ..\..\examples\h5mota\AnonStory\raw `
  --model formula-damage-v0 `
  --objective score `
  --region MT16..MT25 `
  --floor MT24 `
  --start-action 2441 `
  --end-action 2498 `
  --optimizable-only `
  --max-actions 8 `
  --order 2453,2441,2449,2476,2451,2498,2485,2478 `
  --out ..\..\target\window-search\anonstory-mt24-2441-2498.minhp-order-check.json
```
