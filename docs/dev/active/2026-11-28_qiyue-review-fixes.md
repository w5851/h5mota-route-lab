# 七月火山：review 缺陷修复（2026-11-28 第十三轮，run-id `qiyue-fix-20261128`）

本轮处理 2026-11-28 review 指出的四处缺陷。**先收回一条旧结论**：第十二轮“血量无限也只能到 13 攻”
是错的——当时 `ignoreDamage` 没有绕过“这一战会打死我”的合法性检查，实验根本没测到无限血。
修复后同样的搜索直接到 **atk 22**，那条瓶颈判断作废。

## 1. 商人漏模（`lib/qiyue-merchant.mjs`）

`floors.min.js` 里 `events["6,14"]` 和 `events["6,0"]` 是同一个老人脚本，四个选项：

| 选项 | 效果 | 计数 |
|---|---|---|
| 黄钥匙 2 金币 | `money-2`，`item:yellowKey+1` | **+1**（拿钥匙触发 afterGetItem） |
| 蓝钥匙 4 金币 | 同上（blueKey） | +1 |
| 红钥匙 6 金币 | 同上（redKey） | +1 |
| 200HP 5 金币 | `money-5`，`status:hp+200` | **0**（只改 hp） |
| 离开 | `exit` | — |

脚本末尾还有 `{type:"revisit"}`，所以**可以反复买**。搜索里新增 `merchant` 动作：按键出选项、
付钱、拿货、勇士不移动；只有钱够的选项才进候选。起始位置 (7,14) 的左边就是 (6,14)，
所以开局 5 金就能换一把黄钥匙或 200 血。

## 2. `coin` 语义（`functions.js:279` 原文）

```js
if (core.hasItem('coin')) money *= 2;
```

即**持有时战斗金币翻倍**，不是一次性 +1 金。模型改成 `earned = enemy.money * (hasCoin ? 2 : 1)`，
`coinBit` 由 `makeSearchWorld` 从道具表里取。

## 3. 寻路把整条动作丢掉

原实现每个 (格, 朝向) 只留一个标签（先比血耗、再比跳跃数），于是“跳过去省血但要两双鞋”的路线会
把“走过去多花血但不用鞋”的路线挤掉；鞋子一不够，整个动作就被拒绝。

现在 `expandQiyue` 同时算两份 Dijkstra：允许跳跃的和**绝不跳跃**的；`arriveAt` 先按
`jumps <= state.shoes` 过滤，再挑血耗最低的；打平时保留不花鞋的那条。

另外顺手修了一个会让搜索挂死的隐患：`huoshan` 很低而 `range` 很大时领域公式给负值（引擎里等于回血），
负权会让 Dijkstra 无限松弛——现在按 0 截断。

fixture（`test/qiyue-remediation.test.mjs`）钉住：1 双鞋时给出走路方案、0 双鞋时仍给出走路方案、
两条路同价时保留不花鞋的那条。

## 4. 排序符号反了（`lib/qiyue-search.mjs` 优先级）

堆取最小值，所以“坏”必须是正项。旧代码把 `volcanoCost`、`hpGap`、`access2` 的宝石距离都写成负项，
等于优先取“火山更高、血更少、离宝石更远”的状态。改成 `toGo*1e6 + volcano + hpGap*1e4 - hp*10 - money*100`
之后，**同预算下 atk 从 12 涨到 22**：

| 配置 | atk | def | hp | 金 | 动作 | 摊位 | 首个宝石 | 剑/盾 | 商人 |
|---|---|---|---|---|---|---|---|---|---|
| `stats` 80k/20k | **22** | 13 | 791 | 1 | 69 | 19 | 第 2 步 blueJewel（HP1300 金1） | `sword1@61` | 3 |
| `access` 150k/20k | 15 | 14 | 276 | 12 | 82 | 17 | 第 10 步 redJewel | — | **16** |

`access` 那档买了 **16 次商人**——上一轮“打不开地图”的结论也要打折：早期换钥匙才是正确的开图方式。

## 5. 验收器放过缺步（`qiyue_verify.mjs` schema 2）

新增四项机器检查，任一不满足即 `complete: false`：

1. `stepCountMatches`：录像步数 == 计划键数；
2. `finalStateMatches`：末状态逐字段（位置/HP/攻/防/金/cishu/huoshan）；
3. `noFailedSteps`：没有失败/中断步；
4. `allSnapshotsPresent`：每个动作边界都有引擎快照。

反例已复现：把上一轮认可的 151 步录像截到 150 步，旧版仍 `complete: true`，新版
**`complete: false`**（`stepCountMatches` / `finalStateMatches` / `allSnapshotsPresent` 三项失败，
`finalDiffs: hp 832 != 637, money 35 != 39, cishu 3 != 4`）。

## 复现

```powershell
# 缺陷回归
node --test tools/h5mota-generalize/test/qiyue-remediation.test.mjs
# 排序修复后的同预算搜索
node tools/h5mota-generalize/qiyue_search.mjs --pops 80000 --beam 20000 --beam-per-stat 25 --hp-floor 250 --heuristic stats --sweep 80 --out target/claims/qiyue-fix-20261128/a.json
node tools/h5mota-generalize/qiyue_search.mjs --pops 150000 --beam 20000 --beam-per-stat 25 --hp-floor 250 --heuristic access --sweep 80 --out target/claims/qiyue-fix-20261128/b.json
# 验收器：截断录像必须失败
node tools/h5mota-generalize/qiyue_verify.mjs --candidate target/claims/qiyue-search-20261128-j/candidate-a.json --probe target/claims/qiyue-review-20261128/probe-truncated.json --out target/claims/qiyue-review-20261128/verify-truncated-hardened.json
```

## 6. 商人在原版执行器上对账通过

计划里新增 `chooseN` 记号（先按方向键触发出选项，再按数字键选第 N 项），探针 `probe_counter.mjs`
也支持了它。用 `a3.json` 的前 6 个动作（含第一次购物）回放 12 键：

`up, right, jumpUp, left, right, down, down, down, left, down, left, choose1`

原版终局 = **HP 1401 / 攻 10 / 防 11 / 金 1 / cishu 1 / huoshan 1**，与模型逐字段一致
（`complete: true`，四项验收全过）。这条对账直接钉死了两件事：商人可以原地买、买钥匙会 +1 计数。
