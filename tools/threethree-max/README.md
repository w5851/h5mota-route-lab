# 复核第三塔录像

发布版结算日志、截图、简化地图和事件计划见 [threethree](../../examples/h5mota/threethree/README.md)。在仓库根目录运行以下命令，先从计划生成 1963 的按键，再由游戏编码原生录像，检查解码动作一致，并从发行版标题页回放到结算。需安装 Python Playwright 和 Chrome，并能访问发行站点。

```powershell
python -X utf8 tools/threethree-max/materialize.py examples/h5mota/threethree/verification/1963-plan.json --compact
python -X utf8 tools/threethree-max/verify.py target/threethree-max/compact-1963.json 1963 rerun-1963
python -X utf8 tools/threethree-max/upper.py
```

新录像存于 `target/threethree-max/rerun-1963/threethree_1963.h5route`。若手头有历史原生录像，可加 `--file <你的录像路径>` 验证那一份。

搜索图可以用 `world.py` 重建。每个怪、道具和门有独立的编号。收集或清理后，原来隔开的通路会连在一起。状态保存完整的已访问格子，以及血量、攻击、防御、金币和钥匙。`materialize.py` 按真实楼梯落点重新寻路，输出方向、瞬移和菜单选择。

`preparation.py` 从第三塔的开局生成左下角的三次仙子往返。`visits.cpp` 搜索可多次进塔的准备过程与最终一轮。`openings.py` 枚举只消耗开局钥匙、击杀绿头怪的准备结果，`sweep.cpp` 对每种结果搜索收尾顺序。`macro.cpp` 和 `evolve.cpp` 搜索单次进塔的门和战斗顺序。

`proof.cpp`、`exact.cpp` 和 `topo.cpp` 按商店购买顺序给单次进塔计算上界。`patterns.py` 生成放宽区域外路径限制的额外估计。达到时间或状态数上限时，报告保留未展开分支的上界。`upper.py` 的资源与战损上界同时覆盖多次进入第三塔。各搜索程序使用的 H、K、A、D 分别表示买血、黄钥匙、攻击和防御。
