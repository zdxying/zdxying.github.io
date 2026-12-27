# FreeLB 2D 圆柱绕流网页演示

Status: 已实施 / 站点已集成 | Updated: 2026-12-27 | Scope: 网站展示用 2D 圆柱绕流实时 demo

## 0. 实施现状（2026-12-27）

> 物理边界、参数与性能口径以 FreeLB 仓库 `docs/cylinder-wake-demo-plan.md` 为准；本文档记录站点侧集成与维护架构。

- 站点模块：
  - `js/cylinder-demo.js`：demo 入口、状态与交互编排；
  - `js/demo/config.js`：站点默认参数、显示默认值与资源路径；
  - `js/demo/markup.js`：中英文共享的 demo DOM 与文案；`index.html` / `zh/index.html` 只保留 `<section id="demo"></section>` 占位；
  - `js/demo/solver.js`：WASM 加载、C ABI 完整性校验、`CylinderSolver` 适配与预热步数计算；
  - `js/demo/renderer.js`：速度/涡量 LUT、WebGL2 渲染与 2D canvas 回退；
  - `js/demo/particles.js`：示踪粒子与拖动目标预览；
  - `assets/demo/cylinder2d/manifest.json`：记录 FreeLB commit/分支、Emscripten 版本、cse 构建标记、100 步 checksum 与产物 sha256。
- 同步与校验：
  - `./scripts/sync-demo.sh [FreeLB目录]`：准备 FreeLB cse 生成（`make tools` + `tools/cse gen`）、以 `-D_UNROLLFOR` 构建 WASM 并复制产物、写 manifest、运行冒烟校验；`--no-build` 复用现有构建，`--no-cse` 可退回普通循环路径；
  - `node scripts/verify-demo.mjs`：校验 manifest 文件 sha256、页面引用、中英文共享 markup、WASM 100 步 checksum、站点默认参数以及 `setCylinder`/`reset_with_params`。
- FreeLB 侧核心位于公开仓库 `dev` 分支的 `examples/cylinder2d/`，`build_wasm.sh`（Emscripten 3.1.6）产出 ES module；站点使用同步后的 `assets/demo/cylinder2d/cylinder2d.{js,wasm}`，并随产物分发 `LICENSE`。
- 边界与数值方案（与 FreeLB 文档一致）：
  - 入口（左）：`bounceback::movingwall`，叠加 5% `sin(2*pi*y/ny)` 零净通量横向扰动以加速 Karman 尾迹起振；
  - 出口（右）：`bounceback::fixed_pressure`（定压 `rho=1`）bounce-back，速度由内部邻点外推；
  - 上下边界：周期边界（`FixedPeriodicBoundaryManager`），halo 行标记为 `HaloFlag` 避免被误判为壁面；
  - 圆柱表面：bounce-back，碰撞前由分布函数刷新 `RHO/VELOCITY`；入口初始分布取给定速度剖面的平衡态；
  - `setCylinder` 是单次移动热启动（拖动时暂停、松手提交一次），不是移动壁面/IBM。
- 稳定包络：`U_inlet ∈ [0.01, 0.12]`、`tau ∈ [0.51, 2.0]`、`Re = U_inlet*2r/nu ≤ 77`（`nu=(tau-0.5)/3`）；站点默认 `200×80, U=0.08, tau=0.55, r=8, Re=76.8`。
- 验证证据：FreeLB `dev` 上 `tests/feature/cylinder2d_core`、`tests/feature/snapshot`、`tests/feature/patch_bc` 均 PASS；`updateOutput()` 改由 `flbsnap::Snapshotter` 采样刷新后的 RHO/VELOCITY 字段（inlet 输出为给定剖面速度），固定 100 步 checksum 为 `383.726543552`（cse 构建，浮点结合顺序差异，普通构建为 `383.726530771`，均在测试容差内）；WASM `bench_wasm.mjs` 复现 cse checksum，约 55–59 MLUPs，`setCylinder` 约 0.95–1.05 ms/call。
- 站点实现：中英文首页在线演示、WebGL2 速度/涡量渲染（2D canvas 回退）、粒子上下周期环绕、播放/暂停/重置、入口速度/`tau`/速度云图上限滑块（参数按稳定包络 clamp 并重置预热）、拖动圆柱松手提交、懒加载与错误覆盖层；demo 底部提供 GPL-3.0 与 FreeLB 源码说明。

