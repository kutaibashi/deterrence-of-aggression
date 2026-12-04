#!/usr/bin/env python3
"""Cuts the board's sound clips (public/sound/) from the owner's CC0 recordings and the generated dives.

    python3 scripts/sound-clips.py <trailer/sound dir> [--out public/sound]

The sources live outside the repo, in the trailer's sound folder (refs/sfx: the downloads, screened in
sfx/PROVENANCE.json; sfx/gen: the generated FPV dives). Each clip is cut, filtered, faded (a loop is crossfaded into
its own head, so it loops without a seam), normalised (one-shots to a -1 dBFS peak, loops to -20 dBFS RMS), and
encoded twice: Opus in WebM (Chrome, Firefox, Safari 17+) and AAC in M4A at 48 kbps (older Safari). Prints each clip's levels
for the mix (sound/samples.ts). Needs ffmpeg and numpy.
"""

import json
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import numpy as np

RATE = 48000

# name, source (relative to the trailer's sound dir), in, out (s of the source), kind, options.
# Only parts the screen marks clean (sfx/PROVENANCE.json, sfx/screen/SAFETY.json) or the owner cleared by ear.
CLIPS = [
    # The columns: a tank on the move (on board, dense engine and tracks), a heavy wheeled APC far off.
    ('rumble-tank', 'refs/sfx/572292__monosfera__tank_ride_stereo.wav', 143.0, 155.0, 'loop', {'hp': 30, 'lp': 2500}),
    ('rumble-apc', 'refs/sfx/405086__kyles__truck-large-diesel-or-military-tank-apc-armored-personnel-carrier-accelerate-big-rev-and-pull-away-then-other-distant-engine-rev-and-another-one-close-pass-by-saravena-colombia-2016.flac', 64.0, 78.0, 'loop', {'hp': 35, 'lp': 3000}),
    # The bikes at the head of the liberating columns: a small street bike, its pass flattened into a riding loop.
    ('moto', 'refs/sfx/405020__kyles__motorcycle-real-pass-by-slow-saravena-colombia-2016.flac', 3.0, 11.0, 'loop', {'hp': 60, 'comp': True}),
    # Several 5-inch quads flying about, evened out into a buzz loop.
    ('buzz', 'refs/sfx/524331__5demayo__quadcopter-flyby-multiple.mp3', 16.8, 21.8, 'loop', {'hp': 150, 'comp': True, 'xfade': 0.6}),
    # Room tone: wind on a mountain (very low under everything).
    ('wind', 'refs/sfx/156414__felixblume__wind-blowing-into-some-cactus-spine-on-the-top-of-the-mountain-in-the-desert-of-atacama-chile.wav', 12.0, 28.0, 'loop', {'hp': 40, 'lp': 3500, 'xfade': 2.0}),
    # An F-15's pass; its closest point is 5.0 s into the clip (JET_PEAK_S).
    ('jet', 'refs/sfx/324370__klangfabrik__f15-eagle-flyover.wav', 3.5, 20.0, 'shot', {'hp': 30, 'fin': 0.4, 'fout': 2.5}),
    # Distant explosions: a boom over a city with its long tail, a single far thud.
    ('boom-a', 'refs/sfx/613560__garuda1982__small-explosion-in-city-far-away.wav', 5.35, 9.55, 'shot', {'hp': 25, 'fin': 0.005, 'fout': 1.2}),
    ('boom-b', 'refs/sfx/bsb-1023-explosion-far-away.wav', 0.0, 2.0, 'shot', {'hp': 25, 'fin': 0.003, 'fout': 0.5}),
    # Generated FPV dives (MOSS-SoundEffect v2.0, owner-approved): the rotor's pitch rising into the strike.
    ('dive-a', 'sfx/gen/fpv-dive-s12.wav', 0.8, 3.2, 'shot', {'hp': 200, 'fin': 0.05, 'fout': 0.02}),
    ('dive-b', 'sfx/gen/fpv-dive-pass-s11.wav', 1.6, 3.6, 'shot', {'hp': 200, 'fin': 0.05, 'fout': 0.02}),
    # The celebrations, from the library's cut clips only (sfx/lib, times of the clip; cleared by the owner by ear on
    # 4 December: the source files outside these cuts had speech and are never used): a parade crowd cheering and
    # whistling, a crowd's applause and cheers, a celebrating motorcycle convoy blaring its horns, a fireworks barrage.
    ('crowd-a', 'sfx/lib/crowd-parade-held.wav', 0.0, 9.0, 'loop', {'hp': 80, 'xfade': 1.0}),
    ('crowd-b', 'sfx/lib/crowd-applause-held.wav', 0.0, 14.0, 'loop', {'hp': 80, 'xfade': 1.5}),
    ('convoy', 'sfx/lib/moto-group-horns.wav', 2.0, 8.5, 'shot', {'hp': 80, 'fin': 0.3, 'fout': 0.6}),
    ('barrage', 'sfx/lib/fireworks-barrage.wav', 0.5, 14.5, 'shot', {'hp': 40, 'fin': 0.1, 'fout': 1.0}),
    # Distant fireworks over a town.
    ('fireworks', 'refs/sfx/212671__monotraum__fireworks-distant.wav', 0.8, 14.3, 'shot', {'hp': 40, 'fin': 0.05, 'fout': 1.0}),
    # One strike of a bell, its full decay (the last strike of five, nothing after it).
    ('bell', 'refs/sfx/bsb-3445-bell-5-oclock.wav', 8.70, 12.5, 'shot', {'hp': 60, 'fin': 0.003, 'fout': 0.6}),
    # A prison cell's door: the metal bang, the key and the bolt.
    ('door', 'refs/sfx/661642__brunoauzet__locking-cells-door2.wav', 7.65, 10.45, 'shot', {'hp': 50, 'fin': 0.01, 'fout': 0.5}),
]


