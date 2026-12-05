# 华夏之战（huaxia）原始工程 Recon

日期：2026-12-05

用途：记录用户在本地提供的 `huaxia.zip` 的工程结构、机制与工具适配现状，供后续拆塔/路线研究
和外部（网页版模型）协作时直接引用，避免重复解包和分析。

## 来源

- 本地压缩包：`D:\Desktop\huaxia.zip`（3.11 MB，216 个条目，其中 16 个目录条目）
- 压缩包根目录：`华夏之战`（ZIP 未设 UTF-8 标志，条目名按 GBK 编码；实际解析为 `华夏之战/...`）
- 解包位置：`examples/h5mota/huaxia/raw/`（git 忽略，见仓库 `.gitignore` 的 `examples/h5mota/*/raw/`）
- 解包后 200 个文件、约 7.5 MB；`project/` 1.2 MB，`_server/` 2.27 MB 编辑器，`常用工具/` 2.61 MB
  （`.exe`/`.dll` 打包工具），`libs/` 0.84 MB

## 版本与加载方式

- `main.js`：`useCompress = true`；`pureData = [data, enemys, icons, maps, items, functions]`；
  `loadList = [loader, control, utils, items, icons, maps, enemys, events, actions, data, ui, core]`
- 工程里**没有** `events.js` / `plugins.js`：所有事件写在楼层文件的 `events` / `afterBattle` /
  `changeFloor` 等字段里；`functions.js` 里是 `events.initGame`、`setInitData`、`ui`、`plugins.plugin`
- `data.firstData.version = "Ver 2.2"`（塔自报版本，不是引擎版本），`name = "huaxia"`，`title = "华夏之战"`
- 只有一档难度：`levelChoose = [["简单", "Easy"]]`
- `libs/` 支持 `breakArmor` / `counterAttack` / `purify` / `hatred` 等较新战斗语义（样板引擎 ≥ 2.10 一系），
  但未包含 `extensions.js`

## 规模

- 活跃楼层 15 个：`MT2`（起点，天圣原）+ `F1`–`F14`；`MT0` / `MT1` / `sample0`–`sample2` 是样板残留，
  不在 `data.main.floorIds` 里
- 敌人定义 64 个，道具定义 47 个，地图 tile 定义 188 个；全部活跃楼层都是 13x13
- 未压缩 `project/*.js` 共 26 个文件、约 147 KB

## 初始状态（`data.firstData.hero`）

- 姓名「阳光」，`lv=1`，`hp=1000`，`atk=20`，`def=10`，`mdef=0`，`money=0`，`experience=0`，钥匙全 0
- 起点 `MT2 (6,6)`，朝向 `up`；`hpmax=99999999` 但 `enableHPMax=false`（等于不封顶）
- `flags`：`enableLv` / `enableMDef` / `enableMoney` / `enableExperience` / `enableLevelUp` = true；
  `equipment=false`（本塔无装备系统）；`enableDebuff=false`；`bigKeyIsBox=true`
- `shops = []`：没有常规商店；`openShop` 事件只出现在样板楼层 `sample1.js`（不在活跃楼层里）

## 升级机制（核心，决定数值曲线）

按经验阈值触发，`effect` 直接改状态，全部用 `parseInt` 截断：

| 经验 | 称号 | 效果 |
| --- | --- | --- |
| 0 | 战士 | 初始 |
| 5 | 战师 | hp+10，atk/def/mdef ×1.25 |
| 15 | 大战师 | hp+100，×1.25 |
| 40 | 战魂 | hp+500，×1.25 |
| 100 | 战宗 | hp+1000，×1.25 |
| 260 | 战尊 | hp+2000，×1.25 |
| 500 | 战帝 | hp+5000，×1.25 |
| 1200 | 战圣 | hp+10000，×1.25 |
| 2800 | 半入仙骨 | hp+1000000，×1.25 |
| 5000 | 神魔修炼者 | atk/def/mdef ×10，hp = 1 |

要点：升级是乘性放大（攻防 mdef 每次 ×1.25、最后一档 ×10），配合 `parseInt` 截断，
**同一次升级里攻防的取整顺序、以及 `hp+…` 与乘法的先后都会改变终值**；
最后一档把血量打到 1，等于把「终局血量」从目标里抹掉，MAX 目标必须先定义清楚。

## 数值表（`data.values`）

- 宝石：`redJewel=1`，`blueJewel=1`，`greenJewel=7`（注意：绿宝石加的是**魔防**，不是生命）
- 血瓶：`redPotion=100`，`bluePotion=250`，`yellowPotion=500`，`greenPotion=8000`
- 剑/盾：`sword0..5 / shield0..5 = 0, 50, 150, 300, 600, 99999`
- 战斗参数：`breakArmor=0.9`，`counterAttack=0.1`，`purify=3`，`hatred=5`，`weakValue=5`
- 地形：`lavaDamage=100`，`poisonDamage=20`，`moneyPocket=500`（`moneyPocket` 道具在未压缩源里没有效果定义，见下）