## 1. 背景与目标

### 1.1 背景

当前个人站点已用重点卡片和架构图介绍 FreeLB 与 cse，但缺少一个“打开就能直观感受到求解器效果”的交互展示。计划在网站上增加一个 2D 圆柱绕流演示：

- 给定一块矩形计算域，流体从左侧流入、右侧流出；
- 鼠标位置映射为模拟区域内的一个圆柱；
- 网页实时计算并显示圆柱绕流的速度场；
- 让访客快速形成初步印象：FreeLB 是一个通用的格子玻尔兹曼流体求解器，能够处理障碍物、边界条件和实时流场可视化。

### 1.2 已确认的约束

- **实时性是必要的**：不能只做预计算视频/回放作为最终方案。
- **展示范围**：本期只做 2D 圆柱绕流，不扩展到 3D、AMR、体素几何、检查点等其他 demo。
- **设备与部署**：桌面浏览器优先；纯静态站点（GitHub Pages），不引入后端。
- **交互目标**：最终希望鼠标拖动圆柱时流场连续响应；第一版可以先预设一个圆柱位置，鼠标点击并拖动它，允许在拖动时重建障碍 mask / 热启动流场。
- **真实性要求**：主展示应由 FreeLB 的 D2Q9/LBM 求解器产生，不能用普通 Stable Fluids 特效冒充 FreeLB 实时求解。

### 1.3 非目标

- 不做定量 CFD 验证、阻力系数测量或任意 Re 数覆盖；
- 不做移动端高性能优化（移动端可提示或降级）；
- 不在本期展示 FreeLB 的 3D、AMR、体素几何、checkpoint/restart、codegen 等完整能力；
- 不引入后端计算或在线数据库。

## 2. 技术方案候选与选择

| 方案 | 说明 | 优点 | 缺点 | 结论 |
| --- | --- | --- | --- | --- |
| A. 离线预计算 | 本地 FreeLB 高分辨率算好后导出视频/纹理帧，网页播放或切换预设案例 | 效果最稳、实现最快、视觉质量最高、100% 真实 FreeLB 结果 | 不能任意实时交互，鼠标位置只能映射到预设案例 | 不作为最终方案；可用于首屏降级/预热素材 |
| B. FreeLB C++ → WebAssembly | 抽最小 2D 内核，Emscripten 编译为单线程 WASM，在浏览器实时推进 | 直接运行 FreeLB C++ 代码，技术叙事最强；纯静态部署 | 需要 Emscripten 构建与接口封装；单线程性能需实测；动态几何需补齐 | **推荐主线（待技术验证）** |
| C. GPU LBM（WebGL2/WebGPU） | 把 D2Q9 碰撞/迁移/边界移植到 shader，在 GPU 上实时求解 | 实时性最好，适合高分辨率和连续拖动 | 需要重写内核并与 FreeLB 做数值对齐；维护两套实现；WebGPU 兼容性弱于 WebGL2 | **备选/升级路径** |
| D. GPU Stable Fluids | 标准网页流体特效（半拉格朗日 + 压力投影） | 开发快、60 FPS 无压力 | 物理模型与 FreeLB 无关，不能标为 FreeLB 求解结果 | 不推荐作为主展示，仅可作背景装饰 |

### 2.1 推荐策略

**先以方案 B（FreeLB C++ → WASM）为主线，通过一个最小性能验证决定是否转向方案 C。**

原因：

