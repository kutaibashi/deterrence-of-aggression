P="/home/kutaibashi/Desktop/Projects/Operation deterrence aggression/trailer/blender/shots"
O="/home/kutaibashi/Desktop/Projects/Operation deterrence aggression/trailer/previews/camera-moves"
for m in b1:r23:tanks b11:r18:damascus b6:r11:hama-norias b8:r17:homs b9:r17:saydnaya b4:r08:aleppo-citadel; do
  IFS=: read -r s r n <<< "$m"
  nice -n 15 ffmpeg -v error -y -framerate 30 -i "$P/$s/rounds/$r/plate/frames/%04d.png" -vf "scale=1080:1080:flags=lanczos,format=yuv420p" -c:v libx264 -crf 18 -preset medium -movflags +faststart "$O/$s-$n.mp4" && echo "$s ok"
done
