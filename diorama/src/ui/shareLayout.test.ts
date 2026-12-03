import { describe, expect, it } from 'vitest';
import daysJson from '../../public/data/days.json';
import type { GeoDay } from '../data/types';
import { coverCrop, layoutShare, SHARE_SIZES, wrapLines, type Measure, type Rect, type ShareSize } from './shareLayout';

const DAYS = daysJson as unknown as GeoDay[];

/** A stand-in for canvas measureText: every character is half the font size wide. */
const measure: Measure = (text, font) => text.length * Number(/(\d+(?:\.\d+)?)px/.exec(font)![1]) * 0.5;
const perChar = (w: number) => (t: string) => t.length * w;

const TEXT = {
    kicker: 'اليوم 7',
    date: 'الثلاثاء 3 كانون الأول 2024',
    headline: 'على أبواب حماة',
    title: 'ردع العدوان: مجسّم المعركة',
    site: 'example.org/diorama',
};

const inside = (r: Rect, w: number, h: number) => r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h;
const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('SHARE_SIZES', () => {
    it('is a 1080×1350 portrait and a 1920×1080 landscape', () => {
        expect(SHARE_SIZES.portrait).toEqual({ width: 1080, height: 1350 });
        expect(SHARE_SIZES.landscape).toEqual({ width: 1920, height: 1080 });
    });
});

describe('wrapLines', () => {
    it('breaks between words only, keeping every word in order', () => {
        const text = 'دخلت القوات حماة من الشمال الشرقي صباحاً وبعد الظهر أعلنت السيطرة الكاملة عليها';
        const lines = wrapLines(text, 200, perChar(10));
        expect(lines.length).toBeGreaterThan(1);
        expect(lines.join(' ')).toBe(text);
        for (const l of lines) expect(l.length * 10).toBeLessThanOrEqual(200);
    });

    it('keeps one line when it fits, and puts a word longer than the width on its own line', () => {
        expect(wrapLines('دمشق حرّة', 500, perChar(10))).toEqual(['دمشق حرّة']);
        expect(wrapLines('أ بببببببببببببببببببببب ج', 100, perChar(10))).toEqual(['أ', 'بببببببببببببببببببببب', 'ج']);
    });

    it('stops at maxLines and ends the last line with an ellipsis that still fits', () => {
        const text = 'واحد اثنان ثلاثة أربعة خمسة ستة سبعة ثمانية تسعة عشرة';
        const lines = wrapLines(text, 120, perChar(10), 2);
        expect(lines).toHaveLength(2);
        expect(lines[1].endsWith('…')).toBe(true);
        for (const l of lines) expect(l.length * 10).toBeLessThanOrEqual(120);
    });

    it('collapses runs of spaces and returns nothing for empty text', () => {
        expect(wrapLines('  أ   ب  ', 500, perChar(10))).toEqual(['أ ب']);
        expect(wrapLines('   ', 500, perChar(10))).toEqual([]);
    });
});

describe('coverCrop', () => {
    it('crops the source to the target aspect, centred, inside the source', () => {
        const c = coverCrop(1920, 1080, 968, 760);
        expect(c.sw / c.sh).toBeCloseTo(968 / 760, 5);
        expect(c.sh).toBe(1080);
        expect(c.sx).toBeCloseTo((1920 - c.sw) / 2, 5);
        expect(c.sy).toBe(0);
        const tall = coverCrop(780, 1688, 1200, 968);
        expect(tall.sw).toBe(780);
        expect(tall.sw / tall.sh).toBeCloseTo(1200 / 968, 5);
        expect(tall.sy).toBeCloseTo((1688 - tall.sh) / 2, 5);
    });
});

