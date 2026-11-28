# 七月火山：通行优先（access）目标 + 区块计数（2026-11-28 第十一轮，run-id `qiyue-exec-20261128-j`）

## 结果先说

`--heuristic access` 的候选（48 个动作 / 151 键）在原版执行器 **`complete: true`** 逐步一致
（48 个动作边界全对，终局 (11,6) HP 637 攻 12 防 12 `cishu` 4 `huoshan` 9）。
仍是 partial 候选，不是路线。

## 这轮加了什么

1. **静态区块表进搜索**：`makeSearchWorld` 现在自己算（不用开门/杀怪就能走的格子）分块，
   结果 38 块，起始块 = 起始口袋里那 2 格，最大块也只有 5 格——地图被岩浆切得极碎。
2. **状态里记“进过哪些块”**：`regionMask`（BigInt 位掩码），每次动作后按落点所属块置位；
   输出里新增 `best.regionsVisited`，让不同配置之间可以**可比**地比较“打开了多少地图”。
3. **`--heuristic access`**：优先级变成
   `已进块数(1e8) > 鞋子(1e5) > 钥匙(1e4) > 攻防 > 血线 > 深度`。
   依据是上一轮的反事实实验（血量无限时攻也只到 13）。

## 实测对比（同预算 150k pops / beam 20k / 分桶 30 / 地板 200 / 扫尾 60）

| 启发式 | 进过区块 | atk | def | hp | 金 | 动作 | 道具 | 摊位 |
|---|---|---|---|---|---|---|---|---|
| `stats`（旧） | 14 | 12 | 17 | 726 | 30 | 42 | 15 | 9 |
| **`access`（新）** | **18** | 12 | 12 | 637 | 39 | 48 | 20 | 11 |

通行优先确实多打开了 4 块地图（38 块里的 18 块），代价是攻防各掉 5/5——这正是本塔的取舍。

## 通行资源账（下一步的输入）

| 资源 | 数量 |
|---|---|
| 门（需要钥匙） | 26 扇 |
| 全塔钥匙道具 | **1 把蓝钥匙** |
| 跳跃靴摊位 | 12 个（各 1 金） |
| 跳跃边（跨岩浆/跨门） | 31 条 |
| 挡路怪 | 36 只 |

**门多钥匙少**，所以打开地图主要靠「用鞋子跨门/跨岩浆」。要让 access 目标真正咬合，下一步要把
「还要几双鞋才能进下一块」做成显式代价：状态里已经有 `shoes`，区块图里已经有 31 条跳跃边，
缺的是把两者接起来——即“从当前块到目标块最少要几条跳跃边”。这个量在区块图上是一次最短路。

## 复现

```powershell
node tools/h5mota-generalize/qiyue_search.mjs --pops 150000 --beam 20000 --beam-per-stat 30 --hp-floor 200 --heuristic access --sweep 60 --out target/claims/qiyue-search-20261128-j/candidate-a.json
node tools/h5mota-generalize/probe_counter.mjs target/ds-runtime/qiyuehuoshan --out target/claims/qiyue-exec-20261128-j --keys <候选 keys>
node tools/h5mota-generalize/qiyue_verify.mjs --candidate target/claims/qiyue-search-20261128-j/candidate-a.json --probe target/claims/qiyue-exec-20261128-j/counter-probe.json --out target/claims/qiyue-exec-20261128-j/verify.json
```
