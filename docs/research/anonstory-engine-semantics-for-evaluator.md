# AnonStory Engine Semantics For Evaluator

Date: 2026-05-30

Scope: engine behavior that directly affects `MT0..MT25` evaluator and route generation. This is not a full H5Mota runtime summary.

## Search Boundary

The first optimizer should keep shop, equipment, skill, and event-input order fixed to the validated replay. Local windows may reorder only supported battle, item, and door actions after a prefix state has been frozen. Any candidate that changes movement, floor transitions, direction, direct moves, or event timing must be checked by the official runtime trace before it is accepted.

## Must Implement

Replay action consumption:

- `control.replay` consumes exactly one replay action when the engine is idle, saves replay state periodically, and dispatches through registered replay handlers.
- Direction actions are handled by `_replayAction_move` and call `core.moveHero(action, core.replay)`.
- `item:`, `equip:`, `unEquip:`, `fly:`, `shop:`, `turn`, `getNext`, `move:x:y`, and `no` are separate replay action classes. Route generation cannot collapse them into plain movement.
- `equip:` and `unEquip:` suppress auto events until the equip/unEquip run is complete; the first optimizer should preserve their order and boundaries.

Movement and direct movement:

- `move:x:y` is not teleport. `_replayAction_moveDirectly` first coalesces consecutive `move:` actions in ordinary cases, then calls `core.canMoveDirectly(x, y)` and `core.moveDirectly(x, y, ignoreSteps)`.
- `canMoveDirectly` runs BFS on the current mutable map and rejects blocked cells, script/event cells, most trigger cells, map damage, repulse, ambush, ski constraints, disabled movement, and disallowed floor flags.
- The direct-move destination itself cannot be a trigger point except for specific ignored change-floor cases. A route generator must recompute direct-move feasibility after every local mutation.
- `moveDirectly` preserves direction from the last cardinal route action when possible, then records `move:x:y`. This explains why resource replay can match while direction still diverges.
- The current MT23 repair blockers confirm that static floor data is insufficient. For `2033 move:7:9`, static runtime-like direct-move BFS from `MT21 (11,11)` cannot reach the target, but a relaxed model that treats baseline-cleared event cells as passable reaches it through `redPriest@10,10` and `E453@9,9`. For `2036 move:1:7`, the same pattern appears on MT17 through multiple enemy/item cells. The route generator therefore needs a mutable cleared-map source for preserved directMove slices before it can decide whether a candidate skeleton is replayable.
- The first mutable-map evidence source is now implemented in the report layer. `search-window` derives baseline map cells from replay debug effects and, for newly generated debug replays, `state.mapState.clearedCells` / `state.mapState.hiddenCells`. It classifies direct moves as `baseline-mutable-reachable` when those cells make the preserved direct move statically reachable. This resolves `2033 move:7:9` through `redPriest@MT21:10,10` and `E453@MT21:9,9`, and resolves `2036 move:1:7` once full `mapState` evidence is available.
- Some preserved direct moves also need floor-context evidence. `2089 move:5:2` is reachable only after replay debug shows the same action has settled to `MT22 (1,11)` before `moveDirectly` runs; the repair audit's prior context was still `MT23`. This case is classified as `baseline-floor-context-reachable` and is now applied by the report-only policy `apply-replay-debug-direct-move-context-v0`.
- The current readiness gate has moved past route materialization for MT23: the preserve/interleave stream can be written as a concrete decoded route under `target/`. Deterministic replay reaches `MT25 (6,11)`, but the score estimate is `2824380`, below the baseline `2825732`, so the next evaluator task is to diagnose the materialized route's resource regression before any official callback-order validation.
- That regression is now a first-class `materializedReplayGate` in `search-window`. The current MT23 materialized route is rejected before official runtime trace: segment-end HP is `1352` lower while money/exp/stats/yellow keys and battle/item counts match baseline. This boundary matters for evaluator design: report-layer route repair can prove spatial/materialization plausibility, but acceptance needs full preserve/interleave scoring so preserved front interactions are charged at the stats they actually see after materialization.
- `search.staticRepairableBest.fullIntervalGate` now exposes this boundary at the candidate level. A static-repairable order can remain useful for diagnostics while still being `rejected` for route acceptance if full-interval deterministic replay shows worse score.
- Before a materialized replay exists, the same gate now uses a conservative timing estimate: if a preserve/interleave draft front-loads selected battles and those battles take more damage under candidate stats, the candidate is rejected as an acceptance handoff. Current MT23 shows the exact failure mode: selected-window net HP is `+4`, but selected battle damage is `+1490`, so the report no longer waits for route materialization to flag the order.
- Downstream route generation should consume `search.staticRepairableAcceptedBest`, not the diagnostic `search.staticRepairableBest`. The diagnostic field can explain why a static order looked attractive; the accepted field exists only when the order also survives the full-interval pre-gate.

