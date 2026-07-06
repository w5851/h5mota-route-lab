# PokemonDemo Route Search Analysis

Date: 2026-06-06

## Scope

This note records the first feasibility pass for `pokemon_demo`, using the
player save at the beginning of 4F (`WildArea`) and the supplied reference route.
The goal is to decide whether an exact exhaustive solver can return the
max-score route from 4F through 5F.

## Imported Fixture

The supplied files were copied into `examples/h5mota/PokemonDemo/`:

- `pokemon_demo.zip` under `examples/h5mota/PokemonDemo/`
- extracted runtime under `examples/h5mota/PokemonDemo/runtime/mota-js/`
- supplied save and route under `examples/h5mota/PokemonDemo/routes/`

The raw runtime and zip are covered by existing ignore rules. The `.h5save`
fixture is intentionally retained as the 4F start-state evidence.

## 4F Topology

`WildArea` is not an open floor. It is a 13x13 grid where most passable corridors
are initially blocked by enemies used as removable gates. Tile `20` is an
`autotile` wall, and normal items are passable/pickable.

Starting from `(0,0)`:

- Initial connected component: 3 cells, `(0,0)`, `(1,0)`, `(0,1)`.
- Initial frontier enemies:
  - `(2,0)` `redWizard` / 橡实果
  - `(0,2)` `rock` / 莲叶童子
- 4F contains 32 enemies and 12 items.
- The item shop first becomes topology-reachable after clearing 4 enemies.
- The change-floor tile first becomes topology-reachable after clearing 6 enemies.

The generated topology report is
`target/pokemon-demo/wildarea-topology-cap10m.json`.

## Exhaustive DP Complexity

A topology-only mask search already exceeds a practical state budget before any
battle/resource labels are added:

| Cleared enemies | Layer masks | Next masks | Transitions |
| --- | ---: | ---: | ---: |
| 8 | 22,078 | 84,963 | 323,061 |
| 9 | 84,963 | 300,420 | 1,310,925 |
| 10 | 300,420 | 963,832 | 4,795,882 |
| 11 | 963,832 | 2,778,426 | 15,678,844 |
| 12 | 2,778,426 | 5,843,329 partial | 35,645,587 partial |

The depth-12 expansion hit `maxMasks=10,000,000` before completion. This is a
lower bound on the true DP size, because it ignores:

- HP, max HP, attack, defense, speed, money, experience, level, and type changes.
- Level-up thresholds and rare/experience candy timing.
- Equipment choices: `coin`, `LuckyEgg`, `MysticWater`, `SoftSand`,
  `ChoiceBand`, `ChoiceScarf`.
- Skill-set choices and skill toggling.
- Potion purchase/use timing.
- Pokemon-style battle semantics, including type chart, move priority, status
  moves, recovery, confusion, burn/poison/paralysis, and per-enemy move choice.
- 5F progression gates and final score formula:
  `hp + 20*lifeWand + 50*SuperPotion + 100*MaxPotion`.

Conclusion: direct exact DP over enemy masks plus combat/resource labels is not
viable for this tower.

## Reference Route Audit

The supplied `.h5route` uses a plain JSON outer wrapper. `decode-route` now
accepts both plain JSON and compressed h5route wrappers.

Decoded route facts:

- Route length: 390 actions.
- Non-direction actions: 186.
- The route contains many `item:<skill>` actions, which in this tower mean skill
  selection/toggling rather than ordinary item pickup.

Existing static trace/replay tools are not acceptance-grade for this tower yet:

- Static trace treats skill actions as generic `useItem`.
- The current replay model is AnonStory-oriented and reports `exact=false`.
- Its score output uses the AnonStory score formula, so it must not be used as a
  PokemonDemo score.

The reference route is still useful as an incumbent structure and as a route
encoding fixture, but final validation must use the official runtime or a
PokemonDemo-specific evaluator.

## Better Search Model

The next solver should be a route search with aggressive pruning, not a complete
mask-layer DP.

Recommended state:

