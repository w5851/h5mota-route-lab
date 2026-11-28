# 宝可梦塔：357 路线复核、两种通用工具与新的上界

2026-11-27 至 28，原版 Ver 2.7。复核了本机 dsh 的 `session-504dc524-cece-42b2-ae7e-c1037be5171b`（45 回合）及 W 的夜间 `session-b642b958-d6e0-44ea-88b4-f7f331c0bf98`（本次快照 27 回合）。以下区分 dsh 的路线、可重现的实验、以及仍未证明的判断。

| 对象 | 有实机见证的下界 | 审阅前的上界 | 加入地图约束后的上界 |
|---|---:|---:|---:|
| 固定四层入口：内部等级 7，21 HP、85 经验、54 金、一瓶小药 | 357 | 672 | **645** |
| 全塔，前三层也可改走其他合法路线 | 357 | 745 | **721** |

这里的上界是按正常玩法、当前地图和伤害规则计算的乐观估计，不是已找到的路线。全塔 MAX 未证明。没有向榜单提交。

## 1. dsh 确实找到了更好的路线

- 355 → 356 → **357**。356、357 都留有本地和线上原版的同文件回放。此次另外把 357 的导出文件从本地原版标题画面播到结局：828 个原生操作、40 场战斗、剩余输入 0、无回放或页面异常。后三十场的敌人坐标、顺序、伤害、战前 HP、等级、经验和金币与搜索账本全部一致。线上证据是 dsh 留存的记录，此次未重跑线上。
- 357 结算是 **17 HP + 2×20 + 4×50 + 1×100**，剩余 0 金。355 是 35 HP + 1×20 + 4×50 + 1×100，剩余 3 金。前三层沿用原来的 390 个输入；357 的后续是 438 个输入。
- 两条路线打的是同一批 40 只，前 26 场顺序相同。毒蔷薇从内部等级 17、幸运蛋、3 伤，变成等级 21、护符金币、0 伤；吞食兽从 10 伤变成 11 伤。其余 38 场伤害相同，总伤 **329 → 327**。357 买地震时忘掉叫声，升 18 级时用水之波动替换水枪，升 23 级时拒学岩崩。毒蔷薇这场仍能用地震接碎岩。录像本身已反驳“毒蔷薇带金币到 30 级也不能零伤”的说法。
- 383/384 是把不可购买的携带物当作免费商品后得到的模型分；对话里也撤回了 401 的诊断分。不能将这些数登记为路线。

播放器文件：[357.h5route](../../target/pokemon-max/357/pokemon_demo_357.h5route)，[结算和逐场说明](../../target/pokemon-max/357/路线说明.md)，[此次独立本地回放](../../target/dsh-route-audit/replay357-1x45ug1t/audit-local.json)，[原线上回放](../../target/pokemon-max/357/online-replay.json)。原生文件 SHA-256：`f03aef846d588bd551b566e781754e25e7d5762eb7b264ac9768026c14f56005`。

## 2. 搜索的几个关键对照

在同一远机、同一个归档的 `y4.exe`、同一份地图/伤害表上重跑；每组单独写新文件。配置固定为 mode 1、profile 22、seed 23、XP 权重 25、糖果权重 23、credit 0.8、shopBias 48。下表中的“原件相同”指含装备、招式、药水等决策的整个原始 `.path` 逐字节相同，不只是同分。

| 路线提示 | 宽度 | 排序噪声 | 结果 |
|---|---:|---:|---|
| dsh 生成的无表头 ID 列表，半径 0 | 20,000 | 8 | 第 0 层即无后继 |
| 原生 witness 有表头，同一击杀序列，半径 0 | 20,000 | 8 | **357，原件相同** |
| 同一原生 witness，半径 1 | 20,000 | 8 | 354 |
| 无提示 | 50,000 | 8 | 355 |
| 无提示 | 50,000 | 25 | **357，原件相同** |

历史 reader 无条件丢弃第一行，于是把首杀 0 读成 3；开局可选的实际是 0 或 2。半径 1 偶尔补偿了这个错位，不构成必须用邻域引导的证据。仓库的 [guide.hpp](../../tools/pokemon-max/guide.hpp) 已能区分两种格式，并拒绝重复和越界 ID。固定序列的分片 DP 是另一个读取器；上述对照解释的是 **beam** 的“半径 0 无解”，不能自动修复 DP 的 173。

