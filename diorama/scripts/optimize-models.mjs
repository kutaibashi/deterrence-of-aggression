// Compresses the raw Blender GLBs (blender/build/raw) into public/models with glTF-Transform:
// meshopt geometry, WebP textures (there are none today). Scene-graph changes are switched off so
// the LOD0 / LOD1 nodes and the paint / metal / glass / light materials survive by name.
// Run from diorama/: node scripts/optimize-models.mjs   (after blender/build_models.py)
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// --src <dir> (from diorama/): another folder of raw GLBs, e.g. blender/build/raw-detail (build_detailed_t55.py).
const si = process.argv.indexOf('--src');
const src = si > 0 ? join(root, process.argv[si + 1]) : join(root, 'blender', 'build', 'raw');
const out = join(root, 'public', 'models');
const cli = join(root, 'node_modules', '.bin', 'gltf-transform');
mkdirSync(out, { recursive: true });

const files = readdirSync(src).filter((f) => f.endsWith('.glb')).sort();
if (!files.length) throw new Error(`no GLBs in ${src}; run blender/build_models.py first`);
for (const f of files) {
    const args = ['optimize', join(src, f), join(out, f),
        '--compress', 'meshopt', '--texture-compress', 'webp', '--texture-size', '512',
        '--flatten', 'false', '--join', 'false', '--instance', 'false', '--palette', 'false',
        '--simplify', 'false'];
    const r = spawnSync(cli, args, { stdio: ['ignore', 'ignore', 'inherit'] });
    if (r.status !== 0) throw new Error(`gltf-transform failed on ${f}`);
    console.log(`optimized ${f}`);
}