- Cleared enemy bitmask for 4F/5F relevant blockers.
- Current floor and reachable component/frontier, recomputed from the mask.
- Hero resources: hp, hpmax, atk, def, speed, money, exp, level.
- Inventory counts: `lifeWand`, `SuperPotion`, `MaxPotion`, candies, shop stock.
- Equipment slot and owned equipment set.
- Ordered 4-slot skill list, active skill flags (`skill1`, `skill2`), and Choice
  item restrictions.
- Door/boss flags on 5F.

Recommended expansion actions:

- Fight one reachable frontier enemy using the best available local skill policy.
- Pick all currently reachable mandatory/free items immediately unless their
  timing matters for level-up or final scoring.
- Consider shop purchases only at coarse decision points: first shop reach, before
  5F entry, and before final boss chain.
- Consider candy use as explicit actions only when it changes the next battle
  damage, survival, or final score upper bound.

Recommended pruning:

- Dominance per abstract key `(mask, level, exp bucket, equipment, skill set,
  potion counts, shop stock)`:
  keep only labels with better or equal hp, money, stats, and final-score reserve.
- Incumbent lower bound from the supplied route or a quickly found greedy route.
- Optimistic upper bound:
  current score-equivalent HP plus all reachable/potential potion score plus all
  possible future money converted under the best shop policy plus all remaining
  non-negative item gains.
- Mandatory-path filter:
  prioritize paths that reach 5F and clear the two side bosses needed to open the
  central door, then treat extra 4F clears as optional farming only if their
  upper-bound gain can beat the incumbent.
- Separator/cut check:
  use the grid structure to identify small enemy cuts near the route to `(12,12)`;
  only explore off-path branches when their item/exp/shop value can pay for the
  extra battle damage.

This can still be exact if the upper bound is admissible and dominance is
conservative. If the exact bound remains too weak, the same model can fall back
to beam/A*/IDA* with official-runtime validation for the best candidates.

## Next Implementation Step

Implement a PokemonDemo-specific evaluator first:

1. Mirror or call `project/functions.js` `getDamageInfo`, because this is where
   type chart, equipment, speed, move priority, status moves, and recovery are
   defined.
2. Add a small route-state simulator from the 4F `.h5save`, covering item pickup,
   level-up, equipment, skill toggling, shop purchase, potion use, 4F changeFloor,
   and 5F door/boss events.
3. Validate the simulator against the supplied route in the official runtime.
4. Use that simulator inside branch-and-bound search over frontier enemy actions.

Do not continue with complete enemy-mask DP unless a much smaller exact separator
is found.

## Diagnostic Search Update

An experimental search script now exists at `tools/pokemon-demo-search.mjs`.
It loads the 4F `.h5save`, calls the tower's own `project/functions.js`
`getDamageInfo` through a Node VM stub, and searches over 4F/5F frontier fights,
free items, candy use, shop purchases, equipment choices, and survival healing.

Important reports:

- `target/pokemon-demo/search-pq-eq-smoke.json`
- `target/pokemon-demo/search-pq-eq-100k.json`
- `target/pokemon-demo/search-pq-eq-500k.json`
- `target/pokemon-demo/search-pq-eq-complete.json`
- `target/pokemon-demo/search-pareto-500k.json`

The main mechanism finding is that 5F right-side boss `skeletonLite` / 美纳斯
has no valid damage outcome with the pre-shop skill set: all tested skill/equip
combinations return `damage=null`. Buying ` Earthquake` makes this fight valid
and enables model-level wins.

Best diagnostic candidate so far:

- Model score: `143`
- Report: `target/pokemon-demo/search-pq-eq-500k.json` and
  `target/pokemon-demo/search-pareto-500k.json`
- Final stats: `hp=23`, `hpmax=89`, `money=112`, no remaining potions
- End score contribution: `23 + bestPotionScoreFromMoney(112) = 143`
- Final fight: `greenKnight` with `SoftSand`, ` MudShot /  Earthquake`,
  modeled damage `43`
- Route includes buying ` Earthquake` and `SoftSand`, then clearing both 5F side
  bosses before the final boss.

This is not an exact max claim. The largest run so far used
`--max-expanded 2000000 --top-battles 8 --top-heals 8`; it did not improve the
candidate above but stopped at the expansion cap with `remainingQueue=3365`.
The Pareto-label version reached the same `143` candidate at 500k expansions,
but also stopped at the expansion cap.