def decode(path: Path, t0: float, t1: float, opts: dict) -> np.ndarray:
    chain = [f"highpass=f={opts.get('hp', 25)}:poles=2"]
    if 'lp' in opts:
        chain.append(f"lowpass=f={opts['lp']}:poles=2")
    if opts.get('comp'):
        chain.append('acompressor=threshold=0.08:ratio=3:attack=40:release=400:makeup=2')
    cmd = ['ffmpeg', '-v', 'error', '-ss', f'{t0}', '-t', f'{t1 - t0}', '-i', str(path), '-af', ','.join(chain), '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-']
    return np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, dtype=np.float32).astype(np.float64)


def fade(x: np.ndarray, fin: float, fout: float) -> np.ndarray:
    x = x.copy()
    a = max(1, int(fin * RATE))
    b = max(1, int(fout * RATE))
    x[:a] *= np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    x[-b:] *= np.cos(np.linspace(0, np.pi / 2, b)) ** 2
    return x


def loop(x: np.ndarray, xf: float) -> np.ndarray:
    """The last `xf` s crossfaded (equal power) into the head: played on repeat, the seam is inaudible."""
    n = int(xf * RATE)
    body = x[: len(x) - n].copy()
    tail = x[len(x) - n :]
    k = np.linspace(0, np.pi / 2, n)
    body[:n] = body[:n] * np.sin(k) + tail * np.cos(k)
    return body


def write_wav(path: Path, x: np.ndarray) -> None:
    pcm = (np.clip(x, -1, 1) * 32767).astype('<i2')
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(pcm.tobytes())


def provenance(src_dir: Path, rel: str, t0: float, t1: float) -> dict:
    """Where a clip comes from: the original file and its in/out points (a library clip's times mapped back)."""
    if rel.startswith('sfx/lib/'):
        cat = json.loads((src_dir / 'sfx/lib/CATALOGUE.json').read_text())['clips'][Path(rel).stem]
        rel, off = cat['src'], cat['srcRange'][0]
        t0, t1 = t0 + off, t1 + off
    if rel.startswith('sfx/gen/'):
        meta = json.loads((src_dir / (rel + '.json')).read_text())
        seed = meta.get('seed', Path(rel).stem.split('-s')[-1])
        return {'source': f'trailer/sound/{rel}', 'in': t0, 'out': t1, 'origin': f'generated, MOSS-SoundEffect v2.0 (Apache-2.0), seed {seed}', 'licence': 'generated (owner-approved)'}
    prov = json.loads((src_dir / 'sfx/PROVENANCE.json').read_text())
    srcs = {x['file'].replace('refs/sfx/', ''): x for x in prov['sources']}
    name = rel.replace('refs/sfx/', '')
    x = srcs[name]
    return {'source': f'trailer/sound/refs/sfx/{name}', 'in': round(t0, 3), 'out': round(t1, 3), 'title': x['title'], 'author': x['author'], 'url': x['page'], 'licence': 'CC0 1.0'}


