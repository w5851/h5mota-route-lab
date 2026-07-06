# Route Optimization Discussion Notes

This note keeps only public-safe technical ideas that are useful for the route
solver. It intentionally omits non-public discussion logs, participant IDs,
images, local cache paths, and unrelated personal context.

## Reusable Technical Ideas

### Tightening Order Relations

Public work such as ThinerDAS's `novice-mota-ai-lab` is a useful reference for
deriving order constraints from truncation and gradually tightening baseline
damage. The important idea is to expose implicit partial orders in a route so
the search space becomes the linear extensions of a partial order rather than a
full permutation.

- Preserve action ids and predecessor relations in the IR.
- Extract stable partial orders from candidate routes.
- Support both hard and soft order constraints to avoid pruning the optimum too
  early.

### Decision Diagrams

Exact, restricted, and relaxed decision diagrams map naturally to Mota route
optimization.

- Exact DD: expands the full action sequence and may prove optimality, but can
  grow exponentially.
- Restricted DD: limits width and keeps strong nodes, which is useful for fast
  high-quality feasible routes.
- Relaxed DD: merges states and can provide a bound for judging how far the
  current best route may be from optimal.

The first implementation target should be restricted DD / beam search. Later
work can add state merge rules and use relaxed DDs as bound estimators.

### Randomized Local Search

Random search, simulated annealing, pair swaps, segment moves, accept-if-better
steps, cooling schedules, and time-window shaking are useful as route generators
and local-structure escape tools.

- `solvers/random`: produce diverse seed routes.
- `solvers/anneal`: support action swaps, segment moves, and local reorder.
- `solvers/window`: keep most nodes in local time windows while allowing branch
  nodes to move globally.
- Benchmarks should fix random seeds and record route distributions, best score,
  memory, and elapsed time.

### Route Fusion

Multiple good routes can be fused by extracting common order relations, then
searching the remaining uncertain region. This can be fast and memory-friendly
when routes are similar.

Future work should add majority thresholds, conflict detection, transitive
reduction, and soft-order weights. A fused search must still allow local
unlocking so the shared route structure does not permanently hide a better
choice family.

### Large Cycles And Local Optima

Large-cycle breakpoints can shift abruptly, and local reorder can have limited
benefit. Benchmarks should record not only final HP or score but also topological
choices such as loop breakpoints and branch switches.

A route-diff tool should show where two routes differ in partial order and
resource bottlenecks. Large-cycle actions likely need larger neighborhood
operators than adjacent swaps.

### Special-Structure Algorithms

Some narrow tower structures can reduce to scheduling, matching, or flow
problems. These reductions usually require strong assumptions, such as identical
item effects, initially reachable monsters, or each monster guarding one
homogeneous reward.

The general solver should keep a `structure_detectors` layer. When a local
subproblem satisfies a special contract, it can call scheduling, matching, or
flow algorithms. Those algorithms should not be silently applied to ordinary
towers with arbitrary order restrictions.

### Human-Readable Solving

"Find the best route" and "explain the route like a player" are different
problems. The solver should emit evidence such as required resources, threshold
monsters, door bottlenecks, and resource debt. A later explanation layer can read
that structured evidence instead of guessing from raw route text.

## Import Rules

- Keep raw private discussions outside the repository.
- Commit only extracted technical themes, public links, and reproducible
  experiment numbers.
- Remove participant identifiers, private group names, images, cache paths,
  and unrelated chat before any note is committed.
