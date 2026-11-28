# Documentation Index

This directory separates durable research context from active implementation records.

## Start Here

- [本机 dsh 接班入口](dev/active/2026-11-28_dsh-local-handoff.md)：W 的历史与数据、本机路径和启动方式。
- [ds 跨塔任务单](dev/active/ds-mota-next-run.md)：原版自动回放、交付格式、换塔条件；[长期分工](research/ds-mota-workflow.md)。
- `dev/active/2026-05-27_route-solver-mvp.md`: active task list and append-only execution record for the current route-solver line.
- `research/algorithm-map.md`: solver and algorithm option map.
- `research/h5mota-scope.md`: supported and unsupported H5Mota semantics for the first milestones.
- `research/anonstory-route-algorithm-plan.md`: current AnonStory route-search strategy and negative/positive evidence.

## Directory Policy

- `dev/active`: executable work plans and current implementation records.
- `research`: analysis notes, engine semantics, tower-structure studies, and algorithm design context.
- Generated reports belong in `target/`, not in `docs/`.
- Keep long experiment transcripts append-only when they are evidence for later decisions; add a short summary near the top when a document becomes hard to scan.

## Current Research Fixtures

- `Shadow001`: small public conversion-tower benchmark.
- `AnonStory`: complex local fixture for runtime alignment, deterministic replay, and restricted route-search diagnostics.
