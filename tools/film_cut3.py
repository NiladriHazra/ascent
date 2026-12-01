# Edits and scores the site cut (src/dev/film.js SITE_CUT, rendered with ?film&cut=site&fps=60) into
# ASCENT_film_v3.mp4. Every sound is placed from tools/film/frames.json, the mission time of each frame, so the
# count's "liftoff", the staging bang, the catch, and "the Eagle has landed" land on the frame where they happen.
# Shots dissolve into each other over XF seconds (the dissolve takes the tail and the head of the two shots).
# Shot order (SITE_CUT): 0 stackup, 1 mount, 2 pad, 3 lagoon, 4 stageClose, 5 burnAir, 6 catchClose, 7 dock,
# 8 lowDust, 9 landing.
import json, subprocess
FPS, XF, TAIL = 60, 0.5, 1.2
A = 'public/audio/'
log = json.load(open('tools/film/frames.json'))
segs = []
for i, (k, t) in enumerate(log):
    if not segs or segs[-1]['k'] != k: segs.append({'k': k, 'first': i, 'ts': []})
    segs[-1]['ts'].append(t)
start, acc = [], 0.0
for s in segs:
    start.append(acc); acc += len(s['ts']) / FPS - XF
total = acc + XF                                     # the last shot keeps its tail

def vt(event_t):
    """Video seconds where mission time event_t first appears (None if no shot shows it)."""
    for s, s0 in zip(segs, start):
        for j, t in enumerate(s['ts']):
            if t >= event_t and j > 0: return s0 + j / FPS
    return None
def seg_at(k): return start[k]
def seg_end(k): return start[k] + len(segs[k]['ts']) / FPS

import importlib  # mission constants come from the frame log's own times
T_LAND = float(open('tools/t_land.txt').read())
L, IGN, HS, CATCH, TD = vt(0.0), vt(-4.0), vt(164.0), vt(446.0), vt(T_LAND)
print(f'shots {[round(x,2) for x in start]} total {total:.2f}  liftoff {L:.2f} ign {IGN:.2f} hotstage {HS:.2f} catch {CATCH:.2f} touchdown {TD:.2f}')

# file, at, gain dB, clip offset, duration, fade in, fade out
cnt_at = L - 8.0
MUSIC = [
    ('mus_02_liftoff_ascent', 0.0, -8.0, 0, seg_end(6) + 1.0, 3.0, 2.5),
    ('mus_04_orbit_wonder', seg_at(7) - 1.0, 4.97, 0, seg_end(7) - seg_at(7) + 2.5, 2.0, 2.5),
    ('mus_08_moon_finale', seg_at(8) - 1.5, 4.03, 0, total + TAIL - seg_at(8) + 1.5, 2.5, 3.0),
]
SFX = [
    ('sfx_pad_ambience_loop', 0.0, 4.2, 0, IGN + 1.0, 0.5, 1.5),
    ('sfx_venting_hiss', 0.3, -8.1, 0, 3.0, 0.3, 1.0),
    ('sfx_ignition', IGN, -5.4, 0, 6.0, 0.05, 1.0),
    ('sfx_engine_roar_loop', IGN + 0.3, -4.8, 0, seg_end(3) - IGN, 1.2, 1.0),
    ('sfx_engine_crackle_loop', L - 1.5, -9.0, 0, seg_end(3) - L + 1.5, 0.8, 0.8),
    ('sfx_liftoff_wave', L, -1.1, 0, 6.0, 0.02, 1.2),
    ('sfx_hotstage_bang', HS - 0.1, -5.0, 0, 4.0, 0.0, 1.0),
    ('sfx_stage_clunk', HS + 0.1, -4.4, 0, 2.0, 0.0, 0.5),
    ('sfx_engine_onboard_loop', HS + 0.3, -14.9, 0, seg_end(4) - HS, 0.5, 0.6),
    ('sfx_landing_burn_loop', seg_at(5), -8.2, 0, CATCH - seg_at(5), 0.4, 0.4),
    ('sfx_catch_clank', CATCH, -4.2, 0, 3.0, 0.0, 1.2),
    ('sfx_crowd_cheer_distant', CATCH + 0.2, -9.5, 0, seg_end(6) - CATCH + 1.0, 0.3, 1.5),
    ('sfx_landing_thrusters_loop', seg_at(8), -6.8, 0, TD - seg_at(7) + 0.2, 0.8, 0.3),
    ('sfx_touchdown', TD, 0.8, 0, 2.0, 0.0, 1.0),
    ('sfx_moon_silence_loop', TD + 0.1, -0.5, 0, total + TAIL - TD - 0.1, 0.5, 1.2),
]
QUIN = -7.69
VO = [
    ('vo_count_10', max(0.0, cnt_at), 1, max(0.0, -cnt_at), None, 0.0, 0.3),
    ('sfx_quindar_in', seg_at(4) - 0.25, QUIN, 0, 0.25, 0, 0),
    ('vo_go_staging', seg_at(4), 2, 0, 3.3, 0.0, 0.15),
    ('sfx_quindar_in', seg_at(7) + 0.25, QUIN, 0, 0.25, 0, 0),
    ('vo_magnificent', seg_at(7) + 0.5, 2, 0, min(7.4, seg_end(7) - seg_at(7) + 0.5), 0.0, 0.6),
    ('vo_flight_moon', TD - 5.1, 2, 0, 6.45, 0.0, 0.3),
]

