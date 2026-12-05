import { describe, expect, it } from 'vitest';
import type { GeoDay, TerrainMeta } from '../data/types';
import controlJson from '../../public/data/control.json';
import daysJson from '../../public/data/days.json';
import terrainJson from '../../public/terrain/terrain.json';
import { atlasLayout, drawFlags, FLAG_DESIGNS, FLAG_IDS, flagFor, flagScale, flagState, tabLabel } from './flags';
import { positionSlots } from './plans';
import { unpackControl, type PackedControl } from '../data/controlPack';

const days = daysJson as unknown as GeoDay[];
const control = unpackControl(controlJson as unknown as PackedControl);
const meta = terrainJson as TerrainMeta;
const steps = days.flatMap((d) => d.steps);

describe('flagFor', () => {
    it('gives the regime the pre-2024 flag of the Syrian Arab Republic', () => {
        expect(flagFor('regime')).toBe('regime');
    });
    it('gives the liberating forces (the operation, the SNA, which the data calls liberated, and the SFA) the independence flag', () => {
        expect(flagFor('liberated')).toBe('independence');
        expect(flagFor('sfa')).toBe('independence');
    });
    it("gives the SDF its yellow flag", () => {
        expect(flagFor('sdf')).toBe('sdf');
    });
    it('draws no flag for Israel (never drawn) or ISIS', () => {
        expect(flagFor('idf')).toBeNull();
        expect(flagFor('isis')).toBeNull();
        expect(flagFor(null)).toBeNull();
    });
});

describe('flag designs', () => {
    it('regime: red, white, black bands with two green stars at a third and two thirds', () => {
        const d = FLAG_DESIGNS.regime;
        expect(d.bands).toEqual(['#ce1126', '#ffffff', '#000000']);
        expect(d.stars?.color).toBe('#007a3d');
        expect(d.stars?.xs).toEqual([1 / 3, 2 / 3]);
    });
    it('independence: green, white, black bands with three red stars evenly spaced', () => {
        const d = FLAG_DESIGNS.independence;
        expect(d.bands).toEqual(['#007a3d', '#ffffff', '#000000']);
        expect(d.stars?.color).toBe('#ce1126');
        expect(d.stars?.xs).toEqual([1 / 4, 2 / 4, 3 / 4]);
    });
    it('sdf: a plain yellow field with a thin green border', () => {
        const d = FLAG_DESIGNS.sdf;
        expect(d.bands).toHaveLength(1);
        expect(d.stars).toBeUndefined();
        expect(d.border).toBeTruthy();
    });
});

describe('atlasLayout', () => {
    it('stacks one 3:2 cell per flag with padding, and UV rects inside 0..1 that do not overlap', () => {
        const a = atlasLayout(FLAG_IDS.length, 192, 128, 4);
        expect(a.cells).toHaveLength(3);
        for (const c of a.cells) {
            expect(c.w / c.h).toBeCloseTo(1.5);
            expect(c.x).toBeGreaterThanOrEqual(4);
            expect(c.x + c.w).toBeLessThanOrEqual(a.width - 4);
            for (const v of [c.u0, c.u1, c.v0, c.v1]) expect(v).toBeGreaterThanOrEqual(0);
            for (const v of [c.u0, c.u1, c.v0, c.v1]) expect(v).toBeLessThanOrEqual(1);
            expect(c.u1).toBeGreaterThan(c.u0);
            expect(c.v1).toBeGreaterThan(c.v0);
        }
        for (let i = 1; i < a.cells.length; i++) expect(a.cells[i].v1).toBeLessThan(a.cells[i - 1].v0);
        // Canvas rows go down, UV v goes up (flipY): the first cell is at the top of the texture.
        expect(a.cells[0].v1).toBeCloseTo(1 - 4 / a.height);
    });
});

