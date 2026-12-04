import { describe, expect, it } from 'vitest';
import type { GeoStep } from '../data/types';
import type { Action } from '../story/choreograph';
import { soundBus, type SoundEvent } from './bus';
import { bikeGain, bikesMoving, cueSounds, GAIN, movingCount, rumbleGain, stepCues, thudsOf } from './cues';
import { loadSoundOn, saveSoundOn, SOUND_KEY } from './prefs';

const memory = (init: Record<string, string> = {}) => {
    const m = new Map(Object.entries(init));
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

describe('the sound preference', () => {
    it('is off by default, and off whatever else is stored', () => {
        expect(loadSoundOn(memory())).toBe(false);
        expect(loadSoundOn(memory({ [SOUND_KEY]: 'yes' }))).toBe(false);
        expect(loadSoundOn(null)).toBe(false);
    });
    it('is remembered once the visitor turns it on, and forgotten when turned off', () => {
        const s = memory();
        saveSoundOn(s, true);
        expect(loadSoundOn(s)).toBe(true);
        saveSoundOn(s, false);
        expect(loadSoundOn(s)).toBe(false);
    });
    it('a storage that throws (private mode, blocked) reads as off and is never fatal', () => {
        const bad = {
            getItem: () => {
                throw new Error('blocked');
            },
            setItem: () => {
                throw new Error('blocked');
            },
        };
        expect(loadSoundOn(bad)).toBe(false);
        expect(() => saveSoundOn(bad, true)).not.toThrow();
    });
});

const ev = (kind: 'drone' | 'airstrike' | 'shelling', at: number, sources = ['s']): Action =>
    ({ type: 'event', at, dur: 1200, event: { kind, by: 'russia', lat: 36.2, lon: 37.1, nameAr: 'x', sources } }) as Action;

describe('strikes to thuds', () => {
    it('a drone is one thud, an air strike two, shelling a short salvo of three, each later than the last', () => {
        expect(thudsOf('drone', 1000).map((t) => t.at)).toEqual([1000]);
        const air = thudsOf('airstrike', 1000);
        expect(air).toHaveLength(2);
        const shell = thudsOf('shelling', 1000);
        expect(shell).toHaveLength(3);
        for (const list of [air, shell]) for (let i = 1; i < list.length; i++) expect(list[i].at).toBeGreaterThan(list[i - 1].at);
    });
    it('an air strike is the heaviest, a drone the lightest', () => {
        const w = (k: 'drone' | 'airstrike' | 'shelling') => thudsOf(k, 0)[0].weight;
        expect(w('airstrike')).toBeGreaterThan(w('shelling'));
        expect(w('shelling')).toBeGreaterThan(w('drone'));
        for (const k of ['drone', 'airstrike', 'shelling'] as const) for (const t of thudsOf(k, 0)) expect(t.weight).toBeLessThanOrEqual(1);
    });
    it('only sourced strikes sound (as only sourced strikes are drawn)', () => {
        const cues = stepCues({ actions: [ev('airstrike', 2400), ev('shelling', 3000, [])], step: null });
        expect(cues.filter((c) => c.kind === 'thud')).toHaveLength(2);
    });
});

const step = (places: Partial<GeoStep['places'][number]>[]): GeoStep => ({ id: 'd9s2', places, arrows: [], control: 'k' }) as unknown as GeoStep;

describe('a city liberated', () => {
    it('a short chime when the step frees a city, at its lights-out cue', () => {
        const s = step([{ nameAr: 'حماة', kind: 'city', actor: 'liberated', lon: 36.758, lat: 35.132 }]);
        const cue = { type: 'lightsOut', at: 4200, dur: 800, at_: [36.758, 35.132] } as unknown as Action;
        const chimes = stepCues({ actions: [cue], step: s }).filter((c) => c.kind === 'chime');
        expect(chimes).toEqual([{ kind: 'chime', at: 4200 }]);
    });
    // Owner, 2026-12-05: Aleppo's freeing is heard with its announcement (d3s7 celebrates it), not on the Nayrab card
    // (d4s1), where the map flips the city's ground.
    it('a step that celebrates a city chimes; a step whose city another step announces does not', () => {
        const announce = { ...step([{ nameAr: 'حلب', lon: 37.13, lat: 36.2, actor: 'regime', kind: 'city', capture: false }]), celebrate: 'حلب' } as GeoStep;
        expect(stepCues({ actions: [], step: announce }).filter((c) => c.kind === 'chime')).toEqual([{ kind: 'chime', at: 3600 }]);
        const ground = step([{ nameAr: 'حلب', lon: 37.13, lat: 36.2, actor: 'liberated', kind: 'city' }]);
        expect(stepCues({ actions: [], step: ground, announced: new Set(['حلب']) }).some((c) => c.kind === 'chime')).toBe(false);
        expect(stepCues({ actions: [], step: ground }).some((c) => c.kind === 'chime')).toBe(true);
    });
    it('one chime per step, however many cities, and none for towns, regime gains or places only named', () => {
        const two = step([
            { nameAr: 'أ', kind: 'city', actor: 'liberated', lon: 36, lat: 35 },
            { nameAr: 'ب', kind: 'city', actor: 'liberated', lon: 37, lat: 34 },
        ]);
        expect(stepCues({ actions: [], step: two }).filter((c) => c.kind === 'chime')).toHaveLength(1);
        for (const p of [
            { kind: 'town', actor: 'liberated' },
            { kind: 'city', actor: 'regime' },
            { kind: 'city', actor: 'liberated', capture: false },
        ] as Partial<GeoStep['places'][number]>[])
            expect(stepCues({ actions: [], step: step([{ nameAr: 'x', lon: 36, lat: 35, ...p }]) }).some((c) => c.kind === 'chime')).toBe(false);
    });
    it('cues come in time order', () => {
        const s = step([{ nameAr: 'حماة', kind: 'city', actor: 'liberated', lon: 36.758, lat: 35.132 }]);
        const at = stepCues({ actions: [ev('shelling', 5000), ev('drone', 1000)], step: s }).map((c) => c.at);
        expect([...at].sort((a, b) => a - b)).toEqual(at);
    });
});

describe('the engine rumble under moving columns', () => {
    const col = (at: number, dur: number, appearAt?: number) => ({ at, dur, appearAt });
    it('counts the columns on the move at clock t (a local rising standing in place does not drive)', () => {
        const cols = [col(0, 3000), col(1000, 3000), col(500, 500, 400)];
        expect(movingCount(cols, 200)).toBe(1);
        expect(movingCount(cols, 1500)).toBe(2);
        expect(movingCount(cols, 600)).toBe(1);
        expect(movingCount(cols, 5000)).toBe(0);
    });
    it('is silent with none, grows with more, and never passes its ceiling', () => {
        expect(rumbleGain(0)).toBe(0);
        expect(rumbleGain(2)).toBeGreaterThan(rumbleGain(1));
        expect(rumbleGain(40)).toBeCloseTo(GAIN.rumble, 9);
        expect(rumbleGain(8)).toBeLessThanOrEqual(GAIN.rumble);
    });
});

describe('the motorcycles at the head of the liberating columns', () => {
    const col = (at: number, dur: number, models: string[], appearAt?: number) => ({ at, dur, models, appearAt });
    it('counts only the moving columns that ride with bikes', () => {
        const cols = [col(0, 3000, ['motorcycle', 'motorcycle', 'walker', 'technical']), col(0, 3000, ['t72']), col(500, 500, ['motorcycle'], 400), col(2000, 3000, ['motorcycle', 'bmp1'])];
        expect(bikesMoving(cols, 100)).toBe(1);
        expect(bikesMoving(cols, 2500)).toBe(2);
        expect(bikesMoving(cols, 6000)).toBe(0);
    });
    it('silent with none, growing with more, never past its ceiling, and under the rumble', () => {
        expect(bikeGain(0)).toBe(0);
        expect(bikeGain(3)).toBeGreaterThan(bikeGain(1));
        expect(bikeGain(40)).toBeCloseTo(GAIN.moto, 9);
        expect(GAIN.moto).toBeLessThan(GAIN.rumble);
    });
});

describe('Saydnaya prison opened', () => {
    const prison = { nameAr: 'سجن صيدنايا', kind: 'base', actor: 'liberated', lon: 36.33, lat: 33.666 } as Partial<GeoStep['places'][number]>;
    it('a cell door is heard once, when the step frees the prison, at its switch cue (as its gate starts to swing)', () => {
        const cue = { type: 'lightsOut', at: 4100, dur: 800, at_: [36.33, 33.666] } as unknown as Action;
        const doors = stepCues({ actions: [cue], step: step([prison]) }).filter((c) => c.kind === 'door');
        expect(doors).toEqual([{ kind: 'door', at: 4100 }]);
        expect(stepCues({ actions: [], step: step([prison]) }).filter((c) => c.kind === 'door')).toEqual([{ kind: 'door', at: 3600 }]);
    });
    it('not for another base, nor a prison held by the regime; and it reaches the bus as a door', () => {
        expect(stepCues({ actions: [], step: step([{ ...prison, nameAr: 'مطار حماة' }]) }).some((c) => c.kind === 'door')).toBe(false);
        expect(stepCues({ actions: [], step: step([{ ...prison, actor: 'regime' }]) }).some((c) => c.kind === 'door')).toBe(false);
        const fired = new Set<number>();
        expect(cueSounds([{ kind: 'door', at: 1000 }], 990, 1010, fired)).toEqual([{ type: 'door' }]);
    });
});

describe('gain staging', () => {
    it('everything is quiet: a low master, and no voice louder than the master', () => {
        expect(GAIN.master).toBeLessThanOrEqual(0.4);
        for (const [k, v] of Object.entries(GAIN)) {
            expect(v, k).toBeGreaterThan(0);
            expect(v, k).toBeLessThanOrEqual(1);
        }
        // The room tone sits under everything else.
        expect(GAIN.room).toBeLessThan(Math.min(GAIN.click, GAIN.thud, GAIN.chime, GAIN.rumble));
    });
});

describe('cueSounds', () => {
    it('fires each cue once as the clock passes it, and none of those long gone after a jump in time', () => {
        const cues = [
            { kind: 'thud' as const, at: 1000, weight: 0.5 },
            { kind: 'chime' as const, at: 4000 },
        ];
        const fired = new Set<number>();
        expect(cueSounds(cues, 0, 900, fired)).toEqual([]);
        expect(cueSounds(cues, 900, 1016, fired)).toEqual([{ type: 'thud', weight: 0.5 }]);
        expect(cueSounds(cues, 1016, 1100, fired)).toEqual([]);
        // A jump straight to the step's end (paused stepping): nothing from the past is played.
        expect(cueSounds(cues, 1100, 6000, fired)).toEqual([]);
    });
    it('a raid behind the lines is heard as one small blast', () => {
        const fired = new Set<number>();
        expect(cueSounds([{ kind: 'thud' as const, at: 1000, weight: 0.4, strike: 'raid' as const }], 900, 1016, fired)).toEqual([{ type: 'impact', kind: 'drone', weight: 0.4 }]);
        expect(thudsOf('raid', 2400)).toHaveLength(1);
    });
});

describe('the sound bus', () => {
    it('drops events while nobody listens, and hands them over once the engine listens', () => {
        expect(soundBus.on).toBe(false);
        soundBus.emit({ type: 'step' });
        const got: SoundEvent[] = [];
        const off = soundBus.listen((e) => got.push(e));
        expect(soundBus.on).toBe(true);
        soundBus.emit({ type: 'chime' });
        off();
        soundBus.emit({ type: 'chime' });
        expect(got).toEqual([{ type: 'chime' }]);
        expect(soundBus.on).toBe(false);
    });
});