1. 目标是展示 FreeLB 能力，WASM 方案直接复用 FreeLB C++ 代码，真实性最好；
2. 2D D2Q9 网格规模有限（例如 `320×128 ≈ 4.1 万` 单元），单线程 WASM 有希望满足桌面端实时要求；
3. 纯静态部署、无后端，WASM 产物可直接放在 GitHub Pages；
4. 前端定义统一的 `SolverBackend` 接口，如果 WASM 性能不达标，可以只替换求解后端为 GPU LBM，页面与交互层不需要重写。

### 2.2 技术验证决策门

在正式做站点集成前，先做一个最小 WASM 原型并测量：

- `320×128` 网格下每秒单元更新数（Mcells/s）；
- 移动圆柱后重建 mask + 边界列表的耗时；
- 流场预热到可见尾迹所需的步数/时间；
- 目标：桌面端支撑 60 FPS 渲染下每帧推进 4–8 步（约 15–25 Mcells/s），拖动重建耗时 < 10 ms。

**通过 → 继续方案 B；不通过或需要更高分辨率/连续拖动流畅度 → 转方案 C（WebGL2 LBM 优先，WebGPU 可选）。**

## 3. 总体架构

### 3.1 分层

```
站点页面（HTML/CSS/JS）
  ├─ 交互控制：鼠标/指针事件、坐标映射、拖动圆柱、重置/暂停/速度控制
  ├─ 渲染层：WebGL2 速度场热图 / 涡量 / 流线或粒子
  └─ SolverBackend 接口
       ├─ WasmSolverBackend（方案 B：FreeLB C++ → WASM）
       └─ GpuLbmBackend（方案 C：WebGL2/WebGPU LBM，备选）
```

### 3.2 数据流

```
鼠标/指针事件
  → canvas 坐标映射到模拟网格坐标
  → setCylinder(cx, cy, r)
  → 更新障碍 mask、边界标记/边界列表、必要时初始化新流体单元
  → step(n) 推进 LBM
  → 读取速度场（和 solid mask）
  → 上传 WebGL2 纹理
  → shader 渲染速度大小/涡量/流线/粒子
```

### 3.3 统一求解后端接口（前端侧）

```js
interface SolverBackend {
  init(params);              // 网格、Re/tau、入口速度、圆柱初始位置等
  reset();                   // 重置流场
  step(n);                   // 推进 n 个 LBM 步
  setCylinder(cx, cy, r);    // 设置圆柱位置/半径
  getVelocity();             // 返回速度场数据（或 WASM/GPU 内存视图）
  getMask();                 // 返回 solid/fluid mask
  destroy();
}
```

接口设计的目的：页面层不依赖具体求解实现，便于从 WASM 切换到 GPU LBM。

## 4. FreeLB 侧工作（重点）

FreeLB 侧是本期的主要工作量。建议按以下工作包推进，每个工作包都有明确的产物和验收条件。

### 4.1 P0：原生 `cylinder2d` 基线算例

目标：在 FreeLB 仓库中先有一个可运行、可验证的静态圆柱通道算例，作为后续 WASM/GPU 实现的参考。

最终实现（2026-12-27，取代原模板设想）：

- D2Q9 + BGK + `equilibrium::SecondOrder`；
- 左侧入口：`bounceback::movingwall`，入口速度叠加 5% `sin(2*pi*y/ny)` 零净通量扰动；
- 右侧出口：定压（`rho=1`）bounce-back + 内部邻点速度外推（原 `anti_pressure` 与零梯度出口因漂移/失稳被替换）；
- 上下边界：周期边界（`FixedPeriodicBoundaryManager`），不再使用 `bounceback::normal` 壁面；
- 入口速度场固定为入口剖面，出口使用 `RhoUTask`；bounce-back 表面单元碰撞前刷新 `RHO/VELOCITY`。
- 圆柱障碍：
  - `src/geometry/basic_shape2d.h` 已有 `Circle<T>`；
  - 将圆柱覆盖单元标记为 `VoidFlag`；
  - 调用 `FlagFM.template SetupBoundary<LatSet>(AABBFlag, VoidFlag, BouncebackFlag)` 把与 void 相邻的流体单元标成 bounce-back；
  - 左侧/右侧再覆盖为 inlet/outlet；
  - 边界管理器参考 `BBLikeFixedBlockBdManager`。
