import { describe, expect, it } from 'vitest';
import daysJson from '../../public/data/days.json';
import sourcesJson from '../../public/data/sources.json';
import type { GeoDay, Source } from '../data/types';
import { indexSources } from './format';
import { findPlace, nearestOnScreen, normalizeAr, placeIndex, searchPlaces, slipData, slipPosition } from './places';

const DAYS = daysJson as unknown as GeoDay[];
const SOURCES = sourcesJson as unknown as Source[];
const INDEX = indexSources(SOURCES);
const ENTRIES = placeIndex(DAYS);

describe('normalizeAr', () => {
    it('ignores tashkeel and tatweel', () => {
        expect(normalizeAr('حَمَاةُ')).toBe(normalizeAr('حماة'));
        expect(normalizeAr('حـــلب')).toBe('حلب');
    });
    it('unifies the hamza forms of alif, taa marbuta with haa, and alif maqsura with yaa', () => {
        expect(normalizeAr('إدلب')).toBe('ادلب');
        expect(normalizeAr('أبو الظهور')).toBe('ابو الظهور');
        expect(normalizeAr('آمنة')).toBe('امنه');
        expect(normalizeAr('حماة')).toBe(normalizeAr('حماه'));
        expect(normalizeAr('مصطفى')).toBe(normalizeAr('مصطفي'));
    });
    it('trims and collapses spaces', () => {
        expect(normalizeAr('  دير   الزور ')).toBe('دير الزور');
    });
});

describe('placeIndex: one entry per place, at the step where it changed hands', () => {
    it('has one entry per distinct name', () => {
        const names = new Set(DAYS.flatMap((d) => d.steps.flatMap((s) => s.places.map((p) => normalizeAr(p.nameAr)))));
        expect(ENTRIES.length).toBe(names.size);
        expect(new Set(ENTRIES.map((e) => e.key)).size).toBe(ENTRIES.length);
    });
    it('takes the step where the place was captured, not an earlier mention without a change', () => {
        const nayrab = findPlace(ENTRIES, 'مطار النيرب')!;
        expect(nayrab.step.id).toBe('d4s1');
        expect(nayrab.changed).toBe(true);
        const qubtan = findPlace(ENTRIES, 'قبتان الجبل')!;
        expect(qubtan.step.id).toBe('d1s2');
    });
    it('keeps the first capture when a place is mentioned again later (Aleppo, 2 December)', () => {
        const aleppo = findPlace(ENTRIES, 'حلب')!;
        expect(aleppo.step.id).toBe('d4s1');
        expect(aleppo.day).toBe(4);
    });
    it('knows the flat step index and the step number in its day', () => {
        const hama = findPlace(ENTRIES, 'حماه')!;
        expect(hama.step.id).toBe('d9s2');
        const flat = DAYS.flatMap((d) => d.steps);
        expect(flat[hama.index].id).toBe('d9s2');
        expect(DAYS[8].steps[hama.stepNo - 1].id).toBe('d9s2');
    });
});

