export class ParticleSystem {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.nx = 0;
    this.ny = 0;
    this.particles = [];
    this.enabled = true;
  }

  reset(nx, ny) {
    this.nx = nx;
    this.ny = ny;
    this.particles = [];
    const count = 240;
    for (let i = 0; i < count; ++i) {
      const p = this._spawn(true);
      p.px = p.x;
      p.py = p.y;
      this.particles.push(p);
    }
  }

  setEnabled(enabled) {
    this.enabled = !!enabled;
    if (!this.enabled && this.ctx && this.canvas) {
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  _spawn(initial) {
    return {
      x: initial ? Math.random() * this.nx : 1 + Math.random() * 3,
      y: 2 + Math.random() * (this.ny - 4),
      px: 0,
      py: 0,
    };
  }

  _sampleVelocity(vel, mask, x, y) {
    const { nx, ny } = this;
    const gx = Math.max(0, Math.min(nx - 1.001, x - 0.5));
    let gy = y - 0.5;
    gy = ((gy % ny) + ny) % ny;
    const i0 = Math.floor(gx);
    const j0 = Math.floor(gy);
    const i1 = Math.min(nx - 1, i0 + 1);
    const j1 = (j0 + 1) % ny;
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

  render(vel, mask, options) {
    if (!this.ctx) return;
    const { nx, ny, steps, move, dragging = false, dragTarget = null, radius = 0 } = options;
    this.nx = nx;
    this.ny = ny;
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);
    if (this.enabled) {
      ctx.strokeStyle = 'rgba(225, 246, 255, 0.55)';
      ctx.fillStyle = 'rgba(225, 246, 255, 0.75)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (const p of this.particles) {
        p.px = p.x;
        p.py = p.y;
        if (move) {
          const s = this._sampleVelocity(vel, mask, p.x, p.y);
          if (s) {
            p.x += s.u * steps;
            p.y += s.v * steps;
          }
          let wrapped = false;
          if (p.y < 0 || p.y >= ny) {
            p.y = ((p.y % ny) + ny) % ny;
            wrapped = true;
          }
          const cell = Math.max(0, Math.min(nx - 1, Math.floor(p.x))) +
                       Math.max(0, Math.min(ny - 1, Math.floor(p.y))) * nx;
          if (!Number.isFinite(p.x) || !Number.isFinite(p.y) ||
              p.x >= nx - 1 || p.x < 0 || mask[cell]) {
            const q = this._spawn(false);
            p.x = q.x;
            p.y = q.y;
            p.px = p.x;
            p.py = p.y;
          } else if (wrapped) {
            // Avoid drawing a streak across the periodic boundary.
            p.px = p.x;
            p.py = p.y;
          }
        }
        const px = p.px / nx * w;
        const py = (1 - p.py / ny) * h;
        const x = p.x / nx * w;
        const y = (1 - p.y / ny) * h;
        if (move) {
          ctx.moveTo(px, py);
          ctx.lineTo(x, y);
        } else {
          ctx.moveTo(x + 0.6, y);
          ctx.arc(x, y, 0.8, 0, Math.PI * 2);
        }
      }
      ctx.stroke();
      if (!move) ctx.fill();
    }
    // While dragging the solver is paused: show the target cylinder position.
    if (dragging && dragTarget) {
      const x = dragTarget.x / nx * w;
      const y = (1 - dragTarget.y / ny) * h;
      const rx = radius / nx * w;
      const ry = radius / ny * h;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(88, 166, 255, 0.18)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(126, 231, 135, 0.95)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
}
