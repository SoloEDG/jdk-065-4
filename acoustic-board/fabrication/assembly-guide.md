# 准晶边网双音段声学样板 — 装配、试听与验收指南

> 本包把工坊项目里的**十重对称黄金三角形准晶边网**（gen=3，与 `src/features/growth/model/seed.ts` 的 `makeTiling(3)` 同构）变成一块可拼装的声学路由板：
> 中心节点放声源 S，两个外环节点 R1/R2 分别接收低段音段 B1（200–760 Hz）与高段音段 B2（1150–2700 Hz）。
> 全部声学结论由 `acoustic-board/src/acoustic-engine.js` 的传输线网络求解得到，音频由同一组复响应经 FFT 卷积合成。

## 1. 交付文件

| 文件 | 用途 |
|---|---|
| `strips-cut-list.csv` | **205 条导声条段**的逐段切割单：编号 ST001…、端点节点、mm 坐标、切割长度（21.9–76.4 mm 三档 φ 比例）、H/D 型、方向族 |
| `strip-BOM.csv` / `stock-cutting-plan.csv` / `stock-bars-summary.csv` | 两种条型汇总与 500 mm 料棒套料方案（含 1 mm 锯缝、余料） |
| `nodes-cut-list.csv` | **76 个节点块**的坐标、角色、套件 K0–K3、开口直径、阻尼声阻、度数与邻接条 |
| `node-BOM.csv` / `parts-BOM.csv` | 节点套件与全部采购/制作清单 |
| `board-layout.svg` | 带全部节点编号、条型配色、S/R 标记和 100 mm 比例尺的拼装/钻孔模板（浏览器直接打开，可按 1:1 打印核对） |
| `../out/audio/` | 实际合成的试听 WAV（见第 5 节） |
| `../out/figures/` | 响应、裕量、回路归因、不确定性、扫频复核图 |
| `../out/data/results.json` / `designs.json` / `sweep-verify.json` | 全部计算数据 |
| `../report/index.html` | 交互式报告：点选回路/节点、实时改布置、试听 |

## 2. 材料与声学参数（模型 nominal 值）

- 空气 ρ₀=1.21 kg/m³，c₀=343 m/s（20 °C）。两种条段内径均为 Φ12（外径 Φ16）：
  - **H 硬壁光面条**：等效声速 343 m/s，α(1 kHz)=0.13 Np/m，损耗∝√f（黏热边界层）；
  - **D 阻尼复合条**：衬层使等效声速≈250 m/s，α(1 kHz)=1.15 Np/m，损耗∝f，特征阻抗带小虚部。
- 节点四套件：K0 封腔（3 cm³ 汇流腔，硬反射）；K1 Φ6 开口+轻阻尼（R≈2.2×10⁶ 声学Ω）；
  K2 Φ12 开口+厚阻尼毡（R≈7.5×10⁶）；K3 Φ16 敞口+丝网（近压力释放/辐射）。
- 求解约定：源节点理想压力 P_S=1 Pa；R1/R2 为高阻压力测点（Φ12 耦合腔）。
  因此 `20log₁₀|P_R/P_S|` 是与回放增益无关的网络传输；试听 WAV 对每个布置加了统一的试听增益。

## 3. 装配步骤

1. **备料**：按 `parts-BOM.csv` 采购；按 `stock-cutting-plan.csv` 把 H/D 料棒切成 205 段，
   切割长度见 `strips-cut-list.csv` 的 `cut_length_mm`，公差 ±0.3 mm，切口去毛刺、保持内壁洁净。
2. **底板与定位**：取 520×520×6 mm 底板，打开 `board-layout.svg`（矢量，可在激光/打印店按 1:1 输出），
   按 `nodes-cut-list.csv` 的 x/y（原点为中心 N38，单位 mm）标出 76 个节点位置并钻 M3 固定孔。
3. **节点块**：按 `node-BOM.csv` 的数量制作/打印 K0–K3 块（PETG 或尼龙，100% 填充；
   接口孔 Φ16.2 mm 以插接 Φ16 管；侧开口按套件直径；阻尼材料按规格裁切塞入并固定）。
   每个节点块的端口方向必须与该节点 incident edges 的方向族一致（板图上条段方向即 18°+36°k 五族）。
4. **铺网**：从中心 N38 向外，按切割单逐段插入节点；先铺十重径向主辐条与外环，再补内部细分边。
   条段两端插入节点端口深度建议 6–8 mm，用少量丁基胶带/硅酮密封**所有非设计开口的接缝**——
   漏声会等效改变节点导纳，是实物与模型最大的偏差源之一。
5. **声源**：中心 N38 装声源模块（40 mm 全频 + 密闭后腔 + Φ12 出音口对接中心汇流腔）。
6. **接收端**：R1=N63、R2=N28 装麦克风耦合模块，麦克风胶囊位于 3 cm³ 耦合腔顶端，
   用柔软密封圈隔振；两路麦克风分别接入声卡两路输入（或分别录音）。
7. **检查**：轻敲每条管应通畅无堵；对源端播 1 kHz 短音，两个接收端都应能收到（本设计两条路线均连通）。

## 4. 设计结果与验收判据（A2）

