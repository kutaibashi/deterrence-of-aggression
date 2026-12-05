import { describe, expect, it } from 'vitest';
import type { GeoDay, GeoPlace, Snapshot } from '../data/types';
import controlJson from '../../public/data/control.json';
import daysJson from '../../public/data/days.json';
import { indexOf } from '../playback/playback';
import { positionsAt, snapshotHolder, type Position } from './positions';
import { unpackControl, type PackedControl } from '../data/controlPack';

const days = daysJson as unknown as GeoDay[];
const control = unpackControl(controlJson as unknown as PackedControl);

const NAYRAB: [number, number] = [37.235, 36.185];
const REGIMENT_46: [number, number] = [36.889, 36.125];
const MENAGH: [number, number] = [37.04, 36.52];

const near = (list: Position[], [lon, lat]: [number, number]) => list.filter((p) => Math.hypot(p.lon - lon, p.lat - lat) < 0.03);
const one = (list: Position[], at: [number, number]) => {
    const found = near(list, at);
    expect(found).toHaveLength(1);
    return found[0];
};

const place = (over: Partial<GeoPlace>): GeoPlace => ({ nameAr: 'x', lon: 37, lat: 35.5, actor: 'liberated', kind: 'base', ...over });
const day = (places: GeoPlace[][]): GeoDay[] => [
    {
        day: 1, date: '2024-11-27', weekdayAr: 'x', headlineAr: 'x', narrativeAr: 'x', shareStart: 0,
        steps: places.map((p, i) => ({ id: `d1s${i + 1}`, time: null, labelAr: 'x', places: p, arrows: [], control: 'd1s1', share: 0, sources: [] })),
    },
];

