# 七月掉火山里啦 · 噩梦 676 分

2026-12-01，同一份 Ver 2.7 `Hell` 录像从本地原版和在线发行版的标题页导入，均用完 512 条输入、匹配 173 个检查点，并结算为 **676**，结局为「七月火山里跑出来啦！」。这是已复播的下界，全塔理论上界仍未闭合。

[676 分动作账本](inputs/676-ledger.txt) · [发行版复播摘要](verification/published_676.json) · [搜索记录](../../../docs/dev/active/2026-11-29_qiyue-route-search.md) · [作品页](https://h5mota.com/tower/?name=qiyuehuoshan)

在仓库根目录执行以下命令，用游戏从账本生成原生录像并从发行版标题页回放。需安装 Chrome；本地若有原录像 `routes/qiyuehuoshan_676.h5route`，可追加该路径，验证原文件与账本的动作完全一致。

```powershell
npm ci --prefix tools/h5mota-generalize
node tools/qiyue-max/replay.mjs examples/h5mota/qiyuehuoshan/inputs/676-ledger.txt target/qiyue-replay-676 --online
```
