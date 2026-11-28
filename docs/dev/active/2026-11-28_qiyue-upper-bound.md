# 七月火山：上界剪枝（2026-11-28 第九轮，run-id `qiyue-search-20261128-h`）

## 做了什么

按 SOP 的「上界」层，给搜索加了一个**可证明的**剪枝：从某个状态出发，把还能拿到的攻/防/HP
全部算成上界，再用 boss 的最优情形算「最少还要挨多少伤害」。上界都赢不了的状态直接剪掉。

`lib/qiyue-bounds.mjs`：

| 量 | 算法（全部来自实测，不是估的） |
|---|---|
| `atkCeil` / `defCeil` | 开局攻防 + 12 次红宝石 + 剑 5（各侧同理），再由 `upperBound` 按**当前状态**扣掉已买/已关的摊位 |
| `hpCeil` | 当前 HP + 未拿药水（+14000 上限）+ 未拿圣水（×2） |
| `bossMinDamage` | `turns = ceil(boss.hp / (atkCeil - boss.def))`，`incoming = (boss.atk - defCeil) × 连击数`，取 `(turns-1) × incoming` |

关键细节：h5mota 的每回合伤害实际是 `turn-1` 次（18313 回合只挨 18312），所以下界必须留这一次余量，
否则会剪掉本来能活的状态——**上界剪枝必须保守，宁可少剪**。fixture 里正反样本都钉住了：

- 开局状态：`atkCeil 27 / defCeil 27 / hpCeil 29000 / bossMinDamage 18312` → 活着；
- 红宝石+剑全买完（攻上限掉到 12）→ 破不了 boss 的 26 防 → 剪；
- 药水+圣水全喝光、血只剩 100 → 连 18312 的下界都不到 → 剪。

## 实测：这条剪枝在本塔几乎不咬人

| 指标 | 数值 |
|---|---|
| 200k pops 里 pushed | 241,684 |
| 被上界剪掉 | **477**（0.2%） |
| 最好结果 | atk 12 / def 19 / hp 251 / huoshan 9（和上一轮完全一致） |

原因很直白：只要药水还没喝，`hpCeil` 就还是 29000；只要红宝石摊位还没关，`atkCeil` 就还是 27。
**上界要咬人，必须把“够不够得到”算进去**，而那是区域图（`regions.json`：36 块、起始 2 格）的事，
不是单点状态能表达的。

## 所以下一步只有一个方向

把上界改成**区域感知**的上界：先算「从当前区块出发、用现有钥匙/鞋子最多还能进哪几块」，
再只统计那些块里的宝石/药水。这需要：

1. 区域图（已就绪：`regions.json`，26 门 / 36 怪 / 31 跳跃边）；
2. 状态里加「当前区块 + 已进区块集合」；
3. 上界 = 已进区块 + 一次扩张可达区块的收益。

也就是说上界和区域图是同一件事，做完这个才谈得上在 120 个动作的尺度上搜。

## 复现

```powershell
node tools/h5mota-generalize/qiyue_search.mjs --pops 200000 --beam 30000 --beam-per-stat 15 --hp-floor 250 --sweep 100 --bounds on --out target/claims/qiyue-search-20261128-h/candidate-a.json
node --test tools/h5mota-generalize/test/qiyue-search.test.mjs
```
