# Algorithm Map

本文把“经典 H5 魔塔路线最优解”拆成可实现的算法层。

## 问题建模

路线不是格子寻路，而是交互动作序列优化：

- 动作：打怪、拿物、开门、商店、触发事件、楼层跳转。
- 状态：hp、atk、def、mdef、钱、经验、等级、钥匙、flags、已完成动作。
- 约束：可达性、资源、剧情、门钥匙、前置动作、怪物伤害。
- 目标：最大化最终 hp 或最小化总伤害，也可扩展到资源债、路线长度、录像可验证性。

## 分层算法

### Baseline

- 固定顺序模拟。
- 贪心选择当前伤害最低或收益最高动作。
- 用于验证 IR 和 runtime，不追求最优。

### Beam / Restricted DD

- 每层选择一个动作，保留固定宽度的非支配状态。
- 是第一阶段主力算法。
- 需要状态支配规则：同等完成集合下 hp/资源更优者支配更差者。

### Random / Annealing / Large Neighborhood Search

- 生成多样候选路线。
- 操作包括节点交换、片段移动、局部窗口重排、大环断点改变。
- 输出喂给 route fusion。

### Route Fusion

- 输入多条高质量路线。
- 抽取共同偏序或多数偏序。
- 对剩余自由动作重新搜索。
- 需要冲突检测、软硬偏序分层、偏序放松策略。

### Relaxed DD

- 合并状态以获得乐观界。
- 用于判断当前可行解与理论界的 gap。
- 难点是设计不会过松的合并规则。

### Exact DD / Branch and Bound

- 在小塔或局部子问题上证明最优。
- 与 relaxed DD 界和 incumbent 路线结合。

### Special Structure Solvers

- 同质宝石/转换问题：可能转成调度、匹配、网络流。
- 树状或 series-parallel 依赖：可能有专门多项式算法。
- 普通塔不默认满足这些结构，必须先检测再调用。

## AnonStory 规模问题

`AnonStory` 的 `MT0..MT25` 第一分区应按“固定录像基线 + 窗口精确搜索 + 区域 beam/restricted DD + 外层大邻域搜索”处理。

详见 `docs/research/anonstory-route-algorithm-plan.md`。该样例不满足 Shadow001 纯转换塔契约，转换/匹配 solver 只能作为结构检测通过后的局部特化工具。

## 实验指标

- final hp / damage / resource debt。
- best gap：相对已知 best 或 relaxed bound。
- runtime、peak memory、explored states。
- 随机种子、beam width、DD width、邻域参数。
- route diff：关键偏序、大环断点、瓶颈动作。