“装备估值 0.9 带来提分”也不成立：dsh 的 `patch_search2.py` 先把源码写盘，之后才在内存改 `gearW`，没有再次写盘；留下的 `search2.cpp` 没有读取第 16 个位置参数。在同一个 50,000 宽、噪声 25 的配置下，远机把这个参数取 0、0.9、100 都生成了同一个 357 文件。真正保留下来的改动是扩大实际允许购买的商品候选，以及在去重时区分金币和三种药品；两项的各自贡献未单独拆分。

历史二进制 `y4.exe` SHA-256 为 `934235b166cb505f040e8d0c2774b180d1caa41b3df3ac638c7683b4eea810b4`；357 的决策文件为 `e25296024ec3ca988815692ef83395733f5dd76290b84eecf77819f3ff3bafb5`。[同机对照](../../target/dsh-route-audit/route_audit_e5a99af79d/guide-ab.json) · [装备参数对照](../../target/dsh-route-audit/route_audit_e5a99af79d/gear-ab.json)。

为摆脱对这个历史 EXE 的依赖，仓库 [search.cpp](../../tools/pokemon-max/search.cpp) 提供了 `--dsh-357`。从当前源码重编译，远机无提示重跑、以及用修复后的无表头 27 杀提示按半径 0 重跑，都产出了与 357 原件相同的决策文件；不启用新策略，也按旧参数复现了逐字节相同的 355。[源码重编译实测](../../target/dsh-route-audit/route_audit_e5a99af79d/rebuilt.json)。

## 3. 哪些结论不能用来剪枝

- **糖果和商店。** 原生录像实际使用 5 颗神奇糖果、3 颗 200 经验糖、1 颗 1000 经验糖。1600 是经验糖总量。357 的最终补货 `scoreShop:buy2xlifeWand/4xSuperPotion` 在 **FinalTrial** 发生；原塔在该层明确提示可按 V 使用已开启的道具商店。不能把商店建模成离开四层后永久关闭。
- **分片不是精确性。** `dp_shard.cpp` 即使设宽度 0，在第 14 至 30 层仍有每片最多 30 个状态进入 `finishScore` 的限制，前 14 杀不尝试结算，达到 `MAXDEP` 时也可能先跳过终局；`buys`、`heal`、`learn` 仍是受限策略。固定真实击杀顺序时，历史运行只有 173，而同一顺序已有 357 见证。分片 I/O、按状态归组、不同分片数交叉检查值得保留；已有数据不能证明条件最优，也不能据此断定两台机器多久能证明全塔 MAX。
- **MILP 没有交付更小的有效上界。** 611 强制开局用金币，623 固定野怪最高等级，756 的等级约束漏情况；在后续对话或笔记中已撤回。位置版 `FRONTIER` 还漏掉了第 10 杀的 4886，并把“某类糖首次可达”拿来推整类糖的数量。v12 设置了时间和非零 gap，却用 `-res.fun`，没有验证最优状态或使用 `-mip_dual_bound`；最大化问题里的可行目标值不能在限时退出时当作上界。并且其等级指示器第一条约束全是非正系数、上界为 0，不能强制该指示器开启。因此不采用 772、724 等作为新证明。远机保留的基础经验表和逐格可达结论则可单独验证。

## 4. 已抽出的通用工具

**地图资源分析**：[floorResources.ts](../../tools/h5mota-adapter/src/floorResources.ts)，CLI 为 `floor-resources`，复用已有 H5Mota 静态地图读取器。它计算每格道具和商店/出口的最少击杀数及一个路径见证，并按击杀数枚举不同的击杀集合，给出基础经验、金币、各类道具同时可达的最大件数。缺失的层不会被登记成上界。地图大小与怪物总数没有写死为 13×13 或 32；大层数仍受组合爆炸限制，有可设的状态预算。各项各自取最大，不能据此认为同一路线能同时取得这些数。

