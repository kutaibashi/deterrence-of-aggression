"""Append the r-motion block (geometry axis) to a shot's scene.py. Usage: python3 addanim.py <shotdir> <last> [norias]"""
import sys

shot, last = sys.argv[1], int(sys.argv[2])
norias = len(sys.argv) > 3 and sys.argv[3] == 'norias'
p = shot + '/scene.py'
s = open(p).read()
if '# r-motion' in s:
    sys.exit(shot + ': already has r-motion')
calls = '    animate.wave_flags(%d)\n' % last
if norias:
    calls += '    animate.turn_norias(%d, sign=-1.0)   # bottoms move west, with the Orontes through Hama\n' % last
s += ('\n\n# r-motion (owner 2026-12-05: "make the norias turn and the flags wave too"): frames 0-%d; frame 0 is the\n'
      '# still as built. Flag builders are wrapped at import so each flag can be rebuilt with its phase moved on.\n'
      'import animate  # noqa: E402\n\n'
      'animate.record_flags(tw, td)\n'
      '_build_camera = build\n\n\n'
      'def build(spec, ctx):\n'
      '    _build_camera(spec, ctx)\n' % last) + calls
open(p, 'w').write(s)
print(shot, 'r-motion added, last frame', last, 'norias' if norias else '')
