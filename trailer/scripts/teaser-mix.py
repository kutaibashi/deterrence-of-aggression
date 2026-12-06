"""Teaser sound: approved sfx/lib clips placed on the teaser's cuts (Teaser.tsx), no music, no voice.
Layer = (clip, src_start_s, at_s, length_s, gain_dB, fade_in_s, fade_out_s). Master: -14 LUFS-I, <= -1 dBTP."""
import subprocess, sys, os
T = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIB = os.path.join(T, 'sound', 'sfx', 'lib')
LAYERS = [
    # 0-1.5 s  card «أربعُ سنوات...»: wind, one far blast as the words land
    ('wind-gusts-atacama', 0.0, 0.0, 4.2, -4, 0.3, 0.6),
    ('boom-distant-city', 0.7, 0.0, 3.4, -4, 0.0, 1.2),
    # 1.5-4 s  b1 the frozen front: idling armour
    ('tank-idle-low', 0.0, 1.5, 2.6, -4, 0.2, 0.3),
    # 4-5.5 s  card «حتى فجرِ 27 تشرين الثاني»: an engine starts under the words, its revs peak on the cut
    ('tank-startup-revs', 0.5, 4.0, 2.4, -2, 0.1, 0.5),
    # 5.5-8 s  b4 the night column
    ('gen-apc-tracked-pass-s12', 7.19, 5.5, 2.5, 0, 0.1, 0.25),
    ('pickup-dirt-pass', 14.19, 5.5, 2.5, -6, 0.1, 0.25),
    # 8-10 s  card, the counter 1 -> 12: a rising dive, cut dead on 10.0
    ('gen-fpv-dive-s12', 0.0, 8.0, 2.0, -2, 0.2, 0.03),
    # 10-12 s  b9 Saydnaya: near silence, the cell doors
    ('wind-gusts-atacama', 12.0, 10.0, 2.0, -14, 0.3, 0.3),
    ('gate-lock-a', 0.4, 10.2, 1.8, 0, 0.0, 0.3),
    ('gate-lock-b', 0.0, 10.95, 1.05, -3, 0.0, 0.2),
    # 12-13 s  card «حتى دمشق.»: one far shot and its echo
    ('single-h', 0.0, 12.15, 0.85, -8, 0.0, 0.3),
    # 13-15.5 s  b11 Damascus: fireworks, the crowd, celebratory fire
    ('fireworks-barrage', 1.23, 13.0, 2.5, 0, 0.03, 0.3),
    ('crowd-applause-held', 2.0, 13.0, 2.6, -3, 0.08, 0.3),
    ('gunbed-c', 0.0, 13.2, 2.3, -8, 0.1, 0.3),
    ('burst-e', 0.0, 13.9, 1.6, -6, 0.0, 0.3),
    # 15.5-18 s  «ردع العدوان · غدًا»: one far blast, its tail
    ('boom-far-bsb', 0.0, 15.6, 2.4, 0, 0.0, 1.8),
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
          'apad,atrim=0:18,loudnorm=I=-14:TP=-1.5:LRA=11,afade=t=out:st=17.4:d=0.6[m]' % len(LAYERS))
args += ['-filter_complex', ';'.join(fl), '-map', '[m]', '-ar', '48000', out]
subprocess.run(args, check=True)
print('mix ->', out)
