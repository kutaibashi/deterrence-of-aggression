#!/usr/bin/env bash
# Render the six living-diorama plates one after another (cheapest first), then G3 check, clay and control views.
cd "/home/kutaibashi/Desktop/Projects/Operation deterrence aggression/trailer/blender" || exit 1
B="/home/kutaibashi/Desktop/Projects/Blender - Skill/blender/core/bin/blender.mjs"
for m in b1:r24:239:r23 b11:r19:149:r18 b6:r12:119:r11 b8:r18:179:r17 b9:r18:179:r17 b4:r09:179:r08; do
  IFS=: read -r s r last before <<< "$m"
  echo "== $s $r render start $(date +%T)"
  node "$B" render --project "shots/$s" --scene "shots/$s/scene.py" --spec "shots/$s/spec.json" \
    --out "shots/$s/rounds/$r" --axis geometry --preset video-frame --frames "0-$last" --plate png 2>&1 | tail -2
  rc=${PIPESTATUS[0]}; echo "== $s render exit $rc $(date +%T)"; [ "$rc" = 0 ] || continue
  node "$B" check --round "shots/$s/rounds/$r" --before "shots/$s/rounds/$before" 2>&1 | tail -3
  echo "== $s check exit ${PIPESTATUS[0]}"
  node "$B" render --project "shots/$s" --scene "shots/$s/scene.py" --spec "shots/$s/spec.json" \
    --out "shots/$s/rounds/$r" --clay 2>&1 | tail -1
  node "$B" render --project "shots/$s" --scene "shots/$s/scene.py" --spec "shots/$s/spec.json" \
    --out "shots/$s/rounds/$r" --control 2>&1 | tail -1
  echo "== $s clay+control done $(date +%T)"
done
echo "ALL DONE $(date +%T)"
