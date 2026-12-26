/* ============ FreeLB 2D cylinder wake live demo ============ */

const LANG = (document.documentElement.lang || 'en').toLowerCase().startsWith('zh') ? 'zh' : 'en';
const TEXT = {
  en: {
    loading: 'Loading FreeLB WASM...',
    warming: (p) => `Warming up flow ${p}%...`,
    resetting: (p) => `Resetting flow ${p}%...`,
    error: (e) => `Demo unavailable: ${e}`,
    play: 'Play',
    pause: 'Pause',
    stats: (nx, ny, mlups, step) =>
      `${nx}×${ny} · D2Q9 · ${mlups.toFixed(1)} MLUPs · step ${step}`,
    statsIdle: (nx, ny) => `${nx}×${ny} · D2Q9 · WASM`,
    params: (u, tau, nu, re) =>
      `U_inlet ${u.toFixed(3)} · τ ${tau.toFixed(3)} · ν ${nu.toFixed(4)} · Re ${re.toFixed(1)}`,
  },
  zh: {
    loading: '正在加载 FreeLB WASM...',
    warming: (p) => `正在预热流场 ${p}%...`,
    resetting: (p) => `正在重置流场 ${p}%...`,
    error: (e) => `演示暂不可用：${e}`,
    play: '继续',
    pause: '暂停',
    stats: (nx, ny, mlups, step) =>
      `${nx}×${ny} · D2Q9 · ${mlups.toFixed(1)} MLUPs · 步数 ${step}`,
    statsIdle: (nx, ny) => `${nx}×${ny} · D2Q9 · WASM`,
    params: (u, tau, nu, re) =>
      `入口速度 ${u.toFixed(3)} · τ ${tau.toFixed(3)} · ν ${nu.toFixed(4)} · Re ${re.toFixed(1)}`,
  },
}[LANG];

const PARAMS = {
  nx: 200,
  ny: 80,
  uInlet: 0.08,
  tau: 0.55,
  radius: 8,
  cx: 50,
  cy: 40,
};
const PREHEAT_STEPS = 2500;
const OWNED = PARAMS.nx * PARAMS.ny;
const VMAX = 0.05;
const VORT_MAX = 0.02;

function preheatStepsFor(uInlet) {
  const u = Math.max(0.01, Number(uInlet) || 0.08);
  const steps = Math.round(PREHEAT_STEPS * 0.08 / u);
  return Math.max(1200, Math.min(6000, steps));
}

const SPEED_STOPS = [
  [8, 14, 32], [20, 60, 140], [0, 170, 210],
  [70, 230, 170], [250, 225, 60], [255, 120, 40],
];
const VORT_NEG_STOPS = [[10, 16, 32], [20, 90, 180], [30, 200, 230], [190, 245, 255]];
const VORT_POS_STOPS = [[10, 16, 32], [150, 60, 20], [255, 160, 40], [255, 240, 180]];

function makeLut(stops, size) {
  const lut = new Uint8Array(size * 3);
  for (let i = 0; i < size; ++i) {
    const t = size === 1 ? 0 : i / (size - 1);
    const x = t * (stops.length - 1);
    const k = Math.min(stops.length - 2, Math.floor(x));
    const f = x - k;
    const a = stops[k];
    const b = stops[k + 1];
    lut[3 * i] = Math.round(a[0] + (b[0] - a[0]) * f);
    lut[3 * i + 1] = Math.round(a[1] + (b[1] - a[1]) * f);
    lut[3 * i + 2] = Math.round(a[2] + (b[2] - a[2]) * f);
  }
  return lut;
}

const SPEED_LUT = makeLut(SPEED_STOPS, 256);
const VORT_LUT = (() => {
  const lut = new Uint8Array(512 * 3);
  const neg = makeLut(VORT_NEG_STOPS, 256);
  const pos = makeLut(VORT_POS_STOPS, 256);
  for (let i = 0; i < 512; ++i) {
    const t = (i / 511) * 2 - 1;
    const src = t >= 0 ? pos : neg;
    const idx = Math.min(255, Math.round(Math.abs(t) * 255)) * 3;
    lut[3 * i] = src[idx];
    lut[3 * i + 1] = src[idx + 1];
    lut[3 * i + 2] = src[idx + 2];
  }
  return lut;
})();

