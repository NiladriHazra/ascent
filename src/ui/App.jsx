// The interactive layer, in React, built from React Bits components used as published:
//   Dock (src/ui/rb/Dock.jsx): the control bar, with magnification, hover labels, hop on click, auto-hide, and
//     menus for the cameras and the playback speed.
//   GlassSurface (src/ui/rb/GlassSurface.jsx): real refractive glass over the live 3D canvas for the title card.
// The three.js side owns time and state; this layer reads a small store and calls back into actions.
import { useSyncExternalStore, useEffect, useState, useRef } from 'react';
import Dock from './rb/Dock.jsx';
import GlassSurface from './rb/GlassSurface.jsx';
import './App.css';
import { markDataURL } from '../core/logo.js';
const MARK = markDataURL(64);

const I = {
  back: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M11 6l-6 6 6 6M19 6l-6 6 6 6" /></svg>,
  fwd: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M13 6l6 6-6 6M5 6l6 6-6 6" /></svg>,
  play: <svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.2v13.6a.6.6 0 00.9.5l11-6.8a.6.6 0 000-1L8.9 4.7a.6.6 0 00-.9.5z" /></svg>,
  pause: <svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="5" width="3.6" height="14" rx="1.1" /><rect x="13.9" y="5" width="3.6" height="14" rx="1.1" /></svg>,
  camera: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="M4 8.5h3.2l1.9-2.5h5.8l1.9 2.5H20V18H4z" /><circle cx="12" cy="13" r="3.2" /></svg>,
  speed: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M4.5 16a8 8 0 1115 0" /><path d="M12 16l4-5.5" /></svg>,
  director: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><rect x="3" y="6.5" width="12.5" height="11" rx="2.2" /><path d="M15.5 10.5l5-3v9l-5-3z" /></svg>,
  hud: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M4 8.5V5h3.5M20 8.5V5h-3.5M4 15.5V19h3.5M20 15.5V19h-3.5" /><path d="M9 12h6" /></svg>,
  sound: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M4 10v4h3.5L12 18V6L7.5 10z" /><path d="M15.5 9.2a4 4 0 010 5.6M18 6.8a7.5 7.5 0 010 10.4" /></svg>,
  follow: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><circle cx="12" cy="12" r="7.5" /><circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" /></svg>,
  mute: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M4 10v4h3.5L12 18V6L7.5 10z" /><path d="M16.5 10l4 4M20.5 10l-4 4" /></svg>,
};

const CAMS = [
  ['lagoon', 'Across the lagoon'], ['cabin', 'Crew deck'], ['pad', 'Pad'], ['tower', 'Under the mount'], ['long', 'Long lens'], ['chase', 'Chase'], ['side', 'Side on'],
  ['onboard', 'Onboard'], ['booster', 'Booster'], ['catch', 'The catch'], ['station', 'Station'], ['lunar', 'Over the Moon'],
  ['landing', 'Landing site'], ['orbit', 'Free look'],
];
const FOLLOWS = [['auto', 'The story'], ['ship', 'Ship'], ['booster', 'Booster'], ['pad', 'Launch pad']];
const SPEEDS = [0.25, 0.5, 1, 2, 4, 8, 16];

function useStore(store) { return useSyncExternalStore(store.subscribe, store.get); }

