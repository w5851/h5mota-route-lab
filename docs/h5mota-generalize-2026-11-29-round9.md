# h5mota 泛化测试：第 8 轮（2026-11-28 凌晨）

## 一句话

**第一次在真引擎里把一座塔从头打到 boss**：`1minute` 全程按模型计划执行 10 步，
终局 HP = **82**，与榜单 MAX **完全相等**（所以不算破纪录，但整条链路终于跑通了）。

## 1. 关键突破：炸弹要"按模型计划使用"

之前的偏差找到了：模型允许用炸弹替代战斗（`st.bomb--`），但执行器从来没真炸过，
于是模型以为"这一战不亏血"，实际执行却真打了——`1minute` 第 5 步就差了 225 点血
（正好是 `skeleton` 在 20/20 的伤害）。

修法：A* 在"用炸弹"时给状态打 `bombedNow` 标记，`reconstructPath` 能读出来，
执行器看到这个标记就 `core.useItem('bomb', x, y)` 真炸。

## 2. 1minute 全程实机日志（记录 82）

```
[plan 1] 模型终局=36  door:blueDoor(8,10)        -> 开成（k=1/0 pick=1）
[plan 2] 模型终局=36  enemy:yellowGateKeeper      -> hp 400→240, k=2/0
[plan 3] 模型终局=36  enemy:greenSlime            -> hp 390→257
[plan 4] 模型终局=36  door:yellowDoor(7,4)        -> 开成
[plan 5] 模型终局=36  enemy:skeleton(7,2)  [BOMB]  -> hp 407（没掉血，真炸掉了）
[plan 6] 模型终局=36  door:yellowDoor(8,1)        -> hp 557 def 21
[plan 7] 模型终局=36  wall:water(10,2)            -> hp 707 pick 0
[plan 8] 模型终局=82  door:yellowDoor(4,1)        -> hp 757 atk 21 def 23
[plan 9] 模型终局=82  enemy:greenSlime(11,6)      -> hp 652 atk 22 def 24
[plan 10] 模型终局=82 enemy:redKing(6,1) [BOSS]   -> hp 802 → 82（boss 伤害 720，与真值表一致）
```

真值表核对：`redKing@22,24 = 720`，实测 802-82=720 ✅

**结论**：模型自算 82、引擎终局 82、榜单 82 —— 三者齐全但**相等**，
按纪律不能算"高于榜单 MAX"，所以这座塔只能作为"链路已通"的证据，不能当作战果。

## 3. 其它塔的状态

- `Orange3`（记录 52、模型 304）：闭环第 1 步 `redWizard` 因为**怪会追人**已经挪走，
  第 2 步 `skeleton` 正常（1000→698），之后模型无解、贪心兜底把人打死了。
  结论仍然是：追人怪塔要"每步重规划 + 执行前校验目标还在"。
- `MMSingle`（记录 120）：模型无解，贪心到 hp 288。

## 4. 下一轮

1. 执行前校验目标是否还在（追人怪塔必须）
2. 换靶子：模型最优 = 榜单记录的塔（1minute）说明已饱和，要找"模型最优 > 记录"的塔；
   `Orange3` 仍是唯一候选，先修追人怪处理
3. 顺手把 `win` 判定做扎实（本轮 boss 打完 `core.status.win` 仍是 false，
   只有 `gameOver` 为 true，需要确认通关事件链）
