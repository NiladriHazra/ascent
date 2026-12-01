# Mixes the soundtrack for the one-minute cut (tools/film) from the film's own assets, to the shot timing in
# src/dev/film.js. Music ducks under the NASA calls; output is loudness-normalised to -14 LUFS.
import subprocess
A = 'public/audio/'
TOTAL = 63.5
# file, video time, gain dB (asset trim already folded in), clip offset, duration (None = whole), fade in, fade out
MUSIC = [
    ('mus_02_liftoff_ascent', 0.0, -1.07 - 7, 0, 34.5, 3.0, 3.0),
    ('mus_04_orbit_wonder', 32.0, 12.97 - 8, 0, 20.0, 2.5, 3.0),
    ('mus_08_moon_finale', 49.5, 10.03 - 6, 0, 14.0, 3.0, 4.0),
]
SFX = [
    ('sfx_pad_ambience_loop', 0.0, 10.22 - 6, 0, 7.0, 0.5, 1.5),
    ('sfx_venting_hiss', 0.6, -5.11 - 3, 0, 5.0, 0.3, 1.0),
    ('sfx_ignition', 4.0, -8.44 + 3, 0, 6.0, 0.05, 1.0),
    ('sfx_engine_roar_loop', 4.3, -5.79 + 1, 0, 9.9, 1.2, 0.8),
    ('sfx_engine_roar_loop', 13.0, -5.79 - 2, 0, 2.2, 0.0, 0.6),
    ('sfx_engine_crackle_loop', 6.0, -11.05 + 2, 0, 9.0, 0.8, 0.8),
    ('sfx_liftoff_wave', 8.0, -2.12 + 1, 0, 7.0, 0.02, 1.2),
    ('sfx_wind_high_speed_loop', 15.0, -18.71 + 8, 0, 3.6, 0.4, 0.4),
    ('sfx_engine_roar_loop', 18.5, -5.79 - 12, 0, 4.6, 0.5, 0.2),
    ('sfx_hotstage_bang', 23.0, -9.07 + 4, 0, 4.0, 0.0, 1.0),
    ('sfx_stage_clunk', 23.2, -2.4 - 2, 0, 2.0, 0.0, 0.5),
    ('sfx_wind_high_speed_loop', 23.6, -18.71 + 4, 0, 3.9, 0.5, 0.6),
    ('sfx_sonic_boom_double', 27.6, -2.12 - 1, 0, 4.0, 0.0, 0.8),
    ('sfx_landing_burn_loop', 28.2, -10.21 + 2, 0, 4.9, 0.6, 0.4),
    ('sfx_catch_clank', 32.5, -7.24 + 3, 0, 4.0, 0.0, 1.5),
    ('sfx_crowd_cheer_distant', 32.8, -13.55 + 4, 0, 4.0, 0.3, 2.0),
    ('sfx_cabin_hum_loop', 37.0, 11.5 - 14, 0, 3.6, 0.4, 0.4),
    ('sfx_engine_onboard_loop', 40.5, -4.94 - 8, 0, 4.1, 0.6, 0.6),
    ('sfx_landing_thrusters_loop', 51.0, -5.84 - 1, 0, 5.5, 1.0, 0.3),
    ('sfx_touchdown', 56.5, -0.16 + 1, 0, 3.0, 0.0, 1.5),
    ('sfx_moon_silence_loop', 57.0, 9.51 - 10, 0, 6.5, 1.0, 2.5),
]
QUIN = -9.69 + 2
VO = [
    ('vo_count_10', 0.01, 1, 0, None, 0.0, 0.2),
    ('vo_maxq', 15.6, 2, 0, None, 0.0, 0.1),
    ('sfx_quindar_in', 18.45, QUIN, 0, 0.25, 0, 0),
    ('vo_go_staging', 18.75, 2, 0, None, 0.0, 0.1),
    ('vo_skirt_sep', 23.7, 2, 0, None, 0.0, 0.2),
    ('sfx_quindar_in', 33.5, QUIN, 0, 0.25, 0, 0),
    ('vo_station', 33.8, 2, 0, None, 0.0, 0.1),
    ('vo_seco', 37.1, 2, 0, None, 0.0, 0.2),
    ('sfx_quindar_in', 42.1, QUIN, 0, 0.25, 0, 0),
    ('vo_tli_ignition', 42.4, 2, 0, None, 0.0, 0.1),
    ('vo_magnificent', 47.0, 2, 0, None, 0.0, 0.3),
    ('vo_flight_moon', 57.6, 2, 0, 6.15, 0.0, 0.35),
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
       '-map', '[out]', '-ar', '48000', '-ac', '2', 'tools/film_audio.wav']
subprocess.run(cmd, check=True)
print('ok')
