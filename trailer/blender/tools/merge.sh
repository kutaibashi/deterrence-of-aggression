cd "/home/kutaibashi/Desktop/Projects/Operation deterrence aggression/trailer/blender" || exit 1
B="/home/kutaibashi/Desktop/Projects/Blender - Skill/blender/core/bin/blender.mjs"
for m in b1:r23 b11:r18 b6:r11 b8:r17 b9:r17 b4:r08; do
  IFS=: read -r s r <<< "$m"
  echo "=== $s $r"
  node "$B" critics merge --project "shots/$s" --round "shots/$s/rounds/$r" 2>&1 | tail -n 15
  echo "exit ${PIPESTATUS[0]}"
done
