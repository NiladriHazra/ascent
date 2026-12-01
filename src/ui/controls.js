// Interface pieces, after React Bits patterns rebuilt in plain DOM: a liquid-glass control dock with dock-style
// magnification and tooltips (Glass Surface + Dock), a decrypting text effect for event titles (Decrypted Text),
// and the title card with a per-letter blur reveal and a shimmering launch button (Blur Text + Shiny Text).

const CSS = /* css */`
.glass {
  position: relative; isolation: isolate;
  background: linear-gradient(180deg, rgba(255,255,255,0.13), rgba(255,255,255,0.04));
  backdrop-filter: blur(16px) saturate(170%) brightness(1.05); -webkit-backdrop-filter: blur(16px) saturate(170%) brightness(1.05);
  border: 1px solid rgba(255,255,255,0.18);
  box-shadow: inset 0 1px 0 rgba(255,255,255,0.35), inset 0 -1px 0 rgba(255,255,255,0.06), 0 10px 40px rgba(0,0,0,0.35);
}
.glass::after { /* curved specular sheen along the top, like thick glass */
  content: ""; position: absolute; inset: 1px; border-radius: inherit; pointer-events: none; z-index: -1;
  background: radial-gradient(120% 60% at 50% -10%, rgba(255,255,255,0.22), rgba(255,255,255,0) 60%);
}

/* the dock */
#dock { position: fixed; left: 50%; top: max(16px, env(safe-area-inset-top)); transform: translate(-50%, 0); z-index: 5; max-width: calc(100vw - 32px);
  display: flex; align-items: center; gap: 4px; padding: 6px 8px; border-radius: 18px; transition: opacity 0.6s ease, transform 0.6s ease; }
#dock .cams { display: flex; gap: 2px; padding: 2px; border-radius: 12px; background: rgba(0,0,0,0.18); }
#dock .cams button { width: 26px; height: 32px; border-radius: 9px; background: transparent; font: 600 13px/1 "Geist Mono", monospace; }
#dock .cams button.on { background: rgba(255,176,103,0.18); }
#dock .cams button.on::after { display: none; }
#dock.idle { opacity: 0; transform: translate(-50%, -14px); pointer-events: none; }
#dock .sep { width: 1px; align-self: stretch; margin: 6px 4px; background: rgba(255,255,255,0.16); }
#dock button { all: unset; cursor: pointer; position: relative; width: 34px; height: 34px; border-radius: 12px; display: grid; place-items: center;
  color: rgba(242,244,247,0.82); background: rgba(255,255,255,0.05); transition: width 0.18s ease, height 0.18s ease, background 0.2s, color 0.2s; }
#dock button:hover { background: rgba(255,255,255,0.14); color: #fff; }
#dock button:focus-visible { outline: 2px solid #ffb067; outline-offset: 2px; }
#dock button.on { color: #ffb067; background: rgba(255,176,103,0.14); }
#dock button.on::after { content: ""; position: absolute; bottom: -6px; width: 4px; height: 4px; border-radius: 50%; background: #ffb067; }
#dock button svg { width: 46%; height: 46%; }
#dock button .k { display: none; position: absolute; top: 3px; right: 5px; font: 600 8px/1 "Geist", system-ui, sans-serif; color: rgba(242,244,247,0.45); }
#dock button .tip { position: absolute; top: calc(100% + 12px); left: 50%; transform: translate(-50%, -4px); white-space: nowrap; pointer-events: none;
  font: 600 10px/1 "Geist", system-ui, sans-serif; letter-spacing: 0.18em; text-transform: uppercase; padding: 7px 9px 6px; border-radius: 8px;
  background: rgba(8,10,14,0.78); color: #f2f4f7; border: 1px solid rgba(255,255,255,0.12); opacity: 0; transition: opacity 0.15s, transform 0.15s; }
#dock button:hover .tip { opacity: 1; transform: translate(-50%, 0); }
#dock .speed { font: 600 11px/1 "Geist Mono", monospace; letter-spacing: 0.08em; color: rgba(242,244,247,0.8); min-width: 34px; text-align: center; align-self: center; }

/* title card */
#intro { position: fixed; inset: 0; z-index: 8; display: grid; place-items: center; text-align: center; transition: opacity 1.4s ease;
  background: radial-gradient(120% 90% at 50% 110%, rgba(255,150,80,0.10), rgba(0,0,0,0) 60%), linear-gradient(180deg, rgba(3,5,9,0.72), rgba(3,5,9,0.35) 55%, rgba(3,5,9,0.78)); }
#intro.gone { opacity: 0; pointer-events: none; }
#intro .wrap { display: grid; gap: 22px; justify-items: center; padding-inline: 24px; }
#intro .eyebrow { font: 600 11px/1 "Geist", system-ui, sans-serif; letter-spacing: 0.42em; text-transform: uppercase; color: rgba(255,176,103,0.9); }
#intro h1 { margin: 0; font: 400 clamp(44px, 9vw, 112px)/1 "Geist", system-ui, sans-serif; letter-spacing: 0.32em; margin-right: -0.32em; color: #f4f5f7; }
#intro h1 span { display: inline-block; opacity: 0; filter: blur(14px); transform: translateY(18px); animation: blurIn 1.1s cubic-bezier(.2,.7,.2,1) forwards; }
@keyframes blurIn { to { opacity: 1; filter: blur(0); transform: none; } }
#intro p { margin: 0; max-width: 46ch; font: 400 15px/1.6 "Geist", system-ui, sans-serif; color: rgba(242,244,247,0.72); opacity: 0; animation: fadeUp 1.2s 1.1s ease forwards; }
@keyframes fadeUp { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
#intro .go { all: unset; cursor: pointer; margin-top: 10px; padding: 15px 30px 14px; border-radius: 999px; opacity: 0; animation: fadeUp 1s 1.6s ease forwards; }
#intro .go:focus-visible { outline: 2px solid #ffb067; outline-offset: 4px; }
#intro .go b { font: 600 12px/1 "Geist", system-ui, sans-serif; letter-spacing: 0.34em; text-transform: uppercase;
  background: linear-gradient(110deg, rgba(242,244,247,0.55) 35%, #fff 50%, rgba(242,244,247,0.55) 65%); background-size: 220% 100%;
  -webkit-background-clip: text; background-clip: text; color: transparent; animation: shine 3.2s linear infinite; }
@keyframes shine { from { background-position: 120% 0; } to { background-position: -120% 0; } }
#intro .go::before { /* travelling star border */
  content: ""; position: absolute; inset: -1px; border-radius: inherit; padding: 1px; pointer-events: none;
  background: conic-gradient(from var(--a, 0deg), transparent 0 70%, rgba(255,176,103,0.95) 80%, transparent 90%);
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask-composite: exclude;
  animation: spin 3.5s linear infinite; }
@property --a { syntax: "<angle>"; initial-value: 0deg; inherits: false; }
@keyframes spin { to { --a: 360deg; } }
#intro .keys { font: 500 11px/1.9 "Geist", system-ui, sans-serif; letter-spacing: 0.12em; color: rgba(242,244,247,0.42); opacity: 0; animation: fadeUp 1s 2.1s ease forwards; }
#intro .keys kbd { font: 600 10px/1 "Geist Mono", monospace; padding: 3px 6px; border: 1px solid rgba(255,255,255,0.18); border-radius: 5px; margin: 0 2px; color: rgba(242,244,247,0.75); }
#intro .loading { font: 500 10px/1 "Geist", system-ui, sans-serif; letter-spacing: 0.3em; text-transform: uppercase; color: rgba(242,244,247,0.45); }
@media (prefers-reduced-motion: reduce) { #intro *, #dock { animation: none !important; transition: none !important; } #intro h1 span, #intro p, #intro .go, #intro .keys { opacity: 1; filter: none; transform: none; } }
`;

