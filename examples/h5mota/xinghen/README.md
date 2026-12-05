# 星痕 Normal 难度「初入十夜门」

**67,459 分，已由发行版复播确认，也是稳定图块规则下的 MAX。** [上界证明与复算](STABLE-MAX.md) · [结算截图](verification/settlement_67459.png)

从《星痕》Ver 1.2.0／引擎 3309 的标题页导入，以 24 倍速消费全部 1,977 条输入，正常触发「初入十夜门」。2026-12-02 12:14（北京时间）所见同结局榜首为 53,946，本路线比该快照高 13,513 分。录像尚未登记榜单。[公开榜单](https://h5mota.com/tower/?name=xinghen) · [发行版](https://h5mota.com/games/xinghen/)

| 录像（本地文件） | 已验速度 | 输入数 | 结算 | 发行版记录 |
| --- | ---: | ---: | ---: | --- |
| `routes/xinghen_67459.h5route` | 24 倍 | 1,977 | **67,459** | [复播摘要](verification/published_67459.json) |
| `routes/xinghen_54012.h5route` | 24 倍 | 2,639 | 54,012 | [复播摘要](verification/published_54012.json) |
| `routes/xinghen_53953.h5route` | 24 倍 | 2,677 | 53,953 | [复播摘要](verification/published.json) |
| `routes/xinghen_53953_1x.h5route` | 默认 1 倍 | 2,597 | 53,953 | [结算截图](verification/settlement.png) |

## 67,459 分路线

分区搜索保留了传到下一区仍有价值的状态。最终录像以 **21,140 HP／浴血计数 2** 进入 fux28；末段安排了血瓶拾取和两个技能的时机，将末战前的血量推到 **75,040**。fux30 双剑王战扣除 **7,581**，之后在 fux31 结算 67,459。[逐动作重验](../../../target/xinghen-frontier/closing-67459/native-recheck/replay.json)

## 历史：53,953 分改了哪一步

以用户的 `993418` 为基线。原动作流在此次成功复播中结算 53,895。把倒数第二次战斗结束后的「浴血奋战」提到 fux28 (2,4) 的蓝血瓶之前，启动血量从 54,423 降到 52,823。fux30 双剑王仍需 7 回合，伤害从 9,510 降到 9,462。「生命之源」在 fux31 回血后结算多 58。两条成功复播的战斗、拾取和换层顺序相同。

以原始解码数组从零计数，在输入 `2555` 前插入 `item:500`，删除原输入 `2582` 的 `item:500`。加速版另在原输入 `1058` 前插入 20 轮 `move:9:10, up, move:7:9, down`。每轮从 fux23 (7,10) 出发，回到同一格，不触发战斗或拾取。

## 旧录像为什么偶尔报错

fux23 首次到达剧情异步隐藏 (6,7) 的敌人。动画结束时，原版按英雄**当时所在楼层**清理同坐标格。24 倍速失败的完整复播中，回调在 fux25 误删 (6,7) 黄钥匙；之后 fux26 (8,5) 的黄门没开，直到原输入 `1858` 的 `move:9:6` 才报错。两轮加载的原版脚本指纹相同。加了往返动作后，实测回调留在 fux23，fux25 的钥匙正常拾取，整条录像用尽并触发目标结局。短版建议保持默认速度。

原录像首次进 fux12 时钥匙为 `2/0/0`，当时 HP 9、攻 9、防 4。67,459 分录像也保留了 fux23 的等待动作。串层删格已经实测，允许这类图块变化时的全局上界仍未证明。

## 复验

在仓库根目录执行。需安装 Python Playwright 和 Chrome，并准备上表对应的本地录像。录像和 `target/` 下的完整轨迹不会随 Git 分发。脚本通过标题页导入录像，记录结算与实际动作，并在检测到回放异常或结算时保存证据。

```powershell
python -B -X utf8 tools/xinghen-max/verify.py examples/h5mota/xinghen/routes/xinghen_67459.h5route target/xinghen-recheck-67459 --speed 24 --expect 67459
```

要复验 53,953 分短版，换用 `xinghen_53953_1x.h5route`、新输出目录和 `--expect 53953`，并去掉 `--speed 24`。`target/xinghen-takeover/` 中的 `native-final-boss1`、`animation-wait24`、`final-boss-animation24` 依次记录短版 1 倍成功、加等待的长版 24 倍成功、短版 24 倍失败。
