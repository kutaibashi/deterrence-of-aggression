import { describe, expect, it } from 'vitest';
import { rumbleGain } from './cues';
import { seeded } from './plan';
import { boomVariant, CLIPS, clipUrls, diveSpan, jetStart, JET_PEAK_S, rumbleMix, TRIM, type Clip, type ClipName } from './samples';

describe('the clips', () => {
    it('every clip has a length, loops know where they turn round, and the jet knows where it is closest', () => {
        for (const [name, c] of Object.entries(CLIPS)) {
            expect(c.seconds, name).toBeGreaterThan(0.1);
        }
        for (const [voice, t] of Object.entries(TRIM)) {
            expect(t, voice).toBeGreaterThan(0);
            expect(t, voice).toBeLessThan(20);
        }
        for (const name of ['rumble-tank', 'rumble-apc', 'moto', 'buzz', 'wind', 'crowd-a', 'crowd-b'] as ClipName[]) expect((CLIPS[name] as Clip).loop, name).toBe(true);
        expect(JET_PEAK_S).toBeLessThan(CLIPS.jet.seconds);
    });
    it('Opus in WebM first where the browser plays it, AAC in M4A otherwise or after a failed decode; relative to the page', () => {
        expect(clipUrls('bell', true)).toEqual(['./sound/bell.webm', './sound/bell.m4a']);
        expect(clipUrls('bell', false)).toEqual(['./sound/bell.m4a']);
    });
});

describe('a strike, varied per hit', () => {
    const draws = (kind: 'drone' | 'airstrike' | 'shelling', n = 200) => {
        const r = seeded(kind.length * 17);
        return Array.from({ length: n }, () => boomVariant(kind, r));
    };
    it('picks from several recordings, a little sharper or deeper each time (pitch within a few semitones)', () => {
        for (const kind of ['drone', 'airstrike', 'shelling'] as const) {
            const v = draws(kind);
            for (const b of v) {
                expect(b.rate).toBeGreaterThan(0.7);
                expect(b.rate).toBeLessThan(1.3);
                expect(b.offset).toBeGreaterThanOrEqual(0);
                expect(b.offset).toBeLessThan(0.05);
            }
            expect(new Set(v.map((b) => b.rate.toFixed(3))).size).toBeGreaterThan(20);
        }
        expect(new Set(draws('shelling').map((b) => b.clip)).size).toBeGreaterThan(1);
    });
    it('an air strike is the deepest, a drone the sharpest', () => {
        const mean = (kind: 'drone' | 'airstrike' | 'shelling') => draws(kind).reduce((s, b) => s + b.rate, 0) / 200;
        expect(mean('airstrike')).toBeLessThan(mean('shelling'));
        expect(mean('shelling')).toBeLessThan(mean('drone'));
    });
});

describe('the jet, timed to its strike', () => {
    it('its closest point lands where the approach ends', () => {
        const a = jetStart(1.8);
        // Started `delay` s late, from `offset` s into the clip: the clip's closest point is heard at the approach's end.
        expect(a.delay + (JET_PEAK_S - a.offset)).toBeCloseTo(1.8, 9);
        expect(a.offset).toBeGreaterThanOrEqual(0);
        const long = jetStart(JET_PEAK_S + 2);
        expect(long.offset).toBe(0);
        expect(long.delay).toBeCloseTo(2, 9);
    });
});

describe('a dive', () => {
    it('plays the end of the recorded rise, sped up a little, so it ends at the impact', () => {
        const d = diveSpan(2.4, 0.45);
        expect(d.rate).toBeGreaterThan(1);
        expect(d.offset + 0.45 * d.rate).toBeCloseTo(2.4, 9);
        // A clip shorter than the dive: from its start.
        expect(diveSpan(0.3, 0.45).offset).toBe(0);
    });
});

describe('the columns: tank and APC loops', () => {
    it('silent with none; one column is the wheeled APC alone; the tank joins as more move; the loudness follows the rumble', () => {
        expect(rumbleMix(0)).toEqual({ apc: 0, tank: 0 });
        expect(rumbleMix(1).tank).toBe(0);
        expect(rumbleMix(1).apc).toBeGreaterThan(0);
        expect(rumbleMix(4).tank).toBeGreaterThan(rumbleMix(2).tank);
        for (const n of [1, 2, 3, 5, 12]) {
            const m = rumbleMix(n);
            expect(Math.hypot(m.apc, m.tank)).toBeCloseTo(rumbleGain(n), 9);
        }
    });
});
