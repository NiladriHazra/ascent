const FADE_STEPS = 24;
const FADE_OUT = 0.018;

export function control(param, initial, epsilon = 0.001) {
  param.value = initial;
  return { param, target: initial, epsilon };
}

export function smoothControl(control, value, now, seconds) {
  if (Math.abs(value - control.target) < control.epsilon && value !== 0) return;
  if (value === control.target) return;
  control.target = value;
  control.param.setTargetAtTime(value, now, seconds);
}

function fraction(from, to, u, shape) {
  if (shape === 'power') {
    return to > from ? Math.sin(u * Math.PI / 2) : 1 - Math.cos(u * Math.PI / 2);
  }
  if (shape === 'cosine') return (1 - Math.cos(Math.PI * u)) / 2;
  return u;
}

function levelAt(voice, now) {
  if (now <= voice.fadeStart) return voice.from;
  if (now >= voice.fadeEnd) return voice.to;
  const x = (now - voice.fadeStart) / (voice.fadeEnd - voice.fadeStart) * voice.steps;
  const lower = Math.floor(x);
  const a = fraction(voice.from, voice.to, lower / voice.steps, voice.shape);
  const b = fraction(voice.from, voice.to, (lower + 1) / voice.steps, voice.shape);
  return voice.from + (voice.to - voice.from) * (a + (b - a) * (x - lower));
}

// Individual ramps can be interrupted. A setValueCurveAtTime event would
// extend past its start time and reject an intersecting scrub or phase change.
export function fade(voice, to, now, duration, shape = 'linear') {
  const from = levelAt(voice, now);
  const param = voice.gain.gain;
  param.cancelScheduledValues(now);
  param.setValueAtTime(from, now);
  const steps = shape === 'linear' ? 1 : FADE_STEPS;
  for (let i = 1; i <= steps; i++) {
    const u = i / steps;
    const value = from + (to - from) * fraction(from, to, u, shape);
    param.linearRampToValueAtTime(value, now + duration * u);
  }
  voice.from = from;
  voice.to = to;
  voice.fadeStart = now;
  voice.fadeEnd = now + duration;
  voice.steps = steps;
  voice.shape = shape;
}

export function play(ctx, asset, destination, when, offset, end, loop = false) {
  const src = ctx.createBufferSource();
  const gain = ctx.createGain();
  gain.gain.value = 0;
  src.buffer = asset.buffer;
  src.connect(gain);
  gain.connect(destination);
  const voice = {
    src, gain, asset, when, offset, end, loop, ended: false, stopAt: Infinity,
    from: 0, to: 0, fadeStart: when, fadeEnd: when, steps: 1, shape: 'linear',
  };
  src.onended = () => {
    voice.ended = true;
    src.disconnect();
    gain.disconnect();
  };
  if (loop) {
    src.loop = true;
    src.loopStart = asset.loopStart;
    src.loopEnd = asset.loopEnd;
    src.start(when, offset);
  } else {
    src.start(when, offset, end - offset);
  }
  return voice;
}

export function stop(voice, now, duration = FADE_OUT, shape = 'linear') {
  if (!voice || voice.ended || now + duration >= voice.stopAt) return;
  voice.stopAt = now + duration;
  fade(voice, 0, now, duration, shape);
  voice.src.stop(now + duration);
}

// Retune only the silent tap. The two feeds always sum to unity in gain.
export function createDistanceDelay(ctx, input, output, seconds = 0) {
  const taps = [];
  const wet = ctx.createGain();
  wet.connect(output);
  let active = 0, until = 0;
  for (let i = 0; i < 2; i++) {
    const delay = ctx.createDelay(12);
    delay.delayTime.value = seconds;
    const gain = ctx.createGain();
    gain.gain.value = i === 0 ? 1 : 0;
    input.connect(delay);
    delay.connect(gain);
    gain.connect(wet);
    taps.push({ delay, gain, seconds });
  }
  return {
    retire(now) {
      wet.gain.setTargetAtTime(0, now, 0.012);
      this.disposeAt = now + 0.12;
    },
    dispose() {
      for (const tap of taps) {
        input.disconnect(tap.delay);
        tap.delay.disconnect();
        tap.gain.disconnect();
      }
      wet.disconnect();
    },
    disposeAt: Infinity,
    update(seconds, now, cut) {
      const outgoing = taps[active], incoming = taps[1 - active];
      if (now < until || Math.abs(seconds - outgoing.seconds) < (cut ? 0.002 : 0.18)) return;
      incoming.delay.delayTime.setValueAtTime(seconds, now);
      incoming.seconds = seconds;
      const begin = now + 0.006;
      until = begin + (cut ? 0.055 : 0.09);
      incoming.gain.gain.setValueAtTime(0, begin);
      outgoing.gain.gain.setValueAtTime(1, begin);
      incoming.gain.gain.linearRampToValueAtTime(1, until);
      outgoing.gain.gain.linearRampToValueAtTime(0, until);
      active = 1 - active;
    },
  };
}
