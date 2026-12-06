"""Link delivered Blender plates into trailer/public/plates/<id>/ as 0001.png… (the edit's numbering)."""
import os, sys
T = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MAP = {'b1': 'b1-cold-open', 'b4': 'b4-aleppo', 'b6': 'b6-hama', 'b8': 'b8-homs', 'b9': 'b9-saydnaya', 'b11': 'b11-damascus'}
for shot in sys.argv[1:]:
    deliver = os.path.join(T, 'blender', 'shots', shot, 'deliver')
    src = [d for d in os.listdir(deliver) if d.endswith('-plate')][0]
    src = os.path.join(deliver, src)
    out = os.path.join(T, 'public', 'plates', MAP[shot])
    os.makedirs(out, exist_ok=True)
    frames = sorted(f for f in os.listdir(src) if f[:4].isdigit() and f.endswith('.png'))
    for i, f in enumerate(frames):
        dst = os.path.join(out, '%04d.png' % (i + 1))
        if os.path.lexists(dst):
            os.remove(dst)
        os.link(os.path.join(src, f), dst)  # hard link: Remotion does not follow symlinks out of public/
    print(shot, len(frames), '->', out)
