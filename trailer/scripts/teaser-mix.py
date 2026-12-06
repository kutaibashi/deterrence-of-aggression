"""Teaser sound: approved sfx/lib clips placed on the teaser's cuts (Teaser.tsx), no music, no voice.
Layer = (clip, src_start_s, at_s, length_s, gain_dB, fade_in_s, fade_out_s). Master: -14 LUFS-I, <= -1 dBTP."""
import subprocess, sys, os
T = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIB = os.path.join(T, 'sound', 'sfx', 'lib')
LAYERS = [
    # 0-3 s  b1 the frozen front: wind, idling armour, one distant blast
    ('wind-gusts-atacama', 0.0, 0.0, 3.3, 0, 0.4, 0.5),
    ('tank-idle-low', 0.0, 0.0, 3.2, -4, 0.3, 0.4),
    ('boom-distant-city', 0.0, 0.42, 2.9, -3, 0.0, 1.0),
    # 3-5.5 s  b4 the night column: tracked pass + pickup
    ('gen-apc-tracked-pass-s12', 7.09, 3.0, 2.6, 0, 0.15, 0.3),
    ('pickup-dirt-pass', 14.09, 3.0, 2.5, -5, 0.15, 0.3),
    # 5.5-8 s  b8 Homs: the crowd and the horns, cut hard into Saydnaya
    ('crowd-parade-held', 4.62, 5.5, 2.55, 0, 0.1, 0.25),
    ('moto-group-horns', 2.38, 5.5, 2.5, -6, 0.1, 0.25),
    # 8-10 s  b9 Saydnaya: near silence, the cell doors
    ('wind-gusts-atacama', 12.0, 8.0, 2.0, -12, 0.3, 0.3),
    ('gate-lock-a', 0.6, 8.1, 1.9, 0, 0.0, 0.3),
    ('gate-lock-b', 0.0, 8.87, 1.13, -3, 0.0, 0.2),
    # 10-12.5 s  b11 Damascus: fireworks, the crowd, celebratory fire
    ('fireworks-barrage', 1.23, 10.0, 2.5, 0, 0.05, 0.3),
    ('crowd-applause-held', 2.0, 10.0, 2.6, -3, 0.1, 0.3),
    ('gunbed-c', 0.0, 10.2, 2.3, -8, 0.1, 0.3),
    ('burst-e', 0.0, 10.9, 1.6, -6, 0.0, 0.3),
    # 12.5-15 s  the card: one far blast, its tail
    ('boom-far-bsb', 0.0, 12.5, 2.5, 0, 0.0, 1.6),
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
          'apad,atrim=0:15,loudnorm=I=-14:TP=-1.5:LRA=11,afade=t=out:st=14.4:d=0.6[m]' % len(LAYERS))
args += ['-filter_complex', ';'.join(fl), '-map', '[m]', '-ar', '48000', out]
subprocess.run(args, check=True)
print('mix ->', out)
