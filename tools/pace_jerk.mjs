// How fast the playback speed changes, per wall-clock second (log units: 0.7 = doubling per second).
import * as M from '../src/mission.js';
let t = M.T_START, wall = 0, prev = Math.log(M.autoWarp(t)); const dt = 1 / 60, rows = [];
while (t < M.T_LAND + 5) { t += dt * M.autoWarp(t); wall += dt; const l = Math.log(M.autoWarp(t)); rows.push([Math.abs(l - prev) / dt, wall, t, Math.exp(l)]); prev = l; }
const peaks = []; for (let i = 1; i < rows.length - 1; i++) if (rows[i][0] >= rows[i - 1][0] && rows[i][0] > rows[i + 1][0] && rows[i][0] > 0.5) peaks.push(rows[i]);
for (const [r, w, tt, x] of peaks.sort((a, b) => b[0] - a[0]).slice(0, 14)) console.log(`rate ${r.toFixed(2)}/s  wall ${w.toFixed(0)}s  t ${tt.toFixed(0)}  warp ${x.toFixed(1)}`);
