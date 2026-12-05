# 《星痕》67,459 分的分区上界

**Normal／初入十夜门，在稳定图块规则下，最高结算为 67,459。** 证明绑定《星痕》Ver 1.2.0／引擎 3309 的脚本指纹。下界来自[发行版复播摘要](verification/published_67459.json)：从标题页导入本地 `routes/xinghen_67459.h5route`，24 倍速消费全部 1,977 条输入并正常结算。上界来自[分区计算摘要](verification/stable_max_67459.json)：该范围内的路线都达不到 67,460。摘要记录了计数 2 的门槛检查及输入指纹。正文中的 `target/` 文件是实验工作区中保留的完整证据。

## 分区与出口前沿

在 `13→14`、`17→18`、`19→20`、`23→24`、`27→28`、`30→31` 划界。区内允许按原版楼梯往返。例如首进 fux12 后还能回 fux11，不能把 fux12 当成独立出口。出口状态在落点和首次到达事件处理后比较。核对了正式的楼层事件、普通楼梯格和移动道具；fux31 虽能继续去 fux32，但后续资源无法带回这个结局。结算发生于 fux31 的 `(7,3)` 事件格。

| 搜索范围 | 比较点 | 计算结果 |
| --- | --- | --- |
| 开局 fux9–13 | fux14 | 只剩 1 个出口状态，与原版复播一致 |
| fux14–17 | fux18 | 17,241 个出口状态，保留 4,002 个续搜 |
| fux18–19 | fux20 | 从全部 4,002 个状态推进，19 个出口状态保留 5 个 |
| fux20–23 | fux24 | 保留 **2,138 HP／浴血计数 0** 和 **12 HP／计数 1**。两者均有原版前缀证据 |
| fux24–27 | fux28 | 用放宽模型为浴血计数 0、1、2、3 分别构造覆盖入口，再检验有机会超分的组 |
| fux28–31 | 目标结算 | 从四组入口合计排除所有至少 67,460 分的路线 |

区内根据已击败的敌人、已开的门、已取的道具和相关事件计算可达区域。无技能的前段，在 EXP、等级、机关计数和未来地图条件相同的情况下，若一个出口的 HP、攻、防、魔防、各色钥匙都不低于另一个，可以保留前者。解锁技能后，计数和正在使用的锁值也会影响未来。浴血计数 1 的 fux24 入口只有 12 HP，仍须传给后一区。

技能解锁前，把已可达的加成道具提前拾取只会增加资源。技能解锁后，回血早晚能改变技能自伤和最终收益，精确搜索把每个血瓶都作为可独立择时的动作。攻击、防御等加成和无代价的装备升级可尽早取得。在其他状态相同（含活跃锁值）时，较高 HP 可以复用较低 HP 的选择：若浴血已经锁定，技能增量相同；若在同一时点启动，较高 HP 的额外自伤至多是 HP 差的 3% 向上取整，且额外攻击不会增加敌方回合。不同计数或不同活跃锁值不按这个规则合并。

## 从结算倒推入口门槛

放宽模型一旦能拾取血瓶就提前计入血量，并允许在战斗时从 `0` 到当前 HP 的 `3%` 之间任选「浴血奋战」数值。提前补入的血量扩大了可选范围，仍能选中提前锁下的较低数值。原版可以取消浴血再使用「生命之源」，放宽模型也允许该选择；开着浴血不治疗的路线由对应的不治疗选择覆盖。对要精算的组，再用放宽图从目标分倒推每个局面所需的最低 HP，低于该门槛的分支无需展开。

fux28 各组固定 EXP、等级、装备、两种技能计数等离散状态，用对应组的资源逐项最大值构造覆盖入口。覆盖入口可以是虚构状态，能用来排除整组；它算出的高分不能当作路线。所有参与证明的搜索均无 beam 截断，也未触发状态上限。

