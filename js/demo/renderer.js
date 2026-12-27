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

export class FieldRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.nx = 0;
    this.ny = 0;
    this.colorBuf = null;
    this.gl = null;
    this.tex = null;
    this.vao = null;
    this.prog = null;
    this.ctx2d = null;
    this.fallbackCanvas = null;
    this.fallbackCtx = null;
    this.imageData = null;
  }

  resize(nx, ny) {
    if (this.nx === nx && this.ny === ny && this.colorBuf) return;
    this.nx = nx;
    this.ny = ny;
    this.colorBuf = new Uint8Array(nx * ny * 4);
    if (this.ctx2d) this._init2dFallback();
  }

  init() {
    if (!this.colorBuf) {
      throw new Error('FieldRenderer.resize must be called before init');
    }
    try {
      if (this._initWebGL()) return;
    } catch (e) {
      console.warn('WebGL2 init failed, using 2D canvas fallback:', e);
      this.gl = null;
    }
    this.ctx2d = this.canvas.getContext('2d');
    this._init2dFallback();
  }

  _init2dFallback() {
    this.fallbackCanvas = document.createElement('canvas');
    this.fallbackCanvas.width = this.nx;
    this.fallbackCanvas.height = this.ny;
    this.fallbackCtx = this.fallbackCanvas.getContext('2d');
    this.imageData = this.fallbackCtx.createImageData(this.nx, this.ny);
  }

  _initWebGL() {
    const gl = this.canvas.getContext('webgl2', {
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
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(`program link failed: ${gl.getProgramInfoLog(prog)}`);
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.useProgram(prog);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_tex'), 0);

    this.gl = gl;
    this.tex = tex;
    this.vao = vao;
    this.prog = prog;
    return true;
  }

  render(velocity, mask, options) {
    const { nx, ny, mode = 'speed', speedMax = 0.05, vortMax = 0.02 } = options;
    this.resize(nx, ny);
    this._buildColorBuffer(velocity, mask, mode, speedMax, vortMax);
    this._draw();
  }

  _buildColorBuffer(vel, mask, mode, speedMax, vortMax) {
    const { nx, ny, colorBuf } = this;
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
          const t = Math.min(1, Math.hypot(u, v) / speedMax);
          const k = Math.round(t * 255) * 3;
          colorBuf[out] = SPEED_LUT[k];
          colorBuf[out + 1] = SPEED_LUT[k + 1];
          colorBuf[out + 2] = SPEED_LUT[k + 2];
        } else {
          let vort = 0;
          if (i > 0 && i < nx - 1) {
            const il = idx - 1;
            const ir = idx + 1;
            // Top/bottom boundaries are periodic, so wrap the y stencil.
            const id = (j === 0 ? ny - 1 : j - 1) * nx + i;
            const iu = (j === ny - 1 ? 0 : j + 1) * nx + i;
            if (!mask[il] && !mask[ir] && !mask[id] && !mask[iu]) {
              vort = 0.5 * (vel[2 * ir + 1] - vel[2 * il + 1]) -
                     0.5 * (vel[2 * iu] - vel[2 * id]);
            }
          }
          const t = Math.max(-1, Math.min(1, vort / vortMax));
          const k = Math.round((t * 0.5 + 0.5) * 511) * 3;
          colorBuf[out] = VORT_LUT[k];
          colorBuf[out + 1] = VORT_LUT[k + 1];
          colorBuf[out + 2] = VORT_LUT[k + 2];
        }
        colorBuf[out + 3] = 255;
      }
    }
  }

  _draw() {
    const { gl, nx, ny, colorBuf } = this;
    if (gl) {
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, nx, ny, 0, gl.RGBA, gl.UNSIGNED_BYTE, colorBuf);
      gl.bindVertexArray(this.vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    } else if (this.ctx2d && this.fallbackCanvas && this.imageData) {
      const rowBytes = nx * 4;
      for (let y = 0; y < ny; ++y) {
        const srcRow = (ny - 1 - y) * rowBytes;
        const dstRow = y * rowBytes;
        this.imageData.data.set(colorBuf.subarray(srcRow, srcRow + rowBytes), dstRow);
      }
      this.fallbackCtx.putImageData(this.imageData, 0, 0);
      this.ctx2d.imageSmoothingEnabled = true;
      this.ctx2d.drawImage(this.fallbackCanvas, 0, 0, this.canvas.width, this.canvas.height);
    }
  }
}
