/* ============ FreeLB 2D cylinder wake live demo ============ */

import { DEFAULT_PARAMS, DEFAULT_DISPLAY, DEMO_ASSETS } from './demo/config.js';
import { LANG, TEXT, renderDemoMarkup } from './demo/markup.js';
import { CylinderSolver, loadSolverModule, preheatStepsFor } from './demo/solver.js';
import { FieldRenderer } from './demo/renderer.js';
import { ParticleSystem } from './demo/particles.js';

(function initDemo() {
  const section = document.getElementById('demo');
  if (!section) return;
  section.innerHTML = renderDemoMarkup(LANG);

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
  const vmaxRange = document.getElementById('demo-vmax');
  const vmaxVal = document.getElementById('demo-vmax-val');
  const uRange = document.getElementById('demo-u');
  const uVal = document.getElementById('demo-u-val');
  const tauRange = document.getElementById('demo-tau');
  const tauVal = document.getElementById('demo-tau-val');
  const paramReadout = document.getElementById('demo-param-readout');

  if (!stage || !canvas || !overlay) return;

  const params = { ...DEFAULT_PARAMS };
  let solver = null;
  let renderer = null;
  let particles = null;
  let ready = false;
  let busy = false;
  let running = true;
  let stepsPerFrame = DEFAULT_DISPLAY.stepsPerFrame;
  let mode = 'speed';
  let speedMax = DEFAULT_DISPLAY.speedMax;
  let pendingCylinder = null;
  let dragTarget = null;
  let dragging = false;
  let smoothMlups = 0;
  let lastStatsAt = 0;
  let started = false;
  let pendingParams = null;
  let paramTimer = null;

  function setOverlay(text, pct, hidden) {
    overlayText.textContent = text;
    if (overlayBar) overlayBar.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    overlay.classList.toggle('hidden', !!hidden);
  }

  function showError(e) {
    console.error(e);
    setOverlay(TEXT.error(e && e.message ? e.message : String(e)), 0, false);
  }

  function updateStats(force) {
    if (!statsEl) return;
    const now = performance.now();
    if (!force && now - lastStatsAt < 300) return;
    lastStatsAt = now;
    if (!solver || !ready) return;
    statsEl.textContent = smoothMlups > 0
      ? TEXT.stats(solver.nx, solver.ny, smoothMlups, solver.stepCount)
      : TEXT.statsIdle(solver.nx, solver.ny);
  }

  function updatePlayLabel() {
    if (playBtn) playBtn.textContent = running ? TEXT.pause : TEXT.play;
  }

  function updateParamReadout() {
    if (!solver) return;
    const p = solver.params();
    if (uRange) uRange.value = p.u.toFixed(3);
    if (uVal) uVal.textContent = p.u.toFixed(3);
    if (tauRange) tauRange.value = p.tau.toFixed(3);
    if (tauVal) tauVal.textContent = p.tau.toFixed(3);
    if (paramReadout) paramReadout.textContent = TEXT.params(p.u, p.tau, p.nu, p.re);
  }

  function configureParamControls() {
    const limits = solver.limits();
    if (uRange) {
      uRange.min = String(limits.minU);
      uRange.max = String(limits.maxU);
      uRange.step = '0.001';
      uRange.title = `U_inlet ${limits.minU}–${limits.maxU}`;
    }
    if (tauRange) {
      tauRange.min = String(limits.minTau);
      tauRange.max = String(limits.maxTau);
      tauRange.step = '0.001';
      tauRange.title = `tau ${limits.minTau}–${limits.maxTau}`;
    }
    updateParamReadout();
  }

  function readParamSliders() {
    const u = uRange ? parseFloat(uRange.value) : solver.uInlet;
    const tau = tauRange ? parseFloat(tauRange.value) : solver.tau;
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
    solver.resetWithParams(req.u, req.tau);
    updateParamReadout();
    particles.reset(solver.nx, solver.ny);
    await warmup(preheatStepsFor(solver.uInlet, solver.radius), 'reset');
    busy = false;
    running = wasRunning;
    updatePlayLabel();
    setOverlay('', 100, true);
    updateStats(true);
  }

  function pointerToSim(e) {
    const rect = canvas.getBoundingClientRect();
    const { nx, ny } = solver;
    const x = (e.clientX - rect.left) / rect.width * nx;
    const y = ny - (e.clientY - rect.top) / rect.height * ny;
    return {
      x: Math.max(0, Math.min(nx, x)),
      y: Math.max(0, Math.min(ny, y)),
    };
  }

  function clampCylinderTarget(x, y) {
    const { nx, ny } = solver;
    const maxR = Math.min(nx, ny) * 0.25;
    const r = Math.min(Math.max(solver.radius, 1), maxR);
    const margin = Math.max(r, 4);
    return {
      x: Math.min(Math.max(x, r + margin), nx - r - margin),
      y: Math.min(Math.max(y, r + margin), ny - r - margin),
    };
  }

  function applyPendingCylinder() {
    if (!pendingCylinder || !ready || busy || dragging) return false;
    solver.setCylinder(pendingCylinder.x, pendingCylinder.y, params.radius);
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
        solver.setCylinder(params.cx, params.cy, params.radius);
        solver.reset();
        pendingCylinder = null;
        particles.reset(solver.nx, solver.ny);
        await warmup(preheatStepsFor(solver.uInlet, solver.radius), 'reset');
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
        stepsPerFrame = Math.max(1, Math.min(12, parseInt(speedRange.value, 10) || DEFAULT_DISPLAY.stepsPerFrame));
        if (speedVal) speedVal.textContent = String(stepsPerFrame);
      });
    }
    if (particlesToggle) {
      particlesToggle.addEventListener('change', () => {
        particles.setEnabled(particlesToggle.checked);
      });
    }

    if (vmaxRange) {
      const applyVmax = () => {
        speedMax = Math.max(0.001, parseFloat(vmaxRange.value) || DEFAULT_DISPLAY.speedMax);
        if (vmaxVal) vmaxVal.textContent = speedMax.toFixed(3);
      };
      applyVmax();
      vmaxRange.addEventListener('input', applyVmax);
    }

    const onParamInput = () => {
      if (!ready || !solver) return;
      if (uRange && uVal) uVal.textContent = parseFloat(uRange.value).toFixed(3);
      if (tauRange && tauVal) tauVal.textContent = parseFloat(tauRange.value).toFixed(3);
      pendingParams = readParamSliders();
      clearTimeout(paramTimer);
      paramTimer = setTimeout(applyFlowParams, 350);
    };
    const onParamChange = () => {
      if (!ready || !solver) return;
      if (!pendingParams) {
        const cur = readParamSliders();
        if (Math.abs(cur.u - solver.uInlet) < 1e-6 &&
            Math.abs(cur.tau - solver.tau) < 1e-6) return;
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
      solver.step(n);
      const pct = Math.round((done + n) / total * 100);
      setOverlay(kind === 'reset' ? TEXT.resetting(pct) : TEXT.warming(pct), pct, false);
      await new Promise((r) => setTimeout(r, 0));
    }
    busy = false;
  }

  function frame() {
    requestAnimationFrame(frame);
    if (!ready || !solver) return;

    let stepped = false;
    if (!busy) {
      if (applyPendingCylinder()) stepped = true;
      if (running && !dragging) {
        const t0 = performance.now();
        solver.step(stepsPerFrame);
        const dt = performance.now() - t0;
        if (dt > 0.2) {
          const cells = solver.nx * solver.ny;
          const inst = (stepsPerFrame * cells) / (dt / 1000) / 1e6;
          smoothMlups = smoothMlups > 0 ? smoothMlups * 0.85 + inst * 0.15 : inst;
        }
        stepped = true;
      }
    }

    const { nx, ny } = solver;
    const vel = solver.velocityView();
    const mask = solver.maskView();
    renderer.render(vel, mask, {
      nx,
      ny,
      mode,
      speedMax,
      vortMax: DEFAULT_DISPLAY.vortMax,
    });
    particles.render(vel, mask, {
      nx,
      ny,
      steps: stepsPerFrame,
      move: running && !busy && !dragging && stepped,
      dragging,
      dragTarget,
      radius: solver.radius,
    });
    updateStats(false);
  }

  async function init() {
    setOverlay(TEXT.loading, 0, false);
    const wasmUrl = new URL(DEMO_ASSETS.wasmModule, import.meta.url).href;
    const module = await loadSolverModule(wasmUrl);
    solver = CylinderSolver.create(module, params);
    configureParamControls();
    renderer = new FieldRenderer(canvas);
    renderer.resize(solver.nx, solver.ny);
    renderer.init();
    particles = new ParticleSystem(particlesCanvas);
    particles.reset(solver.nx, solver.ny);
    if (particlesToggle) particles.setEnabled(particlesToggle.checked);
    bindControls();
    await warmup(preheatStepsFor(solver.uInlet, solver.radius), 'warmup');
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
