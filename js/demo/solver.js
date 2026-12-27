const REQUIRED_API = [
  '_sim_create',
  '_sim_destroy',
  '_sim_reset',
  '_sim_reset_with_params',
  '_sim_step',
  '_sim_set_cylinder',
  '_sim_get_velocity_ptr',
  '_sim_get_mask_ptr',
  '_sim_get_nx',
  '_sim_get_ny',
  '_sim_get_step_count',
  '_sim_get_center_x',
  '_sim_get_center_y',
  '_sim_get_radius',
  '_sim_get_u_inlet',
  '_sim_get_tau',
  '_sim_get_viscosity',
  '_sim_get_re',
  '_sim_get_min_u_inlet',
  '_sim_get_max_u_inlet',
  '_sim_get_min_tau',
  '_sim_get_max_tau',
];

const PREHEAT_BASE = Object.freeze({
  steps: 2500,
  uInlet: 0.08,
  radius: 8,
  minSteps: 1200,
  maxSteps: 6000,
});

export class CylinderSolver {
  constructor(module, handle) {
    this.module = module;
    this.handle = handle;
  }

  static create(module, params) {
    for (const name of REQUIRED_API) {
      if (typeof module[name] !== 'function') {
        throw new Error(`WASM build is missing API: ${name}`);
      }
    }
    const handle = module._sim_create(
      params.nx, params.ny, params.uInlet, params.tau,
      params.cx, params.cy, params.radius
    );
    if (!handle) throw new Error('sim_create failed');
    return new CylinderSolver(module, handle);
  }

  get nx() { return this.module._sim_get_nx(this.handle); }
  get ny() { return this.module._sim_get_ny(this.handle); }
  get stepCount() { return this.module._sim_get_step_count(this.handle); }
  get uInlet() { return this.module._sim_get_u_inlet(this.handle); }
  get tau() { return this.module._sim_get_tau(this.handle); }
  get radius() { return this.module._sim_get_radius(this.handle); }
  get centerX() { return this.module._sim_get_center_x(this.handle); }
  get centerY() { return this.module._sim_get_center_y(this.handle); }

  params() {
    return {
      u: this.uInlet,
      tau: this.tau,
      nu: this.module._sim_get_viscosity(this.handle),
      re: this.module._sim_get_re(this.handle),
      cx: this.centerX,
      cy: this.centerY,
      radius: this.radius,
    };
  }

  limits() {
    return {
      minU: this.module._sim_get_min_u_inlet(),
      maxU: this.module._sim_get_max_u_inlet(),
      minTau: this.module._sim_get_min_tau(),
      maxTau: this.module._sim_get_max_tau(),
    };
  }

  velocityView() {
    const owned = this.nx * this.ny;
    const ptr = this.module._sim_get_velocity_ptr(this.handle);
    return new Float32Array(this.module.HEAPF32.buffer, ptr, 2 * owned);
  }

  maskView() {
    const owned = this.nx * this.ny;
    const ptr = this.module._sim_get_mask_ptr(this.handle);
    return new Uint8Array(this.module.HEAPF32.buffer, ptr, owned);
  }

  step(n) { this.module._sim_step(this.handle, n); }
  reset() { this.module._sim_reset(this.handle); }
  resetWithParams(u, tau) { this.module._sim_reset_with_params(this.handle, u, tau); }

  setCylinder(cx, cy, radius) {
    this.module._sim_set_cylinder(this.handle, cx, cy, radius);
    return { x: this.centerX, y: this.centerY, radius: this.radius };
  }

  destroy() {
    if (!this.handle) return;
    this.module._sim_destroy(this.handle);
    this.handle = 0;
  }
}

export async function loadSolverModule(wasmUrl, options = {}) {
  const mod = await import(wasmUrl);
  const createCylinder2DSim = mod.default;
  if (typeof createCylinder2DSim !== 'function') {
    throw new Error('module did not export createCylinder2DSim');
  }
  return createCylinder2DSim({
    print: (s) => console.log('[FreeLB]', s),
    printErr: (s) => console.warn('[FreeLB]', s),
    ...options,
  });
}

export function preheatStepsFor(uInlet, radius = PREHEAT_BASE.radius) {
  const u = Math.max(0.01, Number(uInlet) || PREHEAT_BASE.uInlet);
  const r = Math.max(1, Number(radius) || PREHEAT_BASE.radius);
  const steps = Math.round(
    PREHEAT_BASE.steps * (PREHEAT_BASE.uInlet / u) * (r / PREHEAT_BASE.radius)
  );
  return Math.max(PREHEAT_BASE.minSteps, Math.min(PREHEAT_BASE.maxSteps, steps));
}
