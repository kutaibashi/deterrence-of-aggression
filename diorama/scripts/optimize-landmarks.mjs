// Compresses the trailer's detailed landmarks (blender/build_detailed_landmarks.py -> blender/build/landmarks) into
// public/landmarks with glTF-Transform: meshopt geometry (quantised), no textures. Scene-graph changes are switched
// off so the LOD0 node, the gate leaves and the stone / light materials survive by name.
// Run from diorama/: node scripts/optimize-landmarks.mjs
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'blender', 'build', 'landmarks');
const out = join(root, 'public', 'landmarks');
const cli = join(root, 'node_modules', '.bin', 'gltf-transform');
mkdirSync(out, { recursive: true });

const files = readdirSync(src).filter((f) => f.endsWith('.glb')).sort();
if (!files.length) throw new Error(`no GLBs in ${src}; run blender/build_detailed_landmarks.py first`);
for (const f of files) {
    const args = ['optimize', join(src, f), join(out, f),
        '--compress', 'meshopt', '--texture-compress', 'false',
        '--flatten', 'false', '--join', 'false', '--instance', 'false', '--palette', 'false',
        '--simplify', 'false'];
    const r = spawnSync(cli, args, { stdio: ['ignore', 'ignore', 'inherit'] });
    if (r.status !== 0) throw new Error(`gltf-transform failed on ${f}`);
    console.log(`optimized ${f}`);
}
