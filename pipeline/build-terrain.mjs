// Bakes the diorama's heightmaps from AWS Terrarium elevation tiles (Mapzen / AWS Open Data; see sources.manifest.json).
// Tiles are cached in raw/terrain/ and only ever decoded as PNG data with pngjs. The mosaic (Web Mercator) is resampled
// bilinearly to an equirectangular grid over DIORAMA_BBOX, one sample per pixel centre, and written to
// diorama/public/terrain/ as 16-bit grey PNGs: grey 0 = minM, 65535 = maxM (metres, recorded in terrain.json), heights
// rounded to whole metres, one grey step per metre (lib/terrain.mjs toMetreGrey).
import { readFile, writeFile, mkdir, access, stat } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { PNG } from 'pngjs';
import { toMetreGrey } from './lib/terrain.mjs';
import { DIORAMA_BBOX } from './lib/basemap.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const TILE_DIR = join(here, 'raw/terrain');
const OUT_DIR = join(here, '../diorama/public/terrain');
const TILE_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const Z = 7;
const TILE = 256;
const SIZES = [
    { file: 'height-2k.png', width: 2048, height: 1593 },
    { file: 'height-1k.png', width: 1024, height: 797 },
    // The first frame's field on every tier (the page swaps in 1k or 2k once the table is drawn): a quarter of the 1k.
    { file: 'height-512.png', width: 512, height: 399 },
];

const { west, south, east, north } = DIORAMA_BBOX;
const world = TILE * 2 ** Z;
/** Global Web Mercator pixel coordinates at zoom Z. */
const mercX = (lon) => ((lon + 180) / 360) * world;
const mercY = (lat) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * world;

const x0 = Math.floor(mercX(west) / TILE);
const x1 = Math.floor(mercX(east) / TILE);
const y0 = Math.floor(mercY(north) / TILE);
const y1 = Math.floor(mercY(south) / TILE);
const cols = x1 - x0 + 1;
const rows = y1 - y0 + 1;

/** The tile's PNG bytes, from the cache or downloaded into it. */
async function tileBytes(x, y) {
    const file = join(TILE_DIR, `${Z}-${x}-${y}.png`);
    try {
        await access(file);
        return await readFile(file);
    } catch {
        // not cached yet: download below
    }
    const url = TILE_URL.replace('{z}', Z).replace('{x}', x).replace('{y}', y);
    const res = await fetch(url, { headers: { 'User-Agent': 'war-room-pipeline/1.0' } });
    if (!res.ok) throw new Error(`tile ${Z}/${x}/${y}: HTTP ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    PNG.sync.read(bytes); // refuse to cache anything that does not decode as a PNG
    await writeFile(file, bytes);
    console.log(`fetch ${Z}/${x}/${y}`);
    return bytes;
}

// Mosaic of decoded heights in metres: h = R*256 + G + B/256 − 32768.
await mkdir(TILE_DIR, { recursive: true });
const mw = cols * TILE;
const mh = rows * TILE;
const mosaic = new Float32Array(mw * mh);
for (let ty = 0; ty < rows; ty++) {
    for (let tx = 0; tx < cols; tx++) {
        const png = PNG.sync.read(await tileBytes(x0 + tx, y0 + ty));
        if (png.width !== TILE || png.height !== TILE) throw new Error(`tile ${x0 + tx}/${y0 + ty} is ${png.width}×${png.height}`);
        for (let py = 0; py < TILE; py++) {
            for (let px = 0; px < TILE; px++) {
                const i = (py * TILE + px) * 4;
                const { data } = png;
                mosaic[(ty * TILE + py) * mw + tx * TILE + px] = data[i] * 256 + data[i + 1] + data[i + 2] / 256 - 32768;
            }
        }
    }
}

/** Bilinear height at a lon/lat from the mosaic (mosaic pixel centres sit at +0.5). */
function heightAt(lon, lat) {
    const fx = Math.min(Math.max(mercX(lon) - x0 * TILE - 0.5, 0), mw - 1);
    const fy = Math.min(Math.max(mercY(lat) - y0 * TILE - 0.5, 0), mh - 1);
    const ix = Math.min(Math.floor(fx), mw - 2);
    const iy = Math.min(Math.floor(fy), mh - 2);
    const tx = fx - ix;
    const ty = fy - iy;
    const at = (x, y) => mosaic[y * mw + x];
    const top = at(ix, iy) * (1 - tx) + at(ix + 1, iy) * tx;
    const bottom = at(ix, iy + 1) * (1 - tx) + at(ix + 1, iy + 1) * tx;
    return top * (1 - ty) + bottom * ty;
}

/** Equirectangular grid over the bbox, row 0 at the north edge, one sample at each pixel centre. */
function grid({ width, height }) {
    const out = new Float32Array(width * height);
    for (let j = 0; j < height; j++) {
        const lat = north - ((j + 0.5) / height) * (north - south);
        for (let i = 0; i < width; i++) out[j * width + i] = heightAt(west + ((i + 0.5) / width) * (east - west), lat);
    }
    return out;
}

const grids = SIZES.map((s) => ({ ...s, heights: grid(s) }));
let lo = Infinity;
let hi = -Infinity;
for (const { heights } of grids) {
    for (const h of heights) {
        if (h < lo) lo = h;
        if (h > hi) hi = h;
    }
}
let meta = null;

await mkdir(OUT_DIR, { recursive: true });
for (const { file, width, height, heights } of grids) {
    const { grey, minM, maxM } = toMetreGrey(heights, lo, hi);
    meta = { bbox: [west, south, east, north], minM, maxM };
    const bytes = PNG.sync.write(
        { width, height, data: Buffer.from(grey.buffer) },
        { colorType: 0, inputColorType: 0, bitDepth: 16, inputHasAlpha: false },
    );
    const out = join(OUT_DIR, file);
    await writeFile(out, bytes);
    // pngjs deflates poorly; oxipng (when installed) re-packs the same pixels about 25% smaller. Lossless. Row filters
    // 0-3 only: the page's decoder (fast-png 8) misreads 16-bit rows under the Paeth filter (4), and oxipng picks it.
    let packed = '';
    try {
        execFileSync('oxipng', ['-o', '2', '-f', '0,1,2,3', '--strip', 'safe', '-q', out]);
        packed = `, ${((await stat(out)).size / 1024).toFixed(0)} KB after oxipng`;
    } catch {
        packed = ' (oxipng not found: left as pngjs wrote it)';
    }
    console.log(`${file} ${width}×${height}, ${(bytes.length / 1024).toFixed(0)} KB${packed}`);
}
await writeFile(join(OUT_DIR, 'terrain.json'), `${JSON.stringify(meta)}\n`);
console.log(`terrain.json ${JSON.stringify(meta)} (tiles z${Z} x ${x0}–${x1}, y ${y0}–${y1})`);
