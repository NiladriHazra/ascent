import * as M from '../mission.js';

export const COUNT_ONE = 6.99;   // clip time of "one" in the Apollo 11 countdown (whisper word timing)
export const CONTACT_END = 9.23;
export const DESCENT_RELEASE = 114;
export const COUNT_CUE = -1;

const FIRST_DESCENT_SAMPLE = M.T_LAND - M.DESCENT - 40;
const STEP = 0.5;
const secondsToLand = new Float64Array(Math.ceil((M.T_LAND - FIRST_DESCENT_SAMPLE) / STEP) + 1);
for (let i = secondsToLand.length - 2; i >= 0; i--) {
  const t = FIRST_DESCENT_SAMPLE + i * STEP;
  secondsToLand[i] = secondsToLand[i + 1] + STEP * 0.5 * (1 / M.autoWarp(t) + 1 / M.autoWarp(t + STEP));
}

export function timeToLand(t, userWarp) {
  const position = (t - FIRST_DESCENT_SAMPLE) / STEP;
  if (position < 0) return Infinity;
  const i = Math.floor(position);
  if (i >= secondsToLand.length - 1) return 0;
  const f = position - i;
  return (secondsToLand[i] + f * (secondsToLand[i + 1] - secondsToLand[i])) / userWarp;
}

export function isSeek(t, lastT, warp, explicitSeek) {
  if (explicitSeek !== undefined) return explicitSeek;
  if (t < lastT) return true;
  // main.js clamps a normal frame to 100 ms before applying the pre-frame warp.
  return t - lastT > 0.1 * warp + 1e-7;
}

export function after(timeline, time) {
  let low = 0, high = timeline.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (timeline[middle][0] <= time) low = middle + 1;
    else high = middle;
  }
  return low;
}