| fux28 浴血计数 | 放宽入口 HP | 放宽结算上界 | 如何排除 67,460 |
| ---: | ---: | ---: | --- |
| 0 | 22,117 | 66,563 | 放宽上界已足够低 |
| 1 | 21,894 | 68,338 | 从覆盖入口搜全部血瓶时序，达到目标的出口数为 0 |
| 2 | 21,259 | 69,326 | 21,140 HP 的覆盖入口无法达到目标；21,141 HP 的假设入口可以结算 67,462，因此反查 fux24–27。两个 fux24 入口都到不了计数 2 且至少 21,141 HP；真实录像恰以 21,140 HP 入场 |
| 3 | 20,185 | 66,506 | 放宽上界已足够低，并覆盖所有带活跃浴血进入的状态 |

12 HP 入口前缀（`target/xinghen-frontier/closing-67459/fux24-low-native/replay.json`）复播对齐了 81 个检查点。fux24 的放宽出口也没有计数 3，所以进入这一段时无需传播活跃的浴血锁值。进入 fux28 则不同：跨区探针（`target/xinghen-frontier/native-carry-fux28-confirmed/replay.json`）确认在 fux27 的 11,974 HP 处锁定 **359.22** 后，可以带到 fux28；HP 升到 19,974，锁值仍然是 359.22。活跃浴血只能属于计数 3，已由该组的放宽上界覆盖。

## 时序范围

稳定图块以所属楼层的剧情完成态为准：fux23 `(6,7)` 的敌人按剧情退场，fux24 从原样地图开始。67,459 分复播（`target/xinghen-frontier/closing-67459/native-recheck/replay.json`）保留等待，确认这次回调在 fux23 完成。省去等待的对照探针（`target/xinghen-frontier/closing-67459/fux24-hide-timing/replay.json`）实测回调误删 fux24 `(6,7)` 敌人；旧失败复播（`target/xinghen-takeover/final-boss-animation24/replay.json`）记录了同坐标的 fux25 黄钥匙被误删。若把这些串层变化也视为可用动作，状态需要含待完成回调及它可能改动的地图，此处的 67,459 上界不覆盖该问题。

## 复算

在仓库根目录运行以下命令。复算需要实验工作区的同版本世界快照、录像和完整前段前沿；可将下列输入路径改成它们的绝对路径。输出目录须是新目录。`fux18-reproduced/frontier.json` 是 **从 fux18 搜向 fux20** 的完整结果；其 `incoming` 指向已复算对齐的 `target/xinghen-frontier/fux14-17/frontier.json`。如迁移目录，需要相应更新该输入路径。

```powershell
$xinghenProofRoot = 'target/xinghen-frontier/closing-67459'
$xinghenRoute = 'examples/h5mota/xinghen/routes/xinghen_67459.h5route'
New-Item -ItemType Directory -Force target | Out-Null
g++ -std=c++20 -O3 tools/xinghen-max/skills.cpp -o target/xinghen-skills.exe
python -B -X utf8 tools/xinghen-max/prove.py `
  "$xinghenProofRoot/world.json" "$xinghenProofRoot/native-recheck/replay.json" `
  $xinghenRoute "$xinghenProofRoot/fux18-reproduced/frontier.json" "target/xinghen-proof-rerun" `
  --opening "$xinghenProofRoot/opening-reproduced/frontier.json" --solver target/xinghen-skills.exe
```

[证明入口](../../../tools/xinghen-max/prove.py)检查录像、工程快照、发行版脚本指纹和前段覆盖，拿原版轨迹逐段核对 84 场后段战斗，再重算 fux20 之后的界。每次搜索落盘 `region.graph`、`exits.txt` 和 `search.log`；最终 `proof.json` 中应有 `closed: true`、`lowerBound: 67459`、`upperBound: 67459`、`excludeFrom: 67460`。

前段产物由 [world.mjs](../../../tools/xinghen-max/world.mjs) 从发行版脚本导出的世界快照、[frontier.py](../../../tools/xinghen-max/frontier.py) 的开局枚举和 [region.py](../../../tools/xinghen-max/region.py) 的 fux14／fux18 续搜生成。开局和前两段均以 `--width 0` 运行。两个枚举器对应 [frontier.cpp](../../../tools/xinghen-max/frontier.cpp) 和 [skills.cpp](../../../tools/xinghen-max/skills.cpp)（C++20）。
