// Engine fire. Each lit Raptor gets a short, bright core with shock diamonds; the cluster gets one merged
// plume whose length, width and colour follow the air pressure: tight and orange-white at sea level, a huge
// faint bell in vacuum. All additive, all HDR, so the bloom only picks up what is truly bright.
import * as THREE from 'three';
import { HASH, NOISE } from '../core/glsl.js';

const vert = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 iOffset;
attribute float iOn;
uniform float uLen, uR0, uR1, uSpread;
varying vec2 vUv;
varying vec3 vN, vV;
varying float vOn;
varying float vAx;
void main() {
  vUv = uv;
  vOn = iOn;
  vec3 p = position;
  // reshape the unit cylinder (y 0..-1, r 1) into a flared plume
  float a = -p.y;                                // 0 at the nozzle, 1 at the tail
  float r = mix(uR0, uR1, pow(a, 0.55)) * (1.0 + uSpread * a * a);
  vec3 q = vec3(p.x * r, -a * uLen, p.z * r) + iOffset;
  vec4 mv = modelViewMatrix * vec4(q, 1.0);
  vV = -mv.xyz;
  vN = normalize(normalMatrix * normalize(vec3(p.x, 0.15, p.z)));
  vAx = abs(dot(normalize(normalMatrix * vec3(0.0, 1.0, 0.0)), normalize(-mv.xyz)));   // 1 = looking straight down the plume
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

const frag = /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
${HASH}
${NOISE}
uniform float uTime, uI, uDiamonds, uVac, uHue, uSeed, uSoft;
varying vec2 vUv;
varying vec3 vN, vV;
varying float vOn;
varying float vAx;
void main() {
  #include <logdepthbuf_fragment>
  if (vOn < 0.01) discard;
  float a = vUv.y;                               // 0 nozzle .. 1 tail (cylinder uv runs top->bottom)
  a = clamp(1.0 - a, 0.0, 1.0);   // interpolation can overshoot by a hair at the rim, and pow() of a negative is NaN: a dashed ring
  float facing = abs(dot(normalize(vN + 1e-6), normalize(vV + 1e-6)));   // guarded: vertices beside the lens
  float body = pow(facing, mix(1.05, 0.8, uVac) + 1.6 * uSoft);
  float n = gnoise(vec3(vUv.x * 9.0 + uSeed, a * 7.0 - uTime * 9.0, uTime * 1.3));
  float n2 = gnoise(vec3(vUv.x * 23.0 - uSeed, a * 19.0 - uTime * 21.0, 3.0));
  // fade in from the nozzle exit: a lit ring right at a = 0 reads as a dotted ellipse when seen edge-on
  float fall = pow(max(1.0 - a, 0.0), mix(1.8, 1.1, uVac)) * smoothstep(0.0, mix(0.05, 0.18, uVac), a);
  // shock diamonds: bright knots that fade down the plume, only in thick air
  float dia = pow(0.5 + 0.5 * cos(a * 6.2831 * 4.5), 6.0) * (1.0 - smoothstep(0.1, 0.65, a)) * uDiamonds;
  float I = body * fall * (0.72 + 0.28 * n + 0.12 * n2) + dia * body * 1.6;
  // the sheath is torn, afterburning gas: slow rolling gaps, ragged toward the tail
  float n3 = gnoise(vec3(vUv.x * 5.0 + uSeed, a * 3.2 - uTime * 4.0, uTime * 0.6));
  I *= mix(1.0, clamp(0.55 + 0.9 * n3 + 0.5 * n * a, 0.0, 1.6), uSoft);
  // seen end-on, a thin tube collapses to rings that alias into dotted circles: let the glow carry it instead
  I *= 1.0 - 0.9 * smoothstep(0.8, 0.96, vAx);
  // colour: violet-white core at the nozzle, orange body, red tail; vacuum leans blue-violet and pale
  // methalox, as photographed: violet-white at the nozzles, salmon-pink body, orange tail
  vec3 core = vec3(1.0, 0.9, 1.0);
  vec3 mid = mix(vec3(1.0, 0.6, 0.36), vec3(0.72, 0.58, 1.0), uVac);
  vec3 tail = mix(vec3(1.0, 0.36, 0.1), vec3(0.38, 0.32, 0.9), uVac);
  vec3 c = mix(core, mid, smoothstep(0.02, 0.3, a));
  c = mix(c, tail, smoothstep(0.35, 1.0, a));
  c = mix(c, vec3(0.75, 0.55, 1.0), uHue * (1.0 - smoothstep(0.0, 0.2, a)));
  gl_FragColor = vec4(min(c * I * uI * vOn, vec3(400.0)), 1.0);   // capped so dozens of stacked cores never overflow half-float
}
`;

function plumeGeometry(spots, radial = 40, rows = 48) {
  const base = new THREE.CylinderGeometry(1, 1, 1, radial, rows, true);
  base.translate(0, -0.5, 0);
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  g.attributes.position = base.attributes.position;
  g.attributes.normal = base.attributes.normal;
  g.attributes.uv = base.attributes.uv;
  const off = new Float32Array(spots.length * 3), on = new Float32Array(spots.length);
  spots.forEach((s, i) => { off.set([s[0], s[1], s[2]], i * 3); on[i] = 1; });
  g.setAttribute('iOffset', new THREE.InstancedBufferAttribute(off, 3));
  g.setAttribute('iOn', new THREE.InstancedBufferAttribute(on, 1));
  g.instanceCount = spots.length;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -200, 0), 2000);
  return g;
}

function plumeMaterial(seed) {
  return new THREE.ShaderMaterial({
    vertexShader: vert, fragmentShader: frag,
    uniforms: {
      uTime: { value: 0 }, uI: { value: 1 }, uDiamonds: { value: 1 }, uVac: { value: 0 }, uHue: { value: 0.4 }, uSeed: { value: seed }, uSoft: { value: 0 },
      uLen: { value: 10 }, uR0: { value: 0.6 }, uR1: { value: 1.2 }, uSpread: { value: 0 },
    },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
}

/**
 * Fire for one vehicle. spots: engine exits [x, y, z, ring] in the vehicle frame (bell exit at y).
 * exitR: bell exit radius per spot.
 */
export function createEngineFire(spots, exitR, { cluster = 4.5, seed = 1, faint = false, thruster = false } = {}) {
  const group = new THREE.Group();
  const cores = new THREE.Mesh(plumeGeometry(spots), plumeMaterial(seed));
  cores.frustumCulled = false;
  const big = new THREE.Mesh(plumeGeometry([[0, Math.min(...spots.map((s) => s[1])), 0]]), plumeMaterial(seed + 7));
  big.frustumCulled = false;
  // around the merged column, a wider, fainter, ragged sheath where unburnt methane meets the air and burns
  const sheath = new THREE.Mesh(plumeGeometry([[0, Math.min(...spots.map((s) => s[1])), 0]]), plumeMaterial(seed + 13));
  sheath.frustumCulled = false;
  sheath.material.uniforms.uSoft.value = 1;
  sheath.material.uniforms.uHue.value = 0;
  group.add(cores, big, sheath);
  // light thrown onto the vehicle, the smoke and the pad
  const light = new THREE.PointLight(0xffa050, 0, 0, 2);
  light.position.set(0, -12, 0);
  group.add(light);
  // a soft glow card at the nozzles for the bloom to grab
  const onAttr = cores.geometry.attributes.iOn;

  const radii = spots.map((s, i) => (Array.isArray(exitR) ? exitR[i] : exitR));
  return {
    group,
    bell: 0,
    /** k: thrust 0..1, lit: predicate (index) => bool, air: density 0..1, t: seconds. */
    update(k, lit, air, t) {
      const vac = 1 - Math.min(1, air * 4.0);
      let n = 0;
      for (let i = 0; i < spots.length; i++) {
        const v = k > 0.001 && lit(i) ? Math.min(1, k * 1.2) : 0;
        onAttr.array[i] = v;
        if (v > 0) n++;
      }
      onAttr.needsUpdate = true;
      const r0 = radii[0];
      const cu = cores.material.uniforms;
      cu.uTime.value = t; cu.uVac.value = vac;
      cu.uLen.value = (7 + 14 * vac) * (0.6 + 0.4 * k);
      cu.uR0.value = r0 * 0.92; cu.uR1.value = r0 * (1.15 + 2.2 * vac); cu.uSpread.value = 0.0;
      cu.uI.value = 20 * k * (1 - 0.99 * vac); cu.uDiamonds.value = 1 - vac;   // in vacuum the nozzles glow, the plume barely shows
      const bu = big.material.uniforms;
      bu.uTime.value = t; bu.uVac.value = vac;
      const frac = n / spots.length;
      bu.uLen.value = (150 + 110 * vac + 160 * vac * vac) * (0.5 + 0.5 * k) * (0.5 + 0.5 * frac);   // at sea level the flame is longer than the booster
      bu.uR0.value = cluster * (0.5 + 0.5 * frac) * 1.0;
      bu.uR1.value = cluster * (1.3 + 6.0 * vac * vac) * (0.6 + 0.4 * frac);   // a narrow column at sea level, as in launch photos
      bu.uSpread.value = vac * 1.5;
      bu.uSoft.value = this.softBell || 0;   // the late burns in vacuum: a torn, soft-edged bell, never a flat cone
      bu.uI.value = (7.5 * (1 - vac) + 0.1 * vac * this.bell + 0.012 * vac * (1 - this.bell)) * k * (0.35 + 0.65 * frac);   // bright enough to read against sunlit steam
      const su = sheath.material.uniforms;
      su.uTime.value = t; su.uVac.value = vac;
      su.uLen.value = bu.uLen.value * 1.22;
      su.uR0.value = bu.uR0.value * 1.12; su.uR1.value = bu.uR1.value * (1.9 - 0.6 * vac); su.uSpread.value = 0.35 + vac * 1.5;
      su.uI.value = (2.6 * (1 - vac) * (1 - vac)) * k * (0.35 + 0.65 * frac);
      su.uDiamonds.value = 0;
      sheath.visible = n > 0 && vac < 0.97 && !faint;
      bu.uDiamonds.value = 0.35 * (1 - vac);
      if (thruster) {
        // small landing thrusters in a vacuum: each a pale, quickly spreading violet cone, and their light on the hull
        cu.uVac.value = 1; cu.uDiamonds.value = 0; cu.uSpread.value = 0.6;
        cu.uLen.value = 15 * (0.7 + 0.3 * k); cu.uR0.value = r0 * 0.8; cu.uR1.value = r0 * 4.6; cu.uI.value = 2.4 * k;
        big.visible = false; sheath.visible = false; cores.visible = n > 0;
        light.color.setRGB(0.72, 0.66, 1.0); light.intensity = 170 * k; light.position.y = spots[0][1] - 9;
        return;
      }
      if (faint) { cu.uI.value *= 0.12; cu.uLen.value *= 0.5; big.visible = false; sheath.visible = false; light.intensity = 0; cores.visible = n > 0; return; }
      big.visible = n > 0 && (vac < 0.9 || this.bell > 0.01);   // in thin air the plume spreads into a broad, faint bell (bell = 0: nozzle glow only)
      // in vacuum a Raptor's core is invisible beside its glowing nozzle; drawn anyway, the flared tubes'
      // rims line up into a dashed ring seen from the hull
      cores.visible = n > 0;
      if (vac >= 0.85) {          // vacuum: only a short, unflared glow at each nozzle exit
        cu.uLen.value = 1.6; cu.uR0.value = r0 * 0.95; cu.uR1.value = r0 * 1.0; cu.uI.value = 1.6 * k;
      }
      light.intensity = 3.5e4 * k * frac * (1 - 0.9 * vac) * (0.9 + 0.1 * Math.sin(t * 50.0));
      light.position.y = Math.min(...spots.map((s) => s[1])) - 10;
    },
  };
}
