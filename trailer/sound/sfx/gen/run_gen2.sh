#!/bin/bash
# Route 2, batch 2: FPV dive (no real recording under the licence rules).
cd "/home/kutaibashi/Desktop/Projects/Operation deterrence aggression/trailer/sound/sfx/gen" || exit 1
CS=/home/kutaibashi/Desktop/Projects/Sound-Skill/crafting-sound/bin/crafting-sound
G=/home/kutaibashi/Desktop/Projects/Sound-Skill/crafting-sound/engines/moss-sfx/generate.py
NEG="music, speech, voices, singing, beeps, explosion"
gen() {
  "$CS" run moss-sfx "$G" --out "/home/kutaibashi/Desktop/Projects/Operation deterrence aggression/trailer/sound/sfx/gen/$1.wav" \
    --seconds "$2" --seed 11 --seed 12 --seed 13 --seed 14 --negative "$NEG" "$3" 2>&1 | grep -v -i warn | tail -2
}
gen fpv-dive 7 "a small FPV racing quadcopter drone dives fast toward the microphone, high-pitched propeller buzz rising in pitch and getting louder, motors screaming at full throttle, outdoors"
gen fpv-dive-pass 8 "an FPV racing drone swoops down and screams past very close overhead at full throttle, sharp propeller whine with doppler shift, outdoors, field recording"
