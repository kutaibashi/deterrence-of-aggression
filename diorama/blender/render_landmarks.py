"""Approval stills of the landmark GLBs (Cycles, OptiX, headless), in render_models.py's studio.

    ~/.local/bin/blender -b --factory-startup --python-exit-code 2 \
        -P diorama/blender/render_landmarks.py -- --in diorama/blender/build/raw \
        --out diorama/blender/renders/landmarks [--only citadel]

Per landmark: <name>.png (3/4 front, 768 px), <name>-board.png (from the board's camera: from the south, 50 degrees
down), <name>-top.png (straight down: the plan, which must read at table scale) and <name>-lod1.png.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from render_models import render  # noqa: E402

NAMES = ['citadel', 'norias', 'clock', 'umayyad', 'omari', 'saydnaya', 'idlib']


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    src, out, only = 'diorama/blender/build/raw', 'diorama/blender/renders/landmarks', None
    for i, a in enumerate(argv):
        if a == '--in':
            src = argv[i + 1]
        elif a == '--out':
            out = argv[i + 1]
        elif a == '--only':
            only = argv[i + 1].split(',')
    os.makedirs(out, exist_ok=True)
    for name in NAMES:
        if only and name not in only:
            continue
        glb = os.path.abspath(os.path.join(src, f'{name}.glb'))
        o = lambda suffix: os.path.abspath(os.path.join(out, f'{name}{suffix}.png'))
        render(glb, o(''), 0, 'cccccc', 768, 28.0, -35.0)
        render(glb, o('-board'), 0, 'cccccc', 512, 50.0, 0.0)
        render(glb, o('-top'), 0, 'cccccc', 512, 89.0, 0.0)
        render(glb, o('-lod1'), 1, 'cccccc', 384, 32.0, -35.0)


main()