Current blockers to an exact max:

- The search has not fully closed under the diagnostic model.
- `top-battles` / `top-heals` are still bounded diagnostics, not complete action
  enumeration.
- The route is abstract (`fight`, `buy`, `heal`, `use`) and has not yet been
  materialized to exact `.h5route` controls.
- The candidate has not been replayed in the official runtime.

`hp<=0` pruning is valid and useful: it prunes hundreds of thousands to millions
of non-surviving battle attempts in the current reports. It is not sufficient by
itself to control the search; the decisive improvements were global priority
search, explicitly preserving ` Earthquake` purchase states, and conservative
Pareto dominance over resource labels.

## Runtime-Aligned Semantics Update

The diagnostic `143` candidate above is invalid under the official runtime. It
assumed an unbounded learned-skill set: the route learned ` RockThrow` by
forgetting ` RockSmash`, then later tried to use ` RockSmash`.

The current search/materialization path now models these official semantics:

- Skills are an ordered 4-slot list. Skill acquisition branches into cancel or
  replace-slot choices when slots are full, and the abstract route records the
  decision as `learn:<skill>:cancel` or `learn:<skill>:replace:<index>`.
- Materialization consumes those `learn:` tokens and emits official
  `learnSkill:cancel` / `learnSkill:<index>` inputs. It keeps a greedy fallback
  only for diagnosing old reports.
- ChoiceBand/ChoiceScarf skill toggling uses the official single-slot
  `core.setSkill` branch, not the normal two-skill queue.
- `MaxPotion` is direct-use; only `lifeWand` and `SuperPotion` take an input
  count.
- 4F change-floor cells are terminal. They mark 5F reachability but cannot be
  used as same-floor path transit.
- Frontier fights now branch on the reachable adjacent approach cell and encode
  it as `:from:x,y`; after battle, the search state remains on that approach
  cell, matching the official runtime.

Current validated artifact set:

- Search report:
  `target/pokemon-demo/search-skill-slots-approach-200k.json`
- Materialized route:
  `target/pokemon-demo/materialized-approach-200k.decoded.json`
- Materialization report:
  `target/pokemon-demo/materialized-approach-200k.report.json`
- Official trace:
  `target/pokemon-demo/materialized-approach-200k.runtime-trace-0-370.json`

The official trace completed without `replayError` or timeout. The validated
candidate score is `124`: final `hp=24`, `money=97`, and the remaining money can
buy two `SuperPotion` items for `100` score-equivalent points.

Complexity impact:

- Skill-slot branching increases only at skill acquisition points. In this
  4F-to-5F suffix it is small: ` RockThrow`, ` MudShot`, ` WaterPulse`,
  ` Earthquake`, and ` RockSlide`.
- Battle enumeration shrinks because available battle skills are limited to the
  4 slots, not every skill ever learned.
- Exact approach-cell branching increases fight transitions by up to 4x, and is
  the dominant new cost. A 50k run no longer reaches a finish; a 200k run finds
  the validated `124` candidate.
- A 1M run did not complete within a 10-minute shell timeout, and no report was
  written because the script writes only at completion.

This still is not an exact max claim. The next algorithmic step should add
periodic checkpoint output and/or stronger upper bounds before attempting a full
closure run.

## Checkpoint, Shop-Sell, and Score-Shop Update

The current search script now writes periodic partial reports with
`--checkpoint-out`, `--checkpoint-interval-ms`, and
`--checkpoint-interval-expanded`. This made long runs inspectable instead of
losing all data at timeout.

The model was also aligned with two additional official semantics:

- The item shop can sell equipment. Sell choices currently modeled are
  `MysticWater=25`, `SoftSand=25`, `ChoiceBand=63`, and `ChoiceScarf=63`.
- The final boss event adds
  `100*item:MaxPotion + 20*item:lifeWand + 50*item:SuperPotion` directly to
  `status:hp` before `win`. Therefore a validated score should be read from
  the official final `hp`; remaining potions must not be counted a second time.

The materializer now consumes `sell:<item>` and
`scoreShop:buy<N>xlifeWand/<M>xSuperPotion` tokens and emits official item-shop
keyboard inputs.

