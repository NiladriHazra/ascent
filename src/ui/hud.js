// The HUD, kept to what a viewer needs and set in Geist / Geist Mono.
//   bottom left : mission clock, and the layer of sky the ship is in with its altitude
//   bottom right: booster and ship, speed and altitude, each with its live engine ring
//   bottom edge : one hairline of mission progress
//   lower third : event titles that decode in, then fade
//   left edge   : a quiet altitude marker against the layers of the atmosphere
// No status words; the control dock carries play/pause.
import * as M from '../mission.js';
import { boosterEngineSpots, shipEngineSpots } from '../vehicle/starship.js';
import { decrypt } from './controls.js';

const MAJOR = new Set(['Liftoff', 'Max-Q', 'Hot staging', 'Hot-stage ring jettison', 'Booster caught', 'SECO', 'Station flyby', 'Tanker docked',
  'Trans-lunar injection', 'Lunar orbit insertion', 'Powered descent', 'Touchdown']);

const CSS = /* css */`
:root { --hud-ink: rgba(244,245,247,0.96); --hud-dim: rgba(244,245,247,0.52); --hud-faint: rgba(244,245,247,0.16); --hud-fire: #ffb46b; }
#hud { position: fixed; inset: 0; pointer-events: none; color: var(--hud-ink); font-family: "Geist", system-ui, -apple-system, sans-serif; transition: opacity 0.9s cubic-bezier(.2,.7,.2,1); -webkit-font-smoothing: antialiased; }
#hud.off { opacity: 0; }
#hud .scrim { position: absolute; left: 0; right: 0; bottom: 0; height: 30%; background: linear-gradient(to top, rgba(0,0,0,0.42), rgba(0,0,0,0)); }
#hud .mono { font-family: "Geist Mono", ui-monospace, "SF Mono", Menlo, monospace; font-variant-numeric: tabular-nums; }
#hud .cap { font-size: 10px; font-weight: 500; letter-spacing: 0.24em; text-transform: uppercase; color: var(--hud-dim); }
#hud .corner { position: absolute; bottom: max(30px, calc(env(safe-area-inset-bottom) + 18px)); display: grid; gap: 10px; text-shadow: 0 1px 18px rgba(0,0,0,0.45); }
#hud .left { left: max(32px, env(safe-area-inset-left)); }
#hud .right { right: max(32px, env(safe-area-inset-right)); justify-items: end; }
#hud .clock { font-size: 34px; font-weight: 300; letter-spacing: 0.02em; line-height: 1; display: flex; align-items: baseline; gap: 10px; }
#hud .clock .sign { font-size: 13px; font-weight: 400; letter-spacing: 0.12em; color: var(--hud-dim); }
#hud .clock .warp { font-size: 11px; font-weight: 400; color: var(--hud-dim); letter-spacing: 0.06em; opacity: 0; transition: opacity 0.6s; }
#hud .clock .warp.on { opacity: 1; }
#hud .where { display: flex; gap: 10px; align-items: baseline; }
#hud .where .layer { font-size: 11px; font-weight: 500; letter-spacing: 0.24em; text-transform: uppercase; color: var(--hud-ink); }
#hud .where .alt { font-size: 12px; color: var(--hud-dim); }
#hud .vehicles { display: flex; gap: 30px; align-items: flex-end; }
#hud .veh { display: grid; grid-template-columns: auto auto; gap: 4px 12px; align-items: center; transition: opacity 1.2s ease; }
#hud .veh canvas { grid-row: 1 / span 3; width: 38px; height: 38px; }
#hud .veh .v { font-size: 20px; font-weight: 300; line-height: 1; }
#hud .veh .a { font-size: 12px; color: var(--hud-dim); }
#hud .veh b { font-weight: 300; }
#hud .veh .u { font-size: 10px; color: var(--hud-dim); margin-left: 4px; letter-spacing: 0.08em; }
#hud .progress { position: absolute; left: 0; right: 0; bottom: 0; height: 2px; background: rgba(255,255,255,0.06); }
#hud .progress i { position: absolute; left: 0; top: 0; bottom: 0; width: 0; background: linear-gradient(90deg, rgba(255,180,107,0.0), rgba(255,180,107,0.85)); transition: width 0.3s linear; }
#hud .ladder { position: absolute; left: max(32px, env(safe-area-inset-left)); top: 26%; bottom: 34%; width: 1px; background: linear-gradient(to top, rgba(142,197,255,0.45), rgba(142,197,255,0.06)); }
#hud .ladder .you { position: absolute; left: -3px; width: 7px; height: 7px; border-radius: 50%; transform: translateY(50%); background: var(--hud-fire); box-shadow: 0 0 12px var(--hud-fire); transition: bottom 0.4s linear; }
#hud .ladder .you span { display: none; position: absolute; left: 16px; top: 50%; transform: translateY(-50%); white-space: nowrap; font-size: 10px; font-weight: 500; letter-spacing: 0.24em; text-transform: uppercase; color: var(--hud-dim); }
#hud .event { position: absolute; left: 50%; bottom: 23%; transform: translate(-50%, 12px); text-align: center; display: grid; gap: 12px; justify-items: center; opacity: 0; transition: opacity 1.1s cubic-bezier(.2,.7,.2,1), transform 1.1s cubic-bezier(.2,.7,.2,1); }
#hud .event.on { opacity: 1; transform: translate(-50%, 0); }
#hud .event .title { font-size: 30px; font-weight: 200; letter-spacing: 0.34em; margin-right: -0.34em; text-transform: uppercase; text-shadow: 0 2px 28px rgba(0,0,0,0.5); white-space: nowrap; }
#hud .event .sub { font-size: 12px; font-weight: 400; letter-spacing: 0.16em; text-transform: uppercase; color: var(--hud-dim); }
#bars::before, #bars::after { content: ""; position: fixed; left: 0; right: 0; height: 0; background: #000; transition: height 1.2s cubic-bezier(.2,.7,.2,1); pointer-events: none; z-index: 2; }
#bars::before { top: 0; } #bars::after { bottom: 0; }
#bars.on::before, #bars.on::after { height: calc((100vh - 100vw / 2.39) / 2); }
@media (max-width: 760px) {
  #hud .ladder { display: none; }
  #hud .clock { font-size: 24px; } #hud .veh .v { font-size: 16px; } #hud .vehicles { gap: 16px; }
  #hud .right { bottom: 92px; } #hud .event .title { font-size: 17px; white-space: normal; }
}
@media (prefers-reduced-motion: reduce) { #hud, #hud * { transition: none !important; } }
`;