| 原始地图（起点） | 实测 |
|---|---|
| 宝可梦塔 WildArea (0,0) | 前 0–6 杀完整覆盖 1,599 个集合。第 1/2/3/4/5/6 杀后的最大基础经验为 **69/408/737/1149/1882/2506**，与远机原 C++ 输出逐层一致。物理商店最早 4 杀、出口 6 杀；三颗小经验糖分别最早 1/3/4 杀，大经验糖最早 5 杀。 |
| 《一日登天！》MT0 (6,11) | 本层静态图共 **98** 个可达击杀集合，穷尽至 11 杀；手册和飞行器 0 杀可达，楼梯最少 5 杀。未就这座塔的难度脚本、用钥匙、跨层回访或实际战力作结论。 |

逐格最早可达性使用边权为 0 或 1 的最短路：走入敌人格计一次，其他可通行格计零。最短路可取简单路径，所以不会重复计同一只怪；反过来，任意清掉 k 只后已连通的位置，都有一条只经过这些已清敌人的路径。这部分不依赖击杀集合枚举跑到哪一层。通用工具只描述固定楼层的单调地图；含动态开门、传送、炸墙、再生等规则时，要补相应语义，不能直接用于证明游戏上界。

**逐场对账**：[battle-diff.mjs](../../tools/battle-diff.mjs)。按楼层、坐标、怪物 ID 和出现次数配对，分别报告顺序、缺场、各可比字段，支持整局或显式后缀对齐。它既能核对模型与实机，也能比较两条不同顺序的实机路线。在《一日登天！》中，静态 trace 的 348 次 `enemy` 交互在窗口 IR 的 372 条 `battle` 中全部有对应，后者还有 24 条。两端并非完整实机回放，静态 trace 也没有伤害值；报告标为不可比，没有把这 24 条自行判成漏杀。

## 5. 地图证据如何收紧上界

上版 `upper.py` 仅要求前两只可接触的野怪中有一只必须在开局打。现在要求前六杀在真实四层的连通图上有可行顺序：出口至少需要六杀，常规瞬移本身也以避开阻挡和事件格的连通搜索为条件。此层无改图战后事件，也没有回到前三层的通道；未访问的道具商店不能用快捷键提前购买。地图和原搜索器另外导出的格子逐项核对了全部前缀。

在每个已击杀集合，先给玩家所有当前可达糖果和最多的幸运蛋经验，用这个乐观等级上限允许所有此前等级、已解锁招式的任意搭配；首次能到商店后立即放开本次装备组合。每种装备分别绑定它对应的金钱、经验、剩余伤害。全塔版仍白送前三层全部药和金币、最高 776 经验且不扣血。后续野怪顺序、HP 生存和技能槽仍放宽。

对每个非负经验价格 λ 和固定终局组合，原模型先把各野怪独立最好的「金币折分 − 伤害 + λ×经验」与不打两者取大后相加。对某一开局，只把已经打过的六只的独立项换成其开局位置允许的价值，再在所有开局中取最大。每条真路线都属于其中一个开局，因此这个替换仍是上界。其余怪仍独立任选；扣除要达到 boss 等级所需的经验价格、再取不同价格里最小的界。最终对所有购买组合、boss 顺序和等级情况取最大。

固定入口枚举 166,336 个放宽情形；全塔 317,376 个。独立的 [check_prefix.py](../../tools/pokemon-max/check_prefix.py) 从另一份地图编码重新洪泛，验证每一个前缀的候选敌人、可得道具和商店；另用**不合并状态**的遍历，核对全部 **11,537** 种六杀次序。在两个最大值情形、λ=0/0.03/0.20 下均与按集合合并的算法一致。最终最大值 645.113333 和 721.183333 向下取整，得到 **645、721**。这是对新增开局约束和最大值情形的独立核验，没有逐条穷举全塔实际玩法。

- [固定入口上界](../../target/dsh-route-audit/upper-suffix-prefix6.json) · [全塔上界](../../target/dsh-route-audit/upper-whole-prefix6.json) · [独立核验](../../target/dsh-route-audit/prefix-crosscheck.txt)。
- [四层地图输出](../../target/dsh-route-audit/wildarea-resources.json) · [MT0 地图输出](../../target/dsh-route-audit/anonstory-mt0-resources.json) · [355 和 357 对账](../../target/dsh-route-audit/battles-355-to-357.json) · [搜索与实机对账](../../target/dsh-route-audit/battles-model-to-engine.json) · [MT0 所在塔的两种战斗记录](../../target/dsh-route-audit/anonstory-battles.json)。