Trigger and event order:

- `core.trigger(x, y, callback)` first runs block script, then explicit event data, then system trigger. Explicit event data prevents the system trigger from running in the same call.
- `trigger=changeFloor` can be ignored only when the engine permits it and replay has a following `no`; otherwise it calls the system change-floor event.
- A one-step move calls auto events, item pickup, map damage/check-block logic, and then `core.trigger` on the destination tile.
- `getItem` removes the block before applying item effects, then runs `afterGetItem`.
- `openDoor` checks keys, removes consumed keys, removes the door block, then runs `afterOpenDoor`.
- `battle` checks can-battle and `beforeBattle`, then calls `afterBattle`; the project-specific `afterBattle` applies HP damage, rewards, special post effects, after-battle scripts, and removes or hides the enemy block.

AnonStory battle and resource semantics:

- Damage must use AnonStory `project/functions.js`, not ordinary H5Mota damage. Relevant inputs include real status, base status, equipment, buffs, debuffs, MyGO skill flags, enemy specials, per-point enemy overrides, halo/support caches, difficulty, shield/mdef, healing, hatred, and fixed damage.
- `afterBattle` changes HP, money, exp, mana, statistics, debuff/buff flags, skill flags, and map blocks. Some fights can have positive net HP because battle damage and adjacent scripted/item effects are observed at the same replay boundary.
- `afterOpenDoor` updates floor item counts and can insert floor-specific or door-specific events.
- `afterChangeFloor` inserts `eachArrive` and first-arrive events. First-arrive effects can hide or mutate blocks, so reachability must be based on the mutable map, not only static floor JS.
- AnonStory plugin hooks such as floor-item counting and auto-clean can change nearby state after battle/open-door/change-floor. Window reports must treat replay-boundary deltas as coarse evidence until the deterministic evaluator models those hooks.

Scoring:

- `MT25` event `0,2` computes first-partition score as `hero.hp + hero.money * 1000 + item:yellowKey * 1000000`.
- The supplied route stops at the `MT25` entry state. The score report applies the verified event formula to that pre-score state.
- Search dominance inside a window should include at least HP, money, yellow keys, core stats, equipment, and map-cleared state. HP-only comparisons are unsafe because one retained yellow key is worth `1000000` score.

## Can Initially Ignore

These can remain fixed or only official-runtime-validated for the first local search:

- UI drawing, sound, animation timing, status-bar rendering, and random non-replay sound branches.
- Replay pause/resume UI behavior, replay progress canvas, and rewind UI, except checkpoint files used by `runtime-trace`.
- Route serialization internals beyond preserving decoded route action strings and not generating `.h5route` until path/direction repair exists.
- Global free skill/shop/equipment optimization. Preserve the validated route order first.
- Full generality for all enemy specials. The deterministic evaluator should support the specials that occur in `MT0..MT25` candidate windows, and flag any unmodeled special explicitly.

## Must Runtime-Validate

Official `runtime-trace` remains the acceptance gate for:

- Any changed route segment that touches `move:x:y`, `fly:`, `no`, stairs, direction repair, or blocked movement.
- Any candidate where a reordered action crosses first-arrive, after-battle, after-open-door, after-get-item, or after-change-floor boundaries.
- Any candidate with action-boundary deltas that combine visible battle/door/item effects with auto-clean or adjacent pickups.
- Any candidate that changes yellow-key count, door timing, boss-before clear-all-monsters condition, or the route state immediately before `MT25 -> MT26`.
- Any final `.h5route` generation, because current validated replay still has direction-only mismatches around direct movement.

## Implications For The Next Evaluator

The first deterministic candidate evaluator should:

- Load the full replay snapshot before the window start as frozen prefix state.
- Replay only selected battle/item/door effects inside the window, preserving fixed shop/equipment/event-input actions.
- Track mutable cleared blocks and consumed keys.
- Reject candidates that require an unsupported movement/path repair.
- Emit a validation plan with the exact `runtime-trace` command for survivors.

