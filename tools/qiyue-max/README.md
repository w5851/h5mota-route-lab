# 七月火山原生搜索实验

各个 C++ 程序独立编译，统一读取 `board.txt` 和相应的路线种子。`search.cpp` 提供交互次序搜索；`exact.cpp` 在固定交互次序下枚举走法；`procure.cpp` 同时调整采购；`focus.cpp` 维持针对不同开局的候选；`subset.cpp` 在固定骨架中重排一组指定交互。其他程序保留较早的搜索窗口和拼接实验。

`export.mjs` 从已保存的运行时快照和 JavaScript 候选生成地图与种子。它默认读取本机同级 `h5mota-ds-run/target/` 下的缓存；若迁移实验，先准备对应的文件。使用 `g++ -std=c++17 -O3` 编译，输出放入 `target/qiyue-max/`。从仓库根目录启动求解器，使其能读到 `target/qiyue-max/board.txt`。

模型输出只用来选候选。`standings.py` 将正血到达最终战的账本按战后 HP 排序，`replay.mjs` 用实际引擎检查完整输入、每个交互的状态及结算。[676 分的复现命令](../../examples/h5mota/qiyuehuoshan/README.md)可以直接从已归档的账本生成录像，无需缓存地图或重新搜索。
