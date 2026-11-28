# 七月火山：开路代价图（2026-11-28 第十二轮，run-id `qiyue-access-20261128-c`）

## 做了什么

把「到某一块要花几双鞋 / 几把钥匙」算成 **Pareto 前沿**，落成可查的表：

- `lib/qiyue-regions.mjs`
  - `buildAccessGraph(load, world)`：门格 → 相邻区块之间「1 把对应钥匙」；怪格 → 「0 代价」（实力另算）；
    跳跃边（中间不可站、落点不是实心）→ 「1 双鞋」。落点带道具的标成 `jump-item`（跳跃是否顺带捡道具未实测）。
  - `accessFronts(graph, startRegion, {shoes:12, keys:26})`：标签扩散，给每块一组不被支配的 (鞋, 钥匙)。
- `qiyue_access.mjs`：CLI，输出 `summary`（区块数 / 边数 / 可达块数）+ 每块的道具、摊位、最省标签与路径。

fixture 钉住两条：门/跳跃的代价；以及**同一块可能同时有「1 把钥匙」和「1 双鞋」两种走法**——这正是本塔
「鞋子当钥匙」的核心机制。

## 实测（噩梦，38 块）

| 指标 | 数值 |
|---|---|
| 区块 | 38（起始块 = 那 2 格口袋） |
| 边 | 103（跳跃 31 / 门 12 / 怪 22 / 跳跃落点在道具上若干） |
| 资源上限内可达 | **12 / 38** |
| 含宝石摊位的区块 | 8 个，其中**只有 4 个可达** |

可达的宝石区块与代价：

| 区块 | 摊位 | 最省代价 (鞋, 钥匙) | 路径 |
|---|---|---|---|
| 28 | blueJewel | (1, 0) | `jump-item@7,11` |
| 32 | redJewel | (1, 0) | `jump-item@5,13` |
| 27 | blueJewel | (1, 1) | `jump-item@5,13 · door@5,12` |
| 12 | blueJewel | (2, 0) | `jump-item@7,11 · jump@7,9 · enemy@7,7` |

也就是说：**在不额外开门/开怪的前提下，能摸到的宝石摊位只有 4 个（约 +2 攻 / +2 防）**——
这和搜索长期停在 atk 12 完全一致。

## 一处必须说明的偏差

`access` 报告说「12 块可达」，但**搜索实测进过 18 块**（上一轮的 `regionsVisited`）。方向是安全的
（图比搜索更保守），原因是图只连「门/怪格相邻的区块」，而实际可以通过一连串开门把若干非区块格串起来。
所以：

- **搜索的 `regionMask` 是权威的通行度量**；
- `access.json` 是「乐观下界够不到哪儿」的近似，用来给搜索提供代价线索，不用于判定。

## 下一步

把这张图接进搜索的优先级：`--heuristic access` 现在是「已进块数」，改成「到最近宝石区块的
(鞋, 钥匙) 代价之和」；同时状态键要把 `regionMask` 纳入，否则同一位置不同通行历史的支配关系是错的。

## 复现

```powershell
node tools/h5mota-generalize/qiyue_access.mjs --out target/claims/qiyue-access-20261128-c/access.json
node --test tools/h5mota-generalize/test/qiyue-regions.test.mjs
```