设计规格（搜索目标，最终以 1 Hz 密网格复核）：

- B1 = 200–760 Hz（音段一）：R1 带内最差点 ≥ -12 dB、均值 ≥ -7 dB；
- B2 = 1150–2700 Hz（音段二）：R2 带内最差点 ≥ -12 dB、均值 ≥ -7 dB；
- 串音：R1 在 B2 的最大电平 ≤ -14 dB，R2 在 B1 的最大电平 ≤ -14 dB。

A2 密网格指标（模型）：

- R1·B1：最差 -8.2 dB @200 Hz，均值 -3.5 dB；
- R2·B2：最差 -9.1 dB @2137 Hz，均值 -4.1 dB；
- 串音峰值：R1/B2 -18.3 dB @1582 Hz；
  R2/B1 -20.0 dB @560 Hz；
- 规格裕量 2.9 dB，是否全满足：**是**。
- 材料公差蒙特卡洛（240 次，H/D 声速/损耗/阻抗与节点阻尼公差）全规格良率 **93%**；
  分项良率：R1 通带 100%、R2 通带 99%、
  R1 串音 93%、R2 串音 100%。

**实物验收建议**：

1. 播放 `../out/audio/sweep-log-80-3600.wav`（6 s 对数扫频，**未参与设计**），R1/R2 同步录音；
2. 用与 `render-audio.cjs` 相同的反卷积（频谱除法 + 正则）得到实测 H，与 `../out/figures/fig-sweep-verify.svg` 的预测带比较：
   模型合成链在 48 个独立频点上的误差为 R1 RMS 0.04 dB / 最大 0.17 dB，R2 RMS 0.02 dB / 最大 0.15 dB（数字链自洽复核；实物还会叠加材料与装配误差，预期 ±3–6 dB，落在不确定性 5–95% 带内即合格）；
3. 试听 `R1-A2.wav` / `R2-A2.wav` 与分茎文件 `A2-R1-stem-seg1-low.wav`、`A2-R1-stem-seg2-high-crosstalk.wav` 等：
   R1 应清楚听到低段动机、高段仅余轻微串音；R2 反之。
4. 若实物某频带出现额外深谷/峰：优先检查 `fig-board-A2.svg` 品红回路对应的条段是否切长/插深异常、
   K1/K2 阻尼片是否压实、接缝是否漏声；按 `fig-uncertainty.svg` 的误差带判断是否属于材料公差。

## 5. 试听清单（../out/audio/）

- `seg1-low-220-440Hz.wav`：音段一（A3/C#4/E4/A4 暖色拨弦，200–900 Hz 能量）；
- `seg2-high-1175-2349Hz.wav`：音段二（D6/G6/B6/D7 钟铃，1.1–2.6 kHz 为主）；
- `source-mix.wav`：声源 S 处的两段混合；
- `R1-A0.wav / R2-A0.wav`：全硬条基准（环路共振与抵消明显，含 ~220 Hz 全局模与 ~1.6 kHz 峰）；
- `R1-A1.wav / R2-A1.wav`：几何启发式布置；
- `R1-A2.wav / R2-A2.wav`：**推荐交付布置**的接收结果；
- `A2-R1-stem-*.wav`、`A2-R2-stem-*.wav`：A2 下每段单独到达每个接收端的分茎（直接量化串音听感）；
- `R1-A3.wav / R2-A3.wav`（若存在）：人为加深的回路抵消演示；
- `sweep-log-80-3600.wav`、`sweep-R1-A2.wav`、`sweep-R2-A2.wav`：复核扫频及其 A2 响应。

## 6. 复现与二次设计

```sh
cd acoustic-board
node tools/extract-network.cjs    # 重新导出准晶边网（与工坊 TS 同构）
node tools/verify-fidelity.cjs    # 与项目原始 TS 逐砖比对（可选）
node tools/design-search.cjs      # 45 接收端对扫描 + 坐标下降搜索（约 20 分钟）
node tools/polish-design.cjs     # 密网格抛光 + 随机扰动重启
node tools/final-feasibility.cjs  # 去正则密网格精修，把裕量推正
node tools/make-demo-a3.cjs       # 构造 A3 环路抵消演示布置
node tools/solve-final.cjs       # 密曲线 + 回路归因 + 240 次蒙特卡洛
node tools/render-audio.cjs       # 合成全部 WAV + 扫频反卷积复核
node tools/make-figures.cjs      # 生成 SVG（并可用 tools/rasterize.cjs 出 PNG）
node tools/make-fabrication.cjs  # 生成本目录交付文件（即本指南）
node tools/build-report.cjs      # 生成 report/report-data.js 并拷贝引擎
node tools/smoke-report.cjs      # jsdom 交互报告冒烟（可选）
node tools/serve.cjs             # 本地服务：http://127.0.0.1:8090/report/
# 或一键按上述顺序执行：node tools/run-all.cjs
```

在交互报告里可直接点击节点切换 K0–K3、点击边切换 H/D，引擎会在浏览器内实时重算两条响应——
这对应“挪一个节点会同时改变两个接收端”的耦合：任意共享节点的改动都会同时反映到 R1 与 R2 曲线。