describe('slipData', () => {
    it('assembles the name, day, date, hour, label, how and holder', () => {
        const s = slipData(findPlace(ENTRIES, 'السلمية')!, INDEX);
        expect(s.name).toBe('السلمية');
        expect(s.day).toBe(10);
        expect(s.date).toBe('6 كانون الأول 2024');
        expect(s.hour).toBe('14:30');
        expect(s.label).toBe('السيطرة على السلمية والقرى المحيطة بها');
        expect(s.how).toBe('دون قتال');
        expect(s.holder).toBe('محرّر');
        expect(s.textHref).toBe('?text=1#d10s5');
    });
    it('gives «خلال اليوم» for a step with no hour, never a made-up one', () => {
        const step = DAYS.flatMap((d) => d.steps).find((x) => x.time === null && x.places.some((p) => p.capture !== false))!;
        const name = step.places.find((p) => p.capture !== false)!.nameAr;
        const s = slipData(findPlace(ENTRIES, name)!, INDEX);
        expect(s.hour).toBe('خلال اليوم');
    });
    it('names another holder by its legend name (the SDF at Deir ez-Zor, the SFA at Palmyra)', () => {
        expect(slipData(findPlace(ENTRIES, 'دير الزور')!, INDEX).holder).toBe('قسد');
        expect(slipData(findPlace(ENTRIES, 'تدمر')!, INDEX).holder).toBe('جيش سوريا الحرة');
    });
    it("carries the step's disputed note", () => {
        const s = slipData(findPlace(ENTRIES, 'نبل')!, INDEX);
        expect(s.disputed).toBe(DAYS.flatMap((d) => d.steps).find((x) => x.id === 'd4s9')!.disputed);
        expect(slipData(findPlace(ENTRIES, 'السلمية')!, INDEX).disputed).toBeUndefined();
    });
    it("lists the place's sources first, then the step's, once each, with their links", () => {
        const e = findPlace(ENTRIES, 'السلمية')!;
        const s = slipData(e, INDEX);
        const want = [...new Set([...(e.place.sources ?? []), ...e.step.sources])].filter((id) => INDEX[id]);
        expect(s.sources.map((x) => x.id)).toEqual(want);
        expect(s.sources[0].id).toBe('stv-live-1205');
        expect(s.sources[0].url).toBe(INDEX['stv-live-1205'].url);
        expect(s.sources[0].text).toBe('تلفزيون سوريا');
    });
});

describe('nearestOnScreen: the place under a tap', () => {
    const pts = [
        { key: 'a', x: 100, y: 100 },
        { key: 'b', x: 130, y: 100 },
    ];
    it('picks the nearest anchor within the radius', () => {
        expect(nearestOnScreen(pts, 112, 101, 24)).toBe('a');
        expect(nearestOnScreen(pts, 120, 100, 24)).toBe('b');
    });
    it('picks nothing farther than the radius', () => {
        expect(nearestOnScreen(pts, 200, 200, 24)).toBeNull();
    });
});

describe('slipPosition: the slip beside its place, inside the window', () => {
    it('stands above the point, centred on it, when there is room', () => {
        expect(slipPosition(500, 400, 200, 150, 1000, 800)).toEqual({ left: 400, top: 236, below: false });
    });
    it('hangs below the point when the top has no room', () => {
        const p = slipPosition(500, 100, 200, 150, 1000, 800);
        expect(p.below).toBe(true);
        expect(p.top).toBe(114);
    });
    it('is kept inside the window sideways', () => {
        expect(slipPosition(20, 400, 200, 150, 1000, 800).left).toBe(8);
        expect(slipPosition(990, 400, 200, 150, 1000, 800).left).toBe(792);
    });
});

describe('searchPlaces: names across all steps, Arabic-normalised', () => {
    const names = (q: string) => searchPlaces(ENTRIES, q).map((e) => e.nameAr);
    it('finds by prefix and by substring, prefix first', () => {
        const r = names('حم');
        expect(r[0]).toBe('حماة');
        expect(r).toContain('حمص');
        expect(names('زور')).toContain('دير الزور');
    });
    it('matches a word inside the name, with or without its article', () => {
        expect(names('سفيرة')).toContain('السفيرة');
        expect(names('السفيرة')[0]).toBe('السفيرة');
    });
    it('ignores tashkeel and the spelling of hamza, taa marbuta and alif maqsura', () => {
        expect(names('حماه')[0]).toBe('حماة');
        expect(names('ابو الظهور')[0]).toBe('أبو الظهور');
        expect(names('اللاذقيه')).toContain('اللاذقية');
        expect(names('حَمَاة')[0]).toBe('حماة');
    });
    it('lists 8 at most, and nothing for an empty or blank query', () => {
        expect(searchPlaces(ENTRIES, 'ا').length).toBe(8);
        expect(searchPlaces(ENTRIES, '')).toEqual([]);
        expect(searchPlaces(ENTRIES, '   ')).toEqual([]);
    });
    it('carries the day each result changed hands', () => {
        const hama = searchPlaces(ENTRIES, 'حماة')[0];
        expect(hama.day).toBe(9);
    });
    it('finds nothing for a name not in the story', () => {
        expect(searchPlaces(ENTRIES, 'باريس')).toEqual([]);
    });
});