describe('flagState', () => {
    const at = 3600;
    const dur = 1200;
    it('keeps the old flag at the top of the mast before the switch', () => {
        expect(flagState(0, at, dur)).toEqual({ show: 'old', hoist: 1 });
        expect(flagState(at - 1, at, dur)).toEqual({ show: 'old', hoist: 1 });
    });
    it('has the new flag at the top once the switch is over', () => {
        expect(flagState(at + dur, at, dur)).toEqual({ show: 'new', hoist: 1 });
        expect(flagState(6000, at, dur)).toEqual({ show: 'new', hoist: 1 });
    });
    it('lowers the old one first, then raises the new one: never both up at once', () => {
        let lastOld = 1;
        let seenNew = false;
        for (let t = at; t <= at + dur; t += 10) {
            const s = flagState(t, at, dur);
            expect(s.hoist).toBeGreaterThanOrEqual(0);
            expect(s.hoist).toBeLessThanOrEqual(1);
            if (s.show === 'old') {
                expect(seenNew).toBe(false);
                expect(s.hoist).toBeLessThanOrEqual(lastOld);
                lastOld = s.hoist;
            } else seenNew = true;
        }
        expect(flagState(at + dur / 2 - 1, at, dur).hoist).toBeLessThan(0.01);
        expect(flagState(at + dur / 2 + 1, at, dur)).toMatchObject({ show: 'new' });
        expect(flagState(at + dur / 2 + 1, at, dur).hoist).toBeLessThan(0.01);
    });
    it('raises the new flag only after a burning base fire has peaked (450 ms after the cue)', () => {
        for (let t = at; t < at + 450; t += 10) expect(flagState(t, at, dur).show).toBe('old');
    });
    it('swaps at once when the switch takes no time (reduced motion)', () => {
        expect(flagState(at - 1, at, 0)).toEqual({ show: 'old', hoist: 1 });
        expect(flagState(at, at, 0)).toEqual({ show: 'new', hoist: 1 });
    });
});

describe('flagScale', () => {
    it('is miniature size at close step views and larger, capped, from afar', () => {
        expect(flagScale(25)).toBe(1);
        expect(flagScale(120)).toBeGreaterThan(1.5);
        expect(flagScale(400)).toBeLessThanOrEqual(3);
    });
});

describe('base name tabs', () => {
    it('every drawn position has a non-empty name, at every step and on the memorial', () => {
        let drawn = 0;
        for (let i = 0; i <= steps.length; i++) {
            const slots = positionSlots({ days, index: i, actions: [], meta, control, reduced: false, live: i < steps.length });
            for (const s of slots) {
                drawn++;
                expect(tabLabel(s.after ?? s.before).length).toBeGreaterThan(0);
            }
        }
        expect(drawn).toBeGreaterThan(0);
    }, 20_000);
});

describe('drawFlags', () => {
    it('paints the bands and the stars where they belong (sampled pixels)', async () => {
        const { createCanvas } = await import('@napi-rs/canvas');
        const layout = atlasLayout(FLAG_IDS.length, 192, 128, 4);
        const c = createCanvas(layout.width, layout.height);
        const g = c.getContext('2d');
        drawFlags(g as unknown as Parameters<typeof drawFlags>[0], layout);
        if (process.env.FLAG_ATLAS_PNG) (await import('node:fs')).writeFileSync(process.env.FLAG_ATLAS_PNG, c.toBuffer('image/png'));
        const px = (i: number, fx: number, fy: number) => {
            const cell = layout.cells[i];
            const d = g.getImageData(Math.floor(cell.x + fx * cell.w), Math.floor(cell.y + fy * cell.h), 1, 1).data;
            return '#' + [d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('');
        };
        // regime: red top, white middle (between stars), black bottom, green star centres at 1/3 and 2/3.
        expect(px(0, 0.1, 0.15)).toBe('#ce1126');
        expect(px(0, 0.5, 0.5)).toBe('#ffffff');
        expect(px(0, 0.1, 0.85)).toBe('#000000');
        expect(px(0, 1 / 3, 0.5)).toBe('#007a3d');
        expect(px(0, 2 / 3, 0.5)).toBe('#007a3d');
        // independence: green top, three red stars at 1/4, 1/2, 3/4, white between them.
        expect(px(1, 0.1, 0.15)).toBe('#007a3d');
        for (const fx of [0.25, 0.5, 0.75]) expect(px(1, fx, 0.5)).toBe('#ce1126');
        expect(px(1, 0.375, 0.5)).toBe('#ffffff');
        expect(px(1, 0.1, 0.85)).toBe('#000000');
        // sdf: yellow field, green edge.
        expect(px(2, 0.5, 0.5)).toBe('#f7d417');
        expect(px(2, 0.5, 0.01)).toBe('#2e8b3e');
    });
});