describe('positionsAt', () => {
    it('before d1s1 Nayrab airbase stands as a lit regime airbase', () => {
        const p = one(positionsAt(days, 0), NAYRAB);
        expect(p).toMatchObject({ kind: 'airport', actor: 'regime', lit: true, burnt: false });
    });

    it('from its capture step on, Nayrab is liberated-held and dark', () => {
        const taken = indexOf(4, 1, days);
        expect(one(positionsAt(days, taken - 1), NAYRAB)).toMatchObject({ actor: 'regime', lit: true });
        for (const i of [taken, taken + 1, indexOf(12, 1, days)]) {
            expect(one(positionsAt(days, i), NAYRAB)).toMatchObject({ actor: 'liberated', lit: false, burnt: false });
        }
    });

    it('a base taken by fighting is burnt from its capture step', () => {
        const taken = indexOf(1, 3, days);
        expect(one(positionsAt(days, taken - 1), REGIMENT_46)).toMatchObject({ kind: 'base', actor: 'regime', lit: true, burnt: false });
        expect(one(positionsAt(days, taken), REGIMENT_46)).toMatchObject({ actor: 'liberated', lit: false, burnt: true });
    });

    it('a quiet fought capture is not burnt', () => {
        const taken = indexOf(5, 5, days);
        expect(one(positionsAt(days, taken), MENAGH)).toMatchObject({ actor: 'liberated', lit: false, burnt: false });
    });

    it('a place marked again near a known position (Aleppo airport beside Nayrab) is the same position', () => {
        const all = positionsAt(days, indexOf(4, 7, days));
        expect(near(all, NAYRAB)).toHaveLength(1);
    });

    it('the real opening snapshot holds the SDF pocket: Menagh flies the SDF flag until d5s5, then the liberated one', () => {
        // The pocket comes from the diorama-only overlay (pipeline/content/control-diorama.json).
        const holder = snapshotHolder(control.d1s1);
        expect(holder(...MENAGH)).toBe('sdf');
        expect(one(positionsAt(days, indexOf(5, 5, days) - 1, { holderAt: holder, control }), MENAGH)).toMatchObject({ actor: 'sdf', lit: true });
        expect(one(positionsAt(days, indexOf(5, 5, days), { holderAt: holder, control }), MENAGH)).toMatchObject({ actor: 'liberated', lit: false, burnt: false });
    });

    it('takes the first holder from holderAt when given', () => {
        // A synthetic snapshot shows the mechanism on its own.
        const ring = [[36.9, 36.4], [37.2, 36.4], [37.2, 36.6], [36.9, 36.6], [36.9, 36.4]] as [number, number][];
        const holder = snapshotHolder({ ...control.d1s1, sdf: [[ring]] });
        expect(holder(...MENAGH)).toBe('sdf');
        expect(holder(...NAYRAB)).toBe('regime');
        expect(snapshotHolder(control.d1s1)(...NAYRAB)).toBe('regime');
        expect(one(positionsAt(days, 0, { holderAt: holder }), MENAGH)).toMatchObject({ actor: 'sdf', lit: true });
        expect(one(positionsAt(days, 0, { holderAt: holder }), NAYRAB)).toMatchObject({ actor: 'regime', lit: true });
        expect(one(positionsAt(days, indexOf(5, 5, days), { holderAt: holder }), MENAGH)).toMatchObject({ actor: 'liberated', lit: false });
    });

    it('never includes idf, and only bases and airports', () => {
        const d = day([
            [place({ actor: 'idf', kind: 'base', lon: 35.9, lat: 33.3 })],
            [place({ actor: 'liberated', kind: 'town', lon: 36, lat: 34 }), place({ actor: 'liberated', kind: 'airport', lon: 37, lat: 35, how: 'entered' })],
        ]);
        for (const i of [0, 1]) {
            const list = positionsAt(d, i);
            expect(list.every((p) => p.actor !== 'idf')).toBe(true);
            expect(list.every((p) => p.kind === 'base' || p.kind === 'airport')).toBe(true);
        }
        expect(positionsAt(d, 1)).toHaveLength(1);
        for (let i = 0; i < 53; i++) expect(positionsAt(days, i).every((p) => p.actor !== 'idf')).toBe(true);
    });

    it('a marked-only position with no capture is taken at the first snapshot that shows another holder', () => {
        // Step 1 marks a regime base; nothing captures it, but the step-2 snapshot puts it in liberated ground.
        const ring = [[35.9, 33.9], [36.1, 33.9], [36.1, 34.1], [35.9, 34.1], [35.9, 33.9]] as [number, number][];
        const d = day([[place({ actor: 'regime', capture: false, lon: 36, lat: 34 })], [place({ kind: 'town', lon: 37, lat: 35 })]]);
        d[0].steps[0].control = 'a';
        d[0].steps[1].control = 'b';
        const snaps: Record<string, Snapshot> = { a: { regime: [[ring]] }, b: { liberated: [[ring]] } };
        expect(positionsAt(d, 0, { control: snaps })).toMatchObject([{ actor: 'regime', lit: true, burnt: false }]);
        expect(positionsAt(d, 1, { control: snaps })).toMatchObject([{ actor: 'liberated', lit: false, burnt: false }]);
        // An explicit capture with unknown how is not burnt either.
        const e = day([[place({ actor: 'regime', capture: false, lon: 36, lat: 34 })], [place({ actor: 'liberated', lon: 36, lat: 34 })]]);
        expect(positionsAt(e, 1)).toMatchObject([{ actor: 'liberated', lit: false, burnt: false }]);
    });

    it('Jabal Zayn al-Abidin (marked at d6s1) is taken at 19:00 on day 9 (d9s5, episode 9), and no earlier', () => {
        const ZAYN: [number, number] = [36.767, 35.203];
        expect(one(positionsAt(days, indexOf(6, 1, days), { control }), ZAYN)).toMatchObject({ actor: 'regime', lit: true });
        expect(one(positionsAt(days, indexOf(9, 4, days), { control }), ZAYN)).toMatchObject({ actor: 'regime' });
        const p = one(positionsAt(days, indexOf(9, 5, days), { control }), ZAYN);
        expect(p).toMatchObject({ actor: 'liberated', lit: false });
        expect(one(positionsAt(days, indexOf(12, 4, days), { control }), ZAYN)).toMatchObject({ lit: false });
    });

    it('Saydnaya prison is never drawn as a military position', () => {
        for (let i = 0; i <= 53; i++) expect(positionsAt(days, i, { control }).some((p) => p.nameAr.includes('صيدنايا'))).toBe(false);
    });
});
