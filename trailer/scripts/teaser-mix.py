"""Teaser sound: approved sfx/lib clips placed on the teaser's cuts (Teaser.tsx), no music, no voice.
Layer = (clip, src_start_s, at_s, length_s, gain_dB, fade_in_s, fade_out_s). Master: -14 LUFS-I, <= -1 dBTP."""
import subprocess, sys, os
T = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIB = os.path.join(T, 'sound', 'sfx', 'lib')
LAYERS = [
    # 0-5 s  the frozen board: wind and a tank idling far off, kept low so the first blast hits harder
    ('wind-gusts-atacama', 0.0, 0.0, 5.4, -15, 0.3, 0.6),
    ('tank-idle-low', 0.0, 0.3, 4.9, -20, 0.6, 0.8),
    # 5-7.2 s  black: drones approach, unseen, then cut dead: 0.3 s of nothing before the first blast
    ('fpv-flyby-a', 1.21, 5.0, 2.2, -1, 0.8, 0.02),
    ('fpv-flyby-b', 0.54, 5.4, 1.8, -6, 0.8, 0.02),
    # 7.5-9.1 s  three glimpses, each on a blast and a flash (Teaser.tsx 225, 249, 263), engines under them
    ('boom-far-bsb', 0.0, 7.5, 0.8, 0, 0.0, 0.25),
    ('gen-apc-tracked-pass-s12', 7.19, 7.5, 1.5, -2, 0.0, 0.05),
    ('boom-distant-city', 1.1, 8.3, 0.47, -2, 0.0, 0.15),
    ('pickup-dirt-pass', 14.19, 8.3, 0.47, -6, 0.0, 0.05),
    ('boom-far-bsb', 0.0, 8.77, 0.5, -1, 0.0, 0.2),
    # 9.33-10.33 s  the count: 1, 2, 3 on far shots, cut dead on the third (frame 310)
    ('single-h', 0.0, 9.333, 0.4, -4, 0.0, 0.12),
    ('single-i', 0.0, 9.733, 0.4, -4, 0.0, 0.12),
    ('single-j', 0.0, 10.133, 0.2, -4, 0.0, 0.01),
    # 10.67-12 s  the board comes alive (ALIVE 320): engines start and roll
    ('tank-startup-revs', 1.2, 10.667, 1.4, -5, 0.15, 0.2),
    ('gen-apc-tracked-pass-s12', 7.4, 10.9, 1.2, -6, 0.3, 0.15),
    # 12 s  the title lands (TITLE 360): a near blast and a far one stacked, the far one's long tail
    ('boom-far-bsb', 0.0, 12.0, 3.0, 5, 0.0, 2.2),
    ('boom-distant-city', 1.13, 12.0, 1.6, 4, 0.0, 1.0),
    # 12.7-15 s  under «غدًا»: the column keeps rolling on the living board, far off (owner: the crowd at the end
    # "isn't fitting", so no crowd)
    ('gen-apc-tracked-pass-s12', 9.0, 12.7, 2.3, -14, 0.8, 0.8),
]
out = sys.argv[1]
args = ['ffmpeg', '-nostdin', '-v', 'error', '-y']
fl = []
for i, (clip, ss, at, ln, g, fi, fo) in enumerate(LAYERS):
    args += ['-i', os.path.join(LIB, clip + '.wav')]
    fl.append('[%d:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=%.3f:%.3f,asetpts=PTS-STARTPTS,'
              'afade=t=in:d=%.3f,afade=t=out:st=%.3f:d=%.3f,volume=%ddB,adelay=%d|%d[l%d]'
              % (i, ss, ss + ln, max(fi, 0.005), ln - fo, fo, g, at * 1000, at * 1000, i))
fl.append(''.join('[l%d]' % i for i in range(len(LAYERS))) + 'amix=inputs=%d:normalize=0:duration=longest,'
          'apad,atrim=0:15[m]' % len(LAYERS))
# Master in two passes with ONE fixed gain (no dynamic loudnorm: it lifted the quiet opening and flattened the hits),
# then a true-peak limiter: -14 LUFS-I target, <= -1.5 dBFS.
raw = out + '.raw.wav'
subprocess.run(args + ['-filter_complex', ';'.join(fl), '-map', '[m]', '-ar', '48000', '-c:a', 'pcm_f32le', raw], check=True)
def integrated(path):
    r = subprocess.run(['ffmpeg', '-nostdin', '-nostats', '-i', path, '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr
    return float(r[r.rindex('I:'):].split()[1])
gain = -14.0
for _ in range(3):  # the limiter shaves the hits, so re-measure and top up
    subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', raw, '-af',
                    'volume=%.2fdB,alimiter=limit=0.76:attack=1:release=60:level=disabled,afade=t=out:st=14.5:d=0.5' % gain,
                    '-ar', '48000', out], check=True)
    i = integrated(out)
    if abs(i + 14) < 0.3:
        break
    gain += -14 - i if _ else -14 - integrated(raw) - gain
os.remove(raw)
print('mix ->', out, 'I=%.1f LUFS gain=%.1f dB' % (i, gain))
