# h5mota 泛化测试：第 9 轮（2026-11-28 凌晨）

## 一句话

**第一次拿到"模型 / 引擎 / 榜单"三者齐全的通关证据**：`1minute` 全流程实机通关，
终局 HP = **82**，与榜单 MAX **相等**（不是破纪录，但链路完全打通）。
本轮还挖出两个会让模型**系统性低估**的真实机制：剑/盾/超级药水 与 greenGem 加的是 mdef。

## 1. 通关判定修正（重要）

这个引擎版本**没有 `core.status.win`**。打死 boss 之后的表现是：

```
core.status.gameOver = true,  hero.hp = 82,  事件 = text（通关对话）
```

所以判定改成 `gameOver && hp > 0`。之前所有"没通关"的判断都是错的。

## 2. 1minute 完整体打通（记录 82）

```
[plan 1..10] 模型终局=36 → 82
  blueDoor → yellowGateKeeper → greenSlime → yellowDoor → skeleton[BOMB]
  → yellowDoor(8,1) → water(10,2) → yellowDoor(4,1) → greenSlime(11,6) → redKing[BOSS]
终局: hp=82 atk=22 def=24  win=true
```

真值表核对：`redKing@22,24 = 720`；实测 802 − 720 = 82 ✅

`livemodel_1minute.json`：`{"win":true,"hp":82,...}` —— 这是第一份完整证据。

## 3. 两个"模型低估"的机制（本轮最大收获）

### (1) 通用道具效果：剑/盾/超级药水

`1minute` 地图上有 `sword5 / shield5 / superPotion`，而模型原来把它们当 0：

| 道具 | 引擎效果 | 模型原来 |
|---|---|---|
| `sword5` | `atk += 2` | 0 |
| `shield5` | `def += 2` | 0 |
| `superPotion` | `hp *= 2` | 0 |

修法：把 `core.material.items[*].itemEffect` 的**源码字符串**存进运行时快照，
模型里用一个假 `core` 跑一遍拿到增量（`hp/atk/def/mdef` + `*= N` 乘子）。
以后任何自定义道具都能自动覆盖。

### (2) greenGem 加的是 mdef，不是 def

模型原来把绿宝石算成防御，会让"防御流"凭空变强。已改成 mdef（不参与物理伤害计算）。

## 4. 1minute 的结论：这座塔饱和了

加了通用道具效果后重算，模型最优**仍然是 82**（pops 223k），与榜单 MAX 完全一致。
也就是说这座塔的最优解就是 82，**不可能再高**，必须换靶子。

## 5. 下一轮

1. `FORCE=1 dump_many --all` 重导 96 座塔的运行时快照（带 itemEffects），
   再跑 `batch_v4`：**剑/盾/超级药水会让一批塔从"无解"变成"有解"**
2. 出解后优先挑 `model > 记录` 的塔走闭环规划器 + 真值回放
