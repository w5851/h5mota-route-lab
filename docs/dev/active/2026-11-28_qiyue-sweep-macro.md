# 七月火山：动作语义抽公共 + 贪心扫尾（2026-11-28 第七轮，run-id `qiyue-exec-20261128-i`）

## 结果先说

**182 键 / 42 个动作，原版执行器逐步回放 `complete: true`**（42 个动作边界位置/HP/攻/防/金/钥匙/
`cishu`/`huoshan` 全对，终局 HP 83 攻 12 防 14 `cishu` 3 `huoshan` 8）。仍是 partial 候选，不是路线。

## 这轮改了什么

### 1. `applyQiyueAction`：把“动作作用到状态”的语义从搜索主循环里抽出来

以前这段逻辑（跳跃靴预算、跨门顺手开锁、摊位不移动、君王怪双计数、道具乘法效果……）只存在于
`searchQiyue` 的循环体里，谁想复用就得复制一遍。现在抽成导出函数：

```js
applyQiyueAction(world, load, cur, action, { bossIdx, hpFloor }) -> { state, boss } | { reject }
```

搜索主循环改成一句调用，行为完全不变——证据是 **10 项 fixture 全过**（包括两步摊位、君王双计数、
跳跃跨门、`cishu`/`huoshan` 精确值），以及 182 键候选与原版逐步一致。

### 2. `sweepQiyue`：贪心扫尾

从任意状态出发，反复挑“当前最划算且合法”的一步（评分 = 攻防增量 ≫ 摊位 > 道具 > 战斗 > 门，
再减去领域代价与价格），直到没有可做的或到达 `maxActions`。它不引入新语义，只是把
`applyQiyueAction` 串起来，所以产出的仍是可逐键回放的动作链。

CLI 加了 `--sweep N`：搜索结束后从 `best ?? bestPartial` 继续扫尾，取攻防更高的那个结果。

### 3. 实测：扫尾能延长，但救不了“饿死”的状态

| 起点 | 扫尾结果 |
|---|---|
| 搜索终局（HP 301、金 0，正贴血量地板 300） | 只多 1 步（一场战斗），HP 掉到 83，之后全部动作被“血量/金币不够”拒绝 |
| 开局状态（HP 2046 一路打到金 1） | 7 步（5 道具 + 2 摊位） |
| 把血量地板设成 1500（高于开局 500） | 搜索直接塌成 **1 pop**（所有子状态都低于地板）——地板必须低于开局血量 |

## 结论：瓶颈还是“血量 → 攻击 → 金币”的循环

扫尾的价值函数现在是“攻防优先”，但本塔真正的卡点是**血量**：走到 (7,7) 附近的领域每格 10+，
HP 撑不住就没有下一步。下一轮要么把扫尾的评分改成“先补 HP 再补攻防”的两段式，
要么让搜索按 `HP 档` 额外分桶（现在是按 `(攻,防)` 分桶），让“血厚”的路线也能活到后期。

## 复现

```powershell
node tools/h5mota-generalize/qiyue_search.mjs --pops 60000 --beam 12000 --beam-per-stat 40 --hp-floor 300 --sweep 80 --out target/claims/qiyue-search-20261128-f/candidate-b.json
node tools/h5mota-generalize/probe_counter.mjs target/ds-runtime/qiyuehuoshan --out target/claims/qiyue-exec-20261128-i --keys <候选 keys>
node tools/h5mota-generalize/qiyue_verify.mjs --candidate target/claims/qiyue-search-20261128-f/candidate-b.json --probe target/claims/qiyue-exec-20261128-i/counter-probe.json --out target/claims/qiyue-exec-20261128-i/verify.json
node --test tools/h5mota-generalize/test/qiyue-search.test.mjs
```
