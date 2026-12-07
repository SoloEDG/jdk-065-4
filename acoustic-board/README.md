# 准晶边网双音段声学路由样板（Quasicrystal Edge-Net Acoustic Router）

用当前「无周期 · 准晶镶嵌图案工坊」的**十重对称黄金三角形准晶边网**（gen-3，130 块黄金砖、平面化后 **76 节点 / 205 条可拼装条段**）做一块声学样板：
中心声源把**两个音段**（低段动机 B1 = 200–760 Hz；高段钟铃 B2 = 1150–2700 Hz）送往两个不同接收端 R1/R2。
每条路线单独都通，但准晶 mesh 里大量环路返回的声波会在某些频带相消/相长——本包用完整频域网络求解、搜索布置、实际合成试听、用未参与设计的扫频复核，并交付可切割拼装的条段/节点清单与接收结果。

> 边网几何与工坊项目 `jdk-065-0-1代码生成-4/src/features/growth/model/seed.ts`、`src/features/tiles/lib/subdivide.ts` **逐砖一致**：
> `node tools/verify-fidelity.cjs` 用 esbuild 打包项目原始 TS 比对，gen2/gen3 的 id/kind/坐标/边键多重集全部 identical（结果见 `out/data/network-fidelity.json`）。

## 一句话结果（修正辐射模型后的最终管线数值）

- 搜索在 45 个外环接收端对中选出 **S=N38（中心）→ R1=N63、R2=N28（外环隔 180° 的对径一对）**；
  最短路线均为沿十重辐条的 200 mm 径向路径（R1 3 跳全 H；R2 4 段 H×3+D×1）。
- 推荐布置 **A2-final**：205 条边分配 **H 硬条 120 段 / D 阻尼条 85 段**；73 个内部节点套件
  **K0×35 / K1×12 / K2×9 / K3×17**（另加中心声源块与 2 个接收块）；500 mm 料棒套料 H 需 13 根、D 需 10 根。
- 1 Hz 密网格规格复核（规格 −12/−7/−14 dB）：**A2 六项判据全部满足，最小裕量 +2.92 dB**
  （R1·B1 最差 −8.2 dB/均值 −3.5；R2·B2 最差 −9.1@2137 Hz/均值 −4.1；串音峰 R1/B2 −18.3@1582、R2/B1 −20.0@560）。
- 240 次材料公差蒙特卡洛：**全规格良率 93.3%**（R1 通带 100%、R2 通带 99.2%、R1 串音 93.3%、R2 串音 100%）。
- 未参与设计的 80–3600 Hz 对数扫频，从交付 WAV 反卷积与 48 个独立频点引擎解对比：
  **R1 RMS 0.04 dB/最大 0.17；R2 RMS 0.02/最大 0.15**。
- 实际合成 WAV 的分茎电平对比（同一试听增益）：R1 目标低段比高段串音响 **18.6 dB RMS**，
  R2 目标高段比低段串音响 **15.1 dB RMS**。
- 问题布置 **A0**（全 H/K0）在 R2·B2 的 2271 Hz 存在 −47 dB 环路抵消谷，吸声反事实排名第一的
  主导回路为 **C49（4 边，Δ=18.9 dB）**；定向演示布置 **A3** 在该局部回路簇上做单频坐标下降，
  把 2272 Hz 谷调深到 **−104.9 dB**，可在 `R2-A3.wav` 听到该频带近乎消失。
- 对比了 **A0 全硬条基准**（裕量 −35 dB，环路共振/抵消严重）、**A1 几何启发式**（−28 dB）、
  **A2 搜索+抛光+可行性精修**（+2.92 dB）与 **A3 抵消演示**；所有 WAV 在 `out/audio/`，图在 `out/figures/`。
- 交互报告 `report/index.html`（或 `node tools/serve.cjs` → http://127.0.0.1:8090/report/）：
  **可点击边切换 H/D、点击节点切换 K0–K3、点击回路/归因榜高亮并显示往返相位，浏览器内用同一引擎实时重算 R1/R2**；
  已用 jsdom 做 19 项交互冒烟（`node tools/smoke-report.cjs`，需先在 `tools/verify-pkg` 安装 jsdom）。

## 目录

```
acoustic-board/
├─ README.md                     本文件
├─ package.json                  零运行时依赖（仅脚本用 Node 内置能力）
├─ src/
│  ├─ quasi-network.js           准晶边网生成 + 共边平面化 + 回路基（与工坊 TS 同构）
│  ├─ acoustic-engine.js         传输线/节点导纳复网络求解、规格指标、回路归因、MC
│  ├─ arrangements.js            布置构造（基准/启发式/随机/序列化）
│  ├─ dsp.js                     FFT、WAV 读写、音段/扫频合成、反卷积
│  ├─ svg-chart.cjs              手写 SVG 图表
│  └─ svg-network.cjs            板图 SVG 渲染
├─ tools/                        管线脚本（见下“复现”）
├─ out/
│  ├─ data/                     network-g3.json、designs.json、results.json、
│  │                             sweep-verify.json、network-fidelity.json、search.log …
│  ├─ audio/                    全部试听 WAV（音段、混合、A0/A1/A2/A3 接收、分茎、扫频）
│  └─ figures/                  11 张 SVG 图（响应/裕量/回路/不确定性/扫频/板图）
├─ fabrication/                  ★ 可实际拼装交付：切割单、BOM、套料、节点清单、
│                                board-layout.svg 钻孔模板、assembly-guide.md
└─ report/                       交互式报告（index.html + app.js + report-data.js + engine）
```

