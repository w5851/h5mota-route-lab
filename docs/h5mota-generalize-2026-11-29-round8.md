# h5mota 泛化测试：第 7 轮（2026-11-28 凌晨）

## 一句话

闭环规划器（每步重 dump → 重建模型 → 短 A* → 只走第一步）**第一次在真引擎里完整跑通了
"按模型计划执行"**：`1minute` 连做 5 个计划动作（开门/杀怪/再开门/再杀怪）全部成功，
之后模型无解时切贪心兜底又走了 4 步，最终 hp=105。

## 1. 本轮修的 bug（都是"模型凭空多东西/少东西"）

| bug | 现象 | 修法 |
|---|---|---|
| 钥匙存在 `tools` 里 | `1minute` 捡到黄/蓝钥匙后，模型仍认为 0 把（引擎把钥匙放在 `items.tools`） | `initial.ky/kb/kr` 同时读 `items.keys` 和 `items.tools` |
| 执行器不捡钥匙就冲门 | 模型计划第一步是 `blueDoor(8,10)`，执行器直接走过去，没钥匙 → 门不开 | 闭环里每轮先"把当前可达道具全捡掉"再规划 |
| 英雄站在 blocker 格上 | `startComp = -1` → `applyItems(-1)` 崩 | `startComp<0` 时按最近自由格兜底 |

## 2. 1minute 实机日志（第一次真正"照计划走"）

```
[plan 1] 模型终局=36 下一步=door:blueDoor(8,10)   -> 开成（消耗蓝钥匙）k=1/0 pick=1
[plan 2] 模型终局=36 下一步=enemy:yellowGateKeeper -> hp 400→240, k=2/0
[plan 3] 模型终局=36 下一步=enemy:greenSlime       -> hp 390→257
[plan 4] 模型终局=36 下一步=door:yellowDoor(7,4)   -> 开成
[plan 5] 模型终局=36 下一步=enemy:skeleton         -> hp 407→182
[fallback 1] 贪心 door:yellowDoor(4,1)   -> hp 332 def 21
[fallback 2] 贪心 wall:water(0,1)        -> hp 332 atk 21 def 22
[fallback 3] 贪心 enemy:yellowGateKeeper -> hp 224
[fallback 4] 贪心 enemy:greenSlime       -> hp 105
[STOP] 模型无解且贪心也没有合法动作
```

`1minute` 记录 82，本次实机到 105 但**没通关**（到不了 boss）。

## 3. Orange3（唯一模型超记录的塔）

闭环一开局就"模型无解"，退回贪心后血从 1000 掉到 1 阵亡。原因是该塔敌人会追人 +
我加的"先捡道具"会让它在危险区域乱走。结论：**追人怪塔要单独处理**（捡道具也要带风险判断）。

## 4. 现状

| 塔 | 记录 | 模型 | 实机最好 |
|---|---|---|---|
| Orange3 | 52 | 304 | hp 1（阵亡） |
| 1minute | 82 | 36 | hp 105，未通关 |
| MMSingle | 120 | 无解 | hp 288 |
| GhostTower2 | 234 | 76 | 未回放 |

## 5. 下一轮

1. 捡道具要加"路径风险"：只捡安全路径上的（追人怪塔尤其重要）
2. 1minute 已经能按计划走 5 步，差的只是后半段资源——把 `PLAN_MS` 提到 8s、并让兜底更保守
3. 目标塔优先级：1minute（记录 82，只差最后一段）> GhostTower2 > Orange3