def chain(items, label, base):
    ins, parts, names = [], [], []
    for i, (f, at, g, off, dur, fi, fo) in enumerate(items):
        ins += ['-i', A + f + '.mp3']
        n = f'{label}{i}'
        trim = f'atrim=start={off:.3f}' + (f':duration={dur:.3f}' if dur else '')
        fades = (f',afade=t=in:d={fi}' if fi else '') + (f',areverse,afade=t=in:d={fo},areverse' if fo else '')
        ms = int(round(at * 1000))
        parts.append(f'[{base + i}:a]{trim},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo{fades},volume={g}dB,adelay={ms}|{ms}[{n}]')
        names.append(f'[{n}]')
    return ins, parts, names

# ---- picture: per-shot trims, chained dissolves, letterbox and grade, fades
vgraph, idx = [], 0
for i, s in enumerate(segs):
    vgraph.append(f'[0:v]trim=start_frame={s["first"]}:end_frame={s["first"] + len(s["ts"])},setpts=PTS-STARTPTS[s{i}]')
cur, t_end = 's0', len(segs[0]['ts']) / FPS
for i in range(1, len(segs)):
    off = t_end - XF
    vgraph.append(f'[{cur}][s{i}]xfade=transition=fade:duration={XF}:offset={off:.4f}[x{i}]')
    t_end = off + len(segs[i]['ts']) / FPS
    cur = f'x{i}'
LOOK = ("crop=1920:804:0:138,pad=1920:1080:0:138:black,eq=contrast=1.04:saturation=1.05:gamma=0.98,"
        "vignette=angle=0.35:mode=forward,noise=alls=3:allf=t")
vgraph.append(f'[{cur}]{LOOK},fade=t=in:st=0:d=1.2,fade=t=out:st={total - 2.0:.3f}:d=2.0,'
              f'tpad=stop_mode=add:stop_duration={TAIL}:color=black,format=yuv420p[v]')

# ---- sound
inputs, agraph, base = [], [], 2
for items, label in ((MUSIC, 'm'), (SFX, 's'), (VO, 'v')):
    ins, parts, names = chain(items, label, base)
    base += len(items); inputs += ins; agraph += parts
    agraph.append(''.join(names) + f'amix=inputs={len(names)}:normalize=0:duration=longest[{label}bus]')
agraph.append('[vbus]asplit=2[vkey][vout]')
agraph.append('[mbus][vkey]sidechaincompress=threshold=0.03:ratio=6:attack=40:release=600:makeup=1[mduck]')
agraph.append('[vout]highpass=f=180,lowpass=f=5200[vfin]')
agraph.append(f'[mduck][sbus][vfin]amix=inputs=3:normalize=0:duration=longest,apad,atrim=duration={total + TAIL:.3f},'
              f'areverse,afade=t=in:d=1.2,areverse,loudnorm=I=-14:TP=-1.5:LRA=11[a]')
cmd = ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-framerate', str(FPS), '-start_number', '0',
       '-i', 'tools/film/f_%05d.jpg', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', *inputs,
       '-filter_complex', ';'.join(vgraph + agraph), '-map', '[v]', '-map', '[a]',
       '-c:v', 'libx264', '-preset', 'slow', '-crf', '15', '-profile:v', 'high', '-r', str(FPS),
       '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-movflags', '+faststart', 'ASCENT_film_v3.mp4']
subprocess.run(cmd, check=True)
print(f'wrote ASCENT_film_v3.mp4: {total + TAIL:.2f} s, {len(segs)} shots')
