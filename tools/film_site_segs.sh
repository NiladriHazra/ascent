#!/bin/zsh
# Renders each shot of the site cut in its own headless browser (retrying a lost GPU context), then
# gathers them as tools/film/f_%05d.jpg plus tools/film/frames.json for tools/film_cut3.py.
cd "${0:A:h}/.."
N=${1:-9}
for k in $(seq 0 $((N - 1))); do
  for try in 1 2 3; do
    if [ -f tools/film/frames_$k.json ]; then break; fi
    zsh tools/film_run.sh "cut=site&fps=60&seg=$k" | tail -1
  done
done
python3 - <<'PY'
import json, os
log, n = [], 0
for k in range(int(os.environ.get('N', '9'))):
    seg = json.load(open(f'tools/film/frames_{k}.json'))
    for j, row in enumerate(seg):
        os.replace(f'tools/film/g{k}_{j:05d}.jpg', f'tools/film/f_{n:05d}.jpg'); n += 1
    log += seg
json.dump(log, open('tools/film/frames.json', 'w'))
print('frames', n)
PY