function clockParts(t) {
  let s = Math.abs(t < 0 ? Math.ceil(t) : Math.floor(t));
  const d = Math.floor(s / 86400); s -= d * 86400;
  const h = Math.floor(s / 3600); s -= h * 3600;
  const m = Math.floor(s / 60); s -= m * 60;
  const p = (n) => String(n).padStart(2, '0');
  return { sign: t < 0 ? 'T−' : 'T+', body: `${d ? d + 'd ' : ''}${p(h)}:${p(m)}:${p(s)}` };
}
const kmh = (kms) => Math.round(kms * 3600).toLocaleString('en-US');
const alt = (km) => km < 1 ? [String(Math.round(km * 1000)), 'm'] : km < 100 ? [km.toFixed(1), 'km'] : [Math.round(km).toLocaleString('en-US'), 'km'];

export function createHud() {
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const bars = document.createElement('div'); bars.id = 'bars'; document.body.appendChild(bars);
  const el = document.createElement('div');
  el.id = 'hud';
  el.innerHTML = `
    <div class="scrim"></div>
    <div class="ladder"><div class="you"><span></span></div></div>
    <div class="event"><span class="title"></span><span class="sub"></span></div>
    <div class="corner left">
      <div class="clock mono"><span class="sign">T−</span><span class="body">00:00:24</span><span class="warp"></span></div>
      <div class="where"><span class="layer">Troposphere</span><span class="alt mono"></span></div>
    </div>
    <div class="corner right">
      <div class="vehicles">
        <div class="veh booster"><canvas width="96" height="96"></canvas><span class="cap">Super Heavy</span><span class="v mono"><b class="bv">0</b><span class="u">km/h</span></span><span class="a mono"><b class="ba">0</b><span class="u bau">m</span></span></div>
        <div class="veh ship"><canvas width="96" height="96"></canvas><span class="cap">Starship</span><span class="v mono"><b class="sv">0</b><span class="u">km/h</span></span><span class="a mono"><b class="sa">0</b><span class="u sau">m</span></span></div>
      </div>
    </div>
    <div class="progress"><i></i></div>`;
  document.body.appendChild(el);
  const q = (s) => el.querySelector(s);
  const sign = q('.clock .sign'), body = q('.clock .body'), warpEl = q('.clock .warp');
  const layerEl = q('.where .layer'), altEl = q('.where .alt');
  const evEl = q('.event'), evTitle = q('.event .title'), evSub = q('.event .sub');
  const bv = q('.bv'), ba = q('.ba'), bau = q('.bau'), sv = q('.sv'), sa = q('.sa'), sau = q('.sau');
  const bCan = q('.booster canvas').getContext('2d'), sCan = q('.ship canvas').getContext('2d');
  const boosterBox = q('.veh.booster');
  const bar = q('.progress i');
  const you = q('.ladder .you'), youLabel = q('.ladder .you span');

  const span = M.T_LAND + 60 - M.T_START;
  const map = (t) => Math.log1p(Math.max(0, t - M.T_START) / 25) / Math.log1p(span / 25);
  const lg = (km) => (Math.log10(Math.max(0.1, km)) + 1) / (Math.log10(400000) + 1);

  const bSpots = boosterEngineSpots(), sSpots = shipEngineSpots();
  let boosterRingKey = -1, shipRingKey = -1;
  function ring(ctx, spots, litFn, scale, big) {
    ctx.clearRect(0, 0, 96, 96);
    ctx.strokeStyle = 'rgba(244,245,247,0.22)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(48, 48, 45, 0, Math.PI * 2); ctx.stroke();
    spots.forEach((s, i) => {
      const on = litFn(i, s);
      ctx.fillStyle = on ? '#ffb46b' : 'rgba(244,245,247,0.14)';
      ctx.shadowColor = '#ffb46b'; ctx.shadowBlur = on ? 7 : 0;
      ctx.beginPath(); ctx.arc(48 + s[0] * scale, 48 + s[2] * scale, big && s[3] === 1 ? 7.5 : 3.6, 0, Math.PI * 2); ctx.fill();
    });
    ctx.shadowBlur = 0;
  }

  let lastEvent = null, eventUntil = 0, visible = true;
  const last = {};
  const setText = (node, key, v) => { if (last[key] !== v) { last[key] = v; node.textContent = v; } };
  return {
    el,
    setVisible(v) { visible = v; el.classList.toggle('off', !v); },
    setLetterbox(v) { bars.classList.toggle('on', v); },
    get visible() { return visible; },
    update(t, info, wallTime) {
      const c = clockParts(t);
      setText(sign, 'sign', c.sign); setText(body, 'body', c.body);
      const w = info.warp > 1.05 ? `×${info.warp < 10 ? info.warp.toFixed(1) : Math.round(info.warp).toLocaleString('en-US')}` : '';
      setText(warpEl, 'warp', w); warpEl.classList.toggle('on', !!w);
      setText(layerEl, 'layer', info.layer);
      const [a1, a2] = alt(info.shipAlt);
      setText(altEl, 'alt', `${a1} ${a2}`);
      boosterBox.style.opacity = t < M.EV.CATCH + 40 ? 1 : 0;
      setText(bv, 'bv', kmh(info.boosterV)); const [b1, b2] = alt(info.boosterAlt); setText(ba, 'ba', b1); setText(bau, 'bau', b2);
      setText(sv, 'sv', kmh(info.shipV)); setText(sa, 'sa', a1); setText(sau, 'sau', a2);
      const en = info.engines;
      const boosterKey = en.booster > 0.05 ? en.boosterCount : 0;
      if (boosterKey !== boosterRingKey) {
        boosterRingKey = boosterKey;
        ring(bCan, bSpots, (i, s) => boosterKey === 33 || (boosterKey === 13 && s[3] < 2) || (boosterKey === 3 && s[3] === 0), 9.5);
      }
      const shipKey = en.ship > 0.05 ? 2 : en.landing > 0.05 ? 1 : 0;
      if (shipKey !== shipRingKey) {
        shipRingKey = shipKey;
        ring(sCan, sSpots, (i, s) => shipKey === 2 || (shipKey === 1 && s[3] === 0), 11, true);
      }
      bar.style.width = `${(map(t) * 100).toFixed(2)}%`;
      const moonSpace = info.layer.startsWith('Lunar');
      you.style.bottom = `${lg(moonSpace ? 384400 : Math.max(0.1, info.shipAlt)) * 100}%`;
      setText(youLabel, 'you', info.layer);
      let cur = null;
      for (const e of M.EVENTS) if (MAJOR.has(e.label) && t >= e.t && t < e.t + 6 * Math.max(1, info.warp)) cur = e;
      if (cur && cur !== lastEvent) {
        lastEvent = cur;
        decrypt(evTitle, cur.label.toUpperCase());
        evSub.textContent = cur.sub || '';
        eventUntil = wallTime + 4.5;
      }
      evEl.classList.toggle('on', wallTime < eventUntil);
    },
  };
}
