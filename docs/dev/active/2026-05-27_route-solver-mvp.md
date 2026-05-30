# Route Solver MVP

## 背景与目标

建立经典 H5 魔塔路线求解项目的最小可验证框架。第一目标不是一次性解决全站塔，而是完成“数据转 IR -> 确定性模拟 -> baseline/beam -> benchmark”的闭环。

## 范围

- 经典 H5Mota 数据适配。
- 基础状态模型与动作模型。
- 给定路线的模拟与失败原因。
- baseline solver 与 beam/restricted DD 雏形。
- 外部算法讨论启发整理为研究文档。

## 非范围

- 任意 H5Mota 插件完整解释。
- 自动生成塔。
- 证明大型塔最优。
- 直接读取 非公开讨论缓存或非公开讨论内容。

## 任务分解

- [x] 创建 `<repo>` 目录骨架。
- [x] 创建 Rust workspace、核心模型 crate、solver crate、CLI 入口。
- [x] 创建 TypeScript H5Mota adapter 占位。
- [x] 写入外部算法讨论启发摘要、算法地图和 H5Mota 范围说明。
- [x] 为 `mota-core` 增加 V1 可执行动作模拟：转换塔打怪路线。
- [x] 定义 route JSON schema，并让 CLI 读取 adapter 生成的 IR。
- [x] 实现 `Shadow001` 纯攻击转换塔精确 assignment solver。
- [x] 实现 TypeScript adapter：读取 H5Mota 工程 JS 并导出 V1 IR。
- [ ] 实现路线评估报告：final hp、resource debt、失败动作。
- [ ] 增加 benchmark 目录和固定种子实验配置。
- [ ] 增加 route diff：共同偏序、冲突偏序、关键断点。

## 执行记录

- 2026-05-28: `h5mota-adapter replay-route` 增加 `--debug-actions`，可输出指定动作的 before/after 状态快照与战斗伤害细节。该功能推进了路线评估报告，但 AnonStory replay 仍为 non-exact，因此主任务暂不标记完成。

## 验收标准

- `cargo test` 通过。
- `cargo run -- --smoke` 输出 baseline 路线。
- 一个最小 JSON 塔能被 CLI 读取并模拟。
- 文档能说明当前支持范围和不支持范围。
- 任意 solver 输出都能被 simulator 复验。

## 风险与回退

- Rust 工具链当前不在 PATH：先保留标准 Cargo 项目文件，待工具链恢复后编译校验。
- H5Mota 插件语义复杂：第一阶段把无法解释的事件标成 unsupported，不伪造支持。
- 偏序融合可能过度剪枝：先用软约束和可回滚策略，不把多数关系默认当绝对真理。
