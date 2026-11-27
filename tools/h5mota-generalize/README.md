# h5mota-generalize

泛化测试工具集：在 [h5mota.com](https://h5mota.com) 广场上挑选**非高层塔**，用自建的塔模型 + 搜索求出高于榜单 MAX 的成绩，并在真实引擎里回放验证。

所有脚本都从环境变量 `H5MOTA_WORK`（默认当前目录）解析数据目录，结构如下：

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

注意：**地图网格在 `project/floors.min.js`**（普通 `floors.js` 是 404），不要漏。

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

用 `playwright/` 下的片段在引擎里逐步执行路线，读取真实 HP，与自算结果对比。

## 当前进展

靶子 **DD459No2**（1 层 13×13，榜单 MAX=109，264 人玩过）：

- 地图零光环特技、零事件、`functions.js` 为默认模板；
- 通关条件：`afterBattle["7,0"]` —— 杀掉 (7,0) 的 skeletonCaptain；
- boss 入口唯一：黄门 (3,1) → 红宝石 (3,2) → 空地 (4,2) → 绿史莱姆 (5,2) → 红血瓶 (5,1) → 蓝门 (6,1) → (7,1)，或从 (8,1) 的 skeletonWarrior 进入；
- 资源上限：HP 2100 + 全部血瓶 3250 = 5350；宝石 7 红 6 蓝 → 攻 15 / 防 9；
- 在攻 15/防 9 下，到 boss 的最小 HP 代价约 3683（boss 本身 2731）——**理论上限远高于记录 109**；
- 但真实开局钥匙为 0，需要边打边取，搜索尚未找到完整合法路线（详见 `docs/h5mota-generalize-2026-11-27.md`）。

## 待办

1. 让搜索能在"真实开局（0 钥匙）"下找到合法路线并回放验证；
2. 若 DD459No2 顺利，再推广到 `HelpSkylink`（MAX=56）、`GLWSmallmotatwo`（MAX=159，131 人）等靶子。
