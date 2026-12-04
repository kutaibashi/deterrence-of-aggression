// The low tier's first-frame heightmap: public/terrain/height-256.png, a 4 x 4 box average of height-1k.png in the
// same 16-bit metre encoding (so terrain.json holds for it unchanged). The low tier's terrain mesh is 256 quads a
// side, so its first frame loses nothing a 512 field would show; the 1k field replaces it once the table is drawn.
// Re-run after `npm run terrain` in ../pipeline. Re-packed with oxipng when it is installed (row filters 0-3 only:
// fast-png misreads 16-bit rows under the Paeth filter).
//
// Usage: node scripts/height-256.mjs

import { execFileSync } from 'node:child_process';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decode, encode } from 'fast-png';

const dir = join(dirname(fileURLToPath(import.meta.url)), '../public/terrain');
const src = decode(readFileSync(join(dir, 'height-1k.png')));
if (src.depth !== 16 || src.channels !== 1) throw new Error('height-1k.png: expected 16-bit greyscale');
const F = 4;
const width = Math.floor(src.width / F);
const height = Math.floor(src.height / F);
const data = new Uint16Array(width * height);
for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
        let sum = 0;
        for (let j = 0; j < F; j++) for (let i = 0; i < F; i++) sum += src.data[(y * F + j) * src.width + x * F + i];
        data[y * width + x] = Math.round(sum / (F * F));
    }
const out = join(dir, 'height-256.png');
writeFileSync(out, encode({ width, height, data, depth: 16, channels: 1 }));
try {
    execFileSync('oxipng', ['-o', '4', '-f', '0,1,2,3', '--strip', 'safe', '-q', out]);
} catch {
    console.log('oxipng not found: left as fast-png wrote it');
}
console.log(`height-256.png ${width}x${height}, ${(statSync(out).size / 1024).toFixed(0)} KB`);