- 使用单块、单线程路径（浏览器端目标）：
  - `BlockGeometry2D(Ni, Nj, 1, cavity, Cell_Len)`；
  - `FLOAT_TYPE=float`；
  - 不启用 MPI/CUDA/OpenMP/xcore。
- 最终选定参数：
  - 站点默认：`200×80`，圆柱 `r=8`（直径 16 格），`U=0.08`，`tau=0.55`，`Re=76.8`；
  - 稳定包络：`U ∈ [0.01, 0.12]`，`tau ∈ [0.51, 2.0]`，`Re ≤ 77`；
  - 圆柱与上下/进出口保持至少 `max(r, 4)` 格净距。

TODO：

- [x] 新建 `examples/cylinder2d/`（或等价目录），包含 `.cpp`、`.ini`、`Makefile`；
- [x] 实现静态圆柱的 flag 绘制与边界标记；
- [x] 验证单块路径下 `Stream`、边界应用、`FullCommunicate` 的行为；
- [x] 输出速度场/涡量/染料（如需要）用于人工检查尾迹形态；
- [x] 确认数值稳定（无 NaN/发散），记录可用参数组合；
- [x] 记录原生性能基准（Mcells/s）和流场预热所需步数；
- [ ] 可选的离线快照导出：当前站点预热路径已够用，未实现。

验收条件：

- 原生算例可稳定运行并产生清晰的圆柱尾迹；
- 速度场与现有 `openboundary2d` 风格一致，边界无明显异常；
- 能明确给出推荐网格、Re/tau、圆柱直径、每帧步数；
- 具备可复现的构建/运行命令。

### 4.2 P0：抽出可嵌入的 2D 求解核心

目标：把算例逻辑从 `main()` + 全局变量 + `.ini` 文件中抽离成可复用的 C++ 类，为 WASM 导出和后续测试做准备。

建议产物（目录位置待定，优先放在 FreeLB 仓库中便于同步源码）：

- `Cylinder2DSim` 或等价类：
  - `init(params)`：创建 `BlockGeometry2D`、`BlockFieldManager<FLAG>`、`BlockLatticeManager`、边界管理器；
  - `reset()`：重置流场与圆柱位置；
  - `setCylinder(cx, cy, r)`：更新圆柱障碍；
  - `step(n)`：执行 LBM 步进循环；
  - `getVelocityData()` / `getMaskData()`：暴露速度场和障碍 mask；
  - `getDimensions()` / `getParams()`。
- 裁剪依赖：
  - 不依赖 `.ini` 读取；
  - 不依赖 VTK writer / checkpoint；
  - 不编译 MPI/CUDA/OpenMP 路径；
  - 不依赖 `xcore`（走 `std::allocator` 回退）；
  - 不依赖运行时 `csegen`（可预生成 `.ur.h` 或走普通循环）。
- 确定速度场导出布局：
  - 建议导出连续的 `float` 数组（例如 `u, v, rho` 或 `u, v, speed, solid`）；
  - 避免每帧在 JS 侧逐单元解析复杂结构体。

TODO：

- [x] 设计 `Cylinder2DSim` 公共接口（C++ header + 实现）；
- [x] 将 `openboundary2d` 的初始化/步进逻辑迁移到类中；
- [x] 增加无文件 IO 的最小构建目标；
- [x] 增加原生单元测试或校验脚本，固定一个短步数结果；
- [x] 确认 `FLOAT_TYPE=float` 与默认 `double` 的行为差异可接受；
- [x] 提供导出速度场/mask 的调试接口。

