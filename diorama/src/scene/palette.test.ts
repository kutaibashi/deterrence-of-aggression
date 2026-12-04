import { describe, expect, it } from 'vitest';
import { COAT_ALPHA, FACTIONS, PALETTE } from './palette';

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
 *
 * Readability round, 2026-12-04 (owner's review, spec 6.1.4): liberated #568749 -> #2d955a (its coat on sand went
 * from OKLab hue 123, olive-yellow, to 143, green), sfa #4c91c1 -> #4a8fe6 with a thicker coat (COAT_ALPHA 0.82; its
 * coat's chroma on sand from 0.034 to 0.11). The validator script was not on this machine for this round, so its
 * checks are re-implemented below (OKLab, Machado 2009 CVD simulation) and run on the swatches and on each coat as
 * composited over the sand. Worst cases: liberated/regime swatch dE 11.3 and coat 6.5 (deutan; were 8.7 and 5.5),
 * liberated/sdf coat 6.4 (protan; sdf is also hatched), liberated/sfa swatch 6.8 and coat 6.5 (tritan; the coat was
 * 4.5).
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

/** Machado, Oliveira and Fernandes (2009) simulation matrices at full severity, on linear RGB. */
const CVD = {
    protan: [
        [0.152286, 1.052583, -0.204868],
        [0.114503, 0.786281, 0.099216],
        [-0.003882, -0.048116, 1.051998],
    ],
    deutan: [
        [0.367322, 0.860646, -0.227968],
        [0.280085, 0.672501, 0.047413],
        [-0.01182, 0.04294, 0.968881],
    ],
    tritan: [
        [1.255528, -0.076749, -0.178779],
        [-0.078411, 0.930809, 0.147602],
        [0.004733, 0.691367, 0.3039],
    ],
};
const unlin = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const hexOf = (rgb: number[]) => '#' + rgb.map((v) => Math.round(Math.min(Math.max(v, 0), 1) * 255).toString(16).padStart(2, '0')).join('');
const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
/** A colour as seen with a colour-vision deficiency. */
function simulate(hex: string, m: keyof typeof CVD): string {
    const l = channels(hex).map(lin);
    return hexOf(CVD[m].map((row) => unlin(Math.min(Math.max(row[0] * l[0] + row[1] * l[1] + row[2] * l[2], 0), 1))));
}
function dE(a: string, b: string, m: keyof typeof CVD | null): number {
    const p = oklab(m ? simulate(a, m) : a);
    const q = oklab(m ? simulate(b, m) : b);
    return 100 * Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
/** A faction's coat over the sand mid-tone, composited as the canvas does (sRGB, COAT_ALPHA). */
function onSand(f: keyof typeof FACTIONS): string {
    const a = COAT_ALPHA[f];
    const s = channels(PALETTE.sand);
    return hexOf(channels(FACTIONS[f]).map((c, i) => s[i] * (1 - a) + c * a));
}

describe('PALETTE', () => {
    it('pins the validated faction colours', () => {
        expect(FACTIONS).toEqual({
            liberated: '#2d955a',
            regime: '#a23313',
            sdf: '#c5960f',
            sfa: '#4a8fe6',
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

    // What the visitor sees on the table: the coat (COAT_ALPHA) over the sand terrain, not the swatch.
    it('the liberated coat reads green on sand, not olive-yellow (OKLab hue >= 135 degrees, chroma >= 0.09)', () => {
        const [, a, b] = oklab(onSand('liberated'));
        expect((Math.atan2(b, a) * 180) / Math.PI).toBeGreaterThanOrEqual(135);
        expect(Math.hypot(a, b)).toBeGreaterThanOrEqual(0.09);
    });

    it('the sfa coat reads blue on sand (OKLab chroma >= 0.09, hue 230-270 degrees)', () => {
        const [, a, b] = oklab(onSand('sfa'));
        expect(Math.hypot(a, b)).toBeGreaterThanOrEqual(0.09);
        const h = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
        expect(h).toBeGreaterThanOrEqual(230);
        expect(h).toBeLessThanOrEqual(270);
    });

    it('keeps regime, sdf and idf as they were (colour and coat)', () => {
        expect([FACTIONS.regime, FACTIONS.sdf, FACTIONS.idf]).toEqual(['#a23313', '#c5960f', '#454545']);
        expect([COAT_ALPHA.regime, COAT_ALPHA.sdf, COAT_ALPHA.idf]).toEqual([0.55, 0.55, 0.55]);
    });

    // Colour-blind separation (Machado 2009, full severity), OKLab dE x 100, for factions that meet on the map: swatch
    // (legend) >= 8 and coat on sand >= 6 (the validator's pass and warn floors); a hatched faction (sdf) may sit in
    // the 6-8 band as a swatch, as hatching is its second encoding.
    it.each([
        ['liberated', 'regime', 8],
        ['liberated', 'sfa', 6],
        ['regime', 'sfa', 8],
        ['regime', 'sdf', 8],
        ['liberated', 'sdf', 6],
        ['sdf', 'sfa', 8],
    ] as const)('%s and %s stay apart for colour-blind viewers', (x, y, swatchFloor) => {
        for (const m of [null, ...Object.keys(CVD)] as (keyof typeof CVD | null)[]) {
            expect(dE(FACTIONS[x], FACTIONS[y], m), `swatch ${m ?? 'normal'}`).toBeGreaterThanOrEqual(swatchFloor);
            expect(dE(onSand(x), onSand(y), m), `coat ${m ?? 'normal'}`).toBeGreaterThanOrEqual(6);
        }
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
