"""Trailer sound (owner 2026-12-06: "make it with the same standards" as the teaser, "remove the music and voice over"):
approved sfx/lib clips only, placed on the trailer's frames (timeline.ts: BLASTS, DAYS, TITLES, FREE). No music, no voice.
Quiet where the picture is still or solemn (the frozen board, Saydnaya, the turn) so the blasts and titles hit.
Crowd and fireworks only where celebration is on screen (Damascus, the freed country), never over a title card alone.
Layer and master: scripts/sfxmix.py. Seconds = frame / 30."""
import sys
from sfxmix import mix

F = lambda n: n / 30.0

LAYERS = [
    # 0-5.7 s  the frozen board (0-170): wind and a tank idling far off, nothing else
    ('wind-gusts-atacama', 0.0, 0.0, 5.8, -15, 0.3, 0.6),
    ('tank-idle-low', 0.0, 0.3, 5.3, -20, 0.6, 0.8),
    # 5.7-7.75 s  the board comes alive (170): engines start, drones approach unseen; cut dead before the break
    ('tank-startup-revs', 1.2, F(170), 2.1, -7, 0.1, 0.05),
    ('fpv-flyby-a', 1.21, F(176), 1.9, -3, 0.7, 0.02),
    ('fpv-flyby-b', 0.54, F(182), 1.7, -8, 0.7, 0.02),
    # 8 s  the break (240): a near blast and a far one stacked; a gun bed under «حتى فجرِ السابعِ والعشرين»
    ('boom-far-bsb', 0.0, F(240), 2.0, 2, 0.0, 1.2),
    ('boom-distant-city', 1.1, F(240), 2.6, 0, 0.0, 1.6),
    ('gunbed-a', 0.0, F(252), 3.6, -16, 0.6, 0.5),
    # 12-16 s  days 1, 2, 3 (360, 400, 440): each cut on a hit, a gun bed under the run
    ('burst-a', 0.0, F(360), 1.19, -2, 0.0, 0.3),
    ('burst-b', 0.0, F(400), 1.38, -2, 0.0, 0.3),
    ('boom-far-bsb', 0.0, F(440), 1.33, 0, 0.0, 0.5),
    ('gunbed-b', 0.0, F(360), 4.0, -14, 0.1, 0.3),
    # 16-22 s  Aleppo (480): the title lands (490), a column rolls past under «في ثلاثةِ أيّامٍ، عادت حلب»
    ('boom-distant-city', 1.13, F(490), 2.2, 1, 0.0, 1.4),
    ('gen-apc-tracked-pass-s12', 6.0, F(500), 5.5, -9, 0.6, 0.8),
    # 22-26 s  days 4, 6, 9 (660, 700, 740)
    ('burst-c', 0.0, F(660), 1.33, -2, 0.0, 0.4),
    ('burst-d', 0.0, F(700), 1.33, -2, 0.0, 0.4),
    ('burst-e', 0.0, F(740), 1.33, -2, 0.0, 0.4),
    ('gunbed-a', 4.0, F(660), 4.0, -14, 0.1, 0.3),
    # 26-30 s  Hama (780): the title lands (790), tanks idle under the noria
    ('boom-far-bsb', 0.0, F(790), 2.0, 1, 0.0, 1.3),
    ('tank-idle', 0.0, F(800), 3.6, -15, 0.5, 0.6),
    # 30-34 s  days 9, 10, 11 (900, 940, 980)
    ('burst-f', 0.0, F(900), 1.33, -2, 0.0, 0.4),
    ('burst-g', 0.0, F(940), 1.29, -2, 0.0, 0.4),
    ('burst-h', 0.0, F(980), 1.33, -2, 0.0, 0.4),
    ('gunbed-b', 4.5, F(900), 4.0, -14, 0.1, 0.3),
    # 34-40 s  Homs (1020): the title lands (1030), pickups roll in under «عاصمةُ الثورة»
    ('boom-distant-city', 1.13, F(1030), 2.2, 0, 0.0, 1.4),
    ('pickup-dirt-pass', 12.5, F(1045), 4.8, -10, 0.6, 0.8),
    # 40-46 s  Saydnaya (1200): almost nothing; the title lands as a prison gate (gate-lock-a hits at 1.10 s in),
    # a second gate under «ظنّ السوريّون»
    ('wind-strong-gust', 2.0, F(1200), 6.0, -20, 0.4, 0.8),
    ('gate-lock-a', 1.05, F(1210) - 0.03, 2.6, -2, 0.0, 1.2),
    ('gate-lock-b', 0.45, F(1300) - 0.06, 2.4, -6, 0.0, 1.0),
    # 46-52 s  day 12 (1380): the last day hits hardest; the far echo rolls; two more hits on the cuts
    ('boom-far-bsb', 0.0, F(1380), 2.0, 2, 0.0, 1.0),
    ('burst-far-echo', 0.0, F(1380), 4.0, -4, 0.0, 1.5),
    ('burst-a', 0.0, F(1440), 1.19, -3, 0.0, 0.3),
    ('burst-c', 0.0, F(1500), 1.6, -3, 0.0, 0.5),
    ('apc-rev-pullaway', 2.0, F(1390), 5.6, -13, 0.8, 0.8),
    # 52-57 s  Damascus at dawn (1560): fireworks on screen, the title lands (1570), the crowd far off under them
    ('fireworks-barrage', 0.0, F(1560), 5.8, -7, 0.2, 0.6),
    ('boom-distant-city', 1.13, F(1570), 2.0, 0, 0.0, 1.2),
    ('crowd-parade-held', 4.0, F(1590), 4.2, -15, 1.0, 0.6),
    # 57-60 s  «سوريا حرّة» (1716): the biggest hit, two blasts stacked; fireworks far off after it
    ('boom-far-bsb', 0.0, F(1716), 2.0, 4, 0.0, 1.2),
    ('boom-distant-city', 1.13, F(1716), 2.6, 3, 0.0, 1.6),
    ('fireworks-distant', 0.0, F(1730), 2.4, -13, 0.6, 0.8),
    # 60-68 s  the turn (1800): the board in your hands; quiet, the celebration far away
    ('fireworks-sparse', 2.0, F(1800), 8.0, -22, 1.0, 2.0),
    ('wind-gusts-atacama', 8.0, F(1800), 8.0, -22, 1.0, 2.0),
    # 68-70 s  the end card (2040): one far blast, its tail
    ('boom-far-bsb', 0.0, F(2040), 2.0, -1, 0.0, 1.6),
]
# a lower limiter ceiling than the teaser's: this denser mix overshoots between samples (true peak) at 0.76
mix(LAYERS, sys.argv[1], 70, limit=0.66, rounds=6)