验收条件：

- 原生环境可通过类接口完成初始化、步进、读取速度场；
- 同一参数下输出与 `examples/cylinder2d` 一致；
- 不引入新的外部依赖，头文件编译通过。

### 4.3 P0：动态圆柱更新（mask / 边界 / 初始化）

目标：支持 `setCylinder(cx, cy, r)` 在运行中改变障碍位置，为鼠标拖动做准备。

需要处理的细节：

1. **基础 flag 维护**：
   - 保存 domain 基础 flag（例如所有内部流体为 `AABBFlag`，外部为 `VoidFlag`）；
   - 每次圆柱变化时从基础状态重新计算，避免旧圆柱的 `VoidFlag` / `BouncebackFlag` 残留；
   - 左侧/右侧边界重新覆盖为 inlet/outlet。
2. **边界列表重建**：
   - `BBLikeFixedBlockBdManager` 的边界单元列表在构造时建立；
   - 圆柱变化后需要重建（调用 `Init()` 或新增局部增量更新方法）；
   - 第一版允许全量扫描（网格仅数万单元），后续再优化为只更新旧/新圆柱附近区域。
3. **新流体单元初始化**：
   - 旧圆柱覆盖、现在变为流体的单元需要设置分布函数；
   - 可用局部/入口平衡态初始化，或保留旧场并只重置变化单元（热启动）；
   - 避免使用未初始化/过期分布函数导致 NaN 或压力跳变。
4. **圆柱范围限制**：
   - 限制圆柱中心在安全矩形内，避免与入口/出口/壁面重叠或堵死流道；
   - 半径固定或限制在合理范围。
5. **交互策略**：
   - 第一版：拖动时更新圆柱视觉位置，求解器 mask 更新可节流（如 10–20 Hz）或松手时提交；
   - 后续：增量更新边界、支持逐帧连续拖动；若物理效果要求高，再评估 moving-wall/IBM。

TODO：

- [x] 实现基础 flag 保存与全量恢复；
- [x] 实现 `setCylinder()` 重绘圆柱并重建边界列表（含周期表）；
- [x] 实现变化单元（尤其 solid → fluid）的初始化/热启动策略；
- [x] 增加圆柱中心/半径 clamp 逻辑；
- [x] 测量全量重建耗时（约 0.94–0.97 ms/call），满足交互目标；
- [x] 验证连续多次移动圆柱不产生 NaN、不遗留旧障碍边界；
- [x] 明确 `reset()` 与 `setCylinder()` 的区别和组合语义。

验收条件：

- 圆柱移动到任意合法位置后，流场边界正确更新；
- 无旧圆柱残留、无明显非物理空洞/堵塞；
- 连续多次移动后数值稳定；
- 重建耗时满足交互目标（或通过节流/增量优化达到目标）。

### 4.4 P0：WASM 构建与导出 API

目标：把 `Cylinder2DSim` 编译为浏览器可加载的 WASM 模块，并提供稳定的 JS 调用接口。

前置条件：

- 安装 Emscripten/emsdk（当前环境尚未安装）；
- 确认 `em++` 可编译 FreeLB 所需头文件与最小内核。

构建原则：

- 单线程，不使用 pthreads（避免 `SharedArrayBuffer`/COOP/COEP 依赖）；
- 关闭 MPI/CUDA/OpenMP；
- 使用 `FLOAT_TYPE=float`；
- 不启用 `-D_UNROLLFOR` 或使用预生成的 `.ur.h`；
- 不编译 xcore；
- 不包含 `.ini`、VTK writer、checkpoint、文件系统依赖；
- 开启 `-O3`，评估 `-msimd128`；
- 产出 `.wasm` + JS glue，可放静态站点。

导出接口（C ABI 或 Embind，按实现便利选择）：

```text
sim_create(nx, ny, ...)
sim_destroy()
sim_reset()
sim_step(n)
sim_set_cylinder(cx, cy, r)
sim_get_velocity_ptr()
sim_get_mask_ptr()
sim_get_dims()
```

