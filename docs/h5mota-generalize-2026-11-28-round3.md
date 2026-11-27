# h5mota 泛化测试：第 2 轮（2026-11-28）

## 一句话结论

搜索侧这轮换了三种新算法（随机 rollout / MCTS / **枚举钥匙用法**），
用**引擎真值伤害表**重跑了全部 88 座塔：唯一还能"自算 > 记录"的静态塔是
`putongdancengta`（209 vs 41）、`extremeSimply`（302 vs 104）、`MMSingle`（334 vs 120），
但**回放仍未通关**——卡在两个真实机制上（见第 4 节），所以本轮依旧没有任何已验证分数。

## 1. 这轮修正的模型错误

| 现象 | 真相 | 修法 |
|---|---|---|
| `walk_<塔>.json` 明明是空图（游戏没开起来时录的），却被当成可走性覆盖 | 覆盖文件会污染模型，让墙变成地板 | 生成时若 `floorId` 为空直接拒写；加载时校验"完整网格 + 至少一格 noPass"，否则忽略 |
| 开局卡死在 `event=action`（`number` 塔） | 有些塔开场是 **choices 选项**，单按 Enter 选不中 | 每 3 次 Enter 补一次 `ArrowDown`，每 5 次补 `Space` |
| 岩浆/毒沼格 | 踩上去掉血（`core.values.lavaDamage` / `poisonDamage`），引擎里 `noPass=false` | 分类成 `hazard`，模型里当"不能走"，回放跳过比对 |
| 自定义道具（`book` 等） | 效果写在塔自己的 `items_*` 里，扣血/加属性都可能 | 回放时**向引擎学习**：踩上去后读引擎的实际 hp/atk/def 并写回期望值（`[LEARN]`） |
| 战斗结算异步 | 位置先变、掉血后到，第 3 次输入才结算 | 进怪格后等 hp 变化（最多 40 次 Enter），不再用"状态稳定"判断 |
| 走到连通块远处格子再撞 blocker | 连通块可能"绕"，站在 (6,7) 也撞不到 (9,11) 的怪 | 支付前只取**紧挨 blocker 的格子**（曼哈顿距离 1），按距离排序 |

## 2. 新增的三个求解器

- `lib/rollout.mjs`：价值密度贪心 + 抖动，多次重启。宝石价值用**动态估值**（`+1 atk/def` 能压低多少 boss 伤害），比固定权重靠谱。
- `lib/mcts.mjs`：UCT 树搜索，孩子 = 一次付费，模拟 = 上面的贪心。
- `lib/enumerate.mjs`（目前最强）：钥匙/镐的用量很少，**直接枚举"开哪些门、砸哪些墙"**，
  每种组合里按"当前伤害最小优先"逐个清怪、进新区就拾取，最后校验 boss 是否可达且可打。
  AppleHut 46999 种组合 0.8 秒跑完（`trials` 次随机重排）。
- `lib/prune.mjs`：门/墙计 1、敌人计 0 的"到 boss 最少付费数"，剩余钥匙+镐不够就直接剪枝。
- `lib/astar.mjs` 新增 `KEY_SIMPLE=1`：状态键去掉已付 blocker 集合（连通块少的塔状态数从百万级降到几千）。

## 3. 批量结果（88 座有真值伤害表的塔）

| 塔 | 记录 MAX | 自算 | boss 伤害 | 状态 |
|---|---|---|---|---|
| MMSingle | 120 | 334 | 896 | 回放未通过 |
| extremeSimply | 302 vs 104 | 302 | — | 回放未通过 |
| putongdancengta | 41 | 209 | 0 | 回放走到 boss 前，hp 44，未通关 |
| Orange3 | 52 | 304 | — | 该塔敌人会**追人**（实测 redWizard 走一步后换格），静态模型作废 |
| number | 126 | — | 2294 | 同样有追人怪（brownWizard 移动） |
| AppleHut / BlueTower / GhostTower4 / DD459No2 | — | 无解 | — | 真值表下搜索穷尽仍无路线 |

**重要教训**：上一轮"4 座塔超过记录"（Orange3/number/GhostTower4/whitechicken2）全是**公式伤害**算出来的假象；
换成引擎真值表后全部消失。伤害必须来自 `probe_dmg`。

## 4. 回放卡点（下一步）

1. `putongdancengta`：走到 boss 前 hp=44（模型以为 52），boss 那一步的走位也没对——
   因为路线里 `redSlime(7,4)` 那一步的可走区域在模型里没连通（枚举器仍会把"钥匙在门后"的情况放宽），
   需要在回放前用**引擎实际可走性**重算一遍区域。
2. 追人怪塔（Orange3/number）：要么给模型加"敌人会动"，要么改成**闭环回放**——
   每走一步读引擎真实状态、现场重规划，而不是照着静态路线走。

## 5. 工具清单（本轮新增）

```
lib/rollout.mjs  lib/mcts.mjs  lib/enumerate.mjs  lib/prune.mjs
route_rollout.mjs  route_mcts.mjs  route_enum.mjs
batch_enum.mjs  batch_solve3.mjs  find_freewin.mjs  check_dynamic.mjs  dump_graph.mjs
engine/probe_many.mjs（批量导出真值伤害表，88 座 ~40 分钟）
engine/replay_route.mjs（按 route_<塔>.json 逐步回放 + 学习未知道具）
engine/probe_items.mjs  engine/probe_enemy_move.mjs  engine/probe_battle{,2,3}.mjs
```

## 6. 下一轮计划

1. 回放前先用 `verify_walkable` 的引擎掩码 + 枚举结果做一次"引擎侧可达性"校验，避免路线不可执行；
2. 把 `enumerate` 的钥匙扣减做严格（现在是上界放宽），并让它输出"支付顺序"而不是集合；
3. 三个候选塔（MMSingle / extremeSimply / putongdancengta）逐个回放到通关；
4. 追人怪塔改用闭环回放（每步重规划）。

## 7. 写完上一节之后的追加修正

- 枚举器原来的"钥匙用量"是**上界放宽**（只校验总量、不扣减），会给出根本执行不了的路线。
  现已改成在连通扩张时**按顺序真实扣钥匙/镐**，扣不起就判死。
  `putongdancengta`（72 扇门、18 个连通块）在严格模式下从"209"变成无解 —— 之前那条 209 是假的。
- `putongdancengta` 的 boss `vampire`：5/5 伤害 **-1（打不过）**，20/20 才是 0。
  所以那座塔必须先把属性堆到 20/20 才可能赢，不是"走到就行"。
- 引擎在"打不过的怪"面前**直接拒绝移动**（hero 不动、无战斗、无事件），
  回放里表现为 `up -> 同一格`；这类情况必须判成"此路不可行"，不是"卡住"。

