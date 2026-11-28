# 《神灯塔2》箭头逐格实测：只限方向，不自动推人

任务单第二项的第一个必需实验（「对一格代表性箭头，记录真实按键前后位置、无输入等待后的第二个位置、当前格出向限制、目标格入向限制及事件」）。产物在 `target/claims/mlt2-arrow-20261128-a/`（第一次，入口方向被自己的过滤条件跳过）与 `target/claims/mlt2-arrow-20261128-b/`（有效）。

## 模式与开局（先确认，不是猜）

三种模式是开局「action」事件里嵌套的 `choices`，不是难度按钮（`data.main.levelChoose` 是空数组）。选第 1 项即「消除蓝块」：

| 模式 | 旗标 | 上方 boss (6,0) | 下方 boss (6,12) |
|---|---|---|---|
| 消除蓝块 | `flag:jj = 1` | `E352` 巨型史莱姆（不可炸） | `poisonZombie` 紫影（不可炸） |
| 消除绿块 | `flag:jj = 2` | `magicMaster` 大法师 | `redKing` 红衣魔王（可炸，炸后无法通关） |
| 闪现模式 | `flag:jj = 3`、`item:jumpShoes`、`flag:wuxian` | `vampire` 吸血鬼 | `redGateKeeper` 红卫兵 |

「消除蓝块」生效后，33 个蓝块格被 `hide(remove)` 移除，引擎把这些格记进 `hero.flags.__disabled__.MT1`；所以**模式必须建模成「开局就改图」，不能当成普通难度**。本轮实测后的地图（`.` 空，`#` 实心，`i` 道具，`E` 怪，`A` 箭头，`D` 门，`w` 可破墙）：

```
wi.A.iEwiwiDi
E.wiwD.wE.w.E
iDiE.iE.w.wiw
..w?i.w.i..E.
wiE.wEiwE.w.i
E.DiE.iA.D.Aw
iwiww..w.wiiD
D.EE.iEiE.wE.
wEw.w?w.wEwwi
i.w.DiE.Di..E
D.AiwE.w.w.Di
iw.E.iDiEiEi.
iEiw.wE..ww.i
```

## 一格代表性箭头：`arrowRight` @ (7,5)

元数据：`cannotIn: ["right"]`、`cannotOut: ["up","down","left"]`。相邻格：(7,4)=`autotile7` 实心、(7,6)=`autotile5` 实心、(6,5)=道具 `pickaxe`、(8,5) 空地。

| 实验 | 真实按键 | 前 | 后 | 结论 |
|---|---|---|---|---|
| 从左侧进入 | (6,5) 按 `右` | 6,5 朝上 | **7,5 朝右** | 可以进入 |
| 从右侧进入 | (8,5) 按 `左` | 8,5 朝右 | 8,5 朝左（格没动） | **被拒**（只转向） |
| 踩上后不给输入 | 无 | 7,5 | 7,5（1.5s 与 3.0s 两次读取） | **不自动移动** |
| 站在箭头上按 `上` | `上` | 7,5 | 7,5 | 被拒（`cannotOut` 生效） |
| 站在箭头上按 `右` | `右` | 7,5 | 8,5 | 放行 |

因此引擎的真值语义是**只限方向**：

- 进入方向必须是箭头方向（`cannotIn` 里列的是「不能从该侧进来」，投影到按键就是「除箭头方向外的按键都被拒」）；
- 踩上后**不会**继续移动，`pushedWithoutInput = false`；
- 离开方向也只能是箭头方向（`cannotOut`）。

## 对模型的要求

上轮 `livemodel_MagicLampTower2.log` 卡在 hero=(1,8)、「模型无解 → 贪心 enemy:bat(6,9)」反复 25 次。现在能解释其中一类偏差：运行时快照里箭头格 `noPass=false`，而 `lib/model.mjs` 只按 `cls`/`canBreak`/`canPass` 分类，于是把箭头当**双向空地**并进连通块——模型因此允许「逆着箭头走过去」，实机一按就被拒，于是「下一步走不到」。

正确的落地方式（下一步）：

1. 在 `buildModel` 里把 `cannotIn`/`cannotOut` 非空的格单列成 `kind: "arrow"` 的 blocker，记录 `arrowDir = cannotOut` 之外的那个方向；
2. 扩张时只允许从箭头**背后**的连通块跨到**前方**的连通块，且不消耗钥匙/镐（一次单向边，不允许逆向扩张）；
3. 用本页这 5 行实测做回归：同一局面下模型必须给出「从 6,5 按右进入 7,5、再从 7,5 按右离开」，且拒绝「从 8,5 按左进入」「在 7,5 按上」。

完成后再按任务单「让模型先通过这段路，再重跑该塔」；只加搜索预算不算新实验。

## 复现

```powershell
node tools/h5mota-generalize/capture_runtime.mjs MagicLampTower2 --out target/ds-runtime/MagicLampTower2
node tools/h5mota-generalize/probe_arrow.mjs target/ds-runtime/MagicLampTower2 `
  --out target/claims/mlt2-arrow-20261128-b --mode 1 --arrow 7,5
```

`arrow-probe.json` 记录：所选模式、开局旗标与 `__disabled__` 列表、13×13 图例、全部箭头格及其 `cannotIn`/`cannotOut`、每次实验的按键前后位置、两次无输入读数、`pushedWithoutInput`、被拒/放行的出向，以及本局原生输入的编码结果。
