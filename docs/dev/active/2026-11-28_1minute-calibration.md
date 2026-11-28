# 《1分钟速过塔》Easy 的 82：校准样本与逐场对账

任务单第一项。执行环境为本机（`codex/dsh-local`），工作副本 `target/ds-work`，本轮全部产物在 `target/claims/1minute-easy-20261128-a/`。

## 结论

- **合法开局即可打平榜单。** 开局 350 HP / 20 攻 / 20 防、**0 钥匙 0 镐 0 炸弹**（`probe_start_state.mjs` 从标题页点「开始游戏」→「简单」读出的引擎状态），按 10 个 blocker 顺序（蓝门 8,10 → 卫兵 8,8 → 莱姆 7,6 → 黄门 7,4 → 炸骷髅 7,2 → 黄门 8,1 → 破水墙 10,2 → 黄门 4,1 → 莱姆 11,6 → 魔王 6,1）取得终局 **82 HP**，106 个原生操作。
- **榜首仍是 82。** 2026-11-28 重取的官网榜单页 `Easy → 简单吧` 只有一条绿名：`#1 joke 82 00:41:40 2024/06/18 18:09:04`。因此本轮是**打平**，按口径只做回归/校准样本，不登记新纪录。
- **模型与引擎逐场一致。** 静态重算（`route_model.mjs`，只读 project 数据 + 标准魔塔伤害公式，不加载引擎）得到 82，与原生回放结算 82、`livemodel` 旧日志的中间量全部对齐：

| 事件 | 引擎（本次实机） | 模型重算 |
|---|---|---|
| 红血瓶 9,7 | 350 → 400 | 350 → 400 |
| 卫兵 8,8 | −160 → 240 | −160 → 240 |
| 蓝血瓶 6,7 | 240 → 390 | 240 → 390 |
| 莱姆 7,6 | −133 → 257 | −133 → 257 |
| 蓝血瓶 6,4 | 257 → 407 | 257 → 407 |
| 炸弹炸骷髅 7,2 | 0 伤，407 | 0 伤，407 |
| 蓝血瓶 5,1 / 蓝宝石 6,2 | 407 → 557，防 21 | 407 → 557，防 21 |
| 蓝血瓶 9,1 | 557 → 707 | 557 → 707 |
| 破水墙 10,2（镐 → 0） | 707，攻 21 防 23 | 707，攻 21 防 23 |
| 红宝石 11,1 / 黄钥匙 11,2 / 神圣盾 10,4 / 红血瓶 11,5 | 757，攻 22 防 24 | 757，攻 22 防 24 |
| 莱姆 11,6 | −105 → 652 | −105 → 652 |
| 蓝血瓶 11,8 | 652 → 802 | 652 → 802 |
| 魔王 6,1 | −720 → **82** | −720 → **82** |

- **旧日志口径偏差（不是非法开局）。** W 的 `livemodel_1minute.log` 把开局写成「1 黄 1 蓝 1 镐」，但引擎真实开局是 0/0/0；该日志的中间量仍可复现，说明差异只在日志读法（开局道具来自起始连通块的道具格），不是额外赠送道具。校准样本因此用本次实机录像，不复用旧 JSON（旧 `route_1minute.json` 写 36，只作历史模型分）。

## 产物（`target/claims/1minute-easy-20261128-a/`）

| 文件 | 说明 | SHA-256 |
|---|---|---|
| `1minute.h5route` | 原生录像，`{name,hard,seed,version,route}`，106 个操作 | `caf8d5baca26f3f95503cbcd10807e3e7a9c71f7eb6ceefd230c8531654587d1` |
| `model.json` | 用同一录像的决策序列静态回算：82、4 场战斗、19 次拾取、`unsupported: []` | `9f630d54962d4523cf8cb37d1053c5f06f72a72b825939114aeea22d0cd86394` |
| `native-replay/engine.json` | 独立原版回放（新浏览器、从标题页）：82，`win-event`，剩余输入 0 | `494ebcb2bc317a9254106a22eac38457e65fbed1ab5524dac0e98af92e04f20b` |
| `native-replay/replayLog.json` | 播放器原始观测（`settlement.text` = 「简单吧，你的分数是82。」） | `884a506a64f91d4db2c741ffb6e7d349c425bd0baa9f09e95c2a0418cff02d34` |
| `native-replay/settlement.png` | 结算帧（82 HP / 22 攻 / 24 防 / Easy） | `03e05f20bc4804eab9b6c275c09cb76cd3a6df85f4dbc384aa813a7cdbcdade5` |
| `capture-settlement.png` | 实机打出的同一结算画面 | `b333771e3b5d48781c1b40f9fc895483fe463acbfa81c450d5f8f366221a5e94` |
| `record/record-page.txt` | 榜单页正文（`Easy`／`简单吧`／`1 joke 82`） | `dd492dddda2ded73259e17a5f420d586357e080c051c620b8c93ac8bb10750e4` |
| `record/record-page.html` · `record-page.png` | 同一页面的原始 HTML 与整页截图 | `64a00309…4b9e` · `2de15e29…c831` |
| `plan.json` · `search-route.json` | 执行的 blocker 顺序与搜索给出的自算分 | `b45e47e6…4b28` · `40863ef7…3906` |
| `native-replay-first/` · `../1minute-easy-20261128-a-fail1/` | 第一次回放（日志有效、截图拍到标题遮罩）与第一次实机（未用炸弹、提前失手） | 保留，作为失败样例 |