(function initDemo() {
  const section = document.getElementById('demo');
  const stage = document.getElementById('demo-stage');
  const canvas = document.getElementById('demo-canvas');
  const particlesCanvas = document.getElementById('demo-particles');
  const overlay = document.getElementById('demo-overlay');
  const overlayText = document.getElementById('demo-overlay-text');
  const overlayBar = document.getElementById('demo-overlay-bar');
  const statsEl = document.getElementById('demo-stats');
  const playBtn = document.getElementById('demo-play');
  const resetBtn = document.getElementById('demo-reset');
  const modeSel = document.getElementById('demo-mode');
  const speedRange = document.getElementById('demo-speed');
  const speedVal = document.getElementById('demo-speed-val');
  const particlesToggle = document.getElementById('demo-particles-toggle');
  const uRange = document.getElementById('demo-u');
  const uVal = document.getElementById('demo-u-val');
  const tauRange = document.getElementById('demo-tau');
  const tauVal = document.getElementById('demo-tau-val');
  const paramReadout = document.getElementById('demo-param-readout');

  if (!section || !stage || !canvas || !overlay) return;

  const { nx, ny } = PARAMS;
  const colorBuf = new Uint8Array(OWNED * 4);
  const particleCtx = particlesCanvas ? particlesCanvas.getContext('2d') : null;

  let Module = null;
  let handle = 0;
  let ready = false;
  let busy = false;
  let running = true;
  let stepsPerFrame = 6;
  let mode = 'speed';
  let pendingCylinder = null;
  let dragTarget = null;
  let dragging = false;
  let particles = [];
  let particlesEnabled = true;
  let smoothMlups = 0;
  let lastStatsAt = 0;
  let started = false;
  let pendingParams = null;
  let paramTimer = null;

  let gl = null;
  let tex = null;
  let vao = null;
  let prog = null;
  let ctx2d = null;
  let fallbackCanvas = null;
  let fallbackCtx = null;
  let imageData = null;

  function setOverlay(text, pct, hidden) {
    overlayText.textContent = text;
    if (overlayBar) overlayBar.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    overlay.classList.toggle('hidden', !!hidden);
  }

  function showError(e) {
    console.error(e);
    setOverlay(TEXT.error(e && e.message ? e.message : String(e)), 0, false);
  }

  function velocityView() {
    const ptr = Module._sim_get_velocity_ptr(handle);
    return new Float32Array(Module.HEAPF32.buffer, ptr, 2 * OWNED);
  }

  function maskView() {
    const ptr = Module._sim_get_mask_ptr(handle);
    return new Uint8Array(Module.HEAPF32.buffer, ptr, OWNED);
  }

  function updateStats(force) {
    if (!statsEl) return;
    const now = performance.now();
    if (!force && now - lastStatsAt < 300) return;
    lastStatsAt = now;
    if (!Module || !handle) return;
    const step = Module._sim_get_step_count(handle);
    statsEl.textContent = smoothMlups > 0
      ? TEXT.stats(nx, ny, smoothMlups, step)
      : TEXT.statsIdle(nx, ny);
  }

  function updatePlayLabel() {
    if (playBtn) playBtn.textContent = running ? TEXT.pause : TEXT.play;
  }

  function updateParamReadout() {
    if (!Module || !handle) return;
    const u = Module._sim_get_u_inlet(handle);
    const tau = Module._sim_get_tau(handle);
    const nu = Module._sim_get_viscosity(handle);
    const re = Module._sim_get_re(handle);
    if (uRange) uRange.value = u.toFixed(3);
    if (uVal) uVal.textContent = u.toFixed(3);
    if (tauRange) tauRange.value = tau.toFixed(3);
    if (tauVal) tauVal.textContent = tau.toFixed(3);
    if (paramReadout) paramReadout.textContent = TEXT.params(u, tau, nu, re);
  }

  function configureParamControls() {
    const minU = Module._sim_get_min_u_inlet();
    const maxU = Module._sim_get_max_u_inlet();
    const minTau = Module._sim_get_min_tau();
    const maxTau = Module._sim_get_max_tau();
    if (uRange) {
      uRange.min = String(minU);
      uRange.max = String(maxU);
      uRange.step = '0.001';
      uRange.title = `U_inlet ${minU}–${maxU}`;
    }
    if (tauRange) {
      tauRange.min = String(minTau);
      tauRange.max = String(maxTau);
      tauRange.step = '0.001';
      tauRange.title = `tau ${minTau}–${maxTau}`;
    }
    updateParamReadout();
  }

  function readParamSliders() {
    const u = uRange ? parseFloat(uRange.value) : Module._sim_get_u_inlet(handle);
    const tau = tauRange ? parseFloat(tauRange.value) : Module._sim_get_tau(handle);
    return { u, tau };
  }

  async function applyFlowParams() {
    clearTimeout(paramTimer);
    paramTimer = null;
    if (!ready || busy || dragging) {
      if (ready && !dragging) paramTimer = setTimeout(applyFlowParams, 200);
      return;
    }
    const req = pendingParams;
    if (!req) return;
    pendingParams = null;
    const wasRunning = running;
    running = false;
    busy = true;
    setOverlay(TEXT.resetting(0), 0, false);
    Module._sim_reset_with_params(handle, req.u, req.tau);
    updateParamReadout();
    initParticles();
    await warmup(preheatStepsFor(Module._sim_get_u_inlet(handle)), 'reset');
    busy = false;
    running = wasRunning;
    updatePlayLabel();
    setOverlay('', 100, true);
    updateStats(true);
  }

  function initWebGL() {
    gl = canvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: false, stencil: false,
      preserveDrawingBuffer: false,
    });
    if (!gl) return false;
    const vsSrc = `#version 300 es
      in vec2 a_pos;
      out vec2 v_uv;
      void main() {
        v_uv = a_pos * 0.5 + 0.5;
        gl_Position = vec4(a_pos, 0.0, 1.0);
      }`;
    const fsSrc = `#version 300 es
      precision highp float;
      uniform sampler2D u_tex;
      in vec2 v_uv;
      out vec4 outColor;
      void main() {
        outColor = texture(u_tex, v_uv);
      }`;
    function compile(type, src) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(sh);
        gl.deleteShader(sh);
        throw new Error(`shader compile failed: ${log}`);
      }
      return sh;
    }
    const vs = compile(gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(`program link failed: ${gl.getProgramInfoLog(prog)}`);
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.useProgram(prog);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_tex'), 0);
    return true;
  }

  function initRenderer() {
    try {
      if (initWebGL()) return;
    } catch (e) {
      console.warn('WebGL2 init failed, using 2D canvas fallback:', e);
      gl = null;
    }
    ctx2d = canvas.getContext('2d');
    fallbackCanvas = document.createElement('canvas');
    fallbackCanvas.width = nx;
    fallbackCanvas.height = ny;
    fallbackCtx = fallbackCanvas.getContext('2d');
    imageData = fallbackCtx.createImageData(nx, ny);
  }

  function buildColorBuffer(vel, mask) {
    const isSpeed = mode === 'speed';
    for (let j = 0; j < ny; ++j) {
      const row = j * nx;
      for (let i = 0; i < nx; ++i) {
        const idx = row + i;
        const out = idx * 4;
        if (mask[idx]) {
          colorBuf[out] = 16;
          colorBuf[out + 1] = 22;
          colorBuf[out + 2] = 36;
          colorBuf[out + 3] = 255;
          continue;
        }
        if (isSpeed) {
          const u = vel[2 * idx];
          const v = vel[2 * idx + 1];
          const t = Math.min(1, Math.hypot(u, v) / VMAX);
          const k = Math.round(t * 255) * 3;
          colorBuf[out] = SPEED_LUT[k];
          colorBuf[out + 1] = SPEED_LUT[k + 1];
          colorBuf[out + 2] = SPEED_LUT[k + 2];
        } else {
          let vort = 0;
          if (i > 0 && i < nx - 1 && j > 0 && j < ny - 1) {
            const il = idx - 1;
            const ir = idx + 1;
            const id = idx - nx;
            const iu = idx + nx;
            if (!mask[il] && !mask[ir] && !mask[id] && !mask[iu]) {
              vort = 0.5 * (vel[2 * ir + 1] - vel[2 * il + 1]) -
                     0.5 * (vel[2 * iu] - vel[2 * id]);
            }
          }
          const t = Math.max(-1, Math.min(1, vort / VORT_MAX));
          const k = Math.round((t * 0.5 + 0.5) * 511) * 3;
          colorBuf[out] = VORT_LUT[k];
          colorBuf[out + 1] = VORT_LUT[k + 1];
          colorBuf[out + 2] = VORT_LUT[k + 2];
        }
        colorBuf[out + 3] = 255;
      }
    }
  }

  function renderColorBuffer() {
    if (gl) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, nx, ny, 0, gl.RGBA, gl.UNSIGNED_BYTE, colorBuf);
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    } else if (ctx2d && fallbackCanvas && imageData) {
      const rowBytes = nx * 4;
      for (let y = 0; y < ny; ++y) {
        const srcRow = (ny - 1 - y) * rowBytes;
        const dstRow = y * rowBytes;
        imageData.data.set(colorBuf.subarray(srcRow, srcRow + rowBytes), dstRow);
      }
      fallbackCtx.putImageData(imageData, 0, 0);
      ctx2d.imageSmoothingEnabled = true;
      ctx2d.drawImage(fallbackCanvas, 0, 0, canvas.width, canvas.height);
    }
  }

  function spawnParticle(initial) {
    return {
      x: initial ? Math.random() * nx : 1 + Math.random() * 3,
      y: 2 + Math.random() * (ny - 4),
      px: 0,
      py: 0,
    };
  }

  function initParticles() {
    particles = [];
    const count = 240;
    for (let i = 0; i < count; ++i) {
      const p = spawnParticle(true);
      p.px = p.x;
      p.py = p.y;
      particles.push(p);
    }
  }

  function sampleVelocity(vel, mask, x, y) {
    const gx = Math.max(0, Math.min(nx - 1.001, x - 0.5));
    const gy = Math.max(0, Math.min(ny - 1.001, y - 0.5));
    const i0 = Math.floor(gx);
    const j0 = Math.floor(gy);
    const i1 = Math.min(nx - 1, i0 + 1);
    const j1 = Math.min(ny - 1, j0 + 1);
    const id00 = j0 * nx + i0;
    const id10 = j0 * nx + i1;
    const id01 = j1 * nx + i0;
    const id11 = j1 * nx + i1;
    if (mask[id00] || mask[id10] || mask[id01] || mask[id11]) return null;
    const fx = gx - i0;
    const fy = gy - j0;
    const w00 = (1 - fx) * (1 - fy);
    const w10 = fx * (1 - fy);
    const w01 = (1 - fx) * fy;
    const w11 = fx * fy;
    const u = w00 * vel[2 * id00] + w10 * vel[2 * id10] +
              w01 * vel[2 * id01] + w11 * vel[2 * id11];
    const v = w00 * vel[2 * id00 + 1] + w10 * vel[2 * id10 + 1] +
              w01 * vel[2 * id01 + 1] + w11 * vel[2 * id11 + 1];
    return { u, v };
  }

  function updateParticles(vel, mask, steps, move) {
    if (!particleCtx) return;
    const w = particlesCanvas.width;
    const h = particlesCanvas.height;
    particleCtx.clearRect(0, 0, w, h);
    if (particlesEnabled) {
      particleCtx.strokeStyle = 'rgba(225, 246, 255, 0.55)';
      particleCtx.fillStyle = 'rgba(225, 246, 255, 0.75)';
      particleCtx.lineWidth = 1.1;
      particleCtx.beginPath();
      for (const p of particles) {
        p.px = p.x;
        p.py = p.y;
        if (move) {
          const s = sampleVelocity(vel, mask, p.x, p.y);
          if (s) {
            p.x += s.u * steps;
            p.y += s.v * steps;
          }
          const cell = Math.max(0, Math.min(nx - 1, Math.floor(p.x))) +
                       Math.max(0, Math.min(ny - 1, Math.floor(p.y))) * nx;
          if (!Number.isFinite(p.x) || !Number.isFinite(p.y) ||
              p.x >= nx - 1 || p.y <= 1.2 || p.y >= ny - 1.2 || mask[cell]) {
            const q = spawnParticle(false);
            p.x = q.x;
            p.y = q.y;
            p.px = p.x;
            p.py = p.y;
          }
        }
        const px = p.px / nx * w;
        const py = (1 - p.py / ny) * h;
        const x = p.x / nx * w;
        const y = (1 - p.y / ny) * h;
        if (move) {
          particleCtx.moveTo(px, py);
          particleCtx.lineTo(x, y);
        } else {
          particleCtx.moveTo(x + 0.6, y);
          particleCtx.arc(x, y, 0.8, 0, Math.PI * 2);
        }
      }
      particleCtx.stroke();
      if (!move) particleCtx.fill();
    }
    // While dragging the solver is paused: show the target cylinder position.
    if (dragging && dragTarget) {
      const x = dragTarget.x / nx * w;
      const y = (1 - dragTarget.y / ny) * h;
      const rx = PARAMS.radius / nx * w;
      const ry = PARAMS.radius / ny * h;
      particleCtx.beginPath();
      particleCtx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      particleCtx.fillStyle = 'rgba(88, 166, 255, 0.18)';
      particleCtx.fill();
      particleCtx.strokeStyle = 'rgba(126, 231, 135, 0.95)';
      particleCtx.lineWidth = 2;
      particleCtx.stroke();
    }
  }

  function pointerToSim(e) {
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width * nx;
    const y = ny - (e.clientY - rect.top) / rect.height * ny;
    return {
      x: Math.max(0, Math.min(nx, x)),
      y: Math.max(0, Math.min(ny, y)),
    };
  }

  function clampCylinderTarget(x, y) {
    const maxR = Math.min(nx, ny) * 0.25;
    const r = Math.min(Math.max(PARAMS.radius, 1), maxR);
    // Match Cylinder2DSim: keep at least one radius (min 4 cells) of clearance.
    const margin = Math.max(r, 4);
    return {
      x: Math.min(Math.max(x, r + margin), nx - r - margin),
      y: Math.min(Math.max(y, r + margin), ny - r - margin),
    };
  }

  function applyPendingCylinder() {
    if (!pendingCylinder || !ready || busy || dragging) return false;
    Module._sim_set_cylinder(handle, pendingCylinder.x, pendingCylinder.y, PARAMS.radius);
    pendingCylinder = null;
    return true;
  }

  function bindControls() {
    if (playBtn) {
      playBtn.addEventListener('click', () => {
        if (!ready || busy) return;
        running = !running;
        updatePlayLabel();
      });
    }
    if (resetBtn) {
      resetBtn.addEventListener('click', async () => {
        if (!ready || busy || dragging) return;
        const wasRunning = running;
        running = false;
        busy = true;
        setOverlay(TEXT.resetting(0), 0, false);
        Module._sim_set_cylinder(handle, PARAMS.cx, PARAMS.cy, PARAMS.radius);
        Module._sim_reset(handle);
        pendingCylinder = null;
        initParticles();
        await warmup(preheatStepsFor(Module._sim_get_u_inlet(handle)), 'reset');
        busy = false;
        running = wasRunning;
        updatePlayLabel();
        updateParamReadout();
        setOverlay('', 100, true);
      });
    }
    if (modeSel) {
      modeSel.addEventListener('change', () => {
        mode = modeSel.value === 'vorticity' ? 'vorticity' : 'speed';
      });
    }
    if (speedRange) {
      speedRange.addEventListener('input', () => {
        stepsPerFrame = Math.max(1, Math.min(12, parseInt(speedRange.value, 10) || 6));
        if (speedVal) speedVal.textContent = String(stepsPerFrame);
      });
    }
    if (particlesToggle) {
      particlesEnabled = particlesToggle.checked;
      particlesToggle.addEventListener('change', () => {
        particlesEnabled = particlesToggle.checked;
        if (!particlesEnabled && particleCtx && particlesCanvas) {
          particleCtx.clearRect(0, 0, particlesCanvas.width, particlesCanvas.height);
        }
      });
    }

    const onParamInput = () => {
      if (!ready || !Module || !handle) return;
      if (uRange && uVal) uVal.textContent = parseFloat(uRange.value).toFixed(3);
      if (tauRange && tauVal) tauVal.textContent = parseFloat(tauRange.value).toFixed(3);
      pendingParams = readParamSliders();
      clearTimeout(paramTimer);
      paramTimer = setTimeout(applyFlowParams, 350);
    };
    const onParamChange = () => {
      if (!ready || !Module || !handle) return;
      if (!pendingParams) {
        const cur = readParamSliders();
        const effU = Module._sim_get_u_inlet(handle);
        const effTau = Module._sim_get_tau(handle);
        if (Math.abs(cur.u - effU) < 1e-6 && Math.abs(cur.tau - effTau) < 1e-6) return;
        pendingParams = cur;
      }
      clearTimeout(paramTimer);
      paramTimer = null;
      applyFlowParams();
    };
    if (uRange) {
      uRange.addEventListener('input', onParamInput);
      uRange.addEventListener('change', onParamChange);
    }
    if (tauRange) {
      tauRange.addEventListener('input', onParamInput);
      tauRange.addEventListener('change', onParamChange);
    }

    canvas.addEventListener('pointerdown', (e) => {
      if (!ready || busy) return;
      canvas.setPointerCapture(e.pointerId);
      dragging = true;
      pendingCylinder = null;
      const p = pointerToSim(e);
      dragTarget = clampCylinderTarget(p.x, p.y);
      e.preventDefault();
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const p = pointerToSim(e);
      dragTarget = clampCylinderTarget(p.x, p.y);
    });
    const endDrag = (e, commit) => {
      if (!dragging) return;
      dragging = false;
      if (commit && dragTarget) pendingCylinder = dragTarget;
      dragTarget = null;
      if (e && e.pointerId != null && canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
    };
    canvas.addEventListener('pointerup', (e) => endDrag(e, true));
    canvas.addEventListener('pointercancel', (e) => endDrag(e, false));
  }

  async function warmup(total, kind) {
    busy = true;
    const chunk = 120;
    for (let done = 0; done < total; done += chunk) {
      const n = Math.min(chunk, total - done);
      Module._sim_step(handle, n);
      const pct = Math.round((done + n) / total * 100);
      setOverlay(kind === 'reset' ? TEXT.resetting(pct) : TEXT.warming(pct), pct, false);
      await new Promise((r) => setTimeout(r, 0));
    }
    busy = false;
  }

  function frame() {
    requestAnimationFrame(frame);
    if (!ready) return;

    let stepped = false;
    if (!busy) {
      if (applyPendingCylinder()) stepped = true;
      if (running && !dragging) {
        const t0 = performance.now();
        Module._sim_step(handle, stepsPerFrame);
        const dt = performance.now() - t0;
        if (dt > 0.2) {
          const inst = (stepsPerFrame * OWNED) / (dt / 1000) / 1e6;
          smoothMlups = smoothMlups > 0 ? smoothMlups * 0.85 + inst * 0.15 : inst;
        }
        stepped = true;
      }
    }

    const vel = velocityView();
    const mask = maskView();
    buildColorBuffer(vel, mask);
    renderColorBuffer();
    updateParticles(vel, mask, stepsPerFrame, running && !busy && !dragging && stepped);
    updateStats(false);
  }

  async function init() {
    setOverlay(TEXT.loading, 0, false);
    const wasmUrl = new URL('../assets/demo/cylinder2d/cylinder2d.js', import.meta.url).href;
    const mod = await import(wasmUrl);
    const createCylinder2DSim = mod.default;
    if (typeof createCylinder2DSim !== 'function') {
      throw new Error('module did not export createCylinder2DSim');
    }
    Module = await createCylinder2DSim({
      print: (s) => console.log('[FreeLB]', s),
      printErr: (s) => console.warn('[FreeLB]', s),
    });
    handle = Module._sim_create(
      PARAMS.nx, PARAMS.ny, PARAMS.uInlet, PARAMS.tau,
      PARAMS.cx, PARAMS.cy, PARAMS.radius
    );
    if (!handle) throw new Error('sim_create failed');
    if (typeof Module._sim_get_center_x !== 'function') {
      throw new Error('WASM build is missing cylinder getter API');
    }
    if (typeof Module._sim_reset_with_params !== 'function') {
      throw new Error('WASM build is missing parameter API');
    }
    configureParamControls();
    initRenderer();
    initParticles();
    bindControls();
    await warmup(preheatStepsFor(Module._sim_get_u_inlet(handle)), 'warmup');
    ready = true;
    busy = false;
    running = true;
    updatePlayLabel();
    updateStats(true);
    setOverlay('', 100, true);
    requestAnimationFrame(frame);
  }

  function startOnce() {
    if (started) return;
    started = true;
    init().catch(showError);
  }

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect();
        startOnce();
      }
    }, { rootMargin: '300px' });
    io.observe(section);
  } else {
    startOnce();
  }
})();
