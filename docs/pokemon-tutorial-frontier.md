# 宝可梦塔：前三层的实机入口与模型前沿

2026-11-29。原版 Ver 2.7 的前三层回放与本地枚举。工具：[原版前缀探针](../tools/pokemon-max/tutorial_probe.py)、[前沿枚举](../tools/pokemon-max/tutorial_dp.mjs)。

## 1. 真机回放（原版引擎，390 键，从标题画面）

355 路线的前三层沿用仓库中 173 分解码录像的前 390 条动作；线上 `h5mota.com/games/pokemon_demo/`
重放：10 场战斗、无 pageError、`replayFailed: false`，落点 `WildArea (0,0)`。

| # | 敌人 | 伤害 | lv 前→后 | 战后 经验/金 |
|---|---|---:|---|---|
| 1 | vampire | 4 | 1→1 | 40 / 3 |
| 2 | skeletonKing | 6 | 1→2 | 40 / 13 |
| 3 | skeletonPresbyter | 6 | 2→3 | 28 / 23 |
| 4 | skeletonPriest | 7 | 3→3 | 74 / 33 |
| 5 | skeletonWarrior | 7 | 3→4 | 89 / 36 |
| 6 | skeleton | 0 | 4→5 | 72 / 39 |
| 7 | soldier | 10 | 5→6 | 1 / 43 |
| 8 | ghostSoldier | 2 | 6→6 | 112 / 46 |
| 9 | zombie | 10 | 6→7 | 16 / 49 |
| 10 | brownWizard | 19 | 7→7 | **85** / **54** |

**首次进 4F**：`1 HP / 上限 32 / lv 7 / EXP 85 / 54 金 / 伤药 2 / 神秘水滴 / (0,0)`。进入后装备护符金币并用一瓶药，390 输入结束时为 `21 HP / 伤药 1 / 护符金币`，其余数值相同。

两条规则由此定案（不再是推断）：升级 `hpmax += 2` 且 `hp += 2`；伤药 `+20` 且按 hpmax 截断。

## 2. 三层是强制的

| 层 | 门 | 条件 |
|---|---|---|
| Route02 | (6,3) | `flag:Route02_door===3`，3 只敌人各自 `afterBattle` +1 |
| Route03 | (6,1) | `flag:Route03_door===6`，6 只各自 +1；开门顺带赠 **护符金币×1 + 伤药×2** |
| Route01 | 无门 | 楼梯在 (6,0)，唯一竖直通道被 (6,4) 吸血鬼卡死 |

→ 钱、击杀数、经验都没有选择余地，唯一自由是**击杀顺序、装备切换、喝药时机**。

## 3. 模型前沿（26,570 个展开状态，18 个入口标签）

枚举以已清的敌人、已拾道具、当前装备及资源为状态。伤害计算调用原版公式，并允许每战从模型认定已学的招式中重选最低伤害组合；技能槽和换招动作不在状态中。走图采用可达区域，假定本段的对话格可通过。

| 轴 | 前沿上的取值 |
|---|---|
| 金 | **54（唯一）** |
| 等级 | **7（唯一）** |
| 经验 | **85（唯一）** |
| 击杀 | **10（唯一）**、护符金币 **1（唯一）** |
| (HP, 伤药) | **32/0 · 21/1 · 1/2** 三种 |
| 当前装备 | LuckyEgg / MysticWater / 空（到达后可装备护符金币）；是否取手册也单独保留 |

只比较 `HP + 20 × 伤药`（表中金币相同）：

- 32/0 → **32 分**（喝早了，浪费 9 分）
- 21/1 → **41 分**
- 1/2 → **41 分**

实测前缀的两个断点 `1/2` 和 `21/1` 均对应模型最大值 41。模型前沿上经验为 85。

## 4. 这条证明的边界

- 数值 41 对当前教程模型成立。单条实机轨迹的对账用于校准，未证明其他前缀在实机中的完整动作覆盖。
- 进入 4F 后，装备护符金币会改变战斗收益。整塔结论见[另行验证的 357 路线与上界](research/pokemon-dsh-route-audit.md)：固定 4F 入口的上界为 645，考虑其他开局的整塔上界为 721。

## 5. 本轮修掉的两个 DP 缺陷

1. `stateKey` 里把装备写成 `s.equip ? 1 : 0` → **幸运蛋与神秘水滴被合并成同一状态**，
   "带蛋攒经验 / 带水滴减伤"的取舍在搜索里被抹掉，导致前沿恒空。改成字符串后立刻出前沿。
2. 分层 BFS 换成单队列工作队列（状态只展开一次），逻辑更少出错。

新增 `--force-order` 回归：把真机这条账（顺序 + 每场装备）灌回 DP，要求**每场伤害与战前 HP 全部一致**。
当前输出 `mismatches: 0`；核对了十战的战前 HP、等级和伤害，以及首次到达时的 HP、等级、经验、金和伤药数。

## 复现

在仓库根目录运行。探针从已跟踪的解码录像截取前 390 条动作，需安装 Python Playwright 和 Edge。枚举需要 `examples/h5mota/PokemonDemo/runtime/mota-js/project` 原版工程，可用 `--project` 指定位置。

```powershell
$pokemonReplay = 'examples/h5mota/PokemonDemo/routes/pokemon_demo_best173_full_20260607.decoded.json'
python -B -X utf8 tools/pokemon-max/tutorial_probe.py --actions $pokemonReplay --prefix 390 --out target/pokemon-max/tutorial-probe390-recheck.json --speed 8 --timeout 240
node tools/pokemon-max/tutorial_dp.mjs --force-order
node tools/pokemon-max/tutorial_dp.mjs --out target/pokemon-max/tutorial-frontier.json
```
