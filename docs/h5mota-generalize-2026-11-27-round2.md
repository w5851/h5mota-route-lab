# h5mota 泛化测试：单层塔记录挑战（2026-11-27 第二轮，远机）

目标：离开宝可梦塔，检验"建模 + 搜索 + 引擎回放"能否在别的塔上跑通并打破榜单 MAX。
本轮主要成果不是分数，而是**把模型和引擎逐格对齐**：上一轮不少结论建立在错误地图/错误数据上。

## 0. 环境结论（Windows + SYSTEM 会话）

| 问题 | 结论 |
|---|---|
| `git clone https://github.com/...` | 直连超时；`https://gh-proxy.com/https://github.com/...` 可用 |
| `npx` / `npm` | PowerShell 执行策略禁了 `.ps1`，必须用 `C:\dsh\node\npx.cmd` / `npm.cmd` |
| 浏览器 | 系统 Edge 在 SYSTEM 会话里启动即退出（exit 1002）；改用 `npm i playwright` + `npx playwright install chromium`，headless chromium 正常 |
| 开局 | 标题界面是 canvas 自绘，点 DOM 的 `span.startButton` 无效；直接 `core.events.startGame("")`，再用 `Enter` 推进开场剧情 |
| 移动 | `core.control.moveHero(dir)` **不带 callback = 按住方向键连续移动**（会多走格）；必须 `moveHero(dir, cb)` 才走一格 |
| 钥匙 | 不同塔把钥匙放在 `items.keys` 或 `items.tools`，读状态两边都要读 |
| 分数 | 通关上传的 score 就是 `core.status.hero.hp`（libs.min.js `_gameOver_doUpload` 里 `formData.append("hp", ...)`），所以榜单 MAX = 通关时 HP |

## 1. 数据源：必须用 project.min.js

上一轮用的是 `project/data.js` + `project/maps.js`，**这两个文件可能是旧版本**。
引擎实际加载 `project/project.min.js`（内含 `data_*` / `maps_*` / `enemys_*` / `items_*` / `functions_*`）。

证据：BlueTower 的 `data.js` 里 (4,11) 是空地，引擎 `core.floors.MT0.map[11]` 里是 `blackSlime`；
换成 project.min.js 后逐格一致（`engine/verify_walkable.mjs` 0 差异）。

`lib/project.mjs` 用 `new Function("main","core", src)` 求值取出这些变量；`lib/tower.mjs` 已改为**优先**读 project.min.js。

## 2. 地图分类规则（本轮核心修正）

引擎里 `autotile` / `animates` / `tileset` / `terrains` 这些 cls **默认多数是 noPass**，
只按 id 里带不带 `wall`/`door` 分类会把整张地图判错。现在的优先级：

1. `cls === "items"` → 道具
2. `cls === "enemys" / "enemy48"` → 敌人
3. 有 `doorInfo` → **门**（钥匙写在 `doorInfo.keys` 里，不是 id！例如 `A332` 是黄门、`A333` 是蓝门、`steelDoor` 要 `steelKey`）
4. `canPass === true` → 空地
5. `canBreak === true` → 可破墙（消耗镐）
6. 其余一律实心

验证工具：`engine/verify_walkable.mjs <塔名>` 逐格比较"模型可走性 vs 引擎 noPass"，
DD459No2 / BlueTower / AppleHut / Orange3 四座塔目前 **0 差异**。

## 3. 搜索

- `lib/model.mjs`：自由格收缩成连通块，门/墙/怪是 blocker；**blocker 与 blocker 相邻也必须建模**
  （"黄门 (3,1) 隔壁就是守卫怪 (3,2)"，不建模会误判不可达）。
- `lib/astar.mjs`：格子级 A*（状态 = 已访问块 + 已付 blocker），启发式 = 忽略钥匙/镐的最乐观到 boss 掉血。
- `lib/beam.mjs`：束搜索（按"潜在终局 HP"排序）。
- `lib/screen.mjs`：结构可达性 + 最少付费数筛查（`minPaymentsToBoss`）。
- 伤害一律查引擎真值表 `$H5MOTA_WORK/dmg_<塔>.json`（`engine/driver.mjs` 的 `saveDamage`），
  公式对带特技的怪误差极大（例：DD459No2 的 skeletonCaptain 公式 6239 / 引擎 7094）。

## 4. 回放

`engine/run_route.mjs`：搜索 → BFS 走位 → 真实按键 → 每步比较 `hp/atk/def/钥匙/镐`，
位置或数值不符立刻 `DIVERGE/MISMATCH` 停下。**没有回放证据的分数一律算未验证。**

回放踩到的引擎行为（还没完全处理完）：

1. 战斗结算是异步的：位置先变，掉血后到，早读会读到旧 HP；
2. Orange3 的 redWizard 会在进入其格子后**再走一步**才结算，而且 `beforeBattle` 报的坐标
   ((6,9)) 与实际 block 坐标 ((6,10)) 不一致 —— 怀疑该塔用了"移动敌人 / setEnemyOnPoint"，
   静态模型对这类塔需要额外建模。

## 5. 本轮结果（批量 51 座可解塔，4 座自算超过记录）

| 塔 | 榜单 MAX | 自算终局 HP | 回放 | 结论 |
|---|---|---|---|---|
| Orange3 | 52 | **1238（beam）/ 304（A*）** | 未通过 | 自算远超记录，但回放卡在战斗结算/敌人移动上 |
| number | 126 | 424 | 无 | 待回放 |
| GhostTower4 | 268 | 356 | 无 | 待回放 |
| whitechicken2 | 31 | 115 | 无 | 待回放 |
| AppleHut | 159 | 114 | 无 | 有合法解但低于记录 |
| DD459No2 | 109 | 未解出 | 无 | 模型已对齐，搜索仍未解出 |
| BlueTower | 39 | 未解出 | 无 | 80 格可破水 + 9 黄门，空间大 |

批量脚本：`batch_solve.mjs`（对所有已下载塔跑 A* 短预算，比较榜单 MAX）。

## 6. 下一步

1. 回放把"战斗结算等待"做扎实：进怪格后等 HP 变化（而不是等"状态稳定"），必要时再补一次同方向输入；
2. 给模型加"移动敌人"支持（`moveEnemyOnPoint` / `setEnemyOnPoint`），否则 Orange3 这类塔回放必然对不上；
3. 优先回放差距最大、且敌人全静态的塔（先筛掉带 `enemyOnPoint` 的塔）。
