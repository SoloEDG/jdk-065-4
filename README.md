# 无周期 · 准晶镶嵌图案工坊

安装并启动

```sh
npm ci
npm run dev
```

Docker 启动后访问 http://127.0.0.1:8065 。

```sh
docker compose up --build
```

## 准晶边网声学路由样板（衍生交付）

本工坊生成的十重黄金三角形准晶边网（`makeTiling`，gen-3）被复用于一个声学样板设计与仿真交付包：
[`acoustic-board/`](./acoustic-board/README.md)。

- 边网几何与本项目 `src/features/growth/model/seed.ts`、`src/features/tiles/lib/subdivide.ts` 逐砖一致（有自动化保真核验）；
- 在 205 条边上分配 H/D 两种导声条、在 76 个节点选择 K0–K3 开口与阻尼、选定中心声源与两个外环接收端；
- 包含频域网络求解、布置搜索、实际 WAV 合成试听、未参与设计的扫频复核、材料误差蒙特卡洛、
  可切割的条段/节点 CSV 与装配指南，以及可点击回路/实时改布置的交互式报告。

```sh
cd acoustic-board
node tools/run-all.cjs        # 全流程复现（搜索约 20 分钟）
node tools/serve.cjs          # http://127.0.0.1:8090/report/
```
