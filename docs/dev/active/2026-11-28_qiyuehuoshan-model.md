# 七月火山建模入口

## 固定身份

- 塔：qiyuehuoshan，版本 Ver 2.7
- 最高难度：Hell/噩梦
- 榜单：七月火山里跑出来啦，当前最高 558，下一条 546
- 开局：MT0 (7,14)，500 HP、10 攻、10 防、5 金、无钥匙
- 胜利：击败 (7,7) 的 E300 火山
- 地图：15×15，46 个敌人、67 个道具、35 个门、50 个岩浆格

站点榜单的缓存页面在 target/strategy-20261128/qiyuehuoshan-site.html，原版最高难度快照在 target/ds-work/runtime_qiyuehuoshan.json，静态工程在 target/ds-work/towers/qiyuehuoshan，实测伤害表在 target/ds-work/dmg_qiyue.json。最高榜分的具体栏位来自页面 JSON，只有一个 558。

## 动态规则

plugins.js 的 shengji() 在每次战斗结束、开门结束和取物结束后把 cishu 加一。达到 5 时把 cishu 清零，并将 huoshan 加一。functions.js 的领域计算使用 range + huoshan，每个领域格的额外伤害是：

```
(huoshan - max(abs(dx), abs(dy)) + 2) * enemy.value
```

zoneSquare 为真时取方形范围，否则取十字范围。E300 是 18313 HP、28 攻、26 防、special 15、value 2、方形领域 1。这个变量足够小，适合进搜索状态，不能被当作固定静态伤害。

## 当前已知工具边界

旧 dmg_qiyue.json 是 result.rows[].dmg，键是 atk/def，且只覆盖 10–26 的步长 2。适配器已接受这个格式，并为 qiyuehuoshan 自动寻找该文件。表中 skeleton、yellowKing、greenKing、redKing 和 E300 的部分数值为不可战或特殊机制哨兵，不能直接用普通公式替代。

普通区域搜索当前在未建模商店、跳跃鞋、岩浆和每五次计数时会很快报告无解。这个结果只说明静态模型缺少动作语义。下一步先导出单步计数、领域伤害和商店购买的原版探针，再把它们作为可回放的状态转移加入搜索。
