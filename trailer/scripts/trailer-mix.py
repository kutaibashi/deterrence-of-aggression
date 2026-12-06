"""Trailer sound, v3 (the product trailer, timeline.ts): approved sfx/lib clips only, no music, no voice.
Hits on the hook, the city titles and «سوريا حرّة»; the phone screens sit on a quiet room so the words read; crowd and
fireworks only where a celebration is on screen (Aleppo's on the board, Damascus, the finale).
Layer and master: scripts/sfxmix.py. Seconds = frame / 30."""
import sys
from sfxmix import mix

F = lambda n: n / 30.0

LAYERS = [
    # 0-3 s  the hook: Damascus at dawn, a blast on the first frame, fireworks
    ('boom-distant-city', 1.13, 0.0, 2.6, 1, 0.0, 1.6),
    ('fireworks-barrage', 0.0, 0.0, 3.1, -8, 0.05, 0.5),
    # 3-8 s  the phone, day 1: the room, an engine turning over far off
    ('wind-gusts-atacama', 0.0, F(90), 5.2, -20, 0.5, 0.6),
    ('tank-startup-revs', 1.2, F(100), 4.0, -14, 0.4, 0.8),
    # 8-14 s  Aleppo (plate): the title lands (250), a column rolls under «في ثلاثةِ أيّامٍ»
    ('boom-distant-city', 1.13, F(250), 2.2, 0, 0.0, 1.4),
    ('gen-apc-tracked-pass-s12', 6.0, F(240), 6.0, -9, 0.3, 0.8),
    # 14-19 s  Aleppo on the board: its celebration, far off
    ('crowd-parade-held', 4.0, F(430), 4.6, -16, 0.6, 0.8),
    ('fireworks-sparse', 2.0, F(460), 3.6, -16, 0.5, 0.8),
    # 19-23 s  Hama (plate): the title lands (580), tanks idle under the noria
    ('boom-far-bsb', 0.0, F(580), 2.0, 1, 0.0, 1.3),
    ('tank-idle', 0.0, F(586), 3.4, -15, 0.4, 0.6),
    # 23-34 s  the phone: tap a town, search: a quiet room
    ('wind-gusts-atacama', 6.0, F(690), 11.0, -22, 0.8, 0.8),
    # 34-40 s  Homs (plate): the title lands (1030), pickups roll in under «عاصمةُ الثورة»
    ('boom-distant-city', 1.13, F(1030), 2.2, 0, 0.0, 1.4),
    ('pickup-dirt-pass', 12.5, F(1045), 4.8, -10, 0.6, 0.8),
    # 40-46 s  Saydnaya: almost nothing; the title lands as a prison gate (gate-lock-a hits 1.10 s in), a second gate
    ('wind-strong-gust', 2.0, F(1200), 6.0, -20, 0.4, 0.8),
    ('gate-lock-a', 1.05, F(1210) - 0.03, 2.6, -2, 0.0, 1.2),
    ('gate-lock-b', 0.45, F(1300) - 0.06, 2.4, -6, 0.0, 1.0),
    # 46-48.5 s  Damascus (plate): fireworks on screen, the title lands (1385)
    ('fireworks-barrage', 4.0, F(1380), 2.6, -8, 0.1, 0.5),
    ('boom-distant-city', 1.13, F(1385), 2.0, 0, 0.0, 1.2),
    # 48.5-56.5 s  the board's finale on the phone: far fireworks; «سوريا حرّة» (1655) the biggest hit
    ('fireworks-distant', 0.0, F(1460), 5.5, -16, 0.8, 0.8),
    ('boom-far-bsb', 0.0, F(1655), 2.0, 4, 0.0, 1.2),
    ('boom-distant-city', 1.13, F(1655), 2.6, 3, 0.0, 1.6),
    # 56.5-64.5 s  the phone and the laptop: quiet, the celebration far away
    ('fireworks-sparse', 8.0, F(1700), 8.0, -22, 1.0, 2.0),
    ('wind-gusts-atacama', 18.0, F(1700), 8.0, -22, 1.0, 2.0),
    # 64.5-70 s  the end card (1935): one far blast, its tail
    ('boom-far-bsb', 0.0, F(1935), 2.0, -1, 0.0, 1.6),
]
# a lower limiter ceiling than the teaser's: denser mixes overshoot between samples (true peak) at 0.76
mix(LAYERS, sys.argv[1], 70, limit=0.66, rounds=6)
