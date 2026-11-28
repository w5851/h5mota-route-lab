# 神灯塔2：`light` → `darkLight` 一次性单向格（2026-11-28 第六轮，run-id `mlt2-oneshot-20261128-a`）

## 实机语义（沿用 `target/claims/mlt2-light-20261128-a/light-probe.json`）

| 观测 | 结果 |
|---|---|
| 站在 (5,7)，按 `down` 进 (5,8) | 这一格立刻从 `light`(noPass=false) 变成 **`darkLight`(noPass=true)**，勇士站在上面 |
| 什么都不按（两次读数） | 位置不动，不会被推开 |
| 再按 `down` 走到 (5,9) | 可以离开，但 (5,8) 保持 `darkLight` —— **回不去** |

即：既不是普通地板（可重复穿越），也不是实心墙（能进一次）。这是一条**一次性单向桥**。

## 这轮改了什么

1. **通用状态机** `lib/oneshot.mjs`（不写死塔名，判据是 id 形态 `light` / `darkLight` / `lightOff` / `lightOn`）：
   - `makeOneShotIndex(cells)`：格子 → 序号；
   - `canEnterOneShot(state, world, idx)`：已经花掉的返回 `false`；
   - `stepOneShot(state, world, idx)`：踩上去就把 `spent` 位记上（并回报 `oneshot-spent` 事件），
     已经花掉的返回 `null`（不合法）。站在已经花掉的格子上不影响离开。
2. **模型层分类**：`buildModel` 现在把它们标成 `type: "oneshot"`（以前落到 `floor`），并且
   - **不进连通块**（`isFree` 不含 oneshot）；
   - **不进 blocker 列表**（`isBlockers` 不含 oneshot）→ 静态搜索不会再把这条边当成“来回都能走”；
   - 单独登记在 `model.oneshot = {index, cells}`，并在 `model.gaps` 里报一条 `{kind:"oneshot"}`。
3. **回归测试** `test/oneshot.test.mjs`（5 项）：
   - 命名判别（正样本 + 负样本：`redPotion`、`lightJewel` 不算）；
   - 过一次 → 离开 → 回来被拒；
   - 站在已花掉的格子上照样能离开；
   - **重放录像**：stand (5,7) → 进 (5,8) → 走到 (5,9) → 回不去；
   - 塔级：`MagicLampTower2` 有 2 个 oneshot 格（`light@3,3`、`light@5,8`）、(5,8) 是 oneshot、
     blocker 列表里 **0** 条 oneshot、`gaps` 里有登记。

## 后果（这条改动会改变搜索结果，而且是往“更老实”的方向）

| 模型 | 神灯塔2 搜 E352(6,0) | 结果 |
|---|---|---|
| 旧（`light` 当 floor） | 17 步 | 给出「先进口袋再出来」的路线，**实机把人封死**（W 那轮在 (1,8) 反复无解） |
| 新（oneshot 不进图） | 3,000,000 pops / 405 s | **NO SOLUTION**（`target/claims/mlt2-oneshot-20261128-a/route.json`） |

「有路但会死」变成「没解并明确报缺口」。也就是说这两格是**承重**的：整条通关路线必须穿过它，
而过法只能是“单向一次”。

## 仍然缺的东西（下一轮）

要在保持老实的前提下真正解出神灯塔2，搜索状态得从「已开块的掩码」升级成
「掩码 + **勇士当前在哪个连通块**」，这样一次性单向边才能表达成“跨过去以后回不来”：
跨过 oneshot 时把英雄所在块改成对岸块，同时把这条边标成已用。这会牵动 `search.mjs` 的
可达性计算（现在可达集合是“已访问块邻接块的并集”，天然假设来回都通）。

## 复现

```powershell
$env:H5MOTA_WORK = (Resolve-Path target/ds-work).Path
node --test tools/h5mota-generalize/test/oneshot.test.mjs
node tools/h5mota-generalize/route_search.mjs MagicLampTower2 6 0 --out target/claims/mlt2-oneshot-20261128-a/route.json
```
