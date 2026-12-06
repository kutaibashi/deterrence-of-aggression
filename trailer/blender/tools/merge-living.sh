cd "/home/kutaibashi/Desktop/Projects/Operation deterrence aggression/trailer/blender" || exit 1
B="/home/kutaibashi/Desktop/Projects/Blender - Skill/blender/core/bin/blender.mjs"
for m in b1:r24 b11:r19 b8:r18 b9:r18 b4:r09; do
  IFS=: read -r s r <<< "$m"
  echo "=== $s $r"
  node "$B" critics merge --project "shots/$s" --round "shots/$s/rounds/$r" 2>&1 | tail -n 15
  echo "exit ${PIPESTATUS[0]}"
done
