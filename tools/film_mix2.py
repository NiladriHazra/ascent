# Mixes the soundtrack for the v2 cut (tools/film) from the film's own assets, to the shot timing in
# src/dev/film.js. Music ducks under the NASA calls; output is loudness-normalised to -14 LUFS.
import subprocess
A = 'public/audio/'
TOTAL = 41.5
# v2 cut (src/dev/film.js CUTS.v2, 40.5 s + 1 s of black). Shot starts: lagoon 0, pad 4.0 (ignition; liftoff 8.0),
# lagoon 8.5, climb 11.0, staging 14.0 (hot staging 15.3), booster 18.5, catch 21.5 (caught 25.7), station 26.0,
# Earth 29.0, Moon 31.5, landing 34.5 (touchdown 39.5), fade to black by 41.5.
# file, video time, gain dB (asset trim already folded in), clip offset, duration (None = whole), fade in, fade out
MUSIC = [
    ('mus_02_liftoff_ascent', 0.0, -1.07 - 7, 0, 26.5, 3.0, 2.5),
    ('mus_04_orbit_wonder', 24.5, 12.97 - 8, 0, 10.5, 2.0, 2.5),
    ('mus_08_moon_finale', 31.0, 10.03 - 6, 0, 10.5, 2.5, 3.0),
]
SFX = [
    ('sfx_pad_ambience_loop', 0.0, 10.22 - 6, 0, 5.5, 0.5, 1.5),
    ('sfx_venting_hiss', 0.4, -5.11 - 3, 0, 4.0, 0.3, 1.0),
    ('sfx_ignition', 4.0, -8.44 + 3, 0, 6.0, 0.05, 1.0),
    ('sfx_engine_roar_loop', 4.3, -5.79 + 1, 0, 9.7, 1.2, 1.2),
    ('sfx_engine_crackle_loop', 6.5, -11.05 + 2, 0, 7.0, 0.8, 0.8),
    ('sfx_liftoff_wave', 8.0, -2.12 + 1, 0, 6.0, 0.02, 1.2),
    ('sfx_wind_high_speed_loop', 11.0, -18.71 + 8, 0, 3.3, 0.4, 0.4),
    ('sfx_hotstage_bang', 15.2, -9.07 + 4, 0, 4.0, 0.0, 1.0),
    ('sfx_stage_clunk', 15.4, -2.4 - 2, 0, 2.0, 0.0, 0.5),
    ('sfx_engine_onboard_loop', 15.5, -4.94 - 10, 0, 3.0, 0.5, 0.6),
    ('sfx_wind_high_speed_loop', 18.5, -18.71 + 2, 0, 2.8, 0.5, 0.6),
    ('sfx_sonic_boom_double', 20.9, -2.12 - 1, 0, 3.0, 0.0, 0.8),
    ('sfx_landing_burn_loop', 21.3, -10.21 + 2, 0, 4.4, 0.4, 0.4),
    ('sfx_catch_clank', 25.7, -7.24 + 3, 0, 3.0, 0.0, 1.2),
    ('sfx_crowd_cheer_distant', 25.9, -13.55 + 4, 0, 3.0, 0.3, 1.5),
    ('sfx_landing_thrusters_loop', 34.5, -5.84 - 1, 0, 5.1, 0.8, 0.3),
    ('sfx_touchdown', 39.5, -0.16 + 1, 0, 2.0, 0.0, 1.0),
    ('sfx_moon_silence_loop', 39.6, 9.51 - 10, 0, 1.9, 0.5, 1.2),
]
QUIN = -9.69 + 2
VO = [
    ('vo_count_10', 0.01, 1, 0, None, 0.0, 0.3),
    ('sfx_quindar_in', 13.75, QUIN, 0, 0.25, 0, 0),
    ('vo_go_staging', 14.0, 2, 0, 3.3, 0.0, 0.15),
    ('sfx_quindar_in', 25.75, QUIN, 0, 0.25, 0, 0),
    ('vo_magnificent', 26.0, 2, 0, 7.4, 0.0, 0.3),
    ('vo_flight_moon', 34.4, 2, 0, 6.45, 0.0, 0.3),
]

def chain(items, label):
    ins, parts, names = [], [], []
    for i, (f, at, g, off, dur, fi, fo) in enumerate(items):
        ins += ['-i', A + f + '.mp3']
        n = f'{label}{i}'
        trim = f'atrim=start={off}' + (f':duration={dur}' if dur else '')
        fades = (f',afade=t=in:d={fi}' if fi else '') + (f',areverse,afade=t=in:d={fo},areverse' if fo else '')
        parts.append(f'[{{IDX}}:a]{trim},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo{fades},volume={g}dB,adelay={int(at*1000)}|{int(at*1000)}[{n}]')
        names.append(f'[{n}]')
    return ins, parts, names

inputs, graph, idx = [], [], 0
buses = {}
for items, label in ((MUSIC, 'm'), (SFX, 's'), (VO, 'v')):
    ins, parts, names = chain(items, label)
    for p in parts:
        graph.append(p.replace('{IDX}', str(idx))); idx += 1
    inputs += ins
    graph.append(''.join(names) + f'amix=inputs={len(names)}:normalize=0:duration=longest[{label}bus]')
# music ducks under the voice; voice also gets a little air-to-ground band-limit
graph.append('[vbus]asplit=2[vkey][vout]')
graph.append('[mbus][vkey]sidechaincompress=threshold=0.03:ratio=6:attack=40:release=600:makeup=1[mduck]')
graph.append('[vout]highpass=f=180,lowpass=f=5200[vfin]')
graph.append(f'[mduck][sbus][vfin]amix=inputs=3:normalize=0:duration=longest,atrim=duration={TOTAL},'
             f'areverse,afade=t=in:d=1.0,areverse,loudnorm=I=-14:TP=-1.5:LRA=11[out]')
cmd = ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', *inputs, '-filter_complex', ';'.join(graph),
       '-map', '[out]', '-ar', '48000', '-ac', '2', 'tools/film_audio_v2.wav']
subprocess.run(cmd, check=True)
print('ok')
