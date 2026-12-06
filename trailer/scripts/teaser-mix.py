"""Teaser sound: approved sfx/lib clips placed on the teaser's cuts (Teaser.tsx), no music, no voice.
Layer = (clip, src_start_s, at_s, length_s, gain_dB, fade_in_s, fade_out_s). Master: -14 LUFS-I, <= -1 dBTP."""
import subprocess, sys, os
T = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIB = os.path.join(T, 'sound', 'sfx', 'lib')
LAYERS = [
    # 0-5 s  the frozen board: wind and a tank idling far off, nothing else
    ('wind-gusts-atacama', 0.0, 0.0, 5.4, -4, 0.6, 0.6),
    ('tank-idle-low', 0.0, 0.6, 4.6, -10, 0.8, 0.8),
    # 5-7.5 s  black: drones approach, unseen, cut dead on the first glimpse
    ('fpv-flyby-a', 1.21, 5.0, 2.5, -1, 0.8, 0.03),
    ('fpv-flyby-b', 0.54, 5.4, 2.1, -6, 0.8, 0.03),
    # 7.5-9.5 s  three glimpses, each on a blast (Teaser.tsx shakeAt 225, 245, 265), engines under them
    ('boom-far-bsb', 0.0, 7.5, 0.7, 0, 0.0, 0.25),
    ('gen-apc-tracked-pass-s12', 7.19, 7.5, 2.0, -2, 0.0, 0.05),
    ('boom-distant-city', 1.1, 8.17, 0.6, -2, 0.0, 0.2),
    ('pickup-dirt-pass', 14.19, 8.17, 1.33, -6, 0.0, 0.05),
    ('boom-far-bsb', 0.0, 8.83, 0.67, -1, 0.0, 0.2),
    # 9.5-11.3 s  the count: 1, 2, 3, each on a far shot and its echo; then silence
    ('single-h', 0.0, 9.5, 0.6, -4, 0.0, 0.15),
    ('single-i', 0.0, 10.1, 0.6, -4, 0.0, 0.15),
    ('single-j', 0.0, 10.7, 0.6, -4, 0.0, 0.03),
    # 12-14.5 s  the name: one far blast, its tail
    ('boom-far-bsb', 0.0, 12.0, 2.5, -2, 0.0, 1.8),
]
out = sys.argv[1]
args = ['ffmpeg', '-v', 'error', '-y']
fl = []
for i, (clip, ss, at, ln, g, fi, fo) in enumerate(LAYERS):
    args += ['-i', os.path.join(LIB, clip + '.wav')]
    fl.append('[%d:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=%.3f:%.3f,asetpts=PTS-STARTPTS,'
              'afade=t=in:d=%.3f,afade=t=out:st=%.3f:d=%.3f,volume=%ddB,adelay=%d|%d[l%d]'
              % (i, ss, ss + ln, max(fi, 0.005), ln - fo, fo, g, at * 1000, at * 1000, i))
fl.append(''.join('[l%d]' % i for i in range(len(LAYERS))) + 'amix=inputs=%d:normalize=0:duration=longest,'
          'apad,atrim=0:14.5,loudnorm=I=-14:TP=-1.5:LRA=11,afade=t=out:st=14.0:d=0.5[m]' % len(LAYERS))
args += ['-filter_complex', ';'.join(fl), '-map', '[m]', '-ar', '48000', out]
subprocess.run(args, check=True)
print('mix ->', out)
