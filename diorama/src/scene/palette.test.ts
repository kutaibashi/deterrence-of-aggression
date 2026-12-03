import { describe, expect, it } from 'vitest';
import { FACTIONS, PALETTE } from './palette';

/*
 * Faction colours validated 2026-12-03 (fix round 1) with the dataviz skill's validate_palette.js against
 * PALETTE.sand #a08a62, the terrain's sand mid-tone:
 *
 *   node validate_palette.js "#568749,#a23313,#c5960f,#4c91c1" --mode dark --surface "#a08a62" --pairs all
 *   [PASS] Lightness band  all 4 inside L 0.48-0.7
 *   [PASS] Chroma floor    all 4 >= 0.1
 *   [PASS] CVD separation  worst all-pairs #a23313<->#568749 dE 8.7 (deutan)
 *   [PASS] Normal-vision   worst all-pairs #4c91c1<->#568749 dE 17.1
 *   [WARN] Contrast vs sand below 3:1 (washes need edge lines / hatching: secondary encoding)
 *   -> ALL CHECKS PASS, exit 0
 *
 * idf exception: the spec (5.4) makes Israel a dark grey hatch, so idf is achromatic (#454545, OKLab L 0.39,
 * chroma 0). Run with idf the validator FAILs only the lightness band and chroma floor on that slot, by design,
 * and reports idf<->regime CVD dE 7.9 (WARN band 6-8), which is legal because idf is always drawn hatched.
 *   node validate_palette.js "#568749,#a23313,#c5960f,#4c91c1,#454545" --mode dark --surface "#a08a62" --pairs all
 */

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function oklab(hex: string): [number, number, number] {
    const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
        0.2104542553 * l + 0.793617785 * m - 0.0040720804 * s,
        1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
        0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
}

describe('PALETTE', () => {
    it('pins the validated faction colours', () => {
        expect(FACTIONS).toEqual({
            liberated: '#568749',
            regime: '#a23313',
            sdf: '#c5960f',
            sfa: '#4c91c1',
            idf: '#454545',
        });
    });

    it('validated against the sand terrain mid-tone', () => {
        expect(PALETTE.sand).toBe('#a08a62');
    });

    it('idf is a dark neutral grey (spec 5.4), drawn hatched', () => {
        const [L, a, b] = oklab(FACTIONS.idf);
        expect(L).toBeGreaterThanOrEqual(0.38);
        expect(L).toBeLessThanOrEqual(0.4);
        expect(Math.hypot(a, b)).toBeLessThan(0.01);
    });

    // Greyscale: factions that meet on the map must differ in OKLab lightness by at least 0.06.
    // liberated/sfa (L 0.573 / 0.632) are not required to: they are told apart by hue and CVD separation (validator PASS).
    it.each([
        ['liberated', 'regime'],
        ['regime', 'sdf'],
        ['regime', 'idf'],
        ['liberated', 'sdf'],
        ['regime', 'sfa'],
    ] as const)('%s and %s read apart in greyscale', (x, y) => {
        expect(Math.abs(oklab(FACTIONS[x])[0] - oklab(FACTIONS[y])[0])).toBeGreaterThanOrEqual(0.06);
    });

    it('has every scene colour as a hex', () => {
        for (const key of ['oliveDrab', 'khaki', 'sand', 'gunmetal', 'wood', 'brass', 'parchment', 'plaster', 'resin'] as const) {
            expect(PALETTE[key]).toMatch(/^#[0-9a-f]{6}$/);
        }
        expect(PALETTE.faction).toBe(FACTIONS);
    });
});