注意：MT2 的地图上直接摆了 `sword1..sword5` 和 `shield1..shield5`，其中 5 档是 `99999`，
也就是说开局几步内就能拿到 99999 攻/防，前中期怪物几乎全部被碾压；真正的难点在 `F4/F5/F9/F10`
的魔王级血量与特殊属性。

## 道具效果与 `item_ratio`（这条最容易看错）

未压缩的 `project/items.js` **只有** `cls` / `name` / `text`，**没有效果表**；真实效果表
只在压缩产物 `project/project.min.js` 里（运行时 `useCompress = true` 用的就是它）。
从 `project.min.js` 摘录的实际语义：

| 道具 | 效果 |
| --- | --- |
| `redJewel` | `atk += values.redJewel * ratio` |
| `blueJewel` | `def += values.blueJewel * ratio` |
| `greenJewel` | `mdef += values.greenJewel * ratio` |
| `yellowJewel` | `atk+1; def+1; mdef+2; hp+150`（不吃 ratio） |
| `redPotion / bluePotion / yellowPotion / greenPotion` | `hp += values.<potion> * ratio` |
| `superPotion`（圣水） | `hp *= 2`（不吃 ratio，最关键的倍率道具） |
| `sword1..5 / shield1..5` | `atk/def += values.swordN / shieldN`（不吃 ratio） |
| `bigKey` | 三色钥匙各 +1 |

其中 `ratio = parseInt(floors[当前层].item_ratio) || 1`，是**逐层**倍率。各活跃楼层的
`item_ratio`：`MT2=1`、`F1=3`、`F2=2`、`F3=1`、`F4=2000`、`F5=800000`、`F6=12`、`F7=6`、
`F8=15`、`F9=1`、`F10=1`、`F11=4`、`F12=8`、`F13=22`、`F14=4`。

因此同一瓶红血瓶在 `F5` 是 +8000 万生命，在 `F1` 只有 +300；`F5` 的 47 个绿血瓶各 +64 亿生命，
两个圣水再把血量翻 4 倍。**塔的核心经济就是「在哪一层吃血瓶/宝石」，这条必须先建模。**

## NPC / 经济

`MT2` 两个 NPC（`choices` + `setValue`，不是 `openShop`）：

- `1,5` 老人：对话可买「血量/攻击/防御」，单价 1 金币，数量 = `2^flag:woman_times × (100 / 2 / 2)`；
  整段对话结束后 `woman_times+1`，所以**每访问一次价格翻倍**（不是每买一次翻倍）
- `11,7` 老人：黄/蓝/红钥匙 1 金币 1 把

金币来源很少：部分敌人 `money` 为 1/2/5，且 `money` 不显示在部分怪物上；需要按实际分布核对。

## 楼层连通

```
MT2 (0,6)→F1 (12,6)→MT2 ; F1 (0,0)→F7 ; F7 (12,11)→F1        # 支线死胡同
MT2 (6,12)→F2 (6,0)→MT2 ; F2 (8,12)→F12 ; F12 (7,0)→F2
    F12 (0,6)→F4 ; F4 (12,6)→F12                             # 死胡同（43 只黄衣魔王）
    F12 (12,8)→F8 ; F8 (0,11)→F12 ; F8 (12,11)→F9 ; F9 (0,1)→F8  # 死胡同（冥灵魔王/黑暗仙子）
MT2 (6,0)→F3 (6,12)→MT2 ; F3 (6,0)→F11 ; F11 (11,12)→F3
    F11 (12,6)→F6 ; F6 (0,6)→F11 ; F6 (12,1)→F10 ; F10 (0,5)→F6  # 死胡同（红衣/白衣魔王）
MT2 (12,6)→F14 (0,6)→MT2 ; F14 (12,6)→F13 ; F13 (0,6)→F14
    F13 (7,0)→F5 ; F5 (6,12)→F13                              # F5 是 boss 层
```

**通关条件**：`F5` 的 `afterBattle` 在 `(6,6)` 触发 `win`（`reason` 为空）。
`(6,6)` 的 tile 是 `263 = enemy48/steelGuard`（炎帝：hp 1.5M、atk 1.1M、def 0、special 6、n=999）。
F5 另外还有 45 只 `blackKing`（黑衣魔王，hp 10M / atk 1M / def 50000），F4 有 43 只 `yellowKing`，
F10 有 9 只 `redKing` + 8 只 `whiteKing`，F9 有 4 只 `vampire` + 4 只 `badFairy`。

