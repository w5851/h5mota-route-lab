# 七月火山建模入口

## 固定身份

- 塔：qiyuehuoshan，版本 Ver 2.7
- 最高难度：Hell/噩梦
- 榜单：七月火山里跑出来啦，当前最高 558，下一条 546
- 开局：MT0 (7,14)，500 HP、10 攻、10 防、5 金、无钥匙
- 胜利：击败 (7,7) 的 E300 火山（`afterBattle{"7,7":[{"type":"win"}]}`）
- 地图：15×15，46 个敌人、67 个道具、35 个门、50 个岩浆格

站点榜单的缓存页面在 `target/strategy-20261128/qiyuehuoshan-site.html`，原版最高难度快照在
`target/claims/qiyue-counter-20261128-a/runtime_qiyuehuoshan.json`，静态工程在
`target/ds-work/towers/qiyuehuoshan`，实测伤害表在 `target/ds-work/dmg_qiyue.json`。

## 动态规则（已按塔工程核对，不是推测）

`plugins.js` 的 `shengji()`：`cishu += 1`；到 5 时 `cishu = 0`、`huoshan += 1`。
调用点三处：`functions.js` 的 `afterBattle`、`afterOpenDoor`、`afterGetItem`。

普通领域（`functions.js updateCheckBlock`）：`range = (enemy.range + huoshan) || 1`，
`zoneSquare` 决定方形/十字，格内伤害 `+= (huoshan - max(|dx|,|dy|) + 2) * enemy.value`。
本层只有 E300 带领域：`range 1`、`value 2`、`zoneSquare true`。

结算方式（`libs.min.js checkBlock`）：**每踏上一格扣该格的 `checkBlock.damage`**；当该格伤害 ≥ 当前 HP
时引擎直接拒绝进入。领域不是战斗加成，是移动成本。

## 2026-11-28 实测（`qiyue-counter-20261128-a`）

9 键录像 `up,right,right,up,up,up,up,up,left`，逐键记录在 `counter-probe.json`：

| 键 | 结果 |
|---|---|
| up | (7,13) 绿血瓶 500→1300，`cishu` 0→1 |
| right | (8,13) 跳跃靴摊位：金 5→4、`jumpShoes` 0→1、**`cishu` 1→2（摊位也计数）** |
| right | 踩进空出来的摊位格 (8,13) |
| up | 与 (8,12) 绿史莱姆战斗：HP −56、金 +2、`cishu` 2→3；勇士不移动 |
| up | 走到 (8,12) |
| up | (8,11) 红血瓶 +150，`cishu` 3→4 |
| up | (8,10) 箭头格（按上进入） |
| up | (8,9) 红血瓶 +150，`cishu` 4→5 → **`huoshan` 0→1** |
| left | (7,9) 蓝血瓶 +300，**同时被领域扣 2**（1844−2=1842） |

引擎自己的 `checkBlock.damage`：`huoshan=0` 时 (7,7) 周围 8 格各 2；`huoshan=1` 时 24 格，
内圈 4、外圈 2。模型 `zoneDamageMap` 两张图逐格一致。

## 当前工具

- `lib/qiyue.mjs`：`loadQiyue` / `shengji` / `battleDamage`（`getDamageInfo` 移植：坚固 3、模仿 10、
  魔攻 2、连击 4/5/6、先攻 1、破甲 7、反击 8、净化 9、吸血 11、无敌 20）/ `zoneDamageMap` / `simulateKeys`
- `probe_counter.mjs`：原版单步探针，按给定按键序列记录每步 HP/金/钥匙/道具/`cishu`/`huoshan`/领域图
- `test/qiyue.test.mjs`：计数、领域增长、伤害表复现（500+ 格）、录像逐步对齐

复现：

```powershell
node tools/h5mota-generalize/capture_runtime.mjs qiyuehuoshan --out target/ds-runtime/qiyuehuoshan
node tools/h5mota-generalize/dump_runtime.mjs target/ds-runtime/qiyuehuoshan --out target/claims/qiyue-counter-20261128-a/runtime_qiyuehuoshan.json
node tools/h5mota-generalize/probe_counter.mjs target/ds-runtime/qiyuehuoshan --out target/claims/qiyue-counter-20261128-a --keys up,right,right,up,up,up,up,up,left
node --test tools/h5mota-generalize/test/qiyue.test.mjs
```

## 2026-11-28 实测二：跳跃靴与岩浆（`qiyue-jump-20261128-a`）

6 键录像 `up,right,right,left,up,useJump`：

| 键 | 结果 |
|---|---|
| up | (7,13) 绿血瓶 +800，`cishu` 1 |
| right | 买跳跃靴：金 5→4、鞋 0→1、`cishu` 2 |
| right | 踩进空出来的摊位格 (8,13) |
| left | 回到 (7,13) |
| up | 前方 (7,12) 是岩浆：**只转身，不移动、不计数、不掉血** |
| useJump | 从 (7,13) 跳到 **(7,11)**（越过 (7,12) 的岩浆），鞋 1→0，`cishu` 不变 |

`items.js` 的 `useItemEffect.jumpShoes` 是 `jumpHero(nextX(2), nextY(2))`，`canUseItemEffect` 要求落点
`getBlockId == null`（完全无图块）。2.7 的入口是 `core.useItem(id)`，它自己会把 `item:<id>` 记进 route，
所以这条是合法的原生输入。模型 `simulateKeys` 已支持 `useJump`，两份录像逐键对齐。

## 尚未建模（缺口，按顺序补）

1. **specialDoor**：4 个，`trigger openDoor` 且没有钥匙，由 `afterBattle` 的脚本打开
   （(8,6)→开 (9,14)、(6,8)→开 (8,1)、(6,6)→开 (13,5)、(8,8)→开 (1,11)）——属于脚本事件。
2. **金币经济**：`coin` / `moneyPocket`（+10 金）/ `man` NPC / `blueJewel` 摊位（`trigger action`）
   都是脚本，未建模前一律报缺口。
3. **搜索接入**：`lib/qiyue.mjs` 目前只做“按录像走”，还没有把 `(cishu, huoshan)` 放进 `searchRoute`
   的状态里；这是下一步，且必须先有一个局部 fixture 的状态转移测试。
4. **领域台阶**：目前只在 (7,7) 周围 24 格内实测过；靠近 E300 的走位步骤（每一步都扣领域）要在路线
   接近 boss 时再取一次录像对账。
5. `getDamageInfo` 的支援怪/光环（本层无）、`血网`（本层 0 格）暂不实现。

在这些补完之前，`searchRoute` 报“无解”只代表静态模型缺动作，不代表塔无解；模型自算分不得当路线。
