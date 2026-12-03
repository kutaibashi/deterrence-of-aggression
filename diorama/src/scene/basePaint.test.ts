import { readFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { decode } from 'fast-png';
import { describe, expect, it } from 'vitest';
import type { Basemap, TerrainMeta } from '../data/types';
import { decodeHeight } from '../geo/world';
import { paintBase, waterMasks, type CreateCanvas } from './basePaint';
import { PALETTE } from './palette';

const basemap = JSON.parse(readFileSync('public/data/basemap.json', 'utf8')) as Basemap;
const meta = JSON.parse(readFileSync('public/terrain/terrain.json', 'utf8')) as TerrainMeta;
const png = decode(readFileSync('public/terrain/height-1k.png'));
const field = decodeHeight({ data: png.data as Uint16Array, width: png.width, height: png.height }, meta);
const factory = createCanvas as unknown as CreateCanvas;

const SIZE = 1024;
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function pixel(canvas: HTMLCanvasElement, lon: number, lat: number) {
    const [w, s, e, n] = meta.bbox;
    const x = Math.round(((lon - w) / (e - w)) * (canvas.width - 1));
    const y = Math.round(((n - lat) / (n - s)) * (canvas.height - 1));
    return Array.from(canvas.getContext('2d')!.getImageData(x, y, 1, 1).data);
}

function window7(canvas: HTMLCanvasElement, lon: number, lat: number) {
    const [w, s, e, n] = meta.bbox;
    const x = Math.round(((lon - w) / (e - w)) * (canvas.width - 1));
    const y = Math.round(((n - lat) / (n - s)) * (canvas.height - 1));
    const d = canvas.getContext('2d')!.getImageData(x - 3, y - 3, 7, 7).data;
    return Array.from({ length: 49 }, (_, i) => Array.from(d.slice(i * 4, i * 4 + 4)));
}

// Test points: Aleppo (inside the Syria outline), offshore Beirut (outside every land polygon, below sea level),
// central southern Turkey (inside the Turkey polygon, north of Syria). All inside the 34-43 / 31-38 bbox.
const ALEPPO = [37.16, 36.2] as const;
const OFF_BEIRUT = [35.3, 33.9] as const;
const TURKEY = [37.0, 37.6] as const;
const DESERT = [38.6, 34.2] as const;
const SYRIA_TONES = [PALETTE.sand, PALETTE.khaki];

describe('paintBase', () => {
    for (const [label, masks] of [
        ['from the land polygons', undefined],
        ['with the terrain water masks', waterMasks(field, meta)],
    ] as const) {
        describe(label, () => {
            const canvas = paintBase(basemap, meta, SIZE, factory, masks);

            it('keeps the bbox aspect of the heightmap', () => {
                expect(canvas.width).toBe(SIZE);
                expect(Math.abs(canvas.height - field.height)).toBeLessThanOrEqual(1);
            });

            it('paints Aleppo in a Syria tone', () => {
                // Aleppo sits where the M4 meets the M5, so its own pixel is road paint; most of the 7x7 around it
                // must be Syria's ground coat or road, and all of it opaque (matte).
                const area = window7(canvas, ...ALEPPO);
                const syria = area.filter((p) => Math.min(...SYRIA_TONES.map((t) => dist(p, rgb(t)))) < 14);
                expect(syria.length).toBeGreaterThan(area.length / 2);
                expect(area.every((p) => p[3] === 255)).toBe(true);
            });

            it('paints open Syrian desert in the sand ground coat', () => {
                expect(dist(pixel(canvas, ...DESERT), rgb(PALETTE.sand))).toBeLessThan(4);
            });

            it('paints offshore Beirut as glossy sea resin', () => {
                const p = pixel(canvas, ...OFF_BEIRUT);
                expect(dist(p, rgb(PALETTE.resin))).toBeLessThan(6);
                expect(p[3]).toBeLessThan(160);
            });

            it('leaves central Turkey as matte plaster', () => {
                const p = pixel(canvas, ...TURKEY);
                expect(dist(p, rgb(PALETTE.plaster))).toBeLessThan(6);
                expect(p[3]).toBe(255);
            });
        });
    }
});

describe('waterMasks', () => {
    const m = waterMasks(field, meta);
    const at = (mask: Uint8Array, lon: number, lat: number) => {
        const [w, s, e, n] = meta.bbox;
        return mask[Math.round(((n - lat) / (n - s)) * (m.height - 1)) * m.width + Math.round(((lon - w) / (e - w)) * (m.width - 1))];
    };
    it('floods the sea from offshore but keeps the Dead Sea and Lake Tiberias as land', () => {
        expect(at(m.sea, ...OFF_BEIRUT)).toBe(1);
        expect(at(m.sea, 35.5, 31.5)).toBe(0);
        expect(at(m.sea, 35.59, 32.82)).toBe(0);
        expect(at(m.sea, ...ALEPPO)).toBe(0);
    });
    it('finds Lake Assad on the Euphrates', () => {
        expect(at(m.lake, 38.35, 35.9)).toBe(1);
        expect(at(m.lake, ...ALEPPO)).toBe(0);
    });
});