## 6. 本地会话最后九轮：跨塔工具与 DD459No2

全量归档有 5,658 条事件，以 `session/end-seed` 结束。最后九轮不再只讨论宝可梦：调查塔表、比对计步火山和样板塔、尝试 DD459No2，并把工具整理入库。本机的历史 `towers.json` 有 3,876 个不同链接；按“当前MAX为 + 整数”直接重数有 3,741 条匹配，不沿用笔记的 3,599 作为实时统计。更关键的是难度/结局必须逐栏配对。

DD459No2 原塔初始 2100 HP、8 攻、3 防，开场剧情给 1 镐、0 黄钥匙、0 蓝钥匙。源码地图是 53 墙、11 黄门、6 蓝门、28 敌人、52 道具、19 空格。打败 (7,0) 触发“救出dd”。历史试验 671 来自额外赠送钥匙和镐的分支（会话 seq 5212/5226），不能作为真实开局的成绩。以最高攻防估算走到 boss 的费用，也不能证明榜单 109 可破。在这次归档中没找到一条超过 109 的合法通关录像。

工具值得保留，但应查输入来源。旧 `dd_model.mjs` 读的 `dmg_dd.json` 有 28,290 个条目，**全部是异常哨兵 −2**；实际搜索另读 `dmg_dd3.json`，其中 boss 的 8/3 与 15/9 伤害是 7094、2731，但仍有 12 个 −2 和 564 个 −1。旧 `dd_search.mjs` 的判定只看“非 null 且小于 HP”，负哨兵可能被当成负伤害；按位图字节加权求和也会把不同局面并在一起。这个原型适合提出候选，不可以据其搜索失败排除真解。

此次把下载、静态读图与资源可达性连起来，支持分层文件和打包文件，图上区分带开门动画元数据的墙和真正的门，改正用事件文本猜敌人种类的问题。在实际缓存上，DD459No2／HelpSkylink 分别读出 28／34 只敌人、17／0 扇门；其初始楼层在“门墙都不打开”模型下，枚举到两杀分别有 7／18 个集合（各层合计）。换用同一读取器，原宝可梦和《一日登天！》的数值及逐格见证保持一致。[读图库](../../tools/h5mota-adapter/static-project.mjs) · [地图与敌人调查](../../tools/h5mota-generalize/tile-survey.mjs)。

## 7. W 的夜间 goal：一座打平，两座只有模型超分

直接读到了 W 的 dsh 原始归档、仓库和与它分开的工作数据。北京时间 11 月 28 日 10:19 的快照有 6,238 条事件、27 个已结束回合；goal 在启动 24 轮后暂停。W 末次提交 `44f2a7e`。以下榜单为当时的站点条目，未重新宣称是今天的实时纪录。

| 塔 / 成绩栏 | 记录 | 模型与原版证据 |
|---|---:|---|
| 1minute／Easy／简单吧 | 82 | 模型批表 82；原版十次规划决策的[执行日志](../../target/dsh-w-audit/working/livemodel_1minute.log)与[结算截图](../../target/dsh-w-audit/working/livemodel_1minute.png)确认为“简单吧，你的分数是82”。**打平**。另有旧 `route_1minute.json` 写 36，不能当作这轮 82 的原生录像。 |
| MagicLampTower2／消除蓝块（巨型史莱姆） | 100 | 旧提交批表 173，后续工作批表 175；执行开门、破墙后无法到第三个目标，[实机日志](../../target/dsh-w-audit/working/exec2_MagicLampTower2.log)。批处理的 1 属于“闪现模式（吸血鬼）”。本塔两处 boss 坐标、三种模式对应六个榜单结局。 |
| Orange3 | 52 | 旧表 304、后续 528。实机的首个目标已移动；改走后打到 1 HP，飞行成功，仍未通关。[实机末次日志](../../target/dsh-w-audit/working/exec2_Orange3.log)。 |

