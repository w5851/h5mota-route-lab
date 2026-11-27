# h5mota 泛化测试：第 11 轮（2026-11-28 上午）

## 一句话

**找到了定位 boss 的正确字段**（`floors[fid].afterBattle` 的 key 就是格子坐标），
97 座塔全量重导后批量求解：**2 座模型成绩超过榜单**，其中最诱人的是
`MagicLampTower2`（模型 173）。但"照路线执行"还差最后一环，本轮没拿下。

## 1. 关键突破：boss 格 = `floors[fid].afterBattle` 的 key

之前 `analyze()` 找 boss 只覆盖少数塔。真相是：

```js
core.floors[fid].afterBattle = { "6,0": [ {type:"win"} ], ... }   // key 就是 "x,y"
```

把它写进运行时快照（`winCells`）后，**97 座塔里 66 座能定位 boss**（其余塔的通关写在自定义插件里）。

## 2. 全量重导 + 批量求解结果

```
总 97 座；能定位 boss 66 座；有解 5；超记录 2
★BEAT Orange3          rec=52  model=304  boss=6,0:redKing
★BEAT MagicLampTower2  rec=1   model=173  boss=6,0:E352
      1minute          rec=82  model=82
      GhostTower4      rec=268 model=262
      GhostTower2      rec=234 model=68
```

### MagicLampTower2 的记录要小心

这座塔有**多个模式、各有独立榜单**：100（巨型史莱姆）/7/10/33/**1**（闪现模式·吸血鬼）/2…
我的 `records.json` 取的是最小值 1，而游戏默认开局是第一个模式（记录 100）。
所以真正要打的是 **173 vs 100**——仍然超，但必须确认开局模式。

## 3. 执行器：还差"边开门边捡道具"

新写的 `engine/exec_route.mjs` 按 `route_<tower>.json` 顺序执行（走到旁边 → 开门/破墙/战斗/炸弹）。
实机跑 MagicLampTower2：

```
[pickup] hp=1150 items={"pickaxe":1,"yellowKey":1,"bomb":1}
door:yellowDoor(4,9) -> hp=1150      ← 开成
door:yellowDoor(0,10) -> hp=1150 atk=11   ← 开成
[skip] 走不到 autotile5(9,0) / greenSlime(8,7) / ...   ← BFS 到不了
[BOSS] hp 1150 -> 1150   ← 没打上
```

原因是模型给的是"组件级"路线，而执行器的 BFS 只看当前可通行格；
一旦某一步的落点还没被前一步打开，就会"走不到"。需要对每一步用**模型里该步的连通组件**来定位站位。

## 4. 一个必须记住的运维教训

本轮多次出现"hp 突然回到 1000"的假日志——原因是**同时跑了 2~3 个规划进程**，
它们各自开浏览器、往同一个日志文件里写，看起来像"游戏自己重开"。
以后每次实机只允许一个进程，启动前先 `job_list` 确认。

## 5. 下一轮

1. `exec_route` 的站位改用"模型组件内的格子"，而不是纯实时 BFS
2. 先打 `MagicLampTower2`（确认默认模式 = 记录 100；模型 173 有 73 点余量）
3. 再打 `GhostTower4`（262 vs 268，差 6 点，靠搜索再挤一挤很可能翻盘）
