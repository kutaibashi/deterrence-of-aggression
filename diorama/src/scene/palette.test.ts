import { describe, expect, it } from 'vitest';
import { FACTIONS, PALETTE } from './palette';

/*
 * Faction colours validated 2026-12-03 with the dataviz skill's validate_palette.js:
 *   node validate_palette.js "#658642,#a62f04,#c5901f,#4d84c2,#734f8e" --mode dark --surface "#a08a62" [--pairs all]
 * Result (adjacent and all-pairs): ALL CHECKS PASS, exit 0.
 *   [PASS] Lightness band  all 5 inside L 0.48-0.7
 *   [PASS] Chroma floor    all 5 >= 0.1
 *   [PASS] CVD separation  worst all-pairs #c5901f<->#658642 dE 8.1 (protan)
 *   [PASS] Normal-vision   worst all-pairs #c5901f<->#658642 dE 15.0
 *   [WARN] Contrast vs the sand surface below 3:1 (washes need edge lines: secondary encoding).
 * Surface #a08a62 is PALETTE.sand, the terrain's sand mid-tone.
 */
describe('PALETTE', () => {
    it('pins the validated faction colours', () => {
        expect(FACTIONS).toEqual({
            liberated: '#658642',
            regime: '#a62f04',
            sdf: '#c5901f',
            sfa: '#4d84c2',
            idf: '#734f8e',
        });
    });

    it('validated against the sand terrain mid-tone', () => {
        expect(PALETTE.sand).toBe('#a08a62');
    });

    it('has every scene colour as a hex', () => {
        for (const key of ['oliveDrab', 'khaki', 'sand', 'gunmetal', 'wood', 'brass', 'parchment', 'plaster', 'resin'] as const) {
            expect(PALETTE[key]).toMatch(/^#[0-9a-f]{6}$/);
        }
        expect(PALETTE.faction).toBe(FACTIONS);
    });
});