TODO：

- [x] 编写最小 WASM 入口 `wasm_api.cpp`；
- [x] 编写构建脚本（`em++` 参数、产物输出目录、可选 `-msimd128` 开关）；
- [x] 处理 `std::cout`/`exit`/异常/内存增长等 Emscripten 兼容问题；
- [x] 导出速度场/mask 的线性内存布局并写清文档；
- [x] 用 Node 或简单 HTML 做加载测试；
- [x] 对比原生 FreeLB 与 WASM 在固定步数后的速度场（100 步 checksum 一致）；
- [x] 记录 WASM 产物大小、初始化时间、步进性能。

验收条件：

- WASM 模块可在静态网页中加载并完成初始化、步进、读取速度场；
- 数值结果与原生版本一致（或误差在约定范围内）；
- 无对 MPI/OpenMP/CUDA/文件系统的运行时依赖；
- 性能满足 4.5 的决策门指标。

### 4.5 P0/P1：性能基准与路线决策门

目标：用实测数据决定继续 WASM 还是转 GPU LBM。

需要测量的指标：

- `320×128` / `400×160` 网格下每秒单元更新数（Mcells/s）；
- 每帧可用步数（60 FPS 下）；
- `setCylinder()` 全量/增量重建耗时；
- 流场预热到可见尾迹所需步数与时间；
- WASM 初始化/加载时间、内存占用、产物大小。

决策标准（建议）：

- 达到约 15–25 Mcells/s，且拖动重建 < 10 ms → 继续方案 B；
- 明显低于目标，或需要更高分辨率/连续拖动流畅度 → 转方案 C（WebGL2 LBM，必要时 WebGPU）。

TODO：

- [x] 编写可重复的性能测试脚本/页面；
- [ ] 在目标桌面浏览器上记录结果（当前仅有 Node 基准与浏览器冒烟页）；
- [x] 形成简短基准报告，决策门通过，继续 WASM 路线；
- [x] 若转 GPU LBM，保留同一 `SolverBackend` 接口（未转）。

### 4.6 P1：流场预热/热启动优化

目标：避免用户打开页面后长时间看到“空白启动”。

可选方案：

1. 离线用 FreeLB 算好一个已发展的中心圆柱流场快照（rho/velocity/pop），作为初始场嵌入网页；
2. 页面加载时快速推进若干步（带加载动画）；
3. 圆柱拖动时保留外部流场，只重置变化区域，减少重新发展时间。

TODO：

- [ ] 定义快照格式（二进制数组、网格尺寸、参数、版本）；
- [ ] 导出中心圆柱流场快照；
- [ ] WASM 侧实现 `loadSnapshot()`；
- [ ] 评估快照大小与加载时间；
- [ ] 验证快照加载后继续演化与原生长时间运行结果一致。

### 4.7 P2：连续拖动与移动边界（后续增强）

第一版允许拖动时重建/热启动；如果后续要求“拖动过程中流场连续自然响应”，需要进一步处理：

- 圆柱 mask 的增量更新（只更新旧/新圆柱附近单元和边界列表）；
- 新流体单元的局部初始化/平滑；
- 移动壁面 bounce-back（或 IBM）以正确描述圆柱平移速度；
- 拖动节流与物理时间步的协调，避免高频重建导致卡顿或数值抖动。

TODO：

- [x] 评估是否必须在首版支持逐帧连续拖动（首版采用松手提交单次移动）；
- [ ] 增量更新 flag/boundary 列表；
- [ ] 研究/实现移动壁面条件与稳定性处理；
- [ ] 对比连续拖动与静止放置的尾迹差异，确定展示可接受性。

### 4.8 P2：GPU LBM 备选实现（决策门未通过时）

如果 WASM 性能不达标，则实现 WebGL2 D2Q9 后端：