Additional alignment after auditing the sell path:

- `MaxPotion` shop purchase remains intentionally excluded; the 888-gold price
  is not useful for the current exact search model.
- For final-boss finish checks, the search now deterministically sells every
  still-owned sellable equipment item except the equipment selected for that
  final-boss battle outcome, then applies survival healing and score-shop
  purchases. This keeps the route exact for that outcome while avoiding a
  separate sell-order search obligation at the end.
- The materializer now emits `unEquip:0` before `sell:<item>` if the item being
  sold is currently equipped, because the official shop sell count uses
  `core.itemCount(item.id)` and does not count equipped gear.
- Equipment buy/sell timing was further aligned with the official shop stock
  semantics: selling `SoftSand`, `ChoiceBand`, or `ChoiceScarf` restores shop
  stock, so the search no longer permanently masks equipment purchases or
  sells. Repeated buy/sell cycles are allowed, but dominated cycles should be
  pruned because each round loses money unless it unlocks a real liquidity
  path.

Current validated candidate:

- Search report:
  `target/pokemon-demo/search-sell-scoreshop-250k.json`
- Materialized route:
  `target/pokemon-demo/materialized-sell-scoreshop-250k.decoded.json`
- Materialization report:
  `target/pokemon-demo/materialized-sell-scoreshop-250k.report.json`
- Official trace:
  `target/pokemon-demo/materialized-sell-scoreshop-250k.runtime-trace-0-439.json`

The official trace completed with `replayError=null` and `timedOut=false`.
The validated score is `146`, matching final official `hp=146`.

Important correction: the previous `124` interpretation double-counted the
remaining-money potion conversion outside the official final event. Its official
final `hp` was `24`; it remains a valid route, but not a 124-score route under
the tower's own score display.

## Current Complexity Estimate

With the validated `146` route as a lower bound and the diagnostic
`top-battles=3` truncation retained, the run
`target/pokemon-demo/search-sell-scoreshop-1m.partial.json` reached:

| Expanded | Queue | Seen labels | Upper-bound pruned | Dominated | Elapsed |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 135,880 | 3,843 | 72,808 | 38,989 | 46,512 | 60 s |
| 255,075 | 1,726 | 155,594 | 107,170 | 79,175 | 180 s |
| 383,759 | 1,550 | 176,797 | 172,025 | 128,118 | 600 s |

This suggests the truncated diagnostic model may close locally, but likely on
the order of tens of minutes to a few hours rather than seconds. It is still not
an exact proof because `top-battles=3` discards battle policies.

The complete battle-policy mode (`--top-battles 0`) is much larger. The run
`target/pokemon-demo/search-sell-scoreshop-allbattle-150k.partial.json` reached
only `44,033` expansions in about `360 s`, with `remainingQueue=38,470`, and had
not reached 5F (`finalStatesExpanded=0`). That is roughly two orders of
magnitude worse in effective closure behavior than the truncated diagnostic
mode.

Conclusion: on this machine, direct exact closure over full battle policies is
not currently practical. The next exact route should abstract each reachable
fight into a small Pareto frontier over resource outcomes, then search route
ordering over those compressed outcomes. Continuing to raise the expansion cap
alone is unlikely to prove `max`.

## Fight Outcome Pareto Frontier Update

`tools/pokemon-demo-search.mjs` now compresses each battle's skill/equipment
enumeration into a Pareto frontier over:

- lower `damage`
- higher battle `money`
- higher battle `exp`

The retained outcome still records one concrete `(equip, skill1, skill2)` tuple
so the materializer can replay it, but route search no longer branches over
multiple skill tuples with identical or dominated resource effects.

Measured compression:

| Run | Expanded | Raw battle candidates | Pareto outcomes | Max raw width | Max Pareto width | Elapsed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `search-pareto-frontier-allbattle-50k.json` | 50,000 | 18,676 | 711 | 84 | 3 | 40 s |
| `search-pareto-frontier-allbattle-250k.json` | 250,000 | 32,695 | 1,180 | 84 | 3 | 118 s |
| `search-pareto-frontier-allbattle-146-500k.json` | 500,000 | 28,229 | 1,129 | 84 | 3 | 436 s |

