"""Teaser sound: approved sfx/lib clips placed on the teaser's cuts (Teaser.tsx), no music, no voice.
Layer and master: scripts/sfxmix.py."""
import sys
from sfxmix import mix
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
mix(LAYERS, sys.argv[1], 15)