- 9 个分布函数纹理 + ping-pong FBO；
- 碰撞 + 迁移在 fragment shader 中完成；
- 障碍 mask 纹理实现 bounce-back；
- 入口/出口/壁面边界在 shader 中处理；
- 鼠标拖动直接更新 mask 纹理；
- 与 FreeLB 原生结果做数值对比，确保模型一致；
- 保持 `SolverBackend` 接口不变，页面层无需重写。

TODO：

- [ ] 验证 WebGL2 浮点纹理/精度支持；
- [ ] 实现 D2Q9 碰撞/迁移/边界 shader；
- [ ] 与 FreeLB 原生算例对齐（相同初始条件/步数）；
- [ ] 实现连续拖动下的稳定性处理；
- [ ] 评估是否提供 WebGPU 版本（可选）。

### 4.9 P2 / TODO：可变模拟分辨率挡位（0.5x / 1x / 2x / 4x）

状态：TODO，暂不实施。目标是在保持 200:80 长宽比的前提下提供 `100×40 / 200×80 / 400×160 / 800×320` 四挡分辨率。

- FreeLB 侧 `Cylinder2DSim` 和 `sim_create(nx, ny, ...)` 已按传入尺寸动态分配，无固定尺寸限制；切换分辨率需站点侧 `sim_destroy()` 后重新 `sim_create()`。
- 站点侧需将模块级 `PARAMS/OWNED`、typed array、渲染缓冲、粒子、拖动 clamp 和预热逻辑改为动态；增加挡位选择器，并按 `Re=76.8` 同步缩放半径和 `tau`：
  - 0.5x：`100×40`，`r=4`，`tau≈0.525`，预热约 1250 步；
  - 1x：`200×80`，`r=8`，`tau=0.55`，预热约 2500 步；
  - 2x：`400×160`，`r=16`，`tau≈0.60`，预热约 5000 步；
  - 4x：`800×320`，`r=32`，`tau≈0.70`，预热约 10000 步。
- 性能风险：2x 预热约 10 秒级；4x 约 256k 单元，预热约 80 秒级且单帧成本约为 1x 的 16 倍，需要限制/提示或额外热启动方案。
- 建议先支持 `0.5x / 1x / 2x`，`4x` 作为高精度慢速模式。

TODO：

- [ ] 站点侧重构动态分辨率状态与求解器生命周期；
- [ ] 增加分辨率挡位 UI，并处理半径/`tau`/预热步数联动；
- [ ] 拖动 clamp 改用动态几何参数并回读 `sim_get_radius()`；
- [ ] 真实浏览器验证各挡稳定性、预热耗时与帧率；
- [ ] 可选：FreeLB 侧补充多分辨率 smoke/benchmark。

## 5. 网站侧工作（配合项）

网站侧不是本期 FreeLB 侧的重点，但需要与 FreeLB 侧接口对齐：

- [x] 新增演示区块（首页 `#demo`），从 FreeLB 卡片链接；
- [x] WebGL2 渲染速度场：速度大小热图 + 涡量 + 粒子（可切换，2D canvas 回退）；
- [x] 鼠标坐标到模拟网格映射、圆柱拖动、安全区域 clamp；
- [x] 控制项：播放/暂停、重置、每帧步数、入口速度/`tau` 调节、显示模式；
- [x] 懒加载 WASM/JS，显示加载/预热进度；
- [x] 无 WebGL2 时回退 2D canvas；WASM 加载失败显示错误覆盖层（无静态图降级）；
- [x] 中英文文案同步；
- [x] 纯静态产物，无 COOP/COEP/后端依赖（待随本次提交部署到 GitHub Pages）；
- [x] 保留 GPL-3.0 许可证与 FreeLB 源码获取说明（demo 底部已含 GPL-3.0 声明和源码链接，`assets/demo/cylinder2d/LICENSE` 随产物分发，manifest 记录来源）；
- [ ] 可选：把 FreeLB README 中的 3D/AMR 图像加入展示区，避免访客误以为 FreeLB 只有 2D 能力。

