// The operations room's assets: encodes the baked atlases (blender/build/room/{shell,props}.png, 4096 px) as WebP at
// 2048 (high tier) and 1024 (low tier) and compresses room.glb with meshopt, into public/room/. Fails when the four
// atlases together pass 600 KB.
// Run from diorama/ after blender/build_room.py: node scripts/build-room.mjs [--quality 72]
import { spawnSync } from 'node:child_process';
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'blender', 'build', 'room');
const out = join(root, 'public', 'room');
const qi = process.argv.indexOf('--quality');
const quality = qi >= 0 ? Number(process.argv[qi + 1]) : 72;
const BUDGET = 600 * 1024;
mkdirSync(out, { recursive: true });

let total = 0;
for (const name of ['shell', 'props']) {
    const img = await loadImage(join(src, `${name}.png`));
    for (const size of [2048, 1024]) {
        const c = createCanvas(size, size);
        const ctx = c.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, size, size);
        const buf = await c.encode('webp', quality);
        const file = join(out, `${name}-${size}.webp`);
        writeFileSync(file, buf);
        total += buf.length;
        console.log(`${name}-${size}.webp  ${(buf.length / 1024).toFixed(0)} KB`);
    }
}
console.log(`atlases ${(total / 1024).toFixed(0)} KB (budget ${BUDGET / 1024} KB)`);
if (total > BUDGET) throw new Error('room atlases over budget: lower --quality');

const cli = join(root, 'node_modules', '.bin', 'gltf-transform');
const glb = join(out, 'room.glb');
const r = spawnSync(cli, ['optimize', join(src, 'room.glb'), glb, '--compress', 'meshopt', '--texture-compress', 'false',
    '--flatten', 'false', '--join', 'false', '--instance', 'false', '--palette', 'false', '--simplify', 'false', '--prune-attributes', 'false'], { stdio: ['ignore', 'ignore', 'inherit'] });
if (r.status !== 0) throw new Error('gltf-transform failed on room.glb');
console.log(`room.glb  ${(statSync(glb).size / 1024).toFixed(0)} KB`);
