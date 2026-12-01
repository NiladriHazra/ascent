import * as M from '../mission.js';
import { fade, play, stop } from './audioAutomation.js';
import { DESCENT_RELEASE } from './audioTimeline.js';

const CROSSFADE = 8;
const SEEK_FADE = 0.2;
const DRIFT_LIMIT = 0.16;

export const SCORE = [
  { until: -3, file: 'mus_01_pad_dawn', bed: 'mus_01_pad_dawn' },
  { until: M.EV.HOTSTAGE + 25, file: 'mus_02_liftoff_ascent', bed: 'mus_04_orbit_wonder' },
  { until: M.EV.CATCH + 25, file: 'mus_03_booster_return', bed: 'mus_04_orbit_wonder' },
  { until: M.T_TLI0 - 60, file: 'mus_04_orbit_wonder', bed: 'mus_06_cislunar_drift' },
  { until: M.T_TLI1 + 900, file: 'mus_05_departure', bed: 'mus_06_cislunar_drift' },
  { until: M.T_LAND - M.DESCENT - 40, file: 'mus_06_cislunar_drift', bed: 'mus_06_cislunar_drift' },
  { until: M.T_LAND + 25, file: 'mus_07_lunar_descent', bed: 'mus_08_moon_finale' },
  { until: Infinity, file: 'mus_08_moon_finale', bed: 'mus_08_moon_finale' },
];

export function scorePhase(t) {
  let phase = 0;
  while (t >= SCORE[phase].until && phase < SCORE.length - 1) phase++;
  return phase;
}

export function createScore(ctx, assets, destination) {
  let current = null, outgoing = null, phase = -1, inBed = false;
  let preRelease = false, released = false;

  function change(name, now, duration, shape, loop = false, offset = 0, limit = Infinity, force = false) {
    const asset = assets[name];
    if (!asset || offset >= asset.end || (!force && current?.asset === asset && current.loop === loop && !current.ended)) return false;
    stop(outgoing, now, 0.09);
    outgoing = current;
    stop(outgoing, now, duration, shape);
    current = play(ctx, asset, destination, now, offset, Math.min(limit, asset.end), loop);
    fade(current, asset.gain, now, duration, shape);
    return true;
  }

  return function updateScore(nextPhase, playing, seek, touchdown, remaining, t, now) {
    const movement = SCORE[nextPhase];
    if (phase !== nextPhase || seek) {
      phase = nextPhase;
      inBed = false;
      preRelease = false;
      released = false;
    }

    // Use the authored edit point. The lead-in can end in silence, but it
    // cannot play the release. A continuous touchdown starts that sample.
    if (touchdown) {
      released = change(SCORE[6].file, now, 0.12, 'power', false, DESCENT_RELEASE, Infinity, true);
      preRelease = false;
      if (released) return;
    }
    if (phase === 6) {
      if (t >= M.T_LAND && released) return;
      if (t >= M.T_LAND || !playing || remaining > DESCENT_RELEASE) {
        change(t >= M.T_LAND ? movement.bed : SCORE[5].file,
          now, seek || !playing ? SEEK_FADE : 0.6, 'power', true);
        preRelease = false;
        return;
      }
      const offset = Math.max(0, DESCENT_RELEASE - remaining);
      if (offset >= DESCENT_RELEASE - 0.03) return;
      const drift = preRelease ? Math.abs(current.offset + now - current.when - offset) : 0;
      if (!preRelease || drift > DRIFT_LIMIT) {
        const duration = preRelease || seek ? SEEK_FADE : Math.min(CROSSFADE, Math.max(0.12, remaining - 2));
        if (change(movement.file, now, duration, 'power', false, offset, DESCENT_RELEASE, true)) preRelease = true;
      }
      return;
    }
    if (!inBed) {
      const looping = movement.file === movement.bed;
      change(movement.file, now, seek ? SEEK_FADE : current ? CROSSFADE : 0.45, seek ? 'power' : 'cosine', looping, 0, Infinity, seek);
      if (!looping && current?.asset === assets[movement.file] &&
          now >= current.when + current.end - current.offset - CROSSFADE) inBed = true;
    }
    if (inBed) change(movement.bed, now, CROSSFADE, 'cosine', true);
  };
}
