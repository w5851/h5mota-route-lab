# 宝可梦塔 max：下一轮优化计划（基于 355 现状）

## 0. 已核实的事实（2026-11-27）

| 项 | 状态 |
|---|---|
| 本地可复现构建 | `g++ -std=c++17 -O2 -fno-tree-vectorize -DNDEBUG tools/pokemon-max/search.cpp -o target/pokemon-max/y1.exe` 成功（21 s） |
| 355 见证 | `target/pokemon-max/355/witness.path`（30 场：4F 27 杀 + 5F 3 场），840 输入，线上已复核 |
| 单条 beam 稳定性 | width 20000 → **352**；width 6000 → **353**；portfolio 8 组 → 353 / 292 / 108 / 59 |
| 杀集邻域（LNS） | guide=355 击杀序列，radius 1 → **355**；radius 2 → 353；radius 3/4/6 → 352 |
| 本地算力 | i5-10210U，8 逻辑核，15.8 GB |
| 远机 node2 | `ssh dh2-node2` 可达：DESKTOP-IQDD14J，i5-14400F，**16 逻辑核**，15.7 GB |
| 老远机 | `D:\mobu-win\keys\dh2_node2_ed25519` 不存在（该目录仅 `_res2.ps1`），当前不可用 |
| 上界 | 四层起 672（`upper.json`）、全塔 745（`upper-whole.json`） |

结论：355 在当前搜索算子里是**杀集局部最优**，但每次运行的原始 beam 只能到 352–353，
说明 355 是"运气采样"而非稳定收敛点。这是提升空间的直接证据。

## 1. 计分结构（决定往哪里找分）

`商场`（`project/data.js` itemShop）：

- 伤药 lifeWand 20 金 ↔ 20 分；好伤药 SuperPotion 45 金 ↔ 50 分 ⇒ **1 金 ≈ 1.111 分**
- 全满药 888 金（实际拿不到）；Curse 40；SoftSand 50（卖 25）；ChoiceBand/Scarf 125（卖 63）；Earthquake 125
- 无限库存 ⇒ 金币不是"资源"，而是**未兑现的分数**

`得分 = 终局 HP + 20·伤药 + 50·好伤药 + 100·全满药 + pot(剩余金币)`

由此：**每一金都是 1.111 分**，所以
1. 护符金币（money×2）的击杀价值 ≈ 该敌人基础金币 × 2 × 1.111；
2. 卖装备（回收 25/63）应当按分数计价，而不是按"能不能买得起"；
3. 任何为了省 HP 而丢掉的击杀，只要 `2·money·1.111 > 该场伤害 + 装备成本折损`，就是亏的。

355 的实测：4F 击杀 27/32，**跳过 5 只**（霹雳电球 5 金/273 XP、大嘴鸥 8/550、雨翅蛾 8/659、
巨翅飞鱼 9/756、三地鼠 8/624）= **38 金 ≈ 42 分**；全程累计受伤 **329**。
这 42 分是否值得吃，取决于这 5 场的实际伤害——正是需要搜索来判定的地方。

## 2. 当前算子的三个硬约束（改进点）

1. `search.cpp:76-79 buys()`：**买什么由 `mode%8` 决定**，每次到店只有 1–2 个候选
   ⇒ 根本无法表达"同时买 ChoiceBand + Earthquake + SoftSand"这类组合。
   上界模型给出的最优组合是 `[0,1,2,3,5]`（5 件），现有算子永远到不了。
2. `search.cpp:161 dup key`：去重键含 mask/技能/装备/等级/糖，但**不含金币与药水**，
   且按启发式 `rank` 保留单点而非 Pareto 前沿 ⇒ 高血量低金币的状态会压掉低血量高金币的状态。
3. `search.cpp:54-69 heal()`：贪心按 "value 最小" 选药，只在店里补货，
   不区分"这瓶药现在喝掉 = 少 50 分"和"留着结算"。

## 3. 分三轮推进

### 第 1 轮（不改代码，今晚就能跑完）

- 组合式 portfolio：`mode ∈ 0..7` × `profile` × `seed` × `credit/shopBias`，
  在 node2 的 16 核上开 14 进程 + 本机 6 进程，width 20000–40000。
- 用产出最好的 3 条路线各自做 guide-LNS（radius 1–3），循环"portfolio → LNS"两轮。
- 预期：稳定压过 355，落到 **358–368**。

### 第 2 轮（改 `search.cpp`，1–2 天）

1. `buys()` 放开为**所有未购买且买得起的商店项**，用 `value()` 里已有的 `gear` 项打分排序，
   只保留 top-k 候选（k=3）控制分支。
2. 去重键补 `money` 桶与 `p0/p1/p2`，改为 **Pareto 支配**（HP+potion 价值 与 money 两个维度）。
3. `heal()` 增加"延迟喝药"分支：把药水保留到结算 vs 现在喝，作为两个候选状态展开。
4. 结束前允许**卖光用不上的装备换药**（`sell` 全量枚举）。

预期：**370–395**。

### 第 3 轮（要"证明 max"才做）

把上界从 672 收紧成**等级一致的 MILP**：

- 变量 `x[e][ℓ] ∈ {0,1}`：敌人 e 在等级 ℓ 被击杀；
- XP 可加 ⇒ 约束"ℓ 之前的累计 XP ≥ 该等级阈值"，把 upper.py 里
  "任意先前等级的最优伤害"（甚至 0 伤害）换成**真实可达伤害**；
- 金币按 1.111 折算进目标函数，装备按成本折损，药水整数（去掉分数药水松弛）；
- 目标：max 终局 HP + 药水 + 1.111·金；用 HiGHS/CBC 精确解。

这条能给出**可信上界**（预计从 672 降到 400–460）。若第 2 轮的可行分能贴到这个上界
（差值 ≤ 一两个整数点），就得到最优性证明；否则只能给出"355 ≤ MAX ≤ 新上界"的更紧区间。
**先明确：全塔精确最优证明在计算上不现实**，可行目标是"把区间压到可宣告的量级"。

## 4. 复现命令

```powershell
# 构建
g++ -std=c++17 -O2 -fno-tree-vectorize -DNDEBUG tools/pokemon-max/search.cpp -o target/pokemon-max/y1.exe

# 单跑（mode 1 = 买 Earthquake，是 355 那条线的模式）
& target/pokemon-max/y1.exe target/pokemon-max target/pokemon-max/x.path 20000 1 36 42 23 43 25 0 - 3 3 0.62 32

# 以 355 击杀序列做 guide 的邻域搜索（radius 越大越发散）
& target/pokemon-max/y1.exe target/pokemon-max target/pokemon-max/x.path 20000 1 36 42 23 43 25 0 target/pokemon-max/lns/guide355.txt 1 1 0.62 32
```

远机（ProxyJump: 本机 → 123.56.157.152 → 127.0.0.1:2222 → 192.168.31.254）：

```powershell
ssh dh2-node2 "hostname"   # DESKTOP-IQDD14J, 16 逻辑核
# 分发：把 tools/pokemon-max/{y1.exe,tower.txt,damage.bin} + guide 复制到远机 D:\pmax\
```