function Controls({ store, actions }) {
  const s = useStore(store);
  const items = [
    { icon: I.back, label: 'Back', onClick: actions.back },
    { icon: s.playing ? I.pause : I.play, label: s.playing ? 'Pause' : 'Play', onClick: actions.toggle },
    { icon: I.fwd, label: 'Forward', onClick: actions.fwd },
    { separator: true },
    {
      icon: I.camera, label: s.director ? 'Cameras · director' : `Camera · ${CAMS.find((c) => c[0] === s.cam)?.[1] ?? ''}`, active: !s.director,
      onClick: () => actions.cycleCam(),
      menu: [
        { label: 'Director mode', checked: s.director, shortcut: 'D', onClick: () => actions.setDirector(true) },
        { separator: true },
        ...CAMS.map(([id, label], i) => ({ label, checked: !s.director && s.cam === id, shortcut: i < 9 ? String(i + 1) : undefined, onClick: () => actions.cam(id) })),
      ],
    },
    {
      icon: I.speed, label: `Speed ×${s.userWarp >= 1 ? s.userWarp : '1/' + Math.round(1 / s.userWarp)}`,
      onClick: actions.faster,
      menu: SPEEDS.map((v) => ({ label: v >= 1 ? `×${v}` : `×1/${1 / v}`, checked: s.userWarp === v, onClick: () => actions.setWarp(v) })),
    },
    {
      icon: I.follow, label: `Free camera · ${FOLLOWS.find((f) => f[0] === s.follow)?.[1] ?? 'The story'}`, active: !s.director && s.cam === 'orbit',
      onClick: () => actions.follow(s.follow || 'auto'),
      menu: FOLLOWS.map(([id, label]) => ({ label, checked: !s.director && s.cam === 'orbit' && s.follow === id, shortcut: id === 'auto' ? 'F' : undefined, onClick: () => actions.follow(id) })),
    },
    { separator: true },
    { icon: I.director, label: 'Director mode', active: s.director, onClick: actions.director },
    { icon: I.hud, label: s.hud ? 'Hide interface' : 'Show interface', active: s.hud, onClick: actions.hud },
    { icon: s.sound ? I.sound : I.mute, label: s.sound ? 'Sound on' : 'Sound off', active: s.sound, onClick: actions.sound },
  ];
  const [hint, setHint] = useState(false);
  const wasFree = useRef(false);
  const free = !s.director && s.cam === 'orbit';
  useEffect(() => {
    if (free && !wasFree.current) { setHint(true); const id = setTimeout(() => setHint(false), 3800); wasFree.current = true; return () => clearTimeout(id); }
    if (!free) wasFree.current = false;
  }, [free]);
  return (
    <div className="ascent-dock-layer">
      <div className={`ascent-hint${hint ? ' on' : ''}`} aria-hidden={!hint}>Drag to orbit · Scroll to zoom · F to follow · Double-click to reset</div>
      <Dock
        items={items}
        position="top"
        theme="dark"
        baseItemSize={40}
        magnification={56}
        distance={150}
        panelHeight={54}
        gap={8}
        roundness={0.62}
        autoHide
        accentColor="#ffb067"
        className="ascent-dock"
      />
    </div>
  );
}

function Title({ canvas, onLaunch, ready }) {
  const [gone, setGone] = useState(false);
  const word = 'ASCENT';
  useEffect(() => {
    const k = (e) => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); launch(); } };
    addEventListener('keydown', k, { capture: true });
    return () => removeEventListener('keydown', k, { capture: true });
  });
  function launch() { if (gone) return; setGone(true); onLaunch(); }
  return (
    <div className={`ascent-title${gone ? ' gone' : ''}`}>
      <div className="wrap">
        <span className="eyebrow">Starship · Earth to Moon</span>
        <h1 aria-label={word}>{[...word].map((c, i) => <span key={i} style={{ animationDelay: `${0.2 + i * 0.1}s` }}>{c}</span>)}</h1>
        <p>Dawn on the Gulf coast. Thirty-three engines, every layer of the sky, a booster caught by its tower, and three days to the Moon.</p>
        <div className="launch">
          <GlassSurface width={232} height={60} borderRadius={30} backdrop={canvas} brightness={60} opacity={0.9} blur={8} displace={0.4} distortionScale={-120} saturation={1.4}>
            <button type="button" onClick={launch} disabled={!ready} aria-label="Launch">
              <span className="shine">{ready ? 'Launch' : 'Preparing'}</span>
            </button>
          </GlassSurface>
        </div>
        <span className="hint">Space to launch · drag to look · sound on</span>
        <span className="signature"><img src={MARK} alt="" width="16" height="16" />A Runable film</span>
      </div>
    </div>
  );
}

export default function App({ store, actions, canvas, onLaunch, showTitle }) {
  const s = useStore(store);
  const [launched, setLaunched] = useState(!showTitle);
  return (
    <>
      {showTitle && <Title canvas={canvas} ready={s.ready} onLaunch={() => { setLaunched(true); onLaunch(); }} />}
      {launched && <Controls store={store} actions={actions} />}
    </>
  );
}
