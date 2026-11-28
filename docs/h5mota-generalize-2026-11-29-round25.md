# h5mota 泛化测试：第 24 轮（2026-11-28 上午）

## 一句话

模型升级后 `Orange3` 的自算成绩从 304 涨到 **528**（记录 52），
实机也第一次用上了"传送式飞行"（`fly (6,11) → (6,1)` 成功），
但它的路线是"先亏 999 点血换资源"的**全押式计划**，实机里血量再也回不来。

## 1. 模型新成绩（PLAN_MS=30s）

```
★BEAT Orange3          rec=52   model=528   ← 比上一轮 304 又高
★BEAT MagicLampTower2  rec=1    model=175   （默认模式记录 100）
      1minute          rec=82   model=82
      GhostTower4      rec=268  model=262
      GhostTower2      rec=234  model=68
```

`Orange3` 提升来自本轮修的 **bombedNow**（按计划真炸）与 **centerFly** 建模。

## 2. Orange3 路线（8 步，1 次飞行、6 次炸弹）

```
e:redWizard(6,10)  fly→c1  e:slimeman(3,5)[B]  e:zombieKnight(7,6)[B]
w:blockWall(1,2)[B]  e:redWizard(9,3)[B]  e:yellowGateKeeper(3,9)[B]  e:skeleton(8,2)[B]
finalHp=528  bossDmg=1634
```

## 3. 实机：两处硬伤

```
[pickup] hp=1000 tools={pickaxe:1,bomb:1,centerFly:1}
[plan] 模型终局=528 步数=8
  [目标变了] (6,10) 现在=空格        ← 追人怪已经走了，计划作废
[replan 1] 模型终局=372
  enemy:zombieKnight(7,11) -> hp=1   ← 一刀亏 999（模型认为"还剩 1 血没事"）
  fly (6,11) → (6,1) hp=1            ← 飞行本身成功
[stop] 重规划无解 (hp=1)
```

两个硬伤：

1. **敌人会追人**：第一个目标就位错，整条路线失效
2. **全押式计划**：模型认为"hp 999 → 1"仍然可行，因为它假设后续能靠药水回血；
   但实机里（受限拾取模式下）不回血 → 直接走到死路

对比实验：全量拾取模式下，光"走路捡东西"就被追人怪磨掉 487 血（1000→513），
模型随即"起点无解"。

## 4. 结论

`Orange3` 需要的是 **"每步都精确核算血量的在线规划"**，
而不是一次性大计划——这与当前"模型出计划 → 执行器照做"的架构不匹配。

## 5. 现状

| 塔 | 记录 | 模型 | 实机 |
|---|---|---|---|
| 1minute | 82 | 82 | **通关 hp=82（=记录）** ✅ |
| Orange3 | 52 | **528** | 追人怪 + 全押计划 → hp=1 |
| MagicLampTower2 | 100 | 175 | 门/墙已打通，卡跨图 |
| GhostTower4 | 268 | 262 | 怪动态生成 |
