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

**已落地**（`lib/tower.mjs` / `lib/model.mjs` / `lib/search.mjs`）：

1. `arrowDirOf()` 先看 `cannotOut` 里唯一没被禁的方向，退回 `cannotIn`；`buildModel` 把这类格判成 `kind: "arrow"` 的 blocker，不再并进连通块；
2. blocker 上记 `arrow = {from, to}`：`from` 是箭头背后那一块，`to` 是正前方那一块；
3. `searchRoute` 只允许「`from` 已到达 且 `to` 未到达」时跨一次，不耗钥匙/镐、不吞相邻侧块——等价于单向边，跨过之后不会再从前方跨回来；
4. 回归测试：`test/route-model.test.mjs` 的「an arrow blocker is crossed forwards only」用合成图正反两向断言，另有数据测试断言实机快照里 (7,5) 是 `arrow`/`right`，(6,5) 侧是 `from`、(8,5) 侧是 `to`，两侧没有并成同一块；
5. 实测录像对账：`route_model.mjs` 也按同一规则判定走位（站在箭头格上只能按箭头方向）。

箭头修好后用同一份快照重跑：`route_search.mjs MagicLampTower2 6 0` 从「无解」变成 17 步、自算 8 HP（`target/ds-work/route_MagicLampTower2.json`），路线里出现了 `a:arrowLeft(2,10)`、`a:arrowLeft(3,0)`——模型开始会走箭头了。

## 第二次分歧：`light` → `darkLight`（亮灯改图）

把这条 17 步路线丢进实机（`play_plan.mjs --mode 1`）时，第 1 步收集道具后就无路可走。诊断输出把原因钉死了：

| 项 | 值 |
|---|---|
| 英雄位置 | (5,9)，刚捡走 `bluePotion` |
| 目标 | `bluePriest` (3,7)，模型认为可从 (6,6) 那一块打 |
| 英雄四邻 | (6,9) bat 可打、(4,9) yellowDoor、(5,10) bluePriest、**(5,8) `darkLight` noPass=true** |

`probe_light.mjs` 单独测了这一格：

| 观测 | 结果 |
|---|---|
| 站上之前 | (5,8) = `light`，`noPass=false` |
| 站上去之后 | (5,8) = **`darkLight`，`noPass=true`**（地图只改这一格） |
| 无输入等待两次 | 位置不动（不会自己推人） |
| 从 (5,8) 走到 (5,9) | 可以离开，但 (5,8) 保持 `darkLight`，**回不去** |

即：`light` 是**一次性单向消耗格**——踩上去就变成墙，能顺着走一格离开，但之后再也过不去。模型把它当普通地板，于是给出「先进口袋再出来」的路线，实机直接把人封死。这也解释了 W 那轮在 (1,8) 反复无解：不是搜索宽度不够，是图在走的过程中变了。

## 失败样例（按任务单格式）

`target/claims/mlt2-route-20261128-a/`（`plan.json` = 模型的 17 步 + boss、`model-route.json` = 搜索自算分）。共同起点：模式 1（`flag:jj=1`）、开局 1000/10/10 @ (6,6)。最短输入：先捡 (6,4) 黄钥匙、(6,5) 镐、(5,7) 炸弹、(5,9) 蓝血瓶，然后向 (3,7) 走。

| 动作序号 | 楼层/坐标 | 按键 | 模型预期 | 实机结果 | 必要旗标/资源 |
|---|---|---|---|---|---|
| 1–? | MT1 (6,6)→(6,4)→(6,5)→(5,7)→(5,9) | 方向键若干 | 同一连通块内随便走，捡完再打 | 捡完 (5,9) 后回程被 (5,8) 挡住 | `bluePotion` 已捡；`light` 已变 `darkLight` |
| 下一步 | MT1 (5,9) | `上` | 回到 (5,8) 继续去 (3,7) | 被拒，(5,8) `noPass=true` | — |

结论：这一步属于**修正**（模型需补 `light` 语义），不是换塔。下一步实验已明确：把 `light` 建模成「一次性可通行、踩过即变为实心」的消耗格（在 `darkLight`/`light` 这类 id 上按 `canPass` 变化判），并让 `route_model.mjs` 同步——否则任何穿过灯格的路线都无法对账。

## 复现

```powershell
node tools/h5mota-generalize/capture_runtime.mjs MagicLampTower2 --out target/ds-runtime/MagicLampTower2
node tools/h5mota-generalize/dump_runtime.mjs target/ds-runtime/MagicLampTower2 --out target/ds-work/runtime_MagicLampTower2.json --mode 1
node tools/h5mota-generalize/route_search.mjs MagicLampTower2 6 0
node tools/h5mota-generalize/probe_arrow.mjs target/ds-runtime/MagicLampTower2 --out target/claims/mlt2-arrow-20261128-b --mode 1 --arrow 7,5
node tools/h5mota-generalize/probe_light.mjs target/ds-runtime/MagicLampTower2 --out target/claims/mlt2-light-20261128-a --mode 1
node tools/h5mota-generalize/play_plan.mjs target/ds-runtime/MagicLampTower2 --plan target/claims/mlt2-route-20261128-a/plan.json --out target/claims/mlt2-route-20261128-a --mode 1
```

`arrow-probe.json` / `light-probe.json` 分别记录：所选模式与开局旗标、13×13 图例、箭头格与灯格的元数据、每次按键前后的位置、无输入读数、地图逐格 diff（`light|false → darkLight|true`）。

**难度口径**（2026-11-28 定）：塔若开局列难度，一律只打**最高难度**（榜单通常只统计最高难度）；开局 `choices` 的「模式」是改图事件，另算——必须单独记录模式编号与它触发的 `hide`/`setBlock`，不能跨模式复用同一张图模型。
