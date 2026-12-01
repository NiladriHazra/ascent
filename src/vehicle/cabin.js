// The crew deck inside the ship's barrel (built in the ship's frame, metres): quilted white wall panels with
// yellow handrails, three windows on the leeward side, a grated floor, four crew couches facing the windows,
// a Dragon-style hanging display panel, warm LED strips, and a pen and a checklist drifting in zero g.
// Only drawn for the cabin camera; the hull itself is seen from inside as nothing (front faces only), so the
// windows look straight out to Earth or the Moon.
import * as THREE from 'three';
import { box, cylinder, merge, xform, mulberry32 } from '../core/geo.js';

export const DECK_Y = 26.0;          // floor height in the ship frame
const H = 3.1, R = 4.32;
const WIN = [[-0.42, 1.55, 0.95, 1.25], [0.0, 1.55, 1.05, 1.35], [0.42, 1.55, 0.95, 1.25]];   // angle, centre height, width, height

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Wall: unrolled cylinder (u = angle, v = height). Quilted panels, stitching, handrails, labels; windows cut out. */
function wallTexture() {
  const W = 2048, Hh = 512;
  const rand = mulberry32(8);
  const map = canvasTex(W, Hh, (g) => {
    g.fillStyle = '#d9d8d2'; g.fillRect(0, 0, W, Hh);
    for (let x = 0; x < W; x += 96) for (let y = 0; y < Hh; y += 96) {
      const gr = g.createRadialGradient(x + 48, y + 48, 4, x + 48, y + 48, 70);
      gr.addColorStop(0, 'rgba(255,255,255,0.10)'); gr.addColorStop(1, 'rgba(120,118,110,0.18)');
      g.fillStyle = gr; g.fillRect(x, y, 96, 96);
      g.strokeStyle = 'rgba(110,108,100,0.45)'; g.lineWidth = 1.5; g.strokeRect(x + 0.5, y + 0.5, 95, 95);
    }
    g.fillStyle = '#c9a33a';
    for (const y of [90, 420]) g.fillRect(0, y, W, 7);                       // handrails
    g.fillStyle = 'rgba(40,40,44,0.75)'; g.font = '600 13px Geist, sans-serif';
    for (let i = 0; i < 14; i++) g.fillText(['O2 PANEL', 'WATER', 'STOW B-3', 'CO2 SCRUB', 'FIRE PORT', 'COMM 2'][i % 6], rand() * W, 120 + rand() * 280);
    g.fillStyle = 'rgba(255,215,160,0.0)';
  });
  // alpha: windows cut out
  const alpha = canvasTex(W, Hh, (g) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, Hh);
    g.fillStyle = '#000';
    for (const [a, cy, ww, hh] of WIN) {
      const u = (a / (Math.PI * 2) + 0.0) * W;                // angle 0 at +Z (u = 0 / 1)
      const pxW = (ww / (2 * Math.PI * R)) * W, pxH = (hh / H) * Hh;
      const x = (u + W) % W - pxW / 2, y = Hh - (cy / H) * Hh - pxH / 2;
      const r = Math.min(pxW, pxH) * 0.22;
      g.beginPath();
      g.moveTo(x + r, y); g.lineTo(x + pxW - r, y); g.quadraticCurveTo(x + pxW, y, x + pxW, y + r);
      g.lineTo(x + pxW, y + pxH - r); g.quadraticCurveTo(x + pxW, y + pxH, x + pxW - r, y + pxH);
      g.lineTo(x + r, y + pxH); g.quadraticCurveTo(x, y + pxH, x, y + pxH - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
      g.fill();
    }
  }, false);
  return { map, alpha };
}

