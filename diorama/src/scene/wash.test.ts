import { readFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import type { GeoDay, Snapshot, TerrainMeta } from '../data/types';
import type { CreateCanvas } from './basePaint';
import { COAT_ALPHA, FACTIONS } from './palette';
import { FRONT_COLOUR, paintGlow, paintWash, WASH_ALPHA } from './wash';
import { unpackControl, type PackedControl } from '../data/controlPack';

const meta = JSON.parse(readFileSync('public/terrain/terrain.json', 'utf8')) as TerrainMeta;
const control = unpackControl(JSON.parse(readFileSync('public/data/control.json', 'utf8')) as PackedControl);
const days = JSON.parse(readFileSync('public/data/days.json', 'utf8')) as GeoDay[];
const factory = createCanvas as unknown as CreateCanvas;

const SIZE = 1024;
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function xy(canvas: HTMLCanvasElement, lon: number, lat: number) {
    const [w, s, e, n] = meta.bbox;
    return [Math.round(((lon - w) / (e - w)) * (canvas.width - 1)), Math.round(((n - lat) / (n - s)) * (canvas.height - 1))];
}

function pixel(canvas: HTMLCanvasElement, lon: number, lat: number) {
    const [x, y] = xy(canvas, lon, lat);
    return Array.from(canvas.getContext('2d')!.getImageData(x, y, 1, 1).data);
}

function allPixels(canvas: HTMLCanvasElement) {
    return canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
}

const IDLIB = [36.63, 35.93] as const;
const DAMASCUS = [36.29, 33.51] as const;
/** Hasakah: SDF ground, far from the day 1 gains. */
const HASAKAH = [40.75, 36.5] as const;
/** The Jazira steppe south of Hasakah, deep in SDF ground on d1s1 (the regime still holds pockets in Hasakah city). */
const JAZIRA = [40.3, 35.9] as const;
const TINT_ALPHA = Math.round(WASH_ALPHA * 255);

const lastOfDay12 = () => {
    const d12 = days.find((d) => d.day === 12)!;
    return control[d12.steps[d12.steps.length - 1].control];
};

describe('paintWash', () => {
    const d1s1 = paintWash(control.d1s1, meta, SIZE, factory);

    it('is the bbox aspect', () => {
        expect(d1s1.width).toBe(SIZE);
        const [w, s, e, n] = meta.bbox;
        expect(d1s1.height).toBe(Math.round((SIZE * (n - s)) / (e - w)));
    });

    it('tints Idlib liberated on d1s1', () => {
        const p = pixel(d1s1, ...IDLIB);
        expect(dist(p, rgb(FACTIONS.liberated))).toBeLessThan(6);
        expect(Math.abs(p[3] - TINT_ALPHA)).toBeLessThanOrEqual(2);
    });

    it('tints Damascus regime on d1s1', () => {
        const p = pixel(d1s1, ...DAMASCUS);
        expect(dist(p, rgb(FACTIONS.regime))).toBeLessThan(6);
        expect(Math.abs(p[3] - TINT_ALPHA)).toBeLessThanOrEqual(2);
    });

    it('tints Damascus liberated on the last snapshot of day 12', () => {
        const p = pixel(paintWash(lastOfDay12(), meta, SIZE, factory), ...DAMASCUS);
        expect(dist(p, rgb(FACTIONS.liberated))).toBeLessThan(6);
        expect(p[3]).toBeGreaterThan(100);
    });

    it('hatches the sdf area: alternating stripe and tint pixels along a row', () => {
        const [x, y] = xy(d1s1, ...JAZIRA);
        const row = d1s1.getContext('2d')!.getImageData(x - 30, y, 60, 1).data;
        const kinds: string[] = [];
        for (let i = 0; i < 60; i++) {
            const p = Array.from(row.slice(i * 4, i * 4 + 4));
            const tint = dist(p, rgb(FACTIONS.sdf)) < 8 && Math.abs(p[3] - TINT_ALPHA) <= 3;
            const stripe = p[3] > TINT_ALPHA + 40;
            kinds.push(stripe ? 's' : tint ? 't' : '?');
        }
        const s = kinds.join('');
        expect(s).toMatch(/t/);
        expect(s).toMatch(/s/);
        // at least four changes between stripe and tint in 60 px
        const changes = s.split('').filter((c, i) => i > 0 && c !== s[i - 1]).length;
        expect(changes).toBeGreaterThanOrEqual(4);
    });

    it('lays the SFA coat thicker than the others, so the blue survives the sand (palette.COAT_ALPHA)', () => {
        const p = pixel(d1s1, 38.85, 33.7);
        expect(dist(p, rgb(FACTIONS.sfa))).toBeLessThan(6);
        expect(Math.abs(p[3] - Math.round(COAT_ALPHA.sfa * 255))).toBeLessThanOrEqual(2);
        expect(COAT_ALPHA.sfa).toBeGreaterThan(WASH_ALPHA);
    });

    it('does not hatch the liberated area', () => {
        const [x, y] = xy(d1s1, ...IDLIB);
        const row = d1s1.getContext('2d')!.getImageData(x - 10, y, 20, 1).data;
        for (let i = 0; i < 20; i++) expect(Math.abs(row[i * 4 + 3] - TINT_ALPHA)).toBeLessThanOrEqual(2);
    });

    it('draws the front line as a thin bright line', () => {
        const front = control.d1s1.front!;
        // a vertex in the middle of the longest front line
        const line = [...front].sort((a, b) => b.length - a.length)[0];
        const v = line[Math.floor(line.length / 2)];
        const [x, y] = xy(d1s1, v[0], v[1]);
        const d = d1s1.getContext('2d')!.getImageData(x - 1, y - 1, 3, 3).data;
        let best = Infinity;
        for (let i = 0; i < 9; i++) best = Math.min(best, dist(Array.from(d.slice(i * 4, i * 4 + 3)), rgb(FRONT_COLOUR)) + (255 - d[i * 4 + 3]));
        expect(best).toBeLessThan(30);
    });

    it('hatches the idf area of d12s4 (the buffer zone east of Quneitra) in idf grey', () => {
        const c = paintWash(control.d12s4, meta, 2048, factory);
        const [x, y] = xy(c, 35.87, 33.37);
        const row = c.getContext('2d')!.getImageData(x - 8, y, 16, 1).data;
        const px = Array.from({ length: 16 }, (_, i) => Array.from(row.slice(i * 4, i * 4 + 4)));
        const stripe = px.filter((p) => p[3] > 230);
        const coat = px.filter((p) => p[3] > 100 && p[3] < 220);
        expect(stripe.length).toBeGreaterThan(0);
        expect(coat.length).toBeGreaterThan(0);
        // neutral grey: the idf coat, or its stripes (antialiased stripe pixels are a darker grey)
        const [g] = rgb(FACTIONS.idf);
        for (const p of coat) {
            expect(Math.max(p[0], p[1], p[2]) - Math.min(p[0], p[1], p[2])).toBeLessThan(6);
            expect(p[0]).toBeLessThanOrEqual(g + 4);
            expect(p[0]).toBeGreaterThan(g * 0.5);
        }
    });

    it('paints nothing for an empty actor path', () => {
        const empty: Snapshot = { liberated: [], regime: [], front: [], gain: [] };
        const data = allPixels(paintWash(empty, meta, 256, factory));
        for (let i = 3; i < data.length; i += 4) expect(data[i]).toBe(0);
    });

    it('paints an idf hatch spot for a hatch action', () => {
        const spot = { at_: [35.9, 33.2] as [number, number], radiusKm: 8 };
        const c = paintWash({}, meta, SIZE, factory, [spot]);
        const [x, y] = xy(c, ...spot.at_);
        const row = c.getContext('2d')!.getImageData(x - 10, y, 20, 1).data;
        const alphas = Array.from({ length: 20 }, (_, i) => row[i * 4 + 3]);
        expect(Math.min(...alphas)).toBeGreaterThan(0);
        expect(Math.max(...alphas)).toBeGreaterThan(Math.min(...alphas) + 40);
        expect(pixel(c, 35.9, 34.2)[3]).toBe(0); // 110 km away: untouched
    });
});

describe('paintGlow', () => {
    it('is null when the step took no ground', () => {
        expect(paintGlow(control.d1s1, meta, 512, factory)).toBeNull();
    });

    it('lights the edge of the ground taken, not ground far from it', () => {
        const snap = control.d1s2;
        const c = paintGlow(snap, meta, 512, factory)!;
        // A vertex of the largest piece taken: a thin sliver at the edge of a traced area can be under a pixel wide.
        const span = (ring: number[][]) => Math.max(...ring.map((p) => p[0])) - Math.min(...ring.map((p) => p[0])) + Math.max(...ring.map((p) => p[1])) - Math.min(...ring.map((p) => p[1]));
        const v = [...snap.gain!].sort((a, b) => span(b[0]) - span(a[0]))[0][0][0];
        const [x, y] = xy(c, v[0], v[1]);
        const d = c.getContext('2d')!.getImageData(x - 2, y - 2, 5, 5).data;
        let max = 0;
        for (let i = 3; i < d.length; i += 4) max = Math.max(max, d[i]);
        expect(max).toBeGreaterThan(100);
        expect(pixel(c, ...HASAKAH)[3]).toBe(0);
    });
});
