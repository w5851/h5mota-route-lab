# Research Notes

Research notes capture reusable reasoning, engine semantics, and algorithm design constraints.

## Core Notes

- `algorithm-map.md`: solver families and when they are appropriate.
- `h5mota-scope.md`: semantic support boundaries for the project.
- `h5mota-public-project-structure.md`: public H5Mota project layout observations.
- `anonstory-structure-analysis.md`: AnonStory tower structure and fixture notes.
- `anonstory-engine-semantics-for-evaluator.md`: official-runtime semantics that the evaluator must respect.
- `anonstory-route-algorithm-plan.md`: current route-search plan and evidence trail.
- `pokemon-demo-route-search-analysis.md`: PokemonDemo route-search experiment notes.
- [华夏之战工程 Recon](huaxia-tower-recon.md)：huaxia 的楼层图、升级曲线、`item_ratio` 道具倍率、NPC 商店与工具适配现状。
- [宝可梦塔：357 路线、上界与跨塔工具](pokemon-dsh-route-audit.md)：dsh 改进的复核、可重现实验和工具使用边界。
- [魔塔泛化：ds 搜索并自动验真，Astra 研究提分路线](ds-mota-workflow.md)：分工、自动验收包和换策略的条件。
- `route-optimization-discussion-notes.md`: public-safe route optimization discussion summary.

## Writing Rules

- Keep source-of-truth conclusions close to the top when possible.
- Link to generated artifacts by path, but keep the artifact files in `target/`.
- Distinguish accepted route evidence from diagnostic model signals.
