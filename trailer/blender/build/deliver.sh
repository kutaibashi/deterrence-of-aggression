cd "/home/kutaibashi/Desktop/Projects/Operation deterrence aggression/trailer/blender" || exit 1
B="/home/kutaibashi/Desktop/Projects/Blender - Skill/blender/core/bin/blender.mjs"
for m in b6:r13 b11:r19 b9:r18; do
  IFS=: read -r s r <<< "$m"
  echo "=== $s $r"
  node "$B" deliver plate --project "shots/$s" --round "shots/$s/rounds/$r" 2>&1 | tail -n 6
  echo "exit ${PIPESTATUS[0]}"
done
