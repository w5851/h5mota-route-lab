# 七月火山：全局商店可达性（2026-11-28 第五轮，run-id `qiyue-shop-access-20261128-c`）

## 为什么查这件事

`data.js` 里除了 26 个地图摊位，还定义了三个**全局商店**：

| id | 名字 | 结算货币 | 内容 |
|---|---|---|---|
| `moneyShop1` | 1F金币商店（和蔼伯伯） | 金币 | 生命+200(4 金)、攻击+4、防御+4、魔防+10 |
| `expShop1` | 1F经验商店 | 经验 | 等级+1(100)、攻击+5(30)、防御+5(30) |
| `keyShop1` | 回收钥匙商店 | 钥匙 | 黄钥匙 10 金、蓝钥匙 50 金 |

只要金币商店能用，「攻防只能来自 26 个摊位、上限 27/27」的结论就作废（摊位 +12 攻要 54 金，
而金币商店买一次攻击是 20 金起）。所以必须先把可达性测死。

## 结论：**玩家不可达**（有证据，不是猜）

| 证据 | 观测 |
|---|---|
| 工具栏按钮 `#img-shop` | `getComputedStyle` → **`display: none`**，`getBoundingClientRect` 全 0，`page.click` 报 “Element is not visible” |
| 键盘入口 | 按 `v`、按 `c` 都**不产生任何事件**（`core.status.event` 保持 `null`） |
| 地图事件 | 全塔 `events.js` / `items.js` / `floors.min.js` 里**没有任何** `openShop`/`openQuickShop` 调用，`keyShop1` 只在 `data.js` 被定义 |
| 引擎入口确实通 | `core.openQuickShop()` → `event: "selectShop"`，列表 = 1F金币商店 / 1F经验商店 / 回收钥匙商店 / 返回游戏 |

也就是说：商店逻辑是通的，但**游戏里没有任何一个玩家可用的入口**（按钮被隐藏、无快捷键、无地图事件）。
所以仓库里 `2026-11-28_qiyue-win-condition.md` 的「攻防只能靠 26 个摊位、上限 27/27」**仍然成立**。

## 顺手测到的商店语义（就算够不着，也记下来省得以后重测）

用引擎入口 `core.openShop("moneyShop1")` 打开，再用**键盘**在商店里选（这条是合法输入）：

| 操作 | 结果 |
|---|---|
| 打开 | 文本「七月啊，给我 20 金币就可以：」，选项 生命+200（4 金币）/攻击+4/防御+4/魔防+10/离开 |
| `↓ ↓ Enter` | 金币 100 → 80，**防御 +4**（这一次扣 20） |
| 数字键 `2` | 金币 80 → 40，**攻击 +4**（这一次扣 **40**） |
| 数字键 `1` | 金币 40 → 36，**生命 +200**（这一项按选项自身价 4 金） |

价格曲线来自 `need: "20+10*times*(times+1)"`，`times` 是**该商店的累计购买次数**（不分选项）：
20 → 40 → 80 → 140 → 220 …
所以就算可达，它也不比摊位便宜（摊位 4.5 金/+1，商店第一次就是 20 金/+4 = 5 金/+1 且越买越贵）。

## 产物

- `tools/h5mota-generalize/probe_shop.mjs`：语义探针（引擎入口打开 + 键盘购买 + 扣费/属性）
- `tools/h5mota-generalize/probe_shop_access.mjs`：玩家可达性探针（工具栏按钮可见性、按键、`openQuickShop` 对照）
- `target/claims/qiyue-shop-20261128-{a..e}/`、`target/claims/qiyue-shop-access-20261128-{a..c}/`

## 复现

```powershell
node tools/h5mota-generalize/probe_shop_access.mjs target/ds-runtime/qiyuehuoshan --out target/claims/qiyue-shop-access-20261128-c
node tools/h5mota-generalize/probe_shop.mjs target/ds-runtime/qiyuehuoshan --out target/claims/qiyue-shop-20261128-e
```

## 对搜索的影响

0。商店不可达就不进动作集；`coin`（+1 金）本来就是普通道具，`man`（商人）确认是全局事件 `回收钥匙商店`
的同名脚本，也不是地图格。剩下的未建模脚本只有"滑冰事件"这类与胜负无关的装饰事件。