`gameSha256 = f29979385f76c60d5257d8bfb16dd579916b14a5e246c55fb685e8e48dbbbe7a`，由运行时清单 `native-replay/game-files.json` 定义；`route_model.mjs --runtime` 会自己重建同一清单并与回放的副本逐字节比对，不一致直接报错。

## 本轮工具改动与新增

- **修复** `lib/search.mjs`：搜索起点原来写死 `pick: 1 / ky: 0`，比真实开局多一把破墙镐（1minute 开局 0 镐）。改为取 `model.initial`。`validate_route.mjs`、`beam.mjs` 等早已用 `model.initial`，只有这条路径漏了。
- **修复** `replay_native.py`：结算文本出现后不再继续推进录像（否则引擎越过结算、截图拍到标题遮罩），并在截图前隐去标题遮罩层，使证据截图显示真实结算帧。
- **新增** `capture_runtime.mjs`：把一座塔的完整运行时（`index.html`＋`libs`＋`project`＋`.h5data` 资源）抓成本地目录，供 `replay_native.py --project` 使用；只落同源文件，外部请求写进 `capture-manifest.json`。
- **新增** `play_plan.mjs`：用真实输入执行一张 blocker 顺序（难度按钮、方向键、道具栏点击/确认），自己记录逐步状态并导出引擎生成的 `.h5route`。炸弹必须先绕到目标背后（走进敌人会直接开战），破墙镐可以直接对着墙按。
- **新增** `route_model.mjs`：纯静态回算原生录像的分数（自己解 `.h5route`、只读 project 数据、标准伤害公式），`unsupported` 非空时拒绝给分。
- **新增** `fetch_record.mjs`：抓某塔的榜单页（HTML／正文／整页截图＋观测时间）。
- **新增** `dump_local_map.mjs`、`probe_start_state.mjs`：本机运行时的地图与开局状态探针。
- **测试**：`test/route-model.test.mjs` 断言搜索起点不白送道具、伤害公式与引擎导出的伤害表在**本层全部敌人**上逐格一致；`test/claim.test.mjs` 增加「校准只接受平局」的用例。当前 5 项测试全过。

## 复现

```powershell
# 1) 本地运行时（也可直接用 target/ds-runtime/1minute）
node tools/h5mota-generalize/capture_runtime.mjs 1minute --out target/ds-runtime/1minute
# 2) 搜索 blocker 顺序并自算分
. .\tools\h5mota-generalize\use-local.ps1
node tools/h5mota-generalize/route_search.mjs 1minute 6 1
# 3) 用真实输入打出录像
node tools/h5mota-generalize/play_plan.mjs target/ds-runtime/1minute `
  --plan target/claims/1minute-easy-20261128-a/plan.json --out target/claims/1minute-easy-20261128-a
# 4) 静态回算 + 独立原版回放 + 包检查
node tools/h5mota-generalize/route_model.mjs target/claims/1minute-easy-20261128-a/1minute.h5route `
  --project target/ds-runtime/1minute --out target/claims/1minute-easy-20261128-a/model.json
python -X utf8 tools/h5mota-generalize/replay_native.py target/claims/1minute-easy-20261128-a/1minute.h5route `
  --project target/ds-runtime/1minute --out target/claims/1minute-easy-20261128-a/native-replay
node tools/h5mota-generalize/check-claim.mjs target/claims/1minute-easy-20261128-a/claim.json --calibrate
```

## 下一步

- 第二项仍是《神灯塔2》消除蓝块／上方巨型史莱姆：榜单 100，W 的实机卡在「开门破墙后走不到第三个目标」。本轮的 `play_plan.mjs` 已经能给出「一站到格子旁、按方向、读 HP/旗标」的逐步对账，可用来做「只限方向 vs 踩上自动移动」的逐格对照。
- 若要找真正超分的塔，优先用 `route_search.mjs` + `play_plan.mjs` 这条闭环：先在模型上选塔，再用真实输入验一场战斗，再扩大搜索。
