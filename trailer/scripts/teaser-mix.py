"""Teaser sound: approved sfx/lib clips placed on the teaser's cuts (Teaser.tsx), no music, no voice.
Layer = (clip, src_start_s, at_s, length_s, gain_dB, fade_in_s, fade_out_s). Master: -14 LUFS-I, <= -1 dBTP."""
import subprocess, sys, os
T = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIB = os.path.join(T, 'sound', 'sfx', 'lib')
LAYERS = [
    # 0-4 s  «أربعُ سنوات...» then the frozen front: wind, a far blast on the words, idling armour,
    # and the close blast at 3.6 s that shakes the frame and dips to black (Teaser.tsx shakeAt 108)
    ('wind-gusts-atacama', 0.0, 0.0, 4.0, -4, 0.3, 0.4),
    ('boom-distant-city', 0.7, 0.0, 3.0, -5, 0.0, 1.2),
    ('tank-idle-low', 0.0, 1.0, 2.6, -5, 0.3, 0.3),
    ('boom-far-bsb', 0.0, 3.6, 1.4, 0, 0.0, 0.8),
    # 4-8 s  the date over the dark column: the engine starts, its revs light the shot, the column passes
    ('tank-startup-revs', 0.5, 4.0, 2.4, -2, 0.1, 0.5),
    ('gen-apc-tracked-pass-s12', 7.19, 5.5, 2.5, 0, 0.1, 0.2),
    ('pickup-dirt-pass', 14.19, 5.5, 2.5, -6, 0.1, 0.2),
    # 8-10.2 s  the twelve days over the cities: a rising dive, cut dead at 10.2
    ('gen-fpv-dive-s12', 0.0, 8.0, 2.2, -2, 0.15, 0.03),
    # 10.2-12.2 s  Saydnaya out of silence: the cell doors
    ('wind-gusts-atacama', 12.0, 10.2, 2.0, -14, 0.4, 0.3),
    ('gate-lock-a', 0.4, 10.6, 1.6, 0, 0.0, 0.3),
    ('gate-lock-b', 0.0, 11.3, 0.9, -3, 0.0, 0.2),
    # 12.2-13.2 s  «حتى دمشق.»: one far shot and its echo
    ('single-h', 0.0, 12.3, 0.9, -8, 0.0, 0.3),
    # 13.2-18 s  Damascus bursts in on a firework (shake 396), the title lands over the celebration
    ('fireworks-barrage', 1.6, 13.2, 4.8, 0, 0.02, 1.4),
    ('crowd-applause-held', 2.0, 13.2, 4.6, -3, 0.08, 1.4),
    ('gunbed-c', 0.0, 13.4, 3.6, -8, 0.1, 1.0),
    ('burst-e', 0.0, 14.1, 1.6, -6, 0.0, 0.3),
    ('boom-far-bsb', 0.0, 15.6, 2.4, -4, 0.0, 1.8),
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
