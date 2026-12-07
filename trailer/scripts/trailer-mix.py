"""Trailer sound, v4 (the product trailer, timeline.ts): approved sfx/lib clips only, no music, no voice.
The hook (the board's replay) sits on a far battle; the name lands with the biggest hit; the three features on the
phone sit on a quiet room, a far blast marking each new number; one hit on each landmark cut (Saydnaya's a prison gate);
quiet under the devices; one far blast on the address. Layer and master: scripts/sfxmix.py. Seconds = frame / 30."""
import sys
from sfxmix import mix

F = lambda n: n / 30.0

LAYERS = [
    # 0-4 s  the hook: the whole country turning green; a far battle, a blast on the first frame
    ('boom-distant-city', 1.13, 0.0, 2.6, -1, 0.0, 1.6),
    ('gunbed-a', 0.0, 0.0, 4.0, -17, 0.05, 0.6),
    ('burst-far-echo', 0.0, 1.9, 2.0, -12, 0.0, 0.8),
    # 4-7 s  the name over the Citadel (124): the biggest hit
    ('boom-far-bsb', 0.0, F(124), 2.4, 3, 0.0, 1.4),
    ('boom-distant-city', 1.13, F(124), 2.8, 2, 0.0, 1.8),
    ('wind-strong-gust', 2.0, F(126), 3.0, -22, 0.3, 0.8),
    # 7-33 s  the three features on the phone: a quiet room, a far blast on each new number (215, 485, 755)
    ('wind-gusts-atacama', 0.0, F(215), 26.5, -23, 0.8, 0.8),
    ('gen-apc-tracked-idle-s13', 0.0, F(220), 9.0, -24, 1.0, 1.2),
    ('boom-far-bsb', 0.0, F(215), 2.0, -6, 0.0, 1.4),
    ('boom-far-bsb', 0.0, F(485), 2.0, -6, 0.0, 1.4),
    ('boom-far-bsb', 0.0, F(755), 2.0, -6, 0.0, 1.4),
    # 33-41 s  the landmarks: a hit on each cut; Saydnaya lands as a prison gate (gate-lock-a hits 1.10 s in)
    ('boom-distant-city', 1.13, F(995), 2.0, 0, 0.0, 1.2),
    ('tank-idle', 0.0, F(1000), 2.0, -17, 0.3, 0.4),
    ('boom-far-bsb', 0.0, F(1055), 2.0, 0, 0.0, 1.2),
    ('pickup-dirt-pass', 12.5, F(1058), 1.9, -14, 0.3, 0.5),
    ('wind-strong-gust', 2.0, F(1115), 2.0, -20, 0.2, 0.5),
    ('gate-lock-a', 1.05, F(1115) - 0.03, 2.0, -2, 0.0, 0.9),
    ('boom-distant-city', 1.13, F(1175), 2.2, 1, 0.0, 1.4),
    # 41-49 s  the phone and the laptop: quiet
    ('wind-gusts-atacama', 18.0, F(1235), 8.0, -23, 1.0, 1.5),
    # 49-54 s  the address (1475): one far blast, its tail
    ('boom-far-bsb', 0.0, F(1475), 2.0, -1, 0.0, 1.6),
]
# a lower limiter ceiling than the teaser's: denser mixes overshoot between samples (true peak) at 0.76
mix(LAYERS, sys.argv[1], 54, limit=0.66, rounds=6)