The current `evaluate-window` command is intentionally weaker: it reports the baseline sequence and replay-boundary deltas for a selected window. Its purpose is to choose windows and reveal resource/key pressure before implementing reorder/DP.

`search-window` now adds the first exact-search shell around that report. It is exact only under `baseline-delta-v0`: each action applies its observed replay-boundary delta, and DP enumerates all feasible orders under HP, money, and key gates. This is the right shell for window exact search, but not the final AnonStory evaluator. To become acceptance-grade, `applyDelta` must be replaced action-by-action:

- Battle: recompute `getDamageInfo` and `afterBattle` effects from candidate state.
- Door: check and consume keys, remove door block, apply after-open-door effects or reject unsupported ones.
- Item: apply item effect, remove block, run supported after-get-item effects.
- Movement/path: still outside this shell until path and direction repair exist.

The first replacement step exists as `formula-damage-v0`: battle damage is recomputed from the modeled AnonStory formula with candidate-order stats, while non-damage boundary side effects remain attached to their original action. This model is strong enough to rank local battle-order candidates and expose promising windows, but weak enough that every candidate remains provisional. The next evaluator increment should detach side effects from replay boundaries by modeling item pickup, door opening, and auto-clean/map mutations explicitly.

`search-window` reports this weakness through `sideEffectAudit`. In `boundary` mode, the report preserves current candidate ranking but marks battles whose replay boundary also changes HP, keys, or stats outside the recomputed damage term. In `strict` mode, these high-risk actions are rejected. The MT23 and MT24 candidate windows are not strict-eligible, so the next evaluator work should not widen search; it should first model the observed side effects that are currently bound to battle boundaries.

The report now splits battle deltas into `visibleDelta` and `residualBoundaryDelta`. This gives the evaluator a concrete migration queue:

- Keep recomputed battle damage and ordinary money/exp reward in the visible battle transition.
- Move auto-gem or adjacent item pickups from residuals into explicit item transitions.
- Move after-battle stat rewards into explicit reward transitions.
- Keep residuals that cannot be statically attributed behind official-runtime validation until the relevant floor/event hook is modeled.

The first static attribution pass is intentionally conservative. It only reports nearby auto-gem candidate items from a simplified passability scan and does not account for full mutable-map cleared state, floor events, or official callback timing. It now consumes already attributed item positions inside the selected baseline window, so a single potion/gem/key cannot explain multiple battle residuals in the same report. This is useful for prioritizing implementation and for rejecting obvious duplicate-attribution errors, but it is still not enough to accept a route candidate.

`--side-effects attributed-v0` is the first consumer of that attribution. It accepts a battle residual only when the static item-effect deltas exactly equal the residual. With window-aware passability and consumed attribution, full `MT23 2028..2103` and `MT24 2441..2498` now both produce complete candidates. They remain provisional because the consumed-item attribution is still derived from a simplified scan, not from replaying the candidate route through movement, map mutation, and official callback order.

The report-level `segmentReplay` block is the first bridge from candidate ranking to deterministic segment replay. It evaluates the chosen order from the frozen prefix and emits separate transitions for recomputed battle damage and attributed item pickups. This makes the current abstraction auditable: if a candidate depends on `greenPotion@MT24:8,5` or `yellowKey@MT24:10,6`, that item appears as its own transition with resources after pickup. The next evaluator should replace these static attributed-item transitions with real mutable-map item pickups, door opens, and after-hook mutations.

The segment evaluator now has a minimal mutable-state hook: every applied candidate state carries a cleared-cell set for the selected window. Battle, door, item, and attributed-item transitions record `clearedCell`; duplicate clears are rejected during application and also summarized in `segmentReplay.summary`. This is still smaller than the official mutable map, but it is the state boundary needed before replacing static attribution with real map mutations.

The latest increment adds static tile validation for those mutations. An attributed item transition must still find the expected item id at its floor coordinate before its delta is applied. A door transition must still find the expected door id and enough candidate-state keys. In `attributed-v0`, exact door residuals are now decomposed into item transitions; for the MT23 yellow door, `yellowKey=-1` is separated from `I361` and `I359` stat pickups. This is deliberately not full event modeling: it still does not prove official callback timing or route path repair.

Selected item actions now use the same tile-validation boundary: `itemEffect` and `itemPickup` transitions must find the expected item id in the static project map before applying their observed item delta. This keeps item actions from silently surviving if a future candidate's mutable-map state has already consumed their cell.

