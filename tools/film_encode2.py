# Edits the v2 cut from tools/film/f_*.jpg (60 fps, rendered by src/dev/film.js with ?cut=v2&fps=60) and
# tools/film_audio_v2.wav into ASCENT_film_v2.mp4.
#   - every cut is a dissolve centred on the cut point, so picture and sound stay in sync: each shot is rendered
#     with HANDLE extra frames before and after its own time (see film.js), and neighbouring shots overlap there
#   - fade up from black, slow fade to black under the last call, 2.39:1 letterbox, one gentle grade, fine grain
# usage: python3 tools/film_encode2.py [handle_frames]   (0 = hard cuts, for a quick check of a render without handles)
import subprocess, sys

FPS = 60
SECS = [4.0, 4.5, 2.5, 3.0, 4.5, 3.0, 4.5, 3.0, 2.5, 3.0, 6.0]   # must match CUTS.v2 in src/dev/film.js
H = int(sys.argv[1]) if len(sys.argv) > 1 else 15
XF = 2 * H / FPS                                                 # dissolve length in seconds
TAIL = 1.0                                                       # black after the picture, under the last words
core = [round(s * FPS) for s in SECS]
total = sum(core) / FPS
LOOK = ("crop=1920:804:0:138,pad=1920:1080:0:138:black,"
        "eq=contrast=1.04:saturation=1.05:gamma=0.98,"
        "vignette=angle=0.35:mode=forward,noise=alls=3:allf=t")

parts, start = [], 0
for i, n in enumerate(core):
    length = n + 2 * H
    parts.append(f'[0:v]trim=start_frame={start}:end_frame={start + length},setpts=PTS-STARTPTS[s{i}]')
    start += length

chain, cur, t_end = [], 's0', (core[0] + 2 * H) / FPS  # t_end: where the running timeline ends, handles included
for i in range(1, len(core)):
    if H:
        offset = t_end - XF                               # the dissolve straddles the cut, half a handle each side
        chain.append(f'[{cur}][s{i}]xfade=transition=fade:duration={XF:.4f}:offset={offset:.4f}[x{i}]')
        t_end = offset + (core[i] + 2 * H) / FPS
    else:
        chain.append(f'[{cur}][s{i}]concat=n=2:v=1:a=0[x{i}]')
        t_end += core[i] / FPS
    cur = f'x{i}'
# trim off the first shot's lead-in handle so the film starts on its first core frame, then finish
graph = parts + chain + [
    f'[{cur}]trim=start={H / FPS:.4f}:duration={total:.4f},setpts=PTS-STARTPTS,{LOOK},'
    f'fade=t=in:st=0:d=1.2,fade=t=out:st={total - 2.2:.4f}:d=2.2,tpad=stop_mode=add:stop_duration={TAIL}:color=black,'
    'format=yuv420p[v]'
]
cmd = ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-framerate', str(FPS), '-start_number', '0',
       '-i', 'tools/film/f_%05d.jpg', '-i', 'tools/film_audio_v2.wav', '-filter_complex', ';'.join(graph),
       '-map', '[v]', '-map', '1:a', '-c:v', 'libx264', '-preset', 'slow', '-crf', '15', '-profile:v', 'high',
       '-r', str(FPS), '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', '-shortest', 'ASCENT_film_v2.mp4']
subprocess.run(cmd, check=True)
print(f'wrote ASCENT_film_v2.mp4: {total + TAIL:.2f} s, {len(core)} shots, {"dissolves" if H else "hard cuts"}')
