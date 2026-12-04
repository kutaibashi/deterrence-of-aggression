#!/bin/bash
# Route 2 SFX (generated) with MOSS-SoundEffect v2.0, only for categories with no usable real recording.
# Each call: 4 seeds; outputs sfx/gen/<name>-s<seed>.wav + <name>.json (prompt, seeds, settings, model revision).
cd "/home/kutaibashi/Desktop/Projects/Operation deterrence aggression/trailer/sound/sfx/gen" || exit 1
CS=/home/kutaibashi/Desktop/Projects/Sound-Skill/crafting-sound/bin/crafting-sound
G=/home/kutaibashi/Desktop/Projects/Sound-Skill/crafting-sound/engines/moss-sfx/generate.py
NEG="music, speech, voices, singing, beeps"
gen() { # name seconds prompt
  "$CS" run moss-sfx "$G" --out "/home/kutaibashi/Desktop/Projects/Operation deterrence aggression/trailer/sound/sfx/gen/$1.wav" \
    --seconds "$2" --seed 11 --seed 12 --seed 13 --seed 14 --negative "$NEG" "$3" 2>&1 | grep -v -i warn | tail -2
}
gen apc-tracked-pass 14 "a tracked armoured personnel carrier drives past on a dirt road outdoors, heavy diesel engine roar, clanking metal tracks, rumble approaching then receding, field recording"
gen apc-tracked-idle 12 "a tracked armoured vehicle idling outdoors, heavy diesel engine rumble, occasional metallic track clanks, distant, field recording"
gen tank-track-squeal 10 "close tank tracks squealing and clanking as a heavy tank slowly turns on concrete, metal track links grinding, engine low in the background, outdoors"
