import { fade, play, stop } from './audioAutomation.js';
import { CONTACT_END, COUNT_ONE } from './audioTimeline.js';

const BRACKET_GAIN = 0.7;
const ATTACK = 0.008;
const FADE_OUT = 0.018;
const RATE_SMOOTH = 0.012;
const MAX_LATE = 4;
const COUNT_PRE_END = 6.85;   // just before "one": the countdown re-syncs on the beat

export function createRadio(ctx, assets, input) {
  const queue = [];
  let active = null, tail = null;
  let countdownReserved = false, countdownStarted = false, contactStarted = false;
  let freeAt = 0;

  function bracket(name, when) {
    const asset = assets[name];
    if (!asset) return null;
    const voice = play(ctx, asset, input, when, asset.start, asset.end);
    fade(voice, asset.gain * BRACKET_GAIN, when, ATTACK);
    return voice;
  }

  function clearActive(now) {
    if (!active && !tail) return;
    stop(active?.voice, now);
    stop(active?.open, now);
    stop(active?.squelchOpen, now);
    stop(active?.close, now);
    stop(active?.squelchClose, now);
    stop(tail, now);
    active = null;
    tail = null;
    freeAt = now + FADE_OUT;
  }

  function start(name, now, offset, end, intro, outro, contact = false) {
    const asset = assets[name];
    if (!asset || end <= offset) return false;
    const open = intro ? bracket('sfx_quindar_in', now) : null;
    const squelchOpen = intro ? bracket('sfx_radio_squelch_open', now) : null;
    const when = now + (open ? open.end - open.offset : 0);
    const voice = play(ctx, asset, input, when, offset, end);
    fade(voice, asset.gain, when, ATTACK);
    const voiceEnd = when + end - offset;
    const close = outro ? bracket('sfx_quindar_out', voiceEnd) : null;
    const squelchClose = outro ? bracket('sfx_radio_squelch_close',
      voiceEnd + (close ? close.end - close.offset : 0)) : null;
    active = {
      voice, open, squelchOpen, close, squelchClose, contact,
      until: squelchClose ? squelchClose.when + squelchClose.end - squelchClose.offset
        : close ? close.when + close.end - close.offset : voiceEnd,
      position: offset, positionAt: when, rate: 1, rateTarget: 1,
    };
    return true;
  }

  function retimeContact(remaining, now) {
    const elapsed = now - active.positionAt;
    if (elapsed <= 0 || active.voice.ended || remaining <= 0) return;
    const decay = Math.exp(-elapsed / RATE_SMOOTH);
    const difference = active.rate - active.rateTarget;
    active.position += active.rateTarget * elapsed + difference * RATE_SMOOTH * (1 - decay);
    active.positionAt = now;
    active.rate = active.rateTarget + difference * decay;
    if (remaining < 0.035) return;
    const settle = RATE_SMOOTH * (1 - Math.exp(-remaining / RATE_SMOOTH));
    const target = Math.min(64, Math.max(0.0625,
      (CONTACT_END - active.position - active.rate * settle) / (remaining - settle)));
    if (Math.abs(target - active.rateTarget) < 0.02) return;
    active.voice.src.playbackRate.setTargetAtTime(target, now, RATE_SMOOTH);
    active.rateTarget = target;
  }

  return {
    enqueue(cue) {
      queue.push(cue);
    },
    reset(now, rewindCount, rewindContact) {
      clearActive(now);
      queue.length = 0;
      countdownReserved = false;
      if (rewindCount) countdownStarted = false;
      if (rewindContact) contactStarted = false;
    },
    update(t, now, playing, countLeft, landLeft, one, touchdown) {
      if (touchdown && active?.contact) {
        clearActive(now);
        tail = bracket('sfx_quindar_out', freeAt);
        if (tail) freeAt += tail.end - tail.offset;
      }
      if (tail && now >= freeAt) tail = null;
      if (active && (active.contact ? active.voice.ended : now >= active.until)) active = null;
      if (!playing) return false;

      const countAsset = assets.vo_count_10;
      if (one) {
        clearActive(now);
        countdownReserved = false;
        if (countAsset) start('vo_count_10', Math.max(now, freeAt),
          COUNT_ONE, countAsset.end, false, true);
      } else if (countAsset && !countdownStarted && countLeft > 0 &&
                 countLeft <= COUNT_ONE - countAsset.start && countLeft > 0.32) {
        countdownStarted = true;
        countdownReserved = true;
        clearActive(now);
        const when = Math.max(now, freeAt);
        start('vo_count_10', when, Math.max(countAsset.start, COUNT_ONE - countLeft + when - now),
          COUNT_PRE_END, false, false);
      }

      const contact = assets.vo_cmdr_contact;
      if (contact && !contactStarted && landLeft >= 0.12 && landLeft <= CONTACT_END - contact.start) {
        contactStarted = true;
        clearActive(now);
        const when = Math.max(now, freeAt);
        start('vo_cmdr_contact', when, Math.max(contact.start, CONTACT_END - landLeft + when - now),
          CONTACT_END, false, false, true);
      }
      if (active?.contact) retimeContact(landLeft, now);
      let selected = -1, valid = 0;
      for (let i = 0; i < queue.length; i++) {
        const cue = queue[i];
        if (t - cue[0] > (cue[1] === 'vo_ignition' ? 1.5 : MAX_LATE)) continue;
        if (assets[cue[1]] && (selected < 0 || cue[3] > queue[selected][3])) selected = valid;
        queue[valid++] = cue;
      }
      queue.length = valid;
      if (!active && !countdownReserved && selected >= 0 && now >= freeAt) {
        const [, name] = queue[selected];
        const asset = assets[name];
        queue.splice(selected, 1);
        start(name, now, asset.start, asset.end, true, true);
      }
      return Boolean(active || tail || countdownReserved);
    },
  };
}
