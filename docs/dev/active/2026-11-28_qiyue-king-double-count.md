# 七月火山：君王怪双计数 + 分桶 beam（2026-11-28 第四轮，run-id `qiyue-exec-20261128-h`）

## 结果先说

**168 键 / 41 个动作，原版执行器逐步回放 `complete: true`**（位置、HP、攻、防、金、钥匙、道具、`cishu`、`huoshan` 全对）。
终局 (8,7) HP 452 攻 12 防 14 金 2 `cishu` 2 `huoshan` 8。仍是 **partial 候选，不是路线**，榜单分不变。

## 抓到的新机制：一次战斗可能连跳 2 次计数

`qiyue-exec-20261128-g` 第 100 键：在 (8,7) 打 `redKing`，HP 2452 → 452（伤害 2000，模型算对了），
但 `cishu` **2 → 4**，模型只算 +1。

原因：君王怪死后 `afterBattle` 的 `openDoor` 脚本会去开它那扇 `specialDoor`，而**开门本身也是一次计数事件**。
所以「打君王怪」= 战斗计数 1 + 脚本开门计数 1 = **2 次**。

修法：`simulateKeys` 和搜索都在击杀后对每扇 `gates` 再 `shengji` 一次；fixture
`fixture: a king battle counts the battle and its scripted door` 把“2 次”钉住。
修完用同一份 161 键录像回放：**161 个 token 全部一致**。

## 搜索基础设施（这轮的三处改动）

| 改动 | 原因 |
|---|---|
| 分桶 beam `--beam-per-stat`：按 (攻,防) 分桶，每桶保留 N 个 | 单一 beam 被同档属性的“血厚/钱多”变体占满，攻防永远推进不了 |
| 血量地板改成**结果侧**不变量 | 战斗伤害不在 `a.cost` 里，只在入口判地板会漏掉“打完剩 11 血”的状态 |
| `bestPartial` 改成“**曾经进过堆**的最好状态” | 之前只看 popped，beam 截断会把好状态留在堆里，同配置换个预算就报出更差的成绩 |

## 搜索仍然卡在 atk 12 / def 14（结构性原因）

六次配置（60k–150k pops，beam 4k–20k，三套启发式）都停在 **atk 12 / def 14** 附近，`cishu` 打到 8 级领域。
不是启发式的问题：

- 全塔要赢需要 **12+12 次宝石购买 + 剑 + 盾 = 148 金**，金币只能来自 **46 场战斗（197 金）+ 31 金道具**；
- 也就是说完整计划大约 = 46 场战斗 + 40 件道具 + 26 次摊位交互 + 31 扇门 ≈ **120+ 个动作**；
- 120k pops 能稳定拿到的计划长度是 ~41 个动作，攻防进步 4–5 点，离 17 点差得远；
- 地图是「门/岩浆把 15×15 切成若干区」，搜索在区与区之间反复重算，实际有效进度被区界卡住。

**结论：机制层已经够用（门/钥匙/摊位/跳跃/计数/领域/脚本门全部实机对齐），瓶颈是搜索规模。**
下一步不是调参，而是**分区拆解**：按门/岩浆把地图切成区域，先解“每个区域的最优清空序列”，
再用区域级的资源（金币、钥匙、鞋、HP 增量）做小规模拼装——这是 120 动作计划唯一可行的分解方式。

## 复现

```powershell
node tools/h5mota-generalize/qiyue_search.mjs --pops 120000 --beam 20000 --beam-per-stat 60 --hp-floor 300 --out target/claims/qiyue-search-20261128-e/candidate-a.json
node tools/h5mota-generalize/probe_counter.mjs target/ds-runtime/qiyuehuoshan --out target/claims/qiyue-exec-20261128-h --keys <候选 keys>
node tools/h5mota-generalize/qiyue_verify.mjs --candidate target/claims/qiyue-search-20261128-e/candidate-a.json --probe target/claims/qiyue-exec-20261128-h/counter-probe.json --out target/claims/qiyue-exec-20261128-h/verify.json
node --test tools/h5mota-generalize/test/qiyue.test.mjs tools/h5mota-generalize/test/qiyue-search.test.mjs
```