const ICON = {
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4.5" width="4" height="15" rx="1"/><rect x="14" y="4.5" width="4" height="15" rx="1"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 6l-6 6 6 6M19 6l-6 6 6 6"/></svg>',
  fwd: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 6l6 6-6 6M5 6l6 6-6 6"/></svg>',
  slower: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 12h12"/></svg>',
  faster: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 12h12M12 6v12"/></svg>',
  director: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3z"/></svg>',
  hud: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 8V5h3M20 8V5h-3M4 16v3h3M20 16v3h-3M9 12h6"/></svg>',
  sound: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10v4h4l5 4V6L8 10z"/><path d="M16.5 9a4 4 0 010 6M19 6.5a7.5 7.5 0 010 11"/></svg>',
  mute: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10v4h4l5 4V6L8 10z"/><path d="M17 10l4 4M21 10l-4 4"/></svg>',
  cam: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13.5" r="3.5"/></svg>',
};

let styled = false;
function style() {
  if (styled) return; styled = true;
  const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
}

/** Decrypted text: glyphs cycle until each letter locks in, left to right. */
export function decrypt(el, text, { speed = 38, glyphs = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#/<>-+*' } = {}) {
  if (el._dec) cancelAnimationFrame(el._dec);
  const start = performance.now();
  const step = () => {
    const k = Math.floor((performance.now() - start) / speed);
    let out = '';
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === ' ' || i < k - 3) out += ch;
      else out += glyphs[(Math.random() * glyphs.length) | 0];
    }
    el.textContent = out;
    if (k - 3 < text.length) el._dec = requestAnimationFrame(step); else el.textContent = text;
  };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = text; return; }
  step();
}

/**
 * The control dock. actions: { toggle, back, fwd, slower, faster, director, hud, sound, cam(name) }.
 * cams: [{ id, label, key }]
 */
