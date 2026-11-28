# 魔塔泛化：ds 搜索并自动验真，Astra 研究提分路线

以[项目已有语义范围](h5mota-scope.md)和[求解方法](algorithm-map.md)为起点。目标是获得可播放的破纪录路线；要求证明理论 MAX 时应另立任务。依据是[两次 dsh 会话与可复验产物](pokemon-dsh-route-audit.md)。下一轮可直接复制[W 任务单](../dev/active/ds-mota-next-run.md)。

| 谁 | 负责什么 | 何时找下一人 |
|---|---|---|
| Astra／用户 | 定目标、选择能区分策略的对照、决定何时换搜索思路；从关键录像段找升级时机、战斗换序、商店选择和界的放宽缺口 | 收到有证据的提分假设或两种策略互相冲突的最短例子才介入 |
| ds（平时本机，关机时交班 W） | 选塔、采样、实现、调参、查首个偏差、写测试、搜索；用独立的原版播放器验真，自动核对与归档 | 软件错误、回放和正常失败由 ds 处理。新纪录发六行摘要；额外带 1–3 个有比较价值的决策点供研究 |
| 脚本 | 新浏览器从标题消费原生输入，记录胜利和结算；核对塔、难度、结局、文件哈希、分数等 | 同轮两条命令均通过即形成可取回的证据包，无需 Astra 日常签字或复播 |

**难度与「模式」口径**（2026-11-28 定）：塔若在开局列难度，一律只打**最高难度**（通常是榜单唯一统计的那一栏），并用该难度下的原生录像取证；不拿低难度成绩比较。开局 `choices` 造成的「模式」（如《神灯塔2》的消除蓝块／绿块／闪现）不是难度，而是**改图事件**，必须单独记录编号及它触发的 `hide`/`setBlock`，每张变体图各自建模、各自对账，不能跨模式复用同一份静态图或同一份运行时快照。

**工具建设顺序**：先做能让错误暴露的下载/读图、引擎实测、逐场对账、原生回放。现有工具优先复用。每当第二座塔出现同类机制，或一项改动能消除多塔的同一类偏差，再把它提成通用模块：必须有至少两个独立工程的测试，以及一个应拒绝的反例。钥匙门、普通战斗可以共用；追怪、强制移动、脚本计分、可回头的楼层必须先测语义。全站搜索或统一所有插件语义的维护成本目前没有实测收益。首个新纪录后用另一座机制不同的塔检验迁移；若多座静态塔都已能完整回放，只差几分，则应优先投资搜索。

## 验收包契约

ds 依次运行两道命令。第一道直接把原生录像喂给全新浏览器里的原版 H5Mota，写 `engine.json`、含明确胜利事件的日志、结算截图、源码文件哈希清单；它不加载搜索器。当前标准结算模板要求实际收到“你的分数是…”的结算文本；其他计分逻辑交给单独验证的适配器，不能猜。第二道 [check-claim.mjs](../../tools/h5mota-generalize/check-claim.mjs) 读取证据包；退出 0 的 `evidence-consistent` 仅表示文件和字段一致。它不会自行跑榜单爬虫或代替前一道原版实播。`--calibrate` 只接受平纪录，输出 `calibration-only`。

```powershell
python -X utf8 tools/h5mota-generalize/replay_native.py <原生.h5route> --project <含index.html的本地原版目录> --out <本轮尚不存在的子目录>
node tools/h5mota-generalize/check-claim.mjs <本轮目录>/claim.json
```

文件放在同一轮目录。顶层 `claim.json` 含 `schema:1`、40 位 `codeCommit`、`reproduce`（审核者可从干净副本重跑的命令），以及 `artifacts` 对象。以下六个键分别有 `path`（包内相对路径）、`sha256`（文件原始字节，64 位小写十六进制）。

| 键 | 产物与必要字段 |
|---|---|
| `recordRaw`、`record` | 站点当时返回的原始条目或对应结局的榜单页面；摘录 JSON 写 `tower,hard,ending,metric,score,sourceUrl,observedAt,sourceSha256`。含多个结局时保留上下文；刷新一次再宣布破纪录 |
| `route` | 可从标题播放的原生 `.h5route`；保留 `name,hard,version,route` 和原有 `seed` |
| `model` | 用该录像的决策序列回算：`tower,hard,ending,metric,score,routeSha256,version,gameSha256`；原生文件有种子时也写 `seed`。另存逐场账本供定位 |
| `engine`、`replayLog` | 同一身份、版本、游戏哈希、种子、路线哈希、结算分；另含 `finalHp,run:"native-replay-from-title",outcome:"win",remaining:0,inputsConsumed,errors:[],winEvidence,replayLogSha256`。胜利证据类型为 `win-event` 或 `settlement-screen`。日志为播放器原始 JSON：须有相同的塔/版本、游戏和录像哈希，`inputs`，无失败/错误，`win.{ending,hard,remaining,norank}` 与 `settlement.{hp,score}` 必须对应报告 |

`gameSha256` 在模型和引擎两侧用同一办法计算（标准播放器对 index.html、根目录 JS、libs 与 project 下的 JS 路径及 SHA-256 清单取哈希），保留清单。模型分与原版结算分应相同，且严格大于同一成绩栏的历史分。排序以实际计分字段为准；若并非 HP，单列最终 HP。ds 负责从原始榜单重取比较类别、运行与搜索模型独立的原版回放并执行包检查。截图用于辅助，不单独代替录像。

只有通关与严格比较都通过才登记新纪录。多种启发式结果相同、扩大宽度无增益、乐观估计高于榜单，都不能证明最优或证明存在超分解。
