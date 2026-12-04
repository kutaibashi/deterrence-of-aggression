import { describe, expect, it } from 'vitest';
import { rumbleGain } from './cues';
import { seeded } from './plan';
import {
    boomVariant,
    BURST_CLIPS,
    CLIPS,
    clipUrls,
    diveSpan,
    FAR_CLIPS,
    GUNBED_CLIPS,
    gunbedMix,
    jetStart,
    JET_PEAK_S,
    rumbleMix,
    shotVariant,
    SINGLE_CLIPS,
    TRIM,
    type Clip,
    type ClipName,
    type Shot,
} from './samples';

describe('the clips', () => {
    it('every clip has a length, loops know where they turn round, and the jet knows where it is closest', () => {
        for (const [name, c] of Object.entries(CLIPS)) {
            expect(c.seconds, name).toBeGreaterThan(0.1);
        }
        for (const [voice, t] of Object.entries(TRIM)) {
            expect(t, voice).toBeGreaterThan(0);
            expect(t, voice).toBeLessThan(20);
        }
        for (const name of ['rumble-tank', 'rumble-apc', 'moto', 'wind', 'crowd-a', 'crowd-b'] as ClipName[]) expect((CLIPS[name] as Clip).loop, name).toBe(true);
    });

    it('drones keep the synth buzz: the owner rejected the recorded FPV whine (these are not FPV drones)', () => {
        expect(Object.keys(CLIPS)).not.toContain('buzz');
        expect(Object.keys(CLIPS)).not.toContain('dive-a');
        expect(Object.keys(CLIPS)).not.toContain('dive-b');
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

describe('the recorded gunfire', () => {
    const all = (_: ClipName) => true;
    it('bursts, single shots and two distant beds are clips; gunbed-c (awaiting the owner) is not', () => {
        expect(BURST_CLIPS).toHaveLength(9);
        expect(SINGLE_CLIPS).toHaveLength(9);
        for (const name of [...BURST_CLIPS, ...SINGLE_CLIPS, ...GUNBED_CLIPS]) expect(CLIPS[name], name).toBeDefined();
        for (const name of GUNBED_CLIPS) expect((CLIPS[name] as Clip).loop, name).toBe(true);
        expect(GUNBED_CLIPS).toEqual(['gunbed-a', 'gunbed-b']);
        expect(Object.keys(CLIPS)).not.toContain('gunbed-c');
        // The distant layer: the far echoing burst and the three far single shots.
        expect([...FAR_CLIPS].sort()).toEqual(['burst-far-echo', 'single-h', 'single-i', 'single-j']);
    });
    it('a burst plays one of the bursts, a single shot one of the shots, the distant layer only the far recordings', () => {
        const r = seeded(5);
        for (let i = 0; i < 300; i++) {
            const b = shotVariant('burst', 'near', 0, r, null, all)!;
            expect(BURST_CLIPS).toContain(b.clip);
            expect(FAR_CLIPS.has(b.clip)).toBe(false);
            const s = shotVariant('single', 'near', 0, r, null, all)!;
            expect(SINGLE_CLIPS).toContain(s.clip);
            expect(FAR_CLIPS.has(s.clip)).toBe(false);
            expect(FAR_CLIPS.has(shotVariant('burst', 'distant', 0, r, null, all)!.clip)).toBe(true);
            expect(FAR_CLIPS.has(shotVariant('single', 'distant', 0, r, null, all)!.clip)).toBe(true);
        }
    });
    it('never the same clip twice in a row, and every clip of a set is heard', () => {
        const r = seeded(11);
        let last: ClipName | null = null;
        const seen = new Set<ClipName>();
        for (let i = 0; i < 600; i++) {
            const kind = r() < 0.6 ? 'burst' : 'single';
            const layer = r() < 0.2 ? 'distant' : 'near';
            const s: Shot = shotVariant(kind, layer, 0, r, last, all)!;
            expect(s.clip).not.toBe(last);
            seen.add(s.clip);
            last = s.clip;
        }
        for (const name of [...BURST_CLIPS, ...SINGLE_CLIPS]) expect(seen.has(name), name).toBe(true);
    });
    it('each shot a touch higher or lower (about 4% either way) and spread across the stereo field', () => {
        const r = seeded(3);
        const v = Array.from({ length: 300 }, () => shotVariant('burst', 'near', 0.5, r, null, all)!);
        for (const s of v) {
            expect(s.rate).toBeGreaterThanOrEqual(0.96);
            expect(s.rate).toBeLessThanOrEqual(1.04);
            expect(Math.abs(s.pan)).toBeLessThanOrEqual(1);
        }
        expect(Math.max(...v.map((s) => s.rate)) - Math.min(...v.map((s) => s.rate))).toBeGreaterThan(0.06);
        const pans = v.map((s) => s.pan);
        expect(Math.max(...pans) - Math.min(...pans)).toBeGreaterThan(0.15);
        expect(Math.max(...pans) - Math.min(...pans)).toBeLessThan(0.5);
        // At the edge of the field it stays inside it.
        for (let i = 0; i < 50; i++) expect(Math.abs(shotVariant('single', 'near', 1, r, null, all)!.pan)).toBeLessThanOrEqual(1);
    });
    it('only decoded clips play; nothing decoded (or only the clip just heard) leaves the synthesised voice', () => {
        const r = seeded(9);
        const only = (names: ClipName[]) => (n: ClipName) => names.includes(n);
        expect(shotVariant('burst', 'near', 0, r, null, () => false)).toBeNull();
        for (let i = 0; i < 50; i++) expect(['burst-c', 'burst-d']).toContain(shotVariant('burst', 'near', 0, r, null, only(['burst-c', 'burst-d']))!.clip);
        // The distant layer borrows a near clip rather than repeat its one decoded far recording.
        expect(shotVariant('burst', 'distant', 0, r, 'burst-far-echo', only(['burst-far-echo', 'burst-a']))!.clip).toBe('burst-a');
        expect(shotVariant('burst', 'near', 0, r, 'burst-a', only(['burst-a']))).toBeNull();
    });
});

describe('the distant gunfire bed under the fighting', () => {
    it('silent with no lanes firing; gunbed-a carries a little fire, gunbed-b joins as more lanes fire; never past its ceiling', () => {
        expect(gunbedMix(0)).toEqual({ a: 0, b: 0 });
        expect(gunbedMix(1).a).toBeGreaterThan(0);
        expect(gunbedMix(1).b).toBe(0);
        expect(gunbedMix(12).b).toBeGreaterThan(gunbedMix(6).b);
        expect(gunbedMix(6).a + gunbedMix(6).b).toBeGreaterThan(gunbedMix(2).a + gunbedMix(2).b);
        for (const n of [1, 4, 10, 40, 400]) {
            const m = gunbedMix(n);
            expect(Math.hypot(m.a, m.b)).toBeLessThanOrEqual(1 + 1e-9);
        }
    });
});
