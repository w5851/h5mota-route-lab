# 七月火山：跳跃跨钥匙门 + 门注册修复（2026-11-28 第二轮，run-id `qiyue-exec-20261128-f`）

## 结果先说

**161 键 / 41 个动作，原版执行器逐步回放完全一致（`complete: true`）。**
比对项：位置、HP、攻、防、金币、钥匙、道具、`cishu`、`huoshan`，每个动作边界一项不差。

- 候选：`target/claims/qiyue-search-20261128-b/candidate-b.json`
- 录像：`target/claims/qiyue-exec-20261128-f/counter-probe.json`
- 比对：`target/claims/qiyue-exec-20261128-f/verify.json`（41 行全空 `diffs`）
- 终局（实机）：(8,5) HP 3321 攻 12 防 14 金 0 `cishu` 1 `huoshan` 8 —— 和模型自算的 `best` 完全一致
- 动作构成：道具 17、摊位 13（含两步宝石摊位）、战斗 10、蓝门 1（5,4）

**这不是路线，也不是榜单成绩**：atk 12 / def 14 打不动 E300（防 26），E300 也没掉血。模型自算分 = `hp 3321`，榜单分无变化。

## 这一轮改了什么

### 1. 跳跃靴跨钥匙门（新机制，两个方向都测过）

| 输入 | 中间格 | 有钥匙 | 结果 |
|---|---|---|---|
| `jumpUp` | (14,13) 蓝门 | 是 | 落到 (14,12)，**蓝钥匙 1→0，`cishu` +1** |
| `jumpUp` | (5,6) 红门 | 否 | 照样落到 (5,5)，门留着，`cishu` 不变 |

证据：`qiyue-exec-20261128-d` 第 73 键、第 105 键；本地 fixture `fixture: jumping over a keyed door opens it only when the key is in hand`（三种样本：有钥匙 / 没钥匙 / 没鞋）。

推论：**跳跃靴可以当“跳门”用**，不需要钥匙也能过门——这是搜索里一条以前没有的路。

### 2. 门根本没被注册（模型 bug，实机抓出来的）

`makeSearchWorld` 用 `c.keys && c.keys.length` 认钥匙门，但 2.7 的 dump 里 `doorInfo.keys` 是 `null`，钥匙种类编在门 id 上（`blueDoor`/`yellowDoor`/`redDoor`）。所以：

- `doorIds.size` 一直是 **0**，搜索从来没开过门，`doorOffered` 恒为 0；
- 上一轮那张“第二个分歧”的表其实就是这个 bug 的副作用。

修法：`keyOfDoor(id)`（`lib/qiyue.mjs` 导出），`doorIds` 用它认门，门的交互键也用它取钥匙种类。
修完 `doorIds.size = 31`、`doorOffered` 从 0 变成 116260，候选里第一次出现 `door` 动作。

### 3. 顺带修掉的两个模型错误

- 道具格必须当**终点**（可以踩上去捡，不能当路过格），否则路径会顺手把道具捡了，`cishu`/`huoshan` 就跟实机对不上（上一轮动作 13 的分歧就是这么来的）；
- 落点/站位格不能是“还没捡的道具格”（站上去等于捡了），否则门、摊位会被错误地判成可交互。

## 复现

```powershell
node tools/h5mota-generalize/qiyue_search.mjs --pops 40000 --beam 4000 --out target/claims/qiyue-search-20261128-b/candidate-b.json
node tools/h5mota-generalize/probe_counter.mjs target/ds-runtime/qiyuehuoshan --out target/claims/qiyue-exec-20261128-f --keys <候选 keys>
node tools/h5mota-generalize/qiyue_verify.mjs --candidate target/claims/qiyue-search-20261128-b/candidate-b.json --probe target/claims/qiyue-exec-20261128-f/counter-probe.json --out target/claims/qiyue-exec-20261128-f/verify.json
node --test tools/h5mota-generalize/test/qiyue.test.mjs tools/h5mota-generalize/test/qiyue-search.test.mjs
```

## 下一步（搜索侧，不是机制侧）

机制层现在够用了（门/钥匙/摊位/跳跃/领域/计数都对得上）。卡点在**搜索预算与启发式**：

- 41 个动作只到 atk 12 / def 14，而 E300 需要 **atk ≥ 27** 才能破防、**def ≥ 28** 才能免伤；
- 26 个摊位是唯一的上限来源（12 个宝石摊位两步 +1/+1、剑盾各 20 金 +5），所以搜索必须把“攒钱 → 买满宝石 → 再买剑盾”当成主线，而不是“先捡便宜道具”；
- 下一步：把 `prio` 从“HP 优先”改成“**摊位剩余购买力**（金币 + 可回收道具折算）+ 攻防缺口”并加 beam 分层；同时给 `coin`/`man` 脚本补建模（现在只报缺口）。