// Flight displays drawn the way Crew Dragon's touchscreens look in SpaceX's own footage: near-black glass,
// thin white type, one cyan accent, a tab bar along the top, and real content (a ground track over the NASA
// Blue Marble, a trajectory plot, systems pages) rather than random numbers.
const UI = { bg: '#06090d', line: 'rgba(214,226,240,0.16)', text: 'rgba(236,241,247,0.92)', dim: 'rgba(170,184,200,0.55)', accent: '#43b7ff', ok: '#5fd39a', warn: '#ffb547' };
function uiFrame(g, w, h, tabs, active) {
  g.fillStyle = UI.bg; g.fillRect(0, 0, w, h);
  g.font = '500 17px Geist, system-ui, sans-serif'; g.textBaseline = 'middle';
  let x = 24;
  tabs.forEach((t, i) => {
    g.fillStyle = i === active ? UI.text : UI.dim; g.fillText(t, x, 26);
    const tw = g.measureText(t).width;
    if (i === active) { g.fillStyle = UI.accent; g.fillRect(x, 44, tw, 2); }
    x += tw + 30;
  });
  g.fillStyle = UI.line; g.fillRect(0, 48, w, 1);
  g.fillStyle = UI.dim; g.font = '400 14px "Geist Mono", monospace'; g.textAlign = 'right';
  g.fillText('MET 00:15:02', w - 22, 26); g.textAlign = 'left';
}
function readout(g, x, y, label, value, unit, col = UI.text) {
  g.fillStyle = UI.dim; g.font = '500 13px Geist, system-ui, sans-serif'; g.fillText(label, x, y);
  g.fillStyle = col; g.font = '400 30px "Geist Mono", monospace'; g.fillText(value, x, y + 30);
  const vw = g.measureText(value).width;
  g.fillStyle = UI.dim; g.font = '400 14px "Geist Mono", monospace'; g.fillText(unit, x + vw + 6, y + 36);
}
function screenTexture(kind) {
  const W = 1024, Hh = 640;
  const tex = canvasTex(W, Hh, () => {});
  const c = tex.image, g = c.getContext('2d');
  let map = null;
  const draw = () => {
    g.textAlign = 'left';
    if (kind === 'nav') {
      uiFrame(g, W, Hh, ['Navigation', 'Trajectory', 'Docking', 'Map'], 3);
      const mx = 24, my = 70, mw = W - 48, mh = (W - 48) / 2;
      if (map) { g.globalAlpha = 0.55; g.drawImage(map, mx, my, mw, mh); g.globalAlpha = 1; g.fillStyle = 'rgba(4,10,20,0.35)'; g.fillRect(mx, my, mw, mh); }
      g.strokeStyle = UI.line; g.lineWidth = 1;
      for (let i = 1; i < 12; i++) { g.beginPath(); g.moveTo(mx + mw * i / 12, my); g.lineTo(mx + mw * i / 12, my + mh); g.stroke(); }
      for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(mx, my + mh * i / 6); g.lineTo(mx + mw, my + mh * i / 6); g.stroke(); }
      // ground track of a 26-degree orbit from Boca Chica (lon -97.15, lat 25.99), two revolutions
      const P = (lon, lat) => [mx + ((lon + 180) / 360) * mw, my + ((90 - lat) / 180) * mh];
      for (let rev = 0; rev < 3; rev++) {
        g.strokeStyle = rev === 0 ? UI.accent : 'rgba(67,183,255,0.35)'; g.lineWidth = rev === 0 ? 2.5 : 1.5; g.setLineDash(rev === 0 ? [] : [6, 6]);
        g.beginPath(); let prev = null;
        for (let k = 0; k <= 360; k++) {
          const u = (k / 360) * Math.PI * 2, lat = Math.asin(Math.sin(26 * Math.PI / 180) * Math.sin(u + 1.57)) * 180 / Math.PI;
          let lon = -97.15 + k - rev * 22.6 - 90; lon = ((lon + 540) % 360) - 180;
          const [px, py] = P(lon, lat);
          if (prev !== null && Math.abs(px - prev) > mw / 2) g.moveTo(px, py); else g.lineTo(px, py);
          prev = px;
        }
        g.stroke();
      }
      g.setLineDash([]);
      const [sx, sy] = P(-15, 12);
      g.fillStyle = '#fff'; g.beginPath(); g.arc(sx, sy, 6, 0, 7); g.fill();
      g.strokeStyle = UI.accent; g.lineWidth = 2; g.beginPath(); g.arc(sx, sy, 13, 0, 7); g.stroke();
      const by = my + mh + 34;
      readout(g, 28, by, 'ALTITUDE', '212.4', 'km'); readout(g, 270, by, 'VELOCITY', '7.791', 'km/s');
      readout(g, 530, by, 'INCLINATION', '26.01', 'deg'); readout(g, 790, by, 'PERIOD', '88.6', 'min');
    } else if (kind === 'traj') {
      uiFrame(g, W, Hh, ['Navigation', 'Trajectory', 'Docking', 'Map'], 1);
      const cx = 300, cy = 330;
      g.strokeStyle = UI.line; g.lineWidth = 1;
      for (let r = 60; r < 260; r += 50) { g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke(); }
      g.fillStyle = '#2b6fd6'; g.beginPath(); g.arc(cx, cy, 34, 0, 7); g.fill();
      g.strokeStyle = UI.text; g.lineWidth = 2; g.beginPath(); g.ellipse(cx, cy, 52, 48, 0, 0, 7); g.stroke();
      g.strokeStyle = UI.accent; g.setLineDash([8, 7]); g.beginPath(); g.ellipse(cx + 330, cy, 380, 110, 0, Math.PI * 0.98, Math.PI * 1.5); g.stroke(); g.setLineDash([]);
      g.fillStyle = '#c9c6bf'; g.beginPath(); g.arc(cx + 330, cy - 110, 16, 0, 7); g.fill();
      g.fillStyle = UI.dim; g.font = '500 14px Geist, system-ui, sans-serif'; g.fillText('MOON', cx + 352, cy - 132); g.fillText('EARTH', cx - 22, cy + 62);
      g.fillStyle = UI.accent; g.fillText('TLI', cx - 64, cy + 6);
      readout(g, 700, 110, 'NEXT EVENT', 'TLI', '', UI.accent);
      readout(g, 700, 190, 'TIME TO BURN', '01:08:21', '');
      readout(g, 700, 270, 'DELTA-V', '3.142', 'km/s');
      readout(g, 700, 350, 'BURN TIME', '210', 's');
      readout(g, 700, 430, 'ARRIVAL', '+3d 07h', '');
    } else {
      uiFrame(g, W, Hh, ['Power', 'Propellant', 'Life support', 'Thermal'], 1);
      const tanks = [['LOX  MAIN', 0.31], ['CH4  MAIN', 0.33], ['LOX  HEADER', 0.97], ['CH4  HEADER', 0.98]];
      tanks.forEach(([n, f], i) => {
        const x = 40 + i * 120, y0 = 100, hh = 380;
        g.strokeStyle = UI.line; g.lineWidth = 1.5; g.strokeRect(x, y0, 64, hh);
        g.fillStyle = f < 0.4 ? UI.warn : UI.accent; g.globalAlpha = 0.85; g.fillRect(x + 4, y0 + hh * (1 - f) + 4, 56, hh * f - 8); g.globalAlpha = 1;
        g.fillStyle = UI.dim; g.font = '500 12px Geist, system-ui, sans-serif'; g.fillText(n, x - 4, y0 + hh + 26);
        g.fillStyle = UI.text; g.font = '400 18px "Geist Mono", monospace'; g.fillText(`${Math.round(f * 100)}%`, x + 8, y0 + hh + 54);
      });
      readout(g, 560, 110, 'CABIN PRESSURE', '101.2', 'kPa', UI.ok);
      readout(g, 560, 190, 'PP O2', '21.3', 'kPa', UI.ok);
      readout(g, 560, 270, 'PP CO2', '0.31', 'kPa', UI.ok);
      readout(g, 560, 350, 'CABIN TEMP', '22.4', 'C');
      readout(g, 800, 110, 'REFILL', 'TANKER', '', UI.warn);
      readout(g, 800, 190, 'BUS A', '28.1', 'V');
      readout(g, 800, 270, 'BUS B', '28.0', 'V');
    }
    tex.needsUpdate = true;
  };
  draw();
  if (kind === 'nav') { const img = new Image(); img.onload = () => { map = img; draw(); }; img.src = '/assets/tex/earth_day_5400.jpg'; }
  if (document.fonts) document.fonts.ready.then(draw);   // redraw once Geist has loaded
  return tex;
}

