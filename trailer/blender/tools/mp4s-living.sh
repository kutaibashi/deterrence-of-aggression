P="/home/kutaibashi/Desktop/Projects/Operation deterrence aggression/trailer/blender/shots"
O="/home/kutaibashi/Desktop/Projects/Operation deterrence aggression/trailer/previews/living"
for m in b1:r24:tanks b11:r19:damascus b8:r18:homs b9:r18:saydnaya b4:r09:aleppo-citadel; do
  IFS=: read -r s r n <<< "$m"
  nice -n 15 ffmpeg -v error -y -framerate 30 -i "$P/$s/rounds/$r/plate/frames/%04d.png" -vf "scale=1080:1080:flags=lanczos,format=yuv420p" -c:v libx264 -crf 18 -preset medium -movflags +faststart "$O/$s-$n.mp4" && echo "$s ok"
done