This is roughly `26x` to `28x` local compression in battle outcomes. It also
changes the previous full-battle mode from "not usable" to "iterable": before
this compression, `search-sell-scoreshop-allbattle-150k.partial.json` reached
only `44,033` expansions in about `360 s`, with `remainingQueue=38,470` and no
5F states. After compression, a 50k full-battle run reached 5F and finish checks
in `40 s`.

With the validated `146` incumbent, the compressed full-battle run
`search-pareto-frontier-allbattle-146-500k.json` reached:

- `expanded=500000`
- `remainingQueue=4050`
- `upperBoundPruned=298006`
- `structuralSeen=1697`
- `bestScore=146`

A longer run timed out at 15 minutes with
`search-pareto-frontier-allbattle-146-1m.partial.json`:

- `expanded=610427`
- `remainingQueue=3897`
- `seen=518394`
- `upperBoundPruned=367801`

Conclusion: fight-outcome Pareto compression worked and reduced the dominant
branching by about `25x`, but exact closure is now limited by resource-label
growth and weak late upper bounds. The next step should be dominance/key
tightening or sharded closure, not more raw battle enumeration.

## Final-Liquidation and Rebuy Audit

Two additional alignment checks were run after the shop-sell audit:

- `target/pokemon-demo/search-final-liquidation-253-200k-plus200k.json`:
  `expanded=400000`, `bestScore=253` seeded, real best final reserve still
  `246`. This showed that deterministic final liquidation did not immediately
  discover a `254` route at this budget; the best inspected states had already
  sold the relevant non-final equipment explicitly.
- `target/pokemon-demo/search-rebuy-equip-253-200k-plus200k.json`:
  `expanded=400000`, `generated=468689`, `seen=48431`,
  `bestScore=253` seeded, `bestFinalReserve=246`. Compared with the prior
  `generated=470095`, `seen=48609` run, allowing equipment sell/rebuy did not
  cause a branching explosion under current dominance.

The public tower page lower bound remains `254`, but no local `254+` route has
yet been materialized or official-runtime validated. The current bottleneck is
still selecting and closing the right 4F exit-state frontier, not raw battle
outcome enumeration.

## Prefix Frontier and Queue-Closure Update

A separate prefix enumerator now exists at
`tools/pokemon-demo-prefix-search.mjs`. It exhausts Route01-Route03 under the
same `getDamageInfo` VM battle semantics, with skill-slot branching, equipment
choices, level-up skill decisions, required healing, gate flags, and the Route03
door reward.

The closed prefix report is:

- `target/pokemon-demo/prefix-100k.json`
- `completed=true`
- `expanded=1445`
- `frontierSize=1`

The unique modeled 4F-entry frontier is resource-equivalent to the supplied 4F
save, but not byte-identical:

| Entry | HP | lifeWand | Money | Exp | Lv | Score reserve |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Supplied save | 21 | 1 | 54 | 85 | 7 | 41 |
| Prefix frontier | 1 | 2 | 54 | 85 | 7 | 41 |

Because the extra `lifeWand` can be used immediately to transform
`hp=1, lifeWand=2` into `hp=21, lifeWand=1`, the prefix result no longer looks
like the main source of the public `254` gap. A synthetic 4F save for the
frontier entry was generated at
`target/pokemon-demo/pokemon_demo_prefix_frontier_hp1_life2_4f.h5save` and
searched with the same suffix settings. The run
`target/pokemon-demo/search-prefix-frontier-hp1-life2-173-300k-plus900k.json`
expanded `1,200,000` states and found no route above the seeded `173`; it also
did not close.

Two exact-preserving suffix optimizations were added:

- Resource dominance now allows a label to dominate another if it can legally
  transform into the other's HP/potion/money resources by immediate potion use
  and, when the shop is available, potion purchases. This captures equivalences
  such as `hp=1, lifeWand=2` versus `hp=21, lifeWand=1`.
- `--queue-compact-interval-expanded` periodically removes queued states already
  dominated by `seen` labels or by other queued labels. This avoids waiting for
  obviously dominated queued states to be popped before discarding them.