[提交的 97 塔批表](../../target/dsh-w-audit/committed/h5mota-batch-win-2026-11-28.json)与[更新的 98 塔工作批表](../../target/dsh-w-audit/working/batch_win.json)都只得 5 个模型解和 2 个模型超分；另一种[可达性目标批表](../../target/dsh-w-audit/committed/h5mota-batch-reach-2026-11-28.json)为 98 塔、0 个解。预算 6 秒和 30 秒搜出同分不证明上界，简化器找不到通关格也不代表原塔无解。判胜应取实际结局/结算；“gameOver 且 HP>0”在自定义事件中不可靠。

W 留下的运行时快照、闭环执行器和首次模型/实机分歧比继续扫一遍全站更有用。神灯塔的箭头素材明确写了 `cannotIn/cannotOut`；“每格自动推走”尚待按键和无输入对照，不能仅从走路抖动推出。建议在这个具体决策点做短实验，见[给 ds 的任务单](../dev/active/ds-mota-next-run.md)。新 [原版自动播放器](../../tools/h5mota-generalize/replay_native.py) 已在宝可梦 357 文件上从头跑通：[运行结果](../../target/dsh-route-audit/native-run-3ea78f44/engine.json)。它支持标准 HP 结算；其他计分形式先适配再算成绩。

**录像如何用于提分。** 357 中沙奈朵一战 61→2（59 伤），甲壳龙 57→17（40 伤）；第四层玛瑙水母也有 46 伤。前两场间有升级补血，不能把战斗节省直接全部算到结算。下一个有价值的对照是固定真实四层尾局，枚举可行的终局顺序／持物／技能／用药：一支先保留幸运蛋冲升级，一支优先减伤，逐场记录当下伤害、下一级经验缺口与最终分。这里是待试假设，不是新增成绩。ds 自行做原版回放验证；Astra 看这几段录像与对照来选择下一个搜索方向。

## 复现

从仓库根目录执行。搜索与上界计算可将可执行文件、Python 脚本和输入复制到远机运行。忽略目录里的原塔工程和伤害表取自本机已有副本。

```powershell
g++ -std=c++17 -O2 -DNDEBUG -static -static-libgcc -static-libstdc++ tools/pokemon-max/search.cpp -o target/pokemon-max/search-audited.exe
& target/pokemon-max/search-audited.exe target/pokemon-max target/pokemon-max/reproduce357.path 50000 1 22 23 25 23 25 0 - 3 3 0.8 48 --dsh-357
npm.cmd --prefix tools/h5mota-adapter run build
node tools/h5mota-adapter/dist/cli.js floor-resources --project examples/h5mota/PokemonDemo/runtime/mota-js --floor WildArea --start-x 0 --start-y 0 --max-depth 6 --prefix-depth 6 --out target/dsh-route-audit/wildarea-resources.json
node tools/h5mota-adapter/dist/cli.js floor-resources --project examples/h5mota/AnonStory/raw --floor MT0 --start-x 6 --start-y 11 --max-depth 15 --out target/dsh-route-audit/anonstory-mt0-resources.json
python tools/pokemon-max/upper.py target/pokemon-max --floor-resources target/dsh-route-audit/wildarea-resources.json --out target/dsh-route-audit/upper-suffix-prefix6.json
python tools/pokemon-max/upper.py target/pokemon-max --floor-resources target/dsh-route-audit/wildarea-resources.json --whole-game --out target/dsh-route-audit/upper-whole-prefix6.json
python tools/pokemon-max/check_prefix.py target/pokemon-max target/dsh-route-audit/wildarea-resources.json target/dsh-route-audit/upper-suffix-prefix6.json target/dsh-route-audit/upper-whole-prefix6.json
node tools/battle-diff.mjs target/pokemon-max/valid355/online.json target/pokemon-max/valid357/online.json --out target/dsh-route-audit/battles-355-to-357.json
node tools/battle-diff.mjs target/pokemon-max/valid357/search.json target/pokemon-max/valid357/online.json --align right-tail --out target/dsh-route-audit/battles-model-to-engine.json
```

继续找分优先做两件事：在对账能通过的同一击杀顺序上，穷举主动喝药、买卖、技能替换并去掉终局抽样；用 357 当作该问题必须包含的见证。追上界则宜把当前入口、糖果和物理商店约束延伸到六杀以后，同时为“现在就离开四层”和“继续打野怪”分别保留分支；直接强制第七杀会排除合法路线。
