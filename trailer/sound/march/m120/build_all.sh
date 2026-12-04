#!/bin/bash
# Round 9 OST candidates: whole ACE covers of the 120 BPM guide + klankbeeld boots (build_120.py).
cd "/home/kutaibashi/Desktop/Projects/Operation deterrence aggression/trailer/sound/march" || exit 1
B=/home/kutaibashi/Desktop/Projects/Sound-Skill/crafting-sound/bin/crafting-sound
T=../acestep/takes9
"$B" run analysis build_120.py --take "$T/cov-st30-n10p-s8.wav" --tempo 120.0 --phase 0.005 --boots-db -8 --out m120/ost-s8.wav 2>&1 | grep -v Warn | tail -1
"$B" run analysis build_120.py --take "$T/cov-st30-n10p-s4.wav" --tempo 119.95 --phase 0.495 --boots-db -8 --out m120/ost-s4.wav 2>&1 | grep -v Warn | tail -1
"$B" run analysis build_120.py --take "$T/cov-st30-n10p-s2.wav" --tempo 120.0 --phase 0.025 --boots-db -8 --out m120/ost-s2.wav 2>&1 | grep -v Warn | tail -1
"$B" run analysis build_120.py --take "$T/cov-st30-n10p-s8.wav" --tempo 120.0 --phase 0.005 --boots-db -4 --hall --out m120/ost-s8-loudboots.wav 2>&1 | grep -v Warn | tail -1