With `incumbentScore=254`, full battle/heal enumeration, and the
`Growl`/`RockSlide` policy, queue compaction reduced the 2M-run remaining queue
from `202,165` to `45,075` and removed `211,438` queued dominated states:

| Run | Expanded | Remaining queue | Seen labels | Final seeds queued | Queue compact removed |
| --- | ---: | ---: | ---: | ---: | ---: |
| `search-resource-dominance-254-500k-plus1500k.json` | 2,000,000 | 202,165 | 80,022 | 2,365 | 0 |
| `search-queue-compact-254-500k-plus1500k.json` | 2,000,000 | 45,075 | 82,852 | 2,427 | 211,438 |

A larger queue-compacted run,
`target/pokemon-demo/search-queue-compact-254-500k-plus3000k.json`, reached
`3,500,000` expansions but still did not close:

- `remainingQueue=73,053`
- all remaining queue entries are still on `WildArea`
- the largest buckets are `w25..w28` cleared 4F enemies
- no route above the seeded `254` was found

This indicates that the next useful exact work is a stronger WildArea upper
bound or a better route-order abstraction, not just a higher expansion cap.

A proposed WildArea exit Dijkstra lower bound was tested behind
`--wild-exit-bound`, but is disabled by default. In the report
`target/pokemon-demo/search-wild-exit-bound-254-diag-100k-plus300k.partial.json`
it expanded only `1,242` states in about five minutes, and the optimistic bound
was always zero (`wildExitDamageLowerPositive=0`). The bound is too expensive
and too weak in its current form because the optimistic future skill/stat set
makes the required exit path damage vanish.

## Equipment Liquidity and Free-Skill Search Update

Two additional exact-preserving reductions were added after the queue-compaction
run:

- Dominance now compares equipment ownership by superset rather than exact set.
  A state that still owns all equipment of another state, plus optional extra
  equipment, can simulate the other by simply not equipping the extras or by
  selling them when money is actually needed.
- To make that liquidity dominance exact, shop purchases and battle-survival
  healing now perform sell-on-demand. That is, the search can emit
  `sell:<item>` immediately before `buy:<item>` or `heal:...` when the sale is
  needed to fund the action. Standalone sell-only branching is no longer needed
  for route-layer completeness.
- Skill-slot keys are canonicalized by skill set plus empty-slot count. The
  order of skill slots is still kept in the concrete route state for
  materialization, but it does not affect battle options or future replacement
  choices in the search model.

Important correction: an intermediate smoke with equipment-superset dominance
but without sell-on-demand reduced the 40k queue to `895`, but that version was
not semantically closed because it could prune a sold-equipment state before the
corresponding buy/heal action was generated. The exact sell-on-demand version is
the one to use.

Current exact-preserving comparison with the `254` incumbent:

| Run | Policy | Expanded | Remaining queue | Structural labels | Queue compact removed | Result |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| `search-queue-compact-postbound-smoke-254-20k-plus20k.json` | keep Growl / force RockSlide | 40,000 | 4,862 | 379 | 5,760 | no `>254` |
| `search-sellondemand-smoke-254-20k-plus20k.json` | keep Growl / force RockSlide | 40,000 | 3,542 | 335 | 25,082 | no `>254` |
| `search-sellondemand-free-skills-smoke-254-20k-plus20k.json` | free skills | 40,000 | 3,968 | 413 | 32,919 | no `>254` |
| `search-sellondemand-free-skills-254-200k-plus600k.json` | free skills | 800,000 | 13,989 | 1,558 | 468,493 | no `>254` |
| `search-sellondemand-free-skills-254-500k-plus3000k.json` | free skills | 3,500,000 | 49,620 | 3,694 | 1,377,285 | no `>254` |

The free-skill 800k run is much smaller than the older free-skill diagnostic:
`search-resource-dominance-free-skills-173-300k-plus900k.json` stopped at
`1,200,000` expanded with `remainingQueue=218,960` and
`structuralSeen=7,943`. However, the 3.5M free-skill run still did not close.
The remaining queue is again concentrated in WildArea late masks (`w25..w29`),
so the bottleneck remains route-order closure in 4F rather than raw fight
outcome width or final-trial branching.

