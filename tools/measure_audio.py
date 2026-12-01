#!/usr/bin/env python3
"""Measure ASCENT's decoded assets with NumPy and ffmpeg."""

import argparse
from concurrent.futures import ThreadPoolExecutor
import json
import math
from pathlib import Path
import re
import subprocess

import numpy as np


def db(amplitude):
    return round(float(20 * np.log10(max(amplitude, 1e-9))), 2)


def finite_level(value):
    level = float(value)
    return level if math.isfinite(level) else None


def meter(path):
    stream = subprocess.check_output([
        'ffprobe', '-v', 'error', '-select_streams', 'a:0', '-show_entries',
        'stream=sample_rate,channels,duration', '-of', 'json', str(path),
    ])
    info = json.loads(stream)['streams'][0]
    rate, channels = int(info['sample_rate']), info['channels']
    pcm = subprocess.run([
        'ffmpeg', '-hide_banner', '-nostats', '-i', str(path),
        '-map', '0:a:0', '-c:a', 'pcm_f32le', '-f', 'f32le', 'pipe:1',
        '-map', '0:a:0', '-af', 'loudnorm=I=-24:LRA=7:TP=-2:print_format=json',
        '-f', 'null', '-',
    ], capture_output=True, check=True)
    levels = json.loads(re.search(r'\{[^{}]+\}', pcm.stderr.decode())[0])
    samples = np.frombuffer(pcm.stdout, dtype='<f4').reshape(-1, channels)
    hop = rate // 100
    padded = np.pad(samples, ((0, (-len(samples)) % hop), (0, 0)))
    rms = np.sqrt(np.mean(padded.reshape(-1, hop, channels) ** 2, axis=1)).max(axis=1)
    active = np.flatnonzero(rms >= 10 ** (-50 / 20))
    head = min(len(samples), int(active[0]) * hop) if len(active) else len(samples)
    tail = max(0, len(samples) - (int(active[-1]) + 1) * hop) if len(active) else len(samples)
    window = min(rate // 20, len(samples))
    first, last = samples[:window], samples[-window:]
    rms_first = np.sqrt(np.mean(first ** 2))
    rms_last = np.sqrt(np.mean(last ** 2))
    return path.stem, {
        'rate': rate,
        'channels': channels,
        'frames': len(samples),
        'decoded_s': len(samples) / rate,
        'container_s': float(info['duration']),
        'lufs': finite_level(levels['input_i']),
        'dbtp': finite_level(levels['input_tp']),
        'head_ms': round(1000 * head / rate, 1),
        'tail_ms': round(1000 * tail / rate, 1),
        'seam_jump_dbfs': db(np.max(np.abs(first[0] - last[-1]))),
        'seam_rms_change_db': round(db(rms_first) - db(rms_last), 2),
        'seam_difference_dbfs': db(np.sqrt(np.mean((first - last) ** 2))),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('paths', nargs='*', type=Path)
    args = parser.parse_args()
    paths = args.paths or sorted((Path(__file__).resolve().parents[1] / 'public/audio').glob('*.mp3'))
    with ThreadPoolExecutor(max_workers=3) as pool:
        measurements = dict(pool.map(meter, paths))
    print(json.dumps(measurements, indent=2, allow_nan=False))


if __name__ == '__main__':
    main()
