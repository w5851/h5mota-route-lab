# 华夏之战（huaxia）

用户提供的 H5Mota 本地工程，当前只做工程 Recon，还没有路线或建模产物。

## 来源

- 用户本地压缩包：`D:\Desktop\huaxia.zip`（3.11 MB，216 个条目）
- 压缩包根目录：`华夏之战`（ZIP 未设 UTF-8 标志，条目名是 GBK 字节，解包时按 GBK 解释）
- 解包位置：本目录下 `raw/`（git 忽略）

## 本地文件

以下内容按仓库规则**不入库**：

- `raw/`：解包后的完整工程（`project/`、`libs/`、`_server/`、`常用工具/`）
- `raw/project/*.js`：未压缩塔数据（`data` / `enemys` / `items` / `icons` / `maps` / `functions` + `floors/`）
- `raw/project/project.min.js`：运行时真正加载的压缩工程，**道具效果表只在这里**
- `raw/libs/*.js`：样板引擎未压缩源码

不要在未确认再分发许可前提交塔的原始资源。

## 工程概览

- `data.firstData.version = "Ver 2.2"`，`name = "huaxia"`，`title = "华夏之战"`
- 只有一档难度（`简单` / `Easy`）
- 活跃楼层 15 个：`MT2`（起点）+ `F1`–`F14`；`MT0/MT1/sample0..2` 是样板残留
- 敌人定义 64、道具定义 47、tile 定义 188，楼层统一 13x13
- 通关判定：`F5` 的 `afterBattle`（`6,6`，`enemy48/steelGuard` = 炎帝）触发 `win`

详细结构、升级曲线、`item_ratio` 逐层倍率、NPC 商店与工具适配现状见
[`docs/research/huaxia-tower-recon.md`](../../../docs/research/huaxia-tower-recon.md)。

## 复现命令

```powershell
# 解包（按 GBK 解释条目名，去掉压缩包根目录层）
python - <<'PY'
import zipfile, os, shutil
src, dst = r"D:\Desktop\huaxia.zip", r"examples\h5mota\huaxia\raw"
shutil.rmtree(dst, ignore_errors=True)
with zipfile.ZipFile(src) as z:
    for i in z.infolist():
        rel = i.filename.split("/", 1)[-1]
        if not rel or i.is_dir():
            continue
        target = os.path.join(dst, *rel.split("/"))
        os.makedirs(os.path.dirname(target), exist_ok=True)
        with z.open(i) as f, open(target, "wb") as out:
            shutil.copyfileobj(f, out)
PY

# adapter 现状（会把 huaxia 当成 Shadow001 的楼层处理，见 recon 文档）
node tools\h5mota-adapter\dist\cli.js convert --project examples\h5mota\huaxia\raw\project --difficulty Easy --out target\huaxia\Easy.ir.json
```

## 状态

- 2026-12-05：解包 + Recon 完成，adapter 能解析文件但对 huaxia 结论无效（硬编码 Shadow001 难度表）。
- 尚未做的：机制建模、历史路线复现、搜索、原生 runtime 回放验收。