def db(v: float) -> float:
    return 20 * np.log10(max(v, 1e-9))


def main() -> None:
    args = sys.argv[1:]
    if not args:
        print(__doc__)
        sys.exit(2)
    src_dir = Path(args[0])
    out = Path(args[args.index('--out') + 1]) if '--out' in args else Path(__file__).resolve().parent.parent / 'public' / 'sound'
    out.mkdir(parents=True, exist_ok=True)
    report = {}
    prov_out = {}
    with tempfile.TemporaryDirectory() as tmp:
        for name, rel, t0, t1, kind, opts in CLIPS:
            xf = opts.get('xfade', 1.0) if kind == 'loop' else 0
            x = decode(src_dir / rel, t0, t1 + xf, opts)
            if kind == 'loop':
                x = loop(x, xf)
                x *= 10 ** (-20 / 20) / np.sqrt(np.mean(x**2))
                # A loop with loud moments is held under a -1 dBFS peak instead.
                x *= min(1.0, 10 ** (-1 / 20) / np.abs(x).max())
            else:
                if 'gate' in opts:
                    # The report and its first echo, then the ambience under it decays away.
                    onset = int(np.argmax(np.abs(x) > 0.5 * np.abs(x).max()))
                    env = np.ones_like(x)
                    t = np.arange(len(x) - onset) / RATE
                    env[onset:] = np.exp(-np.maximum(t - 0.02, 0) / opts['gate'])
                    env[: max(0, onset - int(0.004 * RATE))] = 0
                    x = x * env
                x = fade(x, opts.get('fin', 0.005), opts.get('fout', 0.05))
                x *= 10 ** (-1 / 20) / np.abs(x).max()
            wav = Path(tmp) / f'{name}.wav'
            write_wav(wav, x)
            bitrate = '48k' if name.startswith(('boom', 'bell', 'door', 'jet')) else '40k'
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(wav), '-c:a', 'libopus', '-b:a', bitrate, '-application', 'audio', str(out / f'{name}.webm')], check=True)
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(wav), '-c:a', 'aac', '-b:a', '48k', '-movflags', '+faststart', str(out / f'{name}.m4a')], check=True)
            win = int(0.4 * RATE)
            peak_rms = max(np.sqrt(np.mean(x[i : i + win] ** 2)) for i in range(0, max(1, len(x) - win), win // 4))
            report[name] = {
                'seconds': round(len(x) / RATE, 4),
                'rmsDb': round(db(float(np.sqrt(np.mean(x**2)))), 1),
                'peakRms400Db': round(db(float(peak_rms)), 1),
                'peakDb': round(db(float(np.abs(x).max())), 1),
                'webmBytes': (out / f'{name}.webm').stat().st_size,
                'm4aBytes': (out / f'{name}.m4a').stat().st_size,
            }
            print(name, json.dumps(report[name]))
            xf_note = {'loopCrossfade': xf} if kind == 'loop' else {}
            prov_out[name] = {'files': [f'{name}.webm', f'{name}.m4a'], 'kind': kind, **provenance(src_dir, rel, t0, t1), **xf_note, 'seconds': report[name]['seconds']}
    (out / 'PROVENANCE.json').write_text(json.dumps({
        'note': 'The board\'s sound clips, cut by diorama/scripts/sound-clips.py. Sources: CC0 recordings from Freesound and BigSoundBank (licence read on each page, 2026-12-04; screened for speech in trailer/sound/sfx/PROVENANCE.json and sfx/screen/SAFETY.json; the crowd, convoy and fireworks-barrage cuts cleared by the owner by ear, 2026-12-04), and two generated FPV dives (MOSS-SoundEffect, owner-approved). in/out: seconds of the original file (a loop also uses loopCrossfade s after its out point, crossfaded into its head). No speech, chant, takbir or announcement in any clip.',
        'clips': prov_out,
    }, ensure_ascii=False, indent=1) + '\n')
    total = sum(r['webmBytes'] + r['m4aBytes'] for r in report.values())
    print('total bytes', total, 'webm', sum(r['webmBytes'] for r in report.values()), 'm4a', sum(r['m4aBytes'] for r in report.values()))


if __name__ == '__main__':
    main()
