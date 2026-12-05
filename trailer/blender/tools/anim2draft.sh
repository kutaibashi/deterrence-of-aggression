#!/usr/bin/env bash
# anim2draft.sh <shot> <last> <step> <round> [size]: scratch copy, small square plate, every <step>th frame
# rendered (the rest pre-filled with black stand-ins the plate resume skips), then an MP4 of the rendered frames.
s=$1; last=$2; step=$3; r=$4; size=${5:-540}
P="/home/kutaibashi/Desktop/Projects/Operation deterrence aggression/trailer"
B="/home/kutaibashi/Desktop/Projects/Blender - Skill/blender/core/bin/blender.mjs"
cd "$P/blender" || exit 1
o="build/mc-$s-anim2"
mkdir -p "$o"
rsync -a --exclude rounds --exclude deliver --exclude 'decisions*' --exclude .blender-render "shots/$s/" "$o/"
python3 - "$o/spec.json" "$size" <<'PY'
import json, sys
p, n = sys.argv[1], int(sys.argv[2])
d = json.load(open(p))
d['video']['widthPx'] = n
d['video']['heightPx'] = n
json.dump(d, open(p, 'w'), indent=1)
PY
fd="$o/rounds/$r/plate/frames"
mkdir -p "$fd"
ffmpeg -loglevel error -y -f lavfi -i "color=c=black:s=${size}x${size}" -frames:v 1 -pix_fmt rgb24 "$o/stand-in.png"
for ((f=0; f<=last; f++)); do
  if (( f % step != 0 && f != last )); then cp "$o/stand-in.png" "$fd/$(printf %04d $f).png"; fi
done
t0=$(date +%s)
node "$B" render --project "$o" --scene "$o/scene.py" --spec "$o/spec.json" --out "$o/rounds/$r" --baseline \
  --preset video-frame --frames "0-$last" --plate png > "$o/rounds/$r.log" 2>&1
rc=$?
t1=$(date +%s)
echo "render exit $rc in $((t1 - t0)) s"
grep -h "ANIM2\|Error\|Traceback" "$o/rounds/$r.log" | head -20
seq="$o/rounds/$r/seq"
mkdir -p "$seq"
n=0
for ((f=0; f<=last; f++)); do
  if (( f % step == 0 || f == last )); then cp "$fd/$(printf %04d $f).png" "$seq/$(printf %04d $n).png"; n=$((n+1)); fi
done
fps=$(( 30 / step ))
ffmpeg -loglevel error -y -framerate "$fps" -i "$seq/%04d.png" -c:v libx264 -pix_fmt yuv420p -crf 18 "$P/previews/motion-drafts/$s.mp4"
echo "mp4 $P/previews/motion-drafts/$s.mp4 ($n frames at $fps fps)"