## 6. FreeLB 侧路线图

### M0：原生基线

产物：`examples/cylinder2d/` 可运行、参数确定、原生基准与快照导出能力。

退出条件：

- 静态圆柱绕流稳定运行；
- 记录推荐参数和性能；
- 明确单块路径行为。

### M1：可嵌入核心与动态圆柱

产物：`Cylinder2DSim` 类 + `setCylinder()` 动态更新 + 变化单元初始化。

退出条件：

- 原生环境下可重复移动圆柱且数值稳定；
- 重建耗时满足交互目标或已有明确优化方案。

### M2：WASM 构建、接口与性能验证

产物：WASM 构建脚本、JS API、数值对比测试、性能基准报告。

退出条件：

- WASM 可加载并运行；
- 数值与原生一致/误差可接受；
- 通过 4.5 决策门（否则转 GPU LBM 路线）。

### M3：站点集成（与网站侧协作）

产物：静态网页 demo，支持实时速度场渲染与鼠标拖动圆柱。

退出条件：

- 桌面浏览器可流畅交互；
- 首屏/加载体验可接受；
- 有降级方案。

### M4：交互与性能增强（按需）

产物：连续拖动优化、热启动/快照、增量边界更新，或 GPU LBM 后端。

退出条件：

- 达到最终交互体验目标；
- 有可复现的性能与数值回归验证。

## 7. 风险与待确认事项

### 7.1 风险（2026-12-27 更新）

- **Emscripten 兼容性**：已用 Emscripten 3.1.6 实测通过，`build_wasm.sh` 可复现；
- **WASM 性能**：cse 构建 Node 基准约 55–59 MLUPs，`setCylinder` 约 0.95–1.05 ms/call，决策门通过；仍缺目标桌面浏览器实测记录；
- **动态几何成本**：全量重建已满足交互目标；连续拖动/增量更新仍未实现；
- **流场预热时间**：当前靠页面分块预热完成，未使用离线快照；
- **连续拖动物理**：首版为松手后单次提交，不是移动壁面/IBM；
- **浏览器兼容性**：WebGL2 不可用时回退 2D canvas；移动端未做专门性能优化；
- **GPL-3.0 分发**：demo 底部与 manifest 已补充 GPL-3.0 声明、源码链接和来源元数据。

### 7.2 已确认事项

1. **FreeLB 侧源码位置**：放在 FreeLB 仓库 `examples/cylinder2d/`，站点通过构建产物同步；
2. **WASM 构建产物**：站点仓库直接提交预编译 `.wasm`/JS（部署环境无需 Emscripten）；
3. **交互第一版行为**：拖动时暂停计算，松手提交一次 `sim_set_cylinder`；
4. **视觉呈现**：速度大小热图 / 涡量可切换，叠加粒子；
5. **初始流场**：未嵌入离线快照，使用页面分块预热；
6. **性能取舍**：WASM 路线通过决策门，未切换 GPU LBM。

## 8. 首版完成定义（Definition of Done）

- [x] 网站新增 2D 圆柱绕流实时 demo，纯静态部署，无后端；
- [x] 桌面端可实时计算并渲染速度场，支持暂停/重置；
- [x] 支持鼠标点击拖动圆柱（松手提交单次热启动，交互行为已明确）；
- [x] 求解结果来自 FreeLB 2D D2Q9 实现，原生与 WASM 100 步 checksum 一致；
- [x] 有性能基准记录和降级方案（2D canvas 回退 + 错误覆盖层）；
- [x] 中英文页面同步，许可证/源码说明齐全（demo 底部与 manifest 已含 GPL-3.0 与源码链接，许可证随产物分发）；
- [x] FreeLB 侧保留可复现的构建、测试与参数说明；
- [x] 站点分支与 FreeLB 分支已提交并推送部署（GitHub Pages 发布分支为 `main`）。
