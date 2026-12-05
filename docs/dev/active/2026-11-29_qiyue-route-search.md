# 七月掉火山里啦 · 噩梦路线搜索

目标是同结局“七月火山里跑出来啦！”的原版录像，结算至少 558。游戏 ID 为 `qiyuehuoshan`，难度标识 `Hell`，版本 `Ver 2.7`。

本记录中的最高已复播成绩为 **676 分**，比 2026-12-01 中午的同结局榜首快照高 118 分。全塔 MAX 尚未证明。[验证记录与复现](../../../examples/h5mota/qiyuehuoshan/README.md)

## 早期搜索的断点

本文件其余段落中的 `target/`、原生录像和远机路径是当地实验记录，保留作恢复线索。

- 公开榜单原始 HTML：`target/qiyue-max/live-board-20261129.html`，作品页 `https://h5mota.com/tower/?name=qiyuehuoshan`。本次抓取中同结局前两名为 558、546。
- 当前已由发行版复核的断点：`target/qiyue-max/standing-wv99244/checkpoint.h5route`（SHA-256：`d642a8fb4bf7d3fd2f114ea94a99098be577d30cccb7dd29c017cf38e6b2340f`）。本地原版和 [在线发行版](https://h5mota.com/games/qiyuehuoshan/) 均从标题导入；552 条输入用尽，174 个动作边界一致。终点 (7,6)，17,200 HP、27/27，零金零道具。两份 JSON 与两张截图在同目录。没有胜利事件；Boss 扣 18,312，追到 558 还需增加 1,670 HP。
- 更早的正血前缀仍保存在 `target/qiyue-max/feasible-prefix-section/checkpoint.h5route`：556 条输入，169 个边界，17,092 HP、27/27、一双跳鞋。
- `python -X utf8 tools/qiyue-max/standings.py` 可从本地输出恢复全程正血走到最终战的候选。负数表示从抵达攻击位置的血量扣去 18,312 后的缺口；不能当作通关分。部分旧求解器的 `win` 列仅表示枚举到了 Boss 这个动作。
- 目前已有不同地形路线：`wp3901-9.ord` 开局不买左上 (4,0) 攻击，先取西侧 (4,6) 攻击，预留中心飞行器；`strong961-coin.txt` 记录到金币时 2,327 HP、17/16、12 金、一鞋一飞。完整输入在 `target/qiyue-max/`，不是通关录像。
- 局部顺序、整段穿插、门与钥匙的配对、不同开局分别由 `tools/qiyue-max/` 下的 C++ 程序处理。新候选先冻结文本，再用 `node tools/qiyue-max/replay.mjs <候选.txt> <新目录>` 原版验真。加 `--prefix` 只验前缀；`--online <原生录像绝对路径>` 在发行版从标题复播同一文件。

## 2026-11-29 13:16（北京时间）暂停

用户没有现成录像，已要求暂停。本轮搜索进程已停止。递归核对本目录及其子目录，有 956 份台账满足“Boss 前每个动作边界正血、最后一个动作是 Boss”；含重复路线，最高模拟战后余额仍为 −1,112。没有原版通关或 558 分录像。

- 主断点的动作台账为 `target/qiyue-max/wv99244.txt`，原版证据为 `standing-wv99244/local.json` 和 `standing-wv99244/published.json`。两份报告的哈希与保存的录像一致。
- 另一开局保留 `target/qiyue-max/topo29802.txt`：由 `strong962.txt` 分支改道，模拟缺口从 1,790 缩到 1,550 HP；未在原版验为通关。先盾分支拿幸运金币前最少已收 65 战斗金，未优于已有的 62 金开局。
- 如继续独立搜索，可从 `gs1019-green.txt` 的绿王已败状态尝试西南段：本轮实际出现过停在盾房、鞋和飞行器都用完的走法。比较预留一双鞋与多买一把黄钥匙开 (2,11) 的整段代价，然后拼回同一东区尾段；此前试过的单纯换序及固定尾段未提高主断点。

## 2026-12-01 00:16（北京时间）远机长跑

- 11 月 30 日更新的榜单快照为 `target/qiyue-max/live-board-20261130-current.html`，同结局榜首仍为 558，第二名 546。
- 远机 `dh2-node2` 的候选 `p22r2b.txt` 模拟战后余额为 −584。本地原版从标题复播其前缀，499 条输入用尽，167 个检查点一致。终点在 (9,3)，17,892 HP、27/27，余一双跳鞋。与 558 的差距为 1,142 HP。
- 2 分钟计划任务试跑将模拟战后余额推进到 −442。原版复播报告 `target/qiyue-max/remote-1130e/smoke-best-native/local.json` 记载 504 条输入、171 个检查点一致，终点在 (9,3)，18,040 HP、27/27、1 金、余一双跳鞋。从这里走到 Boss 攻击位置还要损失 170 HP，整条路线与 558 的差距为 1,000 HP。
- 正式搜索种子为 `target/qiyue-max/remote-1130e/smoke-best.txt`，SHA-256 `0aca52a05a8b3bd754198d60fc1bfab11c24e2d8936f0ee545bc63fa82b392cd`。远机使用同一字节文件，各开两条 `procure.exe` 搜索，共四条独立随机序列；每台每 20 秒校验和保存完整候选。
- 凌晨从 DH2 取回的模型战后余额为 −430。原版前缀复播报告 `target/qiyue-max/remote-1130e/overnight-DH2-native-0022/local.json` 记载 496 条输入、171 个检查点全匹配，终点在 (9,3)，18,052 HP、27/27，余一双跳鞋。剩余路程损失 170 HP，模拟与 558 的实际差距为 988 HP。
- 两台机的 Windows 任务计划程序任务均为 `Codex-Qiyue-RouteSearch-20261201-1000`（S4U）。已确认任务运行且四个 `procure.exe` PID 存活：W 为 2608、16840；`dh2-node2` 为 9536、4080。SSH 断开会终止普通后台子进程，因此正式任务由计划程序托管；两分钟跨 SSH 短跑已验证其可运行到截止并落盘。
- 统一截止时间为 2026-12-01 02:00 UTC / 北京时间 10:00。两机输出目录均为 `D:/qiyue_1130b/wave2/jobs/qiyue_overnight_20261201_1000/`；检查 `status.json`，结束后读 `final.json` 和 `best.txt`。lane 日志位于各自子目录 `lane-01/optimizer.log`、`lane-02/optimizer.log`。分数仍是优化器模型值，不代表原版通关；取回更高候选后先跑本地 `replay.mjs --prefix`，通过后再检查完整 Boss 结算。
- 监督器源码保存在 `target/qiyue-max/remote-overnight-runner.py`。本轮远机结果及输入也保存在两台机的 `jobs/` 下；本地工作树中的其他未提交修改未动。

## 2026-12-01 09:53 · 噩梦通关 122 分

09:53（北京时间）从 W 和 DH2 分别取回最高分候选，文件哈希均与各自的远机清单一致。本地原版从标题导入两份独立录像，分别执行 482 和 491 条输入，各自的 171 个检查点全部匹配，两次都在“七月火山里跑出来啦！”结局实际结算 122 分。

W 的 482 条输入录像还在[在线发行版](https://h5mota.com/games/qiyuehuoshan/)从标题复播。原版打赢 Boss，27 攻、27 防、剩 122 HP。录像 SHA-256 为 `5a6ae995c08caee27d0e72d1ae35458218e52ce2e6efe0b0490d153e3640b284`。[可导入的 122 分录像](../../../examples/h5mota/qiyuehuoshan/routes/qiyuehuoshan_122.h5route) · [在线结算报告](../../../target/qiyue-max/overnight-20261201-results/W/replay-0953/published.json)

与开跑时 −442 的种子相比，W 的通关路线跳过了 (13,9) 的黄门，少买一把黄钥匙，吃圣水前买血 36 次，种子买了 35 次。吃完圣水时的血量由 17,282 提高到 17,690，相差 408 HP。从圣水到打 Boss 的这一段又多保住 156 HP，进战时有 18,434 HP，扣除 18,312 点战斗伤害后剩 122 HP。

当天抓取的同结局榜单前四分数为 558、546、120、74。122 分比第三名高 2 分，距榜首 436 分。两份远机清单、行动账本、原版复播报告及榜单快照保存在 `target/qiyue-max/overnight-20261201-results/`。[榜单快照](../../../target/qiyue-max/overnight-20261201-results/board-0953.html)

## 2026-12-01 10:00 · 最终结果 134 分

两台机器从北京时间 00:16 跑到 10:00。四条搜索日志合计至少 1,357,170,000 轮迭代，截止检查时四个进程都已退出。W 最佳 122 分，DH2 最佳 134 分，两台的最终行动账本均已取回，SHA-256 与各自的清单相符。[W 最终记录](../../../target/qiyue-max/overnight-20261201-results/W/final/audit.json) · [DH2 最终记录](../../../target/qiyue-max/overnight-20261201-results/DH2/final/audit.json)

DH2 的录像在本地原版和在线发行版均从标题画面复播，501 条输入用尽，171 个检查点全匹配。噩梦难度、结局“七月火山里跑出来啦！”，实际结算 134 分。同结局公开榜首为 558，差 424 分。录像 SHA-256 为 `2cbb36eed8d1d56bb83372d7b24e41a93516b358fd7aea3f588607e0efa86f34`。[134 分通关录像](../../../examples/h5mota/qiyuehuoshan/routes/qiyuehuoshan_134.h5route) · [在线结算报告](../../../target/qiyue-max/overnight-20261201-results/DH2/final/replay/published.json)

## 2026-12-01 上午 · 214 分通关

同一份 Ver 2.7 噩梦录像从标题画面分别在本地原版和在线发行版结算 214 分。510 条输入用尽，173 个动作检查点全部匹配。结局为“七月火山里跑出来啦！”，余 1 金。录像 SHA-256 为 `d7e6d639252e61f3b8c9f329eeb8585b2786ca46ddac50933f2c5c7b5077ebaf`。[214 分录像](../../../examples/h5mota/qiyuehuoshan/routes/qiyuehuoshan_214.h5route) · [本地报告](../../../target/qiyue-max/focused-20261201/verify-214/local.json) · [发行版报告](../../../target/qiyue-max/focused-20261201/verify-214/published.json) · [动作账本](../../../target/qiyue-max/focused-20261201/north-214.txt)

原来在北商人买蓝钥匙开 (4,1) 的蓝门。新路线买黄钥匙，从 (6,2) 往下开 (6,3) 的黄门，打 (7,3) 的怪多得 4 金。钥匙又省 2 金，圣水前买血由 36 次增至 37 次。吃圣水后有 17,782 HP，比 134 分路线高 80。两条路线从圣水到结算的血量差始终为 80。

四条限时搜索于北京时间约 10:56 由两台远机各自的 Windows 任务计划程序启动，各跑 90 分钟。工作目录为 `D:/qiyue_1130b/wave2/jobs/focus_1201a/`，W 的两个子目录为 `dec01b-north-1` 和 `dec01b-north-2`，DH2 的为 `dec01b-coin-1` 和 `dec01b-coin-2`。每个子目录的 `status.json` 给出已运行秒数、搜索计数、模型最高分与运行状态。更高分独立保存为 `score-<分数>.txt`，可取回用原版复播。输入均为同一份 134 分账本。

## 2026-12-01 中午 · 460 分通关

公开榜单中同一结局的前四名为 558、546、120、74。460 分路线已在两份原版复播，距榜首 98 分。[榜单快照](../../../target/qiyue-max/focused-20261201/board-dec01-midday.html) · [460 分录像](../../../examples/h5mota/qiyuehuoshan/routes/qiyuehuoshan_460.h5route) · [本地报告](../../../target/qiyue-max/focused-20261201/verify-460/local.json) · [在线报告](../../../target/qiyue-max/focused-20261201/verify-460/published.json)

| 得分 | 原版输入 | 检查点 | 路线变化 |
| ---: | ---: | ---: | --- |
| 224 | 510 | 173 | 交换两双跳鞋的采购时机，圣水后有 17,792 HP |
| 304 | 521 | 175 | 北区改走 (8,3) 的黄门，先拿 (9,3) 血瓶，再经西北房间回商人，圣水后有 17,926 HP |
| 460 | 516 | 175 | 提前购买 (4,6) 的第二点攻击并清西侧，离开东北时再打 (10,4) 的怪。仍买血 37 次，圣水后有 18,082 HP |

460 分路线的全部输入在发行版中用尽，结局为“七月火山里跑出来啦！”。Boss 前有 18,772 HP，扣除 18,312 后结算 460 分。录像 SHA-256 为 `ca5496828677cb5b8aa185dc6e66e2bf7a8da237b478dfad69b5ebe7ef3592dd`。[动作账本](../../../target/qiyue-max/focused-20261201/dh-460.txt) · [304 分录像](../../../examples/h5mota/qiyuehuoshan/routes/qiyuehuoshan_304.h5route)

W 的操作系统记录显示北京时间 12:16:14 重启。重启前的计划任务已退出，旧的 `status.json` 可能仍写着运行中。保存在磁盘上的 304 分账本已取回，经复播后作为两台机器的新输入。DH2 在 `polish304/wide/score-460.txt` 留下了 460 分账本。

在 [subset.cpp](../../../tools/qiyue-max/subset.cpp) 中，一次可放开若干事件的顺序，其余事件次序固定。固定已执行的事件集合后，动态规划按位置、剩余跳鞋和飞行器保留最高 HP。可选战斗在指定的幸运金币一侧尝试，圣水前的最后一次批量买血按可用金币计数。达到状态数量上限的搜索会单独退出。全图的最优分数仍待证明。

## 2026-12-01 12:52 · 606 分通关

两台远机先后给出 570、594 分路线，两份录像均通过本地和在线原版复播。继续调整前中段后，两台机器都找到 606 分的动作账本。最终交付 W 的录像。它从标题画面导入后用尽 509 条输入，171 个检查点全部匹配，实际触发“七月火山里跑出来啦！”并结算 606 分。[570 分备选](../../../examples/h5mota/qiyuehuoshan/routes/qiyuehuoshan_570.h5route) · [594 分备选](../../../examples/h5mota/qiyuehuoshan/routes/qiyuehuoshan_594.h5route) · [606 分本地报告](../../../target/qiyue-max/focused-20261201/verify-606/local.json) · [606 分发行版报告](../../../target/qiyue-max/focused-20261201/verify-606/published.json)

超过榜首的路线从 (5,0) 红门接近北商店，绕过 (6,1) 的吸血鬼。最后一条路线在喝圣水前买血 34 次，获得圣水后有 18,378 HP。打 Boss 时有 18,918 HP、27 攻、27 防。扣除 18,312 点战斗伤害后余 606 HP 和 2 金。[606 分动作账本](../../../target/qiyue-max/focused-20261201/winner-606.txt)

固定到东北 (11,1) 战斗结束时的完整状态，保留此路线后续的 21 项地图交互，并将 34 次买血合在一次商店访问中。对这些条件下的交互次序和移动方式做动态规划，3,894 个状态单元共尝试 27,594 次转移，最高仍为 606。更换前段、增减事件或拆开买血属于更大的搜索范围。全塔理论 MAX 仍待证明。[末段计算记录](../../../target/qiyue-max/focused-20261201/audit-606-fixed-ending.json)

交付录像的 SHA-256 为 `56d5b29462d3974711daf3f64e275920b5855119059e45be22bf0b5275169885`，动作账本的 SHA-256 为 `26af0e3c835d05527c592bb3132e6843132f700bdd0c1f808cffc11c0da5beca`。最后一轮两机合计尝试 3,765 组，两台均正常结束。12:52 核对时两机本次搜索进程数均为零。[W 最后记录](../../../target/qiyue-max/focused-20261201/final-W.json) · [DH2 最后记录](../../../target/qiyue-max/focused-20261201/final-DH2.json)

## 2026-12-01 14:11 · 676 分及后续搜索

两台远机的新候选经原版本地复播，512 条输入用尽、173 个检查点一致，并以 676 HP 获得“七月火山里跑出来啦！”结局。线上发行版从标题导入同一录像也以 676 分结算，SHA-256 为 `be03cbf2dbb22d7d9136fa39d994c6bb44605cb9e2e1b6bae94c5d86faa1f5a3`。[676 分录像](../../../examples/h5mota/qiyuehuoshan/routes/qiyuehuoshan_676.h5route) · [本地报告](../../../target/qiyue-max/focused-20261201/verify-676/local.json) · [发行版报告](../../../target/qiyue-max/focused-20261201/verify-676/published.json) · [676 分动作账本](../../../target/qiyue-max/focused-20261201/economy-1796100937674-1-676.txt)

2026-12-01 14:11 左右在两台机启动 36,000 秒搜索，预计北京时间 2026-12-02 00:11 截止。`quote-remote` 以 676 分 `coin` 种子运行 `Codex-Qiyue-tokenlean-coin-10h`；`dh2-node2` 以 616 分 `north` 种子运行 `Codex-Qiyue-tokenlean-north-10h`。程序仅按时长截止（`--target 0`），每轮将严格复算的最佳台账写入各自 `coin-10h` / `north-10h` 目录，并定期更新 `status.json`。启动后约 36 秒核验时两任务均为 Running、errors 为 0；试跑阶段也分别在 48 秒内完成 493 和 806 个可行子搜索。远机任务根目录为 `D:\qiyue_1130b\wave2\jobs\tokenlean-676-20261201-1310`。尚未证明 676 是全塔理论最优。