export function createDock(actions, cams) {
  style();
  const dock = document.createElement('div');
  dock.id = 'dock'; dock.className = 'glass';
  const btn = (id, icon, tip, key = '') => `<button data-id="${id}" aria-label="${tip}">${icon}${key ? `<span class="k">${key}</span>` : ''}<span class="tip">${tip}</span></button>`;
  dock.innerHTML = [
    btn('back', ICON.back, 'Back', '←'), btn('toggle', ICON.pause, 'Play / pause', '␣'), btn('fwd', ICON.fwd, 'Forward', '→'),
    '<span class="sep"></span>', btn('slower', ICON.slower, 'Slower', 'S'), '<span class="speed">×1</span>', btn('faster', ICON.faster, 'Faster', 'W'),
    '<span class="sep"></span>', `<span class="cams">${cams.map((c) => `<button data-id="cam:${c.id}" aria-label="Camera ${c.key}, ${c.label}">${c.key}<span class="tip">${c.label}</span></button>`).join('')}</span>`,
    '<span class="sep"></span>', btn('director', ICON.director, 'Director mode', 'D'), btn('hud', ICON.hud, 'Interface', 'H'), btn('sound', ICON.mute, 'Sound', 'M'),
  ].join('');
  document.body.appendChild(dock);
  const buttons = [...dock.querySelectorAll('button')];
  dock.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const id = b.dataset.id;
    if (id.startsWith('cam:')) actions.cam(id.slice(4)); else actions[id]?.();
  });
  // dock magnification: buttons near the pointer grow
  dock.addEventListener('pointermove', (e) => {
    for (const b of buttons) {
      const r = b.getBoundingClientRect();
      const d = Math.abs(e.clientX - (r.left + r.width / 2));
      const base = b.closest('.cams') ? 26 : 34; const s = base + 10 * Math.max(0, 1 - d / 80);
      b.style.width = `${s}px`; if (!b.closest('.cams')) b.style.height = `${s}px`;
    }
  });
  dock.addEventListener('pointerleave', () => { for (const b of buttons) b.style.width = b.style.height = ''; });
  // hide when idle
  let idleT = 0;
  const wake = () => { dock.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => { if (!dock.matches(':hover')) dock.classList.add('idle'); }, 2600); };
  addEventListener('pointermove', wake); addEventListener('keydown', wake); wake();
  const speedEl = dock.querySelector('.speed');
  const playBtn = dock.querySelector('[data-id="toggle"]');
  let lastKey = '';
  return {
    sync({ playing, userWarp, director, hud, sound, cam }) {
      const key = [playing, userWarp, director, hud, sound, cam].join('|');
      if (key === lastKey) return;
      lastKey = key;
      playBtn.firstChild.outerHTML = playing ? ICON.pause : ICON.play;
      speedEl.textContent = userWarp >= 1 ? `×${userWarp}` : `×1/${Math.round(1 / userWarp)}`;
      for (const b of buttons) {
        const id = b.dataset.id;
        if (id.startsWith('cam:')) b.classList.toggle('on', !director && id.slice(4) === cam);
        if (id === 'director') b.classList.toggle('on', director);
        if (id === 'hud') b.classList.toggle('on', hud);
        if (id === 'sound') { b.classList.toggle('on', sound); b.firstChild.outerHTML = sound ? ICON.sound : ICON.mute; }
      }
    },
  };
}

/** Title card. Resolves when the viewer starts the flight. */
export function createIntro() {
  style();
  const el = document.createElement('div');
  el.id = 'intro';
  const word = 'ASCENT';
  el.innerHTML = `<div class="wrap">
    <span class="eyebrow">Starship · Earth to Moon</span>
    <h1 aria-label="${word}">${[...word].map((c, i) => `<span style="animation-delay:${0.15 + i * 0.09}s">${c}</span>`).join('')}</h1>
    <p>Dawn on the Gulf coast. Thirty-three engines, every layer of the sky, a booster caught by its tower, and three days to the Moon. Every pixel is computed in your browser.</p>
    <button class="go glass" aria-label="Launch"><b>Launch</b></button>
    <span class="keys"><kbd>Space</kbd> play · <kbd>1–9</kbd> cameras · <kbd>D</kbd> director · <kbd>W</kbd><kbd>S</kbd> speed · drag to look</span>
    <span class="loading">Preparing the pad…</span>
  </div>`;
  document.body.appendChild(el);
  const loading = el.querySelector('.loading');
  let resolve;
  const done = new Promise((r) => { resolve = r; });
  const go = () => { el.classList.add('gone'); resolve(); };
  el.querySelector('.go').addEventListener('click', go);
  addEventListener('keydown', function k(e) { if (e.code === 'Space' || e.code === 'Enter') { removeEventListener('keydown', k); e.preventDefault(); e.stopImmediatePropagation(); go(); } }, { capture: true });
  return { done, ready() { loading.textContent = 'Ready'; setTimeout(() => { loading.style.opacity = 0; }, 800); } };
}
