cd "/home/kutaibashi/Desktop/Projects/Operation deterrence aggression/trailer/blender" || exit 1
B="/home/kutaibashi/Desktop/Projects/Blender - Skill/blender/core/bin/blender.mjs"
for s in b1 b11 b8 b9 b4 b6; do
  setsid nohup node "$B" review --project "shots/$s" > "build/review-$s.log" 2>&1 < /dev/null &
done