`segmentReplay.summary.cleanWithinSegmentModel` is the current local acceptance gate for the abstract segment model. It requires zero residual-boundary transitions, zero failures, zero duplicate cleared cells, and zero unvalidated generic transitions. Passing this gate means "ready for deterministic path/route replay", not "officially accepted".

`runtimePreflight` is the handoff boundary after that gate. It records clean orders, frozen start positions, and suggested trace ranges, but keeps `routeGenerationReady=false` and `officialRuntimeTraceReady=false` until the candidate has a concrete route segment with repaired path, direction, blocked movement, direct movement, and fly/no behavior.

The same preflight now exposes `routeRepairInputs`: ordered interaction targets with trigger semantics. This is the first route-generator-facing contract. `blocked-front-tile` targets must be reached from an adjacent tile and triggered by facing/stepping rules; `enter-cell` targets are ordinary item pickups; `auto-attributed-pickup` targets must be justified by deterministic item/map replay before they are turned into route steps. The current MT23 report performs that item/map handoff audit for `9` auto-attributed pickups, but still has not executed full callback order.

For `blocked-front-tile` interactions, `approachOptions` provide static local geometry: candidate adjacent cells, the direction that faces the target, whether that cell is statically passable after already-cleared segment cells, and a reason for the passability decision. These options are useful for the next path-repair step, but they intentionally stop before BFS, direct-move repair, dynamic event triggers, or official callback timing. A route segment that chooses one of these approaches still needs deterministic map replay and official `runtime-trace`.

The next route-generation-facing increment is `static-bfs-v0` under `routeRepairInputs[*].plan`. It attempts to connect the ordered interactions from the frozen start position on the current floor. This deliberately narrow planner is useful because it can reject abstract reorderings that are resource-clean but spatially implausible. MT23 and MT24's current high-HP orders fail this static audit because they try to consume later reachable clusters too early. That failure should feed back into the next search layer as a reachability constraint, not be patched by generating route strings around it.

That feedback loop now exists as `search.staticRepairableBest` for small windows. It does not change the resource-optimal `best`; it reports the best candidate that is both segment-clean and complete under `static-bfs-v0`. In the current late-window smokes, MT23 has a weaker but spatially plausible `+4 HP` candidate, while MT24 has no complete candidate inside the isolated `2441..2498` window. This is exactly the distinction the evaluator must preserve before any decoded route is emitted.

For complete static plans, `routeActionDraft` lowers the chosen path into cardinal movement actions and explicit blocked-front trigger directions. This is useful for route-splice development because it exposes the exact action skeleton that would replace the baseline segment. It is not yet route output: even when deterministic item/map replay validates attributed pickups, the draft has not been checked against full preserve/interleave replay, official replay consumption, direct-move coalescing, or direction-only quirks.

`decodedRouteSpliceDraft` is the next report-only boundary. Given the decoded baseline route, it computes the inclusive baseline action range and the candidate replacement action list, but does not write a modified route file. This keeps route generation auditable while preserving the hard rule that `.h5route` emission waits for path/direction repair and official runtime validation.

The splice range must be closed over the work it replaces. A replacement range is not closed when the selected optimizer interactions cover only some of the decoded route actions inside the inclusive action interval. Replacing that interval would drop unselected `move:`, `fly:`, `turn`, `no`, or other replay actions that may carry necessary movement, floor transitions, event timing, or route bookkeeping. `--spliced-decoded-out` therefore refuses non-closed drafts by default; `--allow-open-splice` is diagnostic only and must not feed official `runtime-trace`.

The current MT23 `2028..2103` handoff is the concrete example. It selects `7` interactions, but the decoded inclusive range contains `69` unselected actions. A diagnostic open splice still reaches `MT25 (6,11)`, but with score `1444743`, `yellowKey=1`, and `exp=469 < 656`, so it has dropped necessary route work. This result is a route-repair failure, not a candidate route. The next generator step should either choose a closed spatial window or preserve/interleave the unselected decoded actions while repairing the selected interactions.

The route-repair start position must come from the previous route action boundary, not from the selected event/tile snapshot. For blocked battles and doors, the event snapshot often points at the target cell; using it as the hero position creates a plausible-looking static path that fails immediately when replayed. The current preflight therefore uses `debug.boundaries[startAction-1]` for the hero start and keeps the event/tile coordinates only as interaction targets.