The current official-runtime validated best route is still `173`; all `254`
reports above use the public leaderboard score as an incumbent seed and do not
contain a found route when `best.route=[]`.

## Future-Damage Frontier Diagnostic

The final-layer required-damage lower bound was corrected to count only the two
door enemies and the final boss as mandatory. Earlier reports sometimes treated
all remaining 5F enemies as required for the damage lower bound; that is too
strong for an exact proof because optional 5F enemies can be skipped. The
correction does not change the 40k smoke distribution:

- `target/pokemon-demo/search-requiredfinal3-baseline-254-20k-plus20k.json`
- `expanded=40000`
- `remainingQueue=3608`
- queue-bound distribution: `le=2040`, `gt=1568`, `p50=249`, `p90=432`,
  `p99=901`, `max=982`

An exact-safe optional future-fight frontier was added behind
`--future-damage-frontier`. For every optional future enemy it keeps both
`skip` and optimistic `kill` branches, and the kill branch subtracts an
optimistic damage lower bound while retaining optimistic coin/LuckyEgg reward
choices. This is safe as an upper bound, but the first smoke shows poor
cost/benefit:

- `target/pokemon-demo/search-futuredmg-smoke-254-20k-plus20k.json`
- `expanded=40000`
- elapsed `7.13 min`, versus `1.06 min` for the corrected default baseline
- `remainingQueue=3492`, only `116` fewer than baseline
- `futureDamageLowerPositive=10396`, but `futureDamageLowerMax=17`
- queue-bound distribution remains effectively unchanged:
  `le=1942`, `gt=1550`, `p50=249`, `p90=437`, `p99=901`, `max=982`

Conclusion: `--future-damage-frontier` is retained as a diagnostic switch, but
should not be enabled for default exact search. Under globally optimistic future
stats and skills, most optional-fight damage lower bounds are zero or tiny, so
the frontier adds large computation without materially closing the upper-bound
gap.

## 253-Incumbent Candidate Search Diagnostic

A route-finding run used `incumbentScore=253` with `Growl` only as a priority
hint, not as a hard policy constraint:

```powershell
node tools\pokemon-demo-search.mjs `
  --project examples\h5mota\PokemonDemo\runtime\mota-js `
  --save examples\h5mota\PokemonDemo\routes\pokemon_demo_20260606085514.h5save `
  --out target\pokemon-demo\search-candidate-priority-growl-253-500k-plus3000k.json `
  --checkpoint-out target\pokemon-demo\search-candidate-priority-growl-253-500k-plus3000k.partial.json `
  --max-expanded 500000 --final-extra-expanded 3000000 `
  --checkpoint-interval-expanded 100000 `
  --queue-compact-interval-expanded 50000 `
  --top-battles 0 --top-heals 0 `
  --incumbent-score 253 --damage-bound-margin -1 `
  --segmented true --final-solver true --final-solver-max-states 100000 `
  --wild-tail-solver-threshold 3 --wild-tail-solver-max-states 50000 `
  --priority-skill " Growl" --queue-bound-diagnostics true
```

The run was stopped after about `25.6 min` because it had not produced a
materializable `254+` route:

- partial report:
  `target/pokemon-demo/search-candidate-priority-growl-253-500k-plus3000k.partial.json`
- `expanded=2595980`
- `remainingQueue=72050`
- seeded `bestScore=253`
- actual found `bestActualScore=155`
- `finishChecks=5599`
- queue-bound distribution had improved but was still not closed:
  `le=36217`, `gt=35833`, `p50=253`, `p90=307`, `p99=377`, `max=982`
- remaining work was still dominated by WildArea late masks:
  `w25..w29`, plus a small number of unprocessed FinalTrial seeds.

Conclusion: lowering the incumbent to `253` plus priority-hinting `Growl` is
not enough to rediscover the public `254` route under the current priority and
closure structure. Repeating this run with a larger expansion cap is unlikely
to be the best use of local CPU. The next useful exact-preserving work should
target either:

- stronger compression of 4F exit seeds before segmented 5F solving, or
- a tighter upper bound that reasons over 4F route-order constraints rather than
  treating future rewards as nearly free.
