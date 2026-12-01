// Auto exposure, the way a camera operator rides the iris: measure the log-average luminance of the HDR frame
// (centre-weighted, 64 taps into a 1x1 target), read it back every few frames, ease the exposure toward it.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

export class MeterPass extends Pass {
  constructor() {
    super();
    this.needsSwap = false;
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.UnsignedByteType });
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */`
        uniform sampler2D tDiffuse;
        void main() {
          float s = 0.0, wsum = 0.0, peak = 1e-4;
          for (int y = 0; y < 12; y++) for (int x = 0; x < 12; x++) {
            vec2 uv = (vec2(float(x), float(y)) + 0.5) / 12.0;
            vec3 c = texture2D(tDiffuse, uv).rgb;
            float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
            float w = 1.0 - 0.6 * length(uv - 0.5);     // centre-weighted
            s += log2(max(l, 0.01)) * w; wsum += w;      // black space counts as dark, not as infinitely dark
            peak = max(peak, min(l, 50.0));
          }
          float v = clamp((s / wsum + 16.0) / 32.0, 0.0, 1.0);
          float pk = clamp((log2(peak) + 16.0) / 32.0, 0.0, 1.0);
          gl_FragColor = vec4(v, fract(v * 255.0), pk, 1.0);
        }`,
    }));
    this.buf = new Uint8Array(4);
    this.frame = 0;
    this.logLum = -2;
    this.logPeak = 0;
  }
  render(renderer, writeBuffer, readBuffer) {
    this.frame++;
    if (this.frame % 6 || this.pending) return;
    this.quad.material.uniforms.tDiffuse.value = readBuffer.texture;
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.rt);
    this.quad.render(renderer);
    renderer.setRenderTarget(prev);
    // read back without stalling the GPU: the answer arrives a frame or two later, which an iris never notices
    this.pending = true;
    const done = () => {
      this.pending = false;
      const v = this.buf[0] / 255 + this.buf[1] / 255 / 255;
      this.logLum = v * 32 - 16;
      this.logPeak = (this.buf[2] / 255) * 32 - 16;
    };
    if (renderer.readRenderTargetPixelsAsync) renderer.readRenderTargetPixelsAsync(this.rt, 0, 0, 1, 1, this.buf).then(done, () => { this.pending = false; });
    else { renderer.readRenderTargetPixels(this.rt, 0, 0, 1, 1, this.buf); done(); }
  }
}

export function createAutoExposure({ key = 0.2, min = 0.03, max = 5.0, speed = 1.3 } = {}) {
  let ev = Math.log2(0.55);
  return {
    pass: new MeterPass(),
    /** returns the exposure to use this frame */
    update(dt, bias = 1) {
      // average key, but never let the brightest thing in frame burn past white
      const byAvg = key / Math.pow(2, this.pass.logLum);
      const byPeak = 1.1 / Math.pow(2, this.pass.logPeak);
      const target = Math.log2(THREE.MathUtils.clamp(Math.min(byAvg, byPeak), min, max) * bias);
      ev += (target - ev) * (1 - Math.exp(-dt * speed));
      return Math.pow(2, ev);
    },
    set(v) { ev = Math.log2(v); },
  };
}