## 物理与数值模型（摘要）

- 边 = 一维声学传输线：γ=α+jβ，β=ω/c_eff，Zc=ρ₀c_eff/S·(1+jz_im)；两端节点用导纳形式
  `Q_a=Yc(coth γL·P_a − csch γL·P_b)`（等价 π 网络）。
  - **H 硬壁光面条** Φ12 内径：c≈343 m/s，α(1 kHz)=0.13 Np/m，α∝√f；
  - **D 阻尼复合条**：c_eff≈250 m/s，α(1 kHz)=1.15 Np/m，α∝f。
- 节点 = 3 cm³ 汇流腔顺性 + 可选侧开口（声质量 + 阻尼声阻 + 活塞辐射阻）：
  **K0 封腔 / K1 Φ6 轻阻 / K2 Φ12 强阻 / K3 Φ16 敞口无阻**。
- 源为中心节点理想压力 P_S=1；R1/R2 为高阻压力测点；每频率解 N=76 复线性方程（部分主元高斯消元，~0.2–0.6 ms/频点）。
- 回路归因：π 等效串联边电流的弦分量 = 基本回路循环电流；另对每条候选回路做「α×12 吸声反事实」重解，
  按接收端 ΔdB 排名主导回路；并计算回路往返因子 G_L=∏e^(−γL) 的相位/损耗。
- 材料不确定性：条型 c/α/Zc 与节点阻尼 R 的公差（见 `results.uncertainty.tolerances`），240 次蒙特卡洛 + 规格成品率。

## 复现（Node ≥ 20，无需 npm install 运行管线）

```sh
cd acoustic-board
node tools/extract-network.cjs     # 生成 out/data/network-g2/g3.json
node tools/verify-fidelity.cjs     # 与工坊原始 TS 逐砖比对（用 tools/verify-pkg 内的 esbuild）
node tools/design-search.cjs       # 45 接收端对扫描 + 坐标下降/多起点（约 15–30 分钟，日志 out/data/search.log）
node tools/solve-final.cjs         # 1Hz 密曲线 + 回路排名 + 240 次 MC -> results.json
node tools/render-audio.cjs        # 合成 WAV + 扫频反卷积复核 -> sweep-verify.json
node tools/make-figures.cjs        # 生成 out/figures/*.svg
node tools/make-fabrication.cjs   # 生成 fabrication/ 全部 CSV/SVG/指南
node tools/build-report.cjs        # 生成 report/report-data.js 并拷贝引擎
node tools/serve.cjs               # http://127.0.0.1:8090/report/
# 一键：node tools/run-all.cjs
```

可选的核验/QA 工具依赖（不影响主管线，主管线零 npm 依赖）：

```sh
cd tools/verify-pkg && npm install esbuild@0.25.5 jsdom@25 @resvg/resvg-js@2.6.2
cd ../..
node tools/verify-fidelity.cjs   # 与工坊原始 TS 逐砖比对边网
node tools/smoke-report.cjs      # jsdom 交互报告 19 项冒烟（需先 build-report）
QA_FONT=tools/verify-pkg/fonts/NotoSansSC-Regular.ttf node tools/rasterize.cjs out/figures/fig-board-A2.svg /tmp/a.png 1.3
```

## 试听建议顺序

1. `out/audio/seg1-low-220-440Hz.wav` 与 `seg2-high-1175-2349Hz.wav`：两个源音段；
2. `out/audio/R1-A0.wav`、`R2-A0.wav`：未优化基准——能听到环路共振峰与频带抵消（配合 `fig-board-A0-cancel.svg` 的品红回路）；
3. `out/audio/R1-A2.wav`、`R2-A2.wav`：推荐布置——R1 以低段为主、R2 以高段为主；
4. `A2-R1-stem-seg2-high-crosstalk.wav` 等四个分茎：直接听串音；
5. `sweep-log-80-3600.wav` → `sweep-R1-A2.wav` / `sweep-R2-A2.wav`：扫频复核。

## 边界与诚实声明

- 声学模型是集总/一维传输线近似（未含三维 junction 模态、条间结构传声、扬声器/麦克风频响）；
  绝对值依赖标称参数，**布置间相对比较、频带选择性、回路机理与设计搜索结论是稳健的**。
- 扫频复核验证的是「合成/滤波/反卷积数字链与求解器一致」（误差通常 <1–2 dB RMS）；
  实物还需按 `fabrication/assembly-guide.md` 录音复核，预期叠加材料/装配误差 ±3–6 dB（MC 带已量化材料部分）。
- 搜索为启发式坐标下降 + 多起点，不保证全局最优；`designs.json` 保留了全部候选对与重启历史，可继续用 `report/` 交互微调或自行跑 `tools/design-search.cjs`。
