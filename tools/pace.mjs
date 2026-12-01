// Wall-clock length of each phase of the flight at the site's automatic playback speed (no user warp).
import * as M from '../src/mission.js';
const E = M.EV;
const marks = [['start', M.T_START], ['liftoff', 0], ['hotstage', E.HOTSTAGE], ['landing burn', E.LANDING_BURN], ['catch', E.CATCH],
  ['SECO', E.SECO], ['station', E.PASS], ['dock', E.DOCK], ['undock', E.UNDOCK], ['TLI', M.T_TLI0], ['TLI end', M.T_TLI1],
  ['LOI', M.T_ARRIVE - 1500], ['deorbit', M.T_DEORBIT], ['descent', M.T_LAND - 900 > 0 ? M.T_LAND - M.DESCENT : 0], ['touchdown', M.T_LAND]];
let t = M.T_START, wall = 0, i = 1, prevWall = 0; const dt = 1 / 60;
while (i < marks.length) {
  t += dt * M.autoWarp(t); wall += dt;
  if (t >= marks[i][1]) { console.log(`${marks[i - 1][0].padEnd(13)} -> ${marks[i][0].padEnd(13)} ${(wall - prevWall).toFixed(1).padStart(7)} s`); prevWall = wall; i++; }
}
console.log('total', (wall / 60).toFixed(2), 'min');