## 事件用量（活跃楼层，按 `"type"` 统计）

`playSound` 105、`hide` 37、`setValue` 36、`show` 24、`if` 14、`sleep` 12、`animate` 10、
`revisit` 10、`openDoor` 8、`update` 7、`trigger` 4、`exit` 4、`move` 3、`choices` 3、
`openShop` 2（仅在 `sample1`）、`setFg` 2、`changePos` 2、`changeFloor` 2、`win` 2（`F5` + `sample1`）、
`input` 1、`function` 1、`tip` 1、`battle` 1、`lose` 1

多数是演出/提示类；对路线有影响的只有 `setValue`（含 MT2 商店）、`if`、`choices`、`changeFloor`、
`afterBattle` 的 `win`。

## 现有工具能否处理（实测 2026-12-05）

```
node tools/h5mota-adapter/dist/cli.js convert --project examples/h5mota/huaxia/raw/project --difficulty Easy --out target/huaxia/Easy.ir.json
→ converted huaxia Easy: 34 fights + 0 goal
```

结论：**能解析，但不能直接用于 huaxia**。

- 能解析：`data.js` / `maps.js` / `enemys.js` 的 `xxx_uuid = {...}` 赋值包装、`floors/<id>.js` 的
  `main.floors.<id>=` 包装、楼层 JSON 里的尾逗号，adapter 都不报错
- 不能直接用：`tools/h5mota-adapter/src/index.ts` 里难度→楼层是**硬编码的 Shadow001 表**
  （`SHADOW001_DIFFICULTY`：Easy→MT1/hp 62700，Normal→MT2，Hard→MT0），所以 `--difficulty Easy`
  实际读的是 huaxia 的样板残留 `MT1`，`initialStats.hp` 变成 62700（真值是 1000），
  并且输出了 `unsupportedEvents = ["MT1.changeFloor is not supported in v1",
  "no goal action detected from afterBattle on MT1"]`
- IR 的 v1 契约本身也只覆盖「单层 + 纯转换」：`reachGoalAfterAllFights` + `conversionDelta`，
  没有多层连通、升级乘性成长、NPC 商店、`afterBattle` 通关判定、`item_ratio` 逐层倍率
- 另一个坑：adapter 只读未压缩 `project/*.js`，而道具效果表在 `project/project.min.js` 里，
  所以就算把楼层参数化，也得先补一份 `itemEffect` 解析（或直接用 `project.min.js`）

因此 huaxia 需要的最小改造：把「起始楼层 / 初始 hp / 目标楼层」参数化，补 `project.min.js` 的道具
效果表，再把升级曲线、`item_ratio` 与多层连通纳入模型；否则只能当静态数据源用。

## 待确认问题（建模前必须先定）

1. **MAX 的目标函数**：塔内没有自定义计分，`win` 的 `reason` 为空；需要确认站点结算用的分数口径
   （终局 hp？hp+攻防换算？还是结算页展示的某项），再决定搜索目标
2. **升级取整语义**：`parseInt` 在 `atk*1.25` 上是截断；若某次升级同时改变 hp 与攻防，执行顺序
   会影响终值，必须按 `libs/` 的实际实现复现（`core.control` / `libs/actions.js`）
3. **F5 boss 战可解性**：`steelGuard` 的 `special 6` + `n=999` 在 `libs/ui.js` 里对应每回合
   `1+n` 次出手，配合 1.1M 攻击；需要算清「`item_ratio=800000` 的绿血瓶 + 圣水翻倍 + 升级 hp+…」
   能否把血量堆到够打，以及是否必须先杀 45 只 `blackKing`
4. **金币总量**：MT2 老人的翻倍定价依赖访问次数（每次对话 `woman_times+1`，价格 ×2），
   金币极其稀缺，需要先算全塔金币上限与最优访问次数
5. **样板残留**：`MT0/MT1/sample*` 不在 `floorIds`，但实测 adapter 会去读 `floors/MT1.js`
   （因为硬编码难度表），转换时应显式按 `floorIds` 过滤
6. **结算口径**：站点 `结算` 页面读取的字段（hp/atk/def/money/exp）与「第一名」的历史最优值，
   需要从塔页或录像确认，作为 MAX 的对照基线

## 上游文件（不入库）

- `examples/h5mota/huaxia/raw/project/`：`data.js`、`enemys.js`、`items.js`、`icons.js`、`maps.js`、
  `functions.js`、`floors/F1..F14,MT0..MT2,sample0..2`
- `examples/h5mota/huaxia/raw/libs/`：样板引擎未压缩源码（`core/control/events/actions/maps/ui/utils/items/enemys/icons/data/loader`）
- 这两处都按仓库规则保持本地、不提交；需要外部复现时用本节列出的路径重新解包 `huaxia.zip`
