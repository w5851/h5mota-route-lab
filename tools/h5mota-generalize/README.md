# h5mota-generalize

泛化测试工具集：在 [h5mota.com](https://h5mota.com) 广场上挑选**非高层塔**，用自建的塔模型 + 搜索求出高于榜单 MAX 的成绩，并在真实引擎里回放验证。

本机或夜间远机执行前，先看[ds 任务单](../../docs/dev/active/ds-mota-next-run.md)。本工具的静态地图读取器依赖 adapter 的 acorn，请先在仓库根目录运行 `npm ci --prefix tools/h5mota-adapter`。候选、缓存和实验输出由环境变量 `H5MOTA_WORK`（默认当前目录）指定：

```
$H5MOTA_WORK/
  towers.json              # 全站塔表缓存
  cand_*.json              # 候选筛选结果
  towers/<游戏名>/          # 单塔的 project 数据
  dmg_<游戏名>.json         # 从引擎导出的伤害真值表
```

## 流程

### 1. 抓全站塔表

```bash
node fetch_towers.mjs          # -> towers.json（约 3900 座塔，含层数、MAX 记录、人气）
```

接口为 `https://h5mota.com/backend/towers/list.php?...`，MAX 记录在返回 JSON 的 `content` 字段里（正则 `当前MAX为\s*(\d+)`）。

### 2. 筛候选

```bash
node select_candidates.mjs     # 单层、MAX 50~5000、人气 20~600 -> cand_lowpop.json
node survey_towers.mjs         # 复杂度体检：敌人种类/特技/地图尺寸
node analyze_enemies.mjs       # 逐个塔统计"光环类特技"（领域/夹击/阻击/激光/光环/支援/捕捉/自爆/重生）
```

**选塔原则**：光环特技越少越好（它们让"路过就掉血"，建模成本高）；单层 13×13 且 `plugins.js` 为空、`functions.js` 是默认模板的最理想。

### 3. 下载单塔数据

```bash
node download_tower.mjs <游戏名>       # 下载 project/{data,maps,enemys,items,events,icons}.js
node grid.mjs <游戏名>                 # 打印 ASCII 地图（# 墙 / D 门 / E 怪 / i 道具）
node show_map.mjs <游戏名>              # 列出全部敌人/道具及其数值
```

下载器检查每一层：优先 `floors.min.js`，缺失的楼层按 `data.main.floorIds` 取 `floors/<id>.js`。缺少必需文件会报错。格子数量从地图读取，不以事件文本里的 ID 代替。支持 `grid.mjs <塔> [楼层]` 和 `show_map.mjs <塔> [楼层]`；图上 `.` 是空格，`?` 是未知编号，`~` 是尚未解释行为的已知格。这些静态数据不能说明实机可通关。

### 4. 从真实引擎导出伤害真值表

在已启动游戏（`core.status.hero` 存在）的页面里执行 `playwright/pw_dmg_dd3.js`，它会对每个敌人 × 攻击 5..45 × 防御 0..45 调 `core.enemys.getDamage(id)`，输出 `dmg_*.json`。

用 playwright-cli 跑：

```bash
npx --yes --package @playwright/cli playwright-cli -s=h5 open
npx --yes --package @playwright/cli playwright-cli -s=h5 run-code --filename playwright/pw_dmg_dd3.js
```

要点（踩过的坑）：

- `run-code` 必须用 `--filename`，直接把代码当参数会因转义失败；
- 方向参数是**字符串** `"up"/"down"/"left"/"right"`，传数字会让 `nextX()` 抛 `reading 'x' of undefined`；
- 解锁控制用 `core.control.unLockControl()`（大写 L）；
- 开局按钮可能不是标准「开始游戏」，要按页面实际按钮点（例如 DD459No2 是「出发拯救dd」）；
- 伤害表必须在**游戏启动后**查询，否则引擎内部读取地图时报错。

### 5. 建模与搜索

`model/` 下的脚本以 DD459No2 为样例：

| 脚本 | 作用 |
|---|---|
| `dd_model.mjs` | 解析地图/敌人/道具，打印基础消耗 |
| `dd_reach.mjs` | 可达性分析（最少破墙数/开门数） |
| `dd_keys.mjs` | 钥匙/镐/炸弹的位置与其"开门代价" |
| `dd_path.mjs` | 到 boss 的最小代价路径（敌人按当前攻防计伤害） |
| `dd_search.mjs` | beam search：状态=已开启集合+攻防+钥匙，移动免费、道具自动拾取 |
| `dd_plan.mjs` | 沿最优路径推进的规划器（含子目标：缺钥匙先去取钥匙） |
| `dd_random_playouts.mjs` | 随机化重启动，用于估计可行域 |

### 6. 回放验证

ds 可以用 [replay_native.py](replay_native.py) 自动重放原生录像，再用 [check-claim.mjs](check-claim.mjs) 核对证据。一套是游戏引擎实际播放，另一套检查文件身份和分数。标准 HP 结算样板的用法与适用限制见[验收包契约](../../docs/research/ds-mota-workflow.md#验收包契约)。探针读取伤害表或临时修改人物属性，只用于建模。

## 当前进展

靶子 **DD459No2**（1 层 13×13，榜单 MAX=109，264 人玩过）：

- 按该次样板特技表，初始地图的怪物未命中所筛的光环特技；本层有战后胜利事件；
- 通关条件：`afterBattle["7,0"]` —— 杀掉 (7,0) 的 skeletonCaptain；
- boss 入口唯一：黄门 (3,1) → 红宝石 (3,2) → 空地 (4,2) → 绿史莱姆 (5,2) → 红血瓶 (5,1) → 蓝门 (6,1) → (7,1)，或从 (8,1) 的 skeletonWarrior 进入；
- 资源上限：HP 2100 + 全部血瓶 3250 = 5350；宝石 7 红 6 蓝 → 攻 15 / 防 9；
- 把攻防按 15/9 的峰值计、忽略资源取得时机，示例路径费用约 3683（boss 本身 2731）。这不证明存在超过 109 的合法路线；
- 但真实开局钥匙为 0，需要边打边取，搜索尚未找到完整合法路线（详见 `docs/h5mota-generalize-2026-11-27.md`）。

## 待办

1. 让搜索能在"真实开局（0 钥匙）"下找到合法路线并回放验证；
2. 若 DD459No2 顺利，再推广到 `HelpSkylink`（MAX=56）、`GLWSmallmotatwo`（MAX=159，131 人）等靶子。