export function buildCabin() {
  const group = new THREE.Group();
  group.name = 'cabin';
  group.position.y = DECK_Y;
  const { map, alpha } = wallTexture();
  const wallMat = new THREE.MeshStandardMaterial({ map, alphaMap: alpha, alphaTest: 0.5, side: THREE.BackSide, roughness: 0.75, metalness: 0.0 });
  const wallGeo = new THREE.CylinderGeometry(R, R, H, 128, 1, true);
  { const uv = wallGeo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); }   // read correctly from inside
  const wall = new THREE.Mesh(wallGeo, wallMat);
  wall.position.y = H / 2;
  wall.castShadow = true; wall.receiveShadow = true;
  group.add(wall);
  // window frames: dark bezels proud of the wall
  const frames = [];
  for (const [a, cy, ww, hh] of WIN) {
    const t = 0.09;
    const f = merge([box(ww + 2 * t, t, 0.16, 0, hh / 2 + t / 2, 0), box(ww + 2 * t, t, 0.16, 0, -hh / 2 - t / 2, 0), box(t, hh, 0.16, ww / 2 + t / 2, 0, 0), box(t, hh, 0.16, -ww / 2 - t / 2, 0, 0)]);
    xform(f, { x: Math.sin(a) * (R - 0.08), y: cy, z: Math.cos(a) * (R - 0.08), ry: a });
    frames.push(f);
  }
  group.add(new THREE.Mesh(merge(frames), new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.45, metalness: 0.6 })));
  // floor grating and ceiling
  const grate = canvasTex(256, 256, (g) => { g.fillStyle = '#3b3d40'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#1a1b1d'; for (let i = 0; i < 256; i += 16) for (let j = 0; j < 256; j += 16) g.fillRect(i + 3, j + 3, 10, 10); });
  grate.wrapS = grate.wrapT = THREE.RepeatWrapping; grate.repeat.set(6, 6);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(R, 96), new THREE.MeshStandardMaterial({ map: grate, roughness: 0.7, metalness: 0.5 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  // the ceiling is round, so its panels are too: rings and radial seams around a central hatch, not an office grid
  const ceilMap = canvasTex(1024, 1024, (g) => {
    g.fillStyle = '#dcdbd6'; g.fillRect(0, 0, 1024, 1024);
    const c = 512;
    g.strokeStyle = 'rgba(96,94,88,0.35)'; g.lineWidth = 2;
    for (const r of [120, 300, 470]) { g.beginPath(); g.arc(c, c, r, 0, 7); g.stroke(); }
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, r0 = i % 2 ? 300 : 120; g.beginPath(); g.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0); g.lineTo(c + Math.cos(a) * 470, c + Math.sin(a) * 470); g.stroke(); }
    g.fillStyle = 'rgba(70,70,68,0.5)';
    for (let i = 0; i < 64; i++) { const a = i / 64 * Math.PI * 2; g.beginPath(); g.arc(c + Math.cos(a) * 462, c + Math.sin(a) * 462, 2.2, 0, 7); g.fill(); }
    g.fillStyle = '#b9b8b2'; g.beginPath(); g.arc(c, c, 110, 0, 7); g.fill();            // hatch to the deck above
    g.strokeStyle = 'rgba(60,60,58,0.6)'; g.lineWidth = 5; g.beginPath(); g.arc(c, c, 96, 0, 7); g.stroke();
  });
  const ceil = new THREE.Mesh(new THREE.CircleGeometry(R, 96), new THREE.MeshStandardMaterial({ map: ceilMap, roughness: 0.8 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.y = H;
  group.add(floor, ceil);
  // LED strips around the ceiling edge (emissive, warm)
  const strip = new THREE.Mesh(new THREE.TorusGeometry(R - 0.25, 0.035, 8, 128), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.95, 0.88).multiplyScalar(5) }));
  strip.rotation.x = Math.PI / 2; strip.position.y = H - 0.12;
  group.add(strip);
  // neutral white panel lights, the way station modules are lit: even and bright, few shadows
  for (const [x, z] of [[-1.8, -1.2], [1.8, -1.2], [0, 1.8]]) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.35), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.98, 0.95).multiplyScalar(9) }));
    panel.rotation.x = Math.PI / 2; panel.position.set(x, H - 0.02, z);
    group.add(panel);
    const l = new THREE.RectAreaLight ? new THREE.PointLight(0xfff8f0, 10, 7, 2) : null;
    l.position.set(x, H - 0.3, z);
    group.add(l);
  }
  // even fill, the way station modules read in NASA photos: bright white bounce from every wall, few hard shadows
  // (these lights sit inside the cabin group, so they only exist while the cabin is drawn)
  group.add(new THREE.HemisphereLight(0xf4f6fa, 0x9a968e, 1.6));
  const back = new THREE.PointLight(0xfff6ec, 16, 8, 2); back.position.set(0, 2.7, -1.6); group.add(back);
  // crew couches facing the windows (+Z)
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x34373c, roughness: 0.55, metalness: 0.15 });   // carbon shells
  const shellMat = new THREE.MeshStandardMaterial({ color: 0xe8e6e0, roughness: 0.5, metalness: 0.1 });
  // Dragon-style couches: a carbon shell with side bolsters and a headrest, a pale cushion in it, reclined
  const seats = [], cushions = [];
  for (const x of [-2.1, -1.05, 1.05, 2.1]) {
    const pose = { x, z: 0.4, rx: -0.35 };
    seats.push(xform(box(0.66, 0.06, 1.25, 0, 0.72, 0.1), pose));                 // pan
    seats.push(xform(box(0.66, 1.0, 0.06, 0, 1.25, -0.5), pose));                  // back
    seats.push(xform(box(0.06, 0.22, 1.25, 0.33, 0.83, 0.1), pose), xform(box(0.06, 0.22, 1.25, -0.33, 0.83, 0.1), pose));
    seats.push(xform(box(0.06, 1.0, 0.22, 0.33, 1.25, -0.42), pose), xform(box(0.06, 1.0, 0.22, -0.33, 1.25, -0.42), pose));
    seats.push(xform(box(0.36, 0.26, 0.1, 0, 1.88, -0.47), pose));                  // headrest
    seats.push(xform(box(0.08, 0.72, 0.08, 0, 0.36, 0), { x, z: 0.4 }));            // pedestal
    cushions.push(xform(box(0.56, 0.05, 1.1, 0, 0.775, 0.12), pose), xform(box(0.56, 0.9, 0.05, 0, 1.25, -0.445), pose));
  }
  group.add(new THREE.Mesh(merge(cushions), new THREE.MeshStandardMaterial({ color: 0xc9cbcf, roughness: 0.85 })));
  group.add(new THREE.Mesh(merge(seats), seatMat));
  // the display panel, as in Crew Dragon: one black glass slab hung on two arms from the ceiling in front of
  // the couches, three flush touchscreens, a row of physical buttons beneath them, tilted up to the crew's eyes
  const panel = new THREE.Group();
  const slabShape = new THREE.Shape();
  { const w = 2.5, h = 0.86, r = 0.06, x0 = -w / 2, y0 = -h / 2;
    slabShape.moveTo(x0 + r, y0); slabShape.lineTo(x0 + w - r, y0); slabShape.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
    slabShape.lineTo(x0 + w, y0 + h - r); slabShape.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
    slabShape.lineTo(x0 + r, y0 + h); slabShape.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r);
    slabShape.lineTo(x0, y0 + r); slabShape.quadraticCurveTo(x0, y0, x0 + r, y0); }
  const slabGeo = new THREE.ExtrudeGeometry(slabShape, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 3, curveSegments: 6 });
  slabGeo.translate(0, 0, -0.06);
  panel.add(new THREE.Mesh(slabGeo, new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.22, metalness: 0.35 })));
  const kinds = ['nav', 'traj', 'sys'];
  for (let i = 0; i < 3; i++) {
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.4625), new THREE.MeshBasicMaterial({ map: screenTexture(kinds[i]), color: new THREE.Color(1.7, 1.7, 1.7) }));
    scr.position.set(-0.79 + i * 0.79, 0.08, 0.0135);
    panel.add(scr);
  }
  // physical buttons along the bottom edge and the guarded handle in the middle
  const btns = [];
  for (let i = 0; i < 14; i++) { if (i === 6 || i === 7) continue; btns.push(box(0.07, 0.035, 0.02, -0.92 + i * 0.142, -0.33, 0.02)); }
  panel.add(new THREE.Mesh(merge(btns), new THREE.MeshStandardMaterial({ color: 0x2b2d31, roughness: 0.4, metalness: 0.3 })));
  const guard = merge([box(0.22, 0.012, 0.05, 0, -0.30, 0.035), box(0.22, 0.012, 0.05, 0, -0.36, 0.035), box(0.012, 0.07, 0.05, -0.105, -0.33, 0.035), box(0.012, 0.07, 0.05, 0.105, -0.33, 0.035)]);
  panel.add(new THREE.Mesh(guard, new THREE.MeshStandardMaterial({ color: 0xd9dadc, roughness: 0.35, metalness: 0.7 })));
  panel.add(new THREE.Mesh(box(0.16, 0.035, 0.03, 0, -0.33, 0.025), new THREE.MeshStandardMaterial({ color: 0xb8201c, roughness: 0.45 })));
  panel.rotation.order = 'YXZ'; panel.rotation.y = Math.PI; panel.rotation.x = -0.45;
  panel.position.set(0, 1.05, 2.3);
  group.add(panel);
  // the arms: two struts from the ceiling to the back of the slab
  const arms = [];
  for (const x of [-1.05, 1.05]) {
    const top = new THREE.Vector3(x, H, 2.8), bot = new THREE.Vector3(x, 1.40, 2.56);
    const len = top.distanceTo(bot), mid = top.clone().add(bot).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), bot.clone().sub(top).normalize());
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, len, 12), new THREE.MeshStandardMaterial({ color: 0xcfd0d2, roughness: 0.35, metalness: 0.8 }));
    m.quaternion.copy(q); m.position.copy(mid);
    arms.push(m);
  }
  group.add(...arms);
  // the clutter of a lived-in module: stowage bags strapped to the wall, cable runs, handrails, a laptop,
  // foot restraints on the floor
  const rand = mulberry32(31);
  const bags = [], rails = [], cables = [];
  for (let i = 0; i < 16; i++) {
    const a = Math.PI * (0.35 + rand() * 1.3) * (rand() < 0.5 ? 1 : -1);     // away from the windows
    const y = 0.4 + rand() * 2.2, w = 0.35 + rand() * 0.4, h = 0.25 + rand() * 0.35;
    bags.push(xform(box(w, h, 0.22), { x: Math.sin(a) * (R - 0.15), y, z: Math.cos(a) * (R - 0.15), ry: a }));
  }
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.31;
    if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.75) continue;      // not across the windows
    for (const y of [0.9, 2.25]) rails.push(xform(box(0.55, 0.035, 0.035), { x: Math.sin(a) * (R - 0.09), y, z: Math.cos(a) * (R - 0.09), ry: a }));
  }
  for (let i = 0; i < 6; i++) {
    const a0 = Math.PI * (0.5 + rand()), pts = [];
    for (let k = 0; k <= 12; k++) { const a = a0 + k * 0.06; pts.push(new THREE.Vector3(Math.sin(a) * (R - 0.06), 2.6 + 0.08 * Math.sin(k + i) - i * 0.06, Math.cos(a) * (R - 0.06))); }
    cables.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.018 + rand() * 0.012, 6, false));
  }
  const bagTex = canvasTex(128, 128, (g) => { g.fillStyle = '#e7e4da'; g.fillRect(0, 0, 128, 128); g.strokeStyle = 'rgba(90,88,80,0.6)'; g.lineWidth = 3; g.strokeRect(6, 6, 116, 116); g.fillStyle = '#2d5fb3'; g.fillRect(14, 14, 40, 10); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 60, 128, 6); });
  group.add(new THREE.Mesh(merge(bags), new THREE.MeshStandardMaterial({ map: bagTex, roughness: 0.92 })));
  group.add(new THREE.Mesh(merge(rails), new THREE.MeshStandardMaterial({ color: 0xd2a731, roughness: 0.5, metalness: 0.3 })));
  group.add(new THREE.Mesh(merge(cables), new THREE.MeshStandardMaterial({ color: 0x2a2b2e, roughness: 0.6 })));
  const feet = [];
  for (const x of [-0.8, 0.8]) feet.push(box(0.5, 0.06, 0.18, x, 0.05, 1.9), box(0.5, 0.06, 0.18, x, 0.05, 2.3));
  group.add(new THREE.Mesh(merge(feet), new THREE.MeshStandardMaterial({ color: 0x8a8b8d, roughness: 0.5, metalness: 0.6 })));

  // things drifting in zero g
  const pen = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.15, 8), new THREE.MeshStandardMaterial({ color: 0x1a4fd0, roughness: 0.4 }));
  const card = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.28), new THREE.MeshStandardMaterial({ color: 0xf4f2ea, roughness: 0.9, side: THREE.DoubleSide }));
  pen.position.set(0.3, 1.7, 1.6); card.position.set(-0.5, 1.9, 1.3);
  group.add(pen, card);
  group.userData.drift = (time, weightless) => {
    if (!weightless) { pen.position.set(0.6, 0.012, 1.7); pen.rotation.set(0, 0.7, Math.PI / 2); card.position.set(-0.5, 0.004, 1.5); card.rotation.set(-Math.PI / 2, 0, 0.3); return; }
    pen.position.set(0.3 + 0.15 * Math.sin(time * 0.21), 1.7 + 0.1 * Math.sin(time * 0.17), 1.6 + 0.12 * Math.cos(time * 0.13));
    pen.rotation.set(time * 0.31, time * 0.17, time * 0.23);
    card.position.set(-0.5 + 0.1 * Math.cos(time * 0.11), 1.9 + 0.08 * Math.sin(time * 0.19), 1.3);
    card.rotation.set(0.4 + 0.2 * Math.sin(time * 0.13), time * 0.09, 0.2);
  };
  group.traverse((o) => { if (o.isMesh && o !== strip) { o.castShadow = o.castShadow || false; o.receiveShadow = true; } });
  group.visible = false;
  return group;
}
