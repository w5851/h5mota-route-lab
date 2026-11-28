# 本机 dsh 接班：非高层魔塔

**工作目录：** `D:\Desktop\mota\h5mota-ds-run`，本机实验分支 `codex/dsh-local`。日常由本机 dsh 执行；本机关机时，才把一个已提交的进度点和必需的工作数据交给 W。切换 dsh 前暂停原机同一目标。会话库、Web 登录状态和浏览器个人资料无需迁入本机。

**可以直接发给本机 dsh：**

> 在当前仓库先读 `docs/dev/active/2026-11-28_dsh-local-handoff.md` 与 `docs/dev/active/ds-mota-next-run.md`。接续 W 的实验，使用本机的 `target/ds-work`，按任务单跑校准、选定一个候选、到止损条件就换塔。自动验证回放、包检查、失败重试都由你负责。每轮一个独立 run-id，六行摘要；给 Astra 的是值得改变搜索策略的录像段和对照实验。不要把打平或模型高分记为破纪录。

## 开始工作

在此仓库根目录的 PowerShell 中执行。dsh 的每次命令若起新的 shell，需要在同一条命令里再次点入 `use-local.ps1`，或直接设置等价的环境变量。依赖已在本机装好。

```powershell
. .\tools\h5mota-generalize\use-local.ps1
node tools/h5mota-generalize/grid.mjs DD459No2 MT0
```

- **输入**：本机 `target/ds-work/` 是可写工作副本，有 98 份运行时快照、95 份伤害表，以及塔表、地图、结果和执行日志。这个缓存主要是 project 数据；使用独立播放器时仍须传入有 `index.html` 和引擎库的完整对应版本。留存的整包是恢复点，用新的输出目录写后续实验，避免覆盖旧证据。
- **已有结果**：本机在 W 的缓存上从头重建《1分钟速过塔》模型并搜得 82（75,776 个队列状态弹出），W 的[原版结算截图](../../../target/dsh-w-audit/working/livemodel_1minute.png)也为 82。W 旧的路线 JSON 声称 36，需要 ds 收齐真正对应 82 的原生输入做校准。神灯塔上方巨型史莱姆对应记录 100、模型 175；橙塔 3 记录 52、模型 528，两者均无已验证超分。
- **接下来**：[当前任务单](ds-mota-next-run.md)；[分工和验收格式](../../research/ds-mota-workflow.md)；[两次会话的证据](../../research/pokemon-dsh-route-audit.md)。`replay_native.py` 已在宝可梦原生 357 录像上验证；用未知结算模板时先适配到能区分胜负和分数，再谈超榜。

## Git 与本机恢复点

| 对象 | 内容 |
|---|---|
| `main`（本地和当时查询的 origin/main） | `51839b8`；此次接班没有更新远端 main |
| `codex/dsh-w-20261128` | `44f2a7e`；W 的 49 个提交原样保留（27 工具、22 文档，共 95 个文件）。不用逐个挑拣或改写历史 |
| `codex/dsh-local` | 日常实验分支，含上述提交、本次工具审计，以及为本机运行修复的路径和依赖 |
| 本机恢复目录 | `D:\Desktop\mota\h5mota-handoffs\W-20261128-44f2a7e\`；`w-history.bundle` 为完整 W Git 历史；`w-work.zip` 和逐文件 SHA-256 清单双重校验通过（1,291 文件）；指定 W 会话的压缩归档也单独留存。不要提交这些数据包 |

已验证本机依赖可构建、五项测试通过，W 的 Node 引擎驱动能启动本机 Chrome；用于模型搜索的 Playwright 固定为与 W 相同的 1.65.1。本次没有在本机启动或恢复 dsh goal。建议实验提交继续写 `codex/dsh-local`，等可复现的里程碑出现，再把实测可用的工具或修复合入主线，文档和失败样例保留在实验历史中。夜间交回 W 时做同样的两件事：先同步最后一个 Git 提交，再同步该轮录像、伤害表或快照等不在 Git 里的输入。
