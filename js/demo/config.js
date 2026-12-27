export const DEFAULT_PARAMS = Object.freeze({
  nx: 200,
  ny: 80,
  uInlet: 0.08,
  tau: 0.55,
  radius: 8,
  cx: 50,
  cy: 40,
});

export const DEFAULT_DISPLAY = Object.freeze({
  speedMax: 0.05,
  vortMax: 0.02,
  stepsPerFrame: 6,
});

export const DEMO_ASSETS = Object.freeze({
  wasmModule: '../assets/demo/cylinder2d/cylinder2d.js',
  manifest: '../assets/demo/cylinder2d/manifest.json',
});