describe('layoutShare', () => {
    const sizes: ShareSize[] = ['portrait', 'landscape'];

    it('keeps the photo and every text block on the image and apart from each other', () => {
        for (const size of sizes) {
            const l = layoutShare(size, TEXT, measure);
            expect(l.width).toBe(SHARE_SIZES[size].width);
            expect(l.height).toBe(SHARE_SIZES[size].height);
            expect(inside(l.photo, l.width, l.height)).toBe(true);
            for (const b of l.blocks) {
                expect(inside(b.box, l.width, l.height), `${size} ${b.role}`).toBe(true);
                expect(overlap(b.box, l.photo), `${size} ${b.role} over the photo`).toBe(false);
            }
            for (let i = 0; i < l.blocks.length; i++)
                for (let j = i + 1; j < l.blocks.length; j++)
                    expect(overlap(l.blocks[i].box, l.blocks[j].box), `${size} ${l.blocks[i].role}/${l.blocks[j].role}`).toBe(false);
        }
    });

    it('carries the day, the date, the headline, the board title and the site line', () => {
        for (const size of sizes) {
            const l = layoutShare(size, TEXT, measure);
            const text = (role: string) => l.blocks.find((b) => b.role === role)?.lines.join(' ');
            expect(text('kicker')).toBe(TEXT.kicker);
            expect(text('date')).toBe(TEXT.date);
            expect(text('headline')).toBe(TEXT.headline);
            expect(text('title')).toBe(TEXT.title);
            expect(text('site')).toBe(TEXT.site);
        }
    });

    it('sets a long headline smaller than a short one, and every line within its block', () => {
        const long = { ...TEXT, headline: 'إعلان تحرير كامل محافظة إدلب، والتقدم في ريف حماة الشمالي حتى أطراف المدينة، وقطع الطريق الدولي بين حماة وحلب' };
        for (const size of sizes) {
            const short = layoutShare(size, TEXT, measure).blocks.find((b) => b.role === 'headline')!;
            const longB = layoutShare(size, long, measure).blocks.find((b) => b.role === 'headline')!;
            expect(longB.size).toBeLessThan(short.size);
            for (const b of layoutShare(size, long, measure).blocks)
                for (const line of b.lines) expect(measure(line, b.font)).toBeLessThanOrEqual(b.box.w + 0.01);
        }
    });

    it('adds the day’s narrative only where it fits whole: always on the landscape, never cut on the portrait', () => {
        for (const d of DAYS) {
            const t = { ...TEXT, headline: d.headlineAr, narrative: d.narrativeAr };
            const wide = layoutShare('landscape', t, measure);
            expect(wide.blocks.find((b) => b.role === 'narrative')?.lines.join(' ')).toBe(d.narrativeAr);
            const tall = layoutShare('portrait', t, measure).blocks.find((b) => b.role === 'narrative');
            if (tall) expect(tall.lines.join(' ')).toBe(d.narrativeAr);
            for (const l of [wide, layoutShare('portrait', t, measure)]) {
                for (let i = 0; i < l.blocks.length; i++) {
                    expect(inside(l.blocks[i].box, l.width, l.height)).toBe(true);
                    expect(overlap(l.blocks[i].box, l.photo)).toBe(false);
                    for (let j = i + 1; j < l.blocks.length; j++) expect(overlap(l.blocks[i].box, l.blocks[j].box), `day ${d.day} ${l.blocks[i].role}/${l.blocks[j].role}`).toBe(false);
                }
            }
        }
        // A short headline leaves the portrait room for the story.
        const short = layoutShare('portrait', { ...TEXT, narrative: DAYS[0].narrativeAr }, measure);
        expect(short.blocks.some((b) => b.role === 'narrative')).toBe(true);
    });

    it('fits every headline in the data on both sizes without cutting it', () => {
        for (const size of sizes)
            for (const d of DAYS) {
                const h = layoutShare(size, { ...TEXT, headline: d.headlineAr }, measure).blocks.find((b) => b.role === 'headline')!;
                expect(h.lines.join(' ')).toBe(d.headlineAr);
            }
    });
});
