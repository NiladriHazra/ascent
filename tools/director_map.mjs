// Prints every director shot: rig, mission start/end, wall start and length at the automatic speed.
import { DIRECTOR } from '../src/cameras.js';
import * as M from '../src/mission.js';
let t = M.T_START, wall = 0, prev = -1e9; const dt = 1 / 60; let i = 0, startW = 0, startT = t;
const phase = (tt) => DIRECTOR.findIndex((p) => tt < p.until);
let cur = phase(t);
while (t < M.T_LAND + 30) {
  t += dt * M.autoWarp(t); wall += dt;
  const p = phase(t);
  if (p !== cur) { console.log(`${String(DIRECTOR[cur].shots.join('/')).padEnd(28)} t ${startT.toFixed(1).padStart(9)} → ${t.toFixed(1).padStart(9)}   wall ${startW.toFixed(1).padStart(6)} +${(wall - startW).toFixed(1)}`); cur = p; startW = wall; startT = t; }
}
