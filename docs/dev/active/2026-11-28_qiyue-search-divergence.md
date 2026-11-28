# 七月火山：搜索候选与原版执行器对齐（2026-11-28）

## 这一轮做了什么

1. `lib/qiyue-search.mjs`：动作级搜索。状态 = 位置/朝向 + 已拿道具、已杀怪、已开门、已买摊位、已开脚本门的位掩码 + `cishu` + `huoshan` + HP/攻/防/金/钥匙/跳跃靴。
   - 移动图按当前 `huoshan` 用 Dijkstra 算领域代价；跳跃是独立边（要花一双鞋，落点必须无图块）；
   - 没捡过的道具格是**终点**（可以踩上去捡，但不能当路过格，否则路径会顺手把道具捡了）；
   - 摊位按 `floors.events` 解析出的两步价（3 金 → 6 金，买满 hide）、跳跃靴 1 金、剑盾 20 金；
   - 击杀君王怪按 `afterBattle` 的 `openDoor` 脚本打开对应 `specialDoor`；
   - 未建模的脚本（man / coin 等）不进动作集，只报缺口。
2. `qiyue_search.mjs`：CLI，输出动作链 + **按键序列**（`plan[].keys`，方向键 / `jumpX`）+ 逐步期望状态，并明确标注 `scoring.kind = "model-self-scored"`。
3. `qiyue_verify.mjs`：把候选与原版执行器录像按动作边界逐项比对（位置/HP/攻/防/金/cishu/huoshan），首个不一致即“最短实机分歧”，附最短按键前缀。
4. `probe_counter.mjs` 支持 `faceX` / `jumpX` token。

## 结果：111 键里前 27 个动作逐步一致

`target/claims/qiyue-search-20261128-a/candidate-j.json`（37 个动作、111 键，模型自算 partial，**不是路线**）
→ `target/claims/qiyue-exec-20261128-d/`（原版执行器录像 + `verify.json`）。

前 26 个动作（含 3 次战斗、4 次买摊位、多个道具、7 次跳跃）位置、HP、攻防、金币、`cishu`、`huoshan` 全部一致。这说明计数状态、领域步进、两步摊位、跳跃靴预算、脚本开门这些机制已经在实机上对齐。

## 首个实机分歧（动作 26）

| 动作 | 坐标 | 按键 | 模型预期 | 实机结果 | 必要旗标/资源 |
|---|---|---|---|---|---|
| 26（黑史莱姆） | MT0 (14,9) | `jumpUp,up,up,up` | (14,10) HP 2336 `cishu` **2** | (14,10) HP 2336 `cishu` **3** | 跳跃靴 1 双、**蓝钥匙 1 把** |

逐键录像定位到第 73 键 `jumpUp`：

- 跳跃从 (14,14) 跨过 **(14,13) 的蓝门** 落到 (14,12)；
- 落地瞬间 **蓝钥匙 1→0**，`cishu` 1→2。

即：**跳跃靴越过钥匙门时，会顺手把门开掉（消耗钥匙并计一次开门）**。模型只把中间格当成“随便跨过去”，所以少算了一次计数和一个钥匙。

最短输入：从干净标题页（噩梦）执行到第 73 键即可复现，前缀在 `verify.json` 的 `firstDivergence.prefixKeys`。

处置：**修正**（不是换塔）。下一步改动只有一处——
跳跃边要求“中间格不是缺钥匙的门”，并把用掉的钥匙记到动作上（`keysUsed`），搜索里扣掉；`simulateKeys` 同样处理然后重跑同一份候选确认 `cishu` 对齐。

## 复现

```powershell
node tools/h5mota-generalize/qiyue_search.mjs --pops 30000 --beam 3000 --out target/claims/qiyue-search-20261128-a/candidate-j.json
node tools/h5mota-generalize/probe_counter.mjs target/ds-runtime/qiyuehuoshan --out target/claims/qiyue-exec-20261128-d --keys <候选 keys>
node tools/h5mota-generalize/qiyue_verify.mjs --candidate target/claims/qiyue-search-20261128-a/candidate-j.json --probe target/claims/qiyue-exec-20261128-d/counter-probe.json --out target/claims/qiyue-exec-20261128-d/verify.json
node --test tools/h5mota-generalize/test/qiyue.test.mjs tools/h5mota-generalize/test/qiyue-search.test.mjs
```

## 口径提醒

- `candidate-j.json` 是**模型自算分**的 partial 候选（atk 12 / def 11，打不动 E300 的 26 防），既不是路线也不是榜单成绩。
- 现在能确认的上限：可拾取道具把攻防顶到 21/21，必须靠 26 个摊位（12 个宝石摊位各两步、剑盾各 20 金）才能到 27+/28+；跳跃靴是消耗品，跨岩浆必须计价。
