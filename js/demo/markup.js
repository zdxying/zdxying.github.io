import { DEFAULT_PARAMS, DEFAULT_DISPLAY } from './config.js';

export const LANG = (document.documentElement.lang || 'en').toLowerCase().startsWith('zh') ? 'zh' : 'en';

const STRINGS = {
  en: {
    title: '// Live demo',
    subtitle: 'A real-time 2D cylinder wake solved in your browser by FreeLB — D2Q9 lattice Boltzmann, compiled to WebAssembly.',
    canvasAria: 'FreeLB 2D cylinder wake velocity field',
    loading: 'Loading FreeLB WASM...',
    warming: (p) => `Warming up flow ${p}%...`,
    resetting: (p) => `Resetting flow ${p}%...`,
    error: (e) => `Demo unavailable: ${e}`,
    play: 'Play',
    pause: 'Pause',
    reset: 'Reset',
    mode: 'Mode',
    modeSpeed: 'Speed',
    modeVorticity: 'Vorticity',
    steps: 'Steps/frame',
    inletU: 'Inlet U',
    tau: 'Tau τ',
    speedMax: 'Speed max',
    particles: 'Particles',
    stats: (nx, ny, mlups, step) =>
      `${nx}×${ny} · D2Q9 · ${mlups.toFixed(1)} MLUPs · step ${step}`,
    statsIdle: (nx, ny) => `${nx}×${ny} · D2Q9 · WASM`,
    params: (u, tau, nu, re) =>
      `U_inlet ${u.toFixed(3)} · τ ${tau.toFixed(3)} · ν ${nu.toFixed(4)} · Re ${re.toFixed(1)}`,
    hint: '<strong>Drag</strong> inside the flow to move the cylinder — the solver pauses while dragging and commits on release. Real-time D2Q9 LBM running locally in WebAssembly.',
    license: 'WASM build of <a href="https://github.com/zdxying/FreeLB" target="_blank" rel="noopener">FreeLB</a> · <a href="https://github.com/zdxying/FreeLB/blob/dev/LICENSE" target="_blank" rel="noopener">GPL-3.0</a> · <a href="https://github.com/zdxying/FreeLB/tree/dev/examples/cylinder2d" target="_blank" rel="noopener">source</a>',
  },
  zh: {
    title: '// 在线演示',
    subtitle: '由 FreeLB 在你的浏览器中实时求解的二维圆柱绕流 —— D2Q9 格子玻尔兹曼方法，编译为 WebAssembly。',
    canvasAria: 'FreeLB 二维圆柱绕流速度场',
    loading: '正在加载 FreeLB WASM...',
    warming: (p) => `正在预热流场 ${p}%...`,
    resetting: (p) => `正在重置流场 ${p}%...`,
    error: (e) => `演示暂不可用：${e}`,
    play: '继续',
    pause: '暂停',
    reset: '重置',
    mode: '显示',
    modeSpeed: '速度大小',
    modeVorticity: '涡量',
    steps: '每帧步数',
    inletU: '入口速度',
    tau: '松弛时间 τ',
    speedMax: '速度上限',
    particles: '粒子',
    stats: (nx, ny, mlups, step) =>
      `${nx}×${ny} · D2Q9 · ${mlups.toFixed(1)} MLUPs · 步数 ${step}`,
    statsIdle: (nx, ny) => `${nx}×${ny} · D2Q9 · WASM`,
    params: (u, tau, nu, re) =>
      `入口速度 ${u.toFixed(3)} · τ ${tau.toFixed(3)} · ν ${nu.toFixed(4)} · Re ${re.toFixed(1)}`,
    hint: '<strong>拖动</strong>流场区域即可移动圆柱 —— 拖拽期间暂停计算，松手后提交位置。D2Q9 LBM 正在本地 WebAssembly 中实时计算。',
    license: '本演示的 WASM 构建来自 <a href="https://github.com/zdxying/FreeLB" target="_blank" rel="noopener">FreeLB</a>（<a href="https://github.com/zdxying/FreeLB/blob/dev/LICENSE" target="_blank" rel="noopener">GPL-3.0</a>），<a href="https://github.com/zdxying/FreeLB/tree/dev/examples/cylinder2d" target="_blank" rel="noopener">源码</a>',
  },
};

export const TEXT = STRINGS[LANG];

export function renderDemoMarkup(lang = LANG) {
  const t = STRINGS[lang] || STRINGS.en;
  const nu = (DEFAULT_PARAMS.tau - 0.5) / 3;
  const re = DEFAULT_PARAMS.uInlet * 2 * DEFAULT_PARAMS.radius / nu;
  const params = DEFAULT_PARAMS;
  const display = DEFAULT_DISPLAY;

  return `
    <div class="section-inner">
      <h2 class="section-title">${t.title}</h2>
      <p class="section-sub">${t.subtitle}</p>
      <div class="demo-card">
        <div class="demo-stage" id="demo-stage">
          <canvas id="demo-canvas" class="demo-canvas" width="800" height="320" aria-label="${t.canvasAria}"></canvas>
          <canvas id="demo-particles" class="demo-particles" width="800" height="320" aria-hidden="true"></canvas>
          <div class="demo-overlay" id="demo-overlay">
            <span id="demo-overlay-text">${t.loading}</span>
            <div class="demo-progress"><span id="demo-overlay-bar"></span></div>
          </div>
        </div>
        <div class="demo-toolbar">
          <div class="demo-controls">
            <button id="demo-play" class="demo-btn" type="button">${t.pause}</button>
            <button id="demo-reset" class="demo-btn" type="button">${t.reset}</button>
            <label class="demo-field">${t.mode}
              <select id="demo-mode" class="demo-select">
                <option value="speed">${t.modeSpeed}</option>
                <option value="vorticity">${t.modeVorticity}</option>
              </select>
            </label>
            <label class="demo-field">${t.steps}
              <input id="demo-speed" class="demo-range" type="range" min="1" max="12" value="${display.stepsPerFrame}">
              <span id="demo-speed-val">${display.stepsPerFrame}</span>
            </label>
            <label class="demo-field">${t.inletU}
              <input id="demo-u" class="demo-range" type="range" min="0.01" max="0.12" step="0.001" value="${params.uInlet.toFixed(3)}">
              <span id="demo-u-val">${params.uInlet.toFixed(3)}</span>
            </label>
            <label class="demo-field">${t.tau}
              <input id="demo-tau" class="demo-range" type="range" min="0.51" max="2" step="0.001" value="${params.tau.toFixed(3)}">
              <span id="demo-tau-val">${params.tau.toFixed(3)}</span>
            </label>
            <label class="demo-field">${t.speedMax}
              <input id="demo-vmax" class="demo-range" type="range" min="0.005" max="0.2" step="0.005" value="${display.speedMax.toFixed(3)}">
              <span id="demo-vmax-val">${display.speedMax.toFixed(3)}</span>
            </label>
            <label class="demo-field">
              <input id="demo-particles-toggle" class="demo-toggle" type="checkbox" checked> ${t.particles}
            </label>
          </div>
          <div class="demo-stats" id="demo-stats">${t.statsIdle(params.nx, params.ny)}</div>
        </div>
        <div class="demo-param-readout" id="demo-param-readout">${t.params(params.uInlet, params.tau, nu, re)}</div>
        <p class="demo-hint">${t.hint}</p>
        <p class="demo-license">${t.license}</p>
      </div>
    </div>`;
}
