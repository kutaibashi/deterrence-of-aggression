// The piece's colours (spec 5.4). Faction colours are validated with the dataviz palette validator against the
// sand mid-tone; the record of that run is in palette.test.ts. Change one and re-run the validator.

/** Faction washes. sdf and idf are also drawn hatched. idf is a dark plum-slate: the validator's chroma floor rules out a true grey. */
export const FACTIONS = {
    liberated: '#658642',
    regime: '#a62f04',
    sdf: '#c5901f',
    sfa: '#4d84c2',
    idf: '#734f8e',
} as const;

export type Faction = keyof typeof FACTIONS;

export const PALETTE = {
    // Scene: military, not brand.
    oliveDrab: '#4f5a2c',
    khaki: '#b3a275',
    /** Terrain sand mid-tone; the surface the faction colours were validated on. */
    sand: '#a08a62',
    /** Pale sand of the desert flats. */
    sandLight: '#c2ad84',
    /** Rock of the high ground. */
    rock: '#7b7166',
    /** Scrub of the wetter west. */
    scrub: '#606a3a',
    gunmetal: '#2b3236',
    wood: '#3b2415',
    brass: '#b08d57',
    parchment: '#e9dfc4',
    /** Unpainted neighbours. */
    plaster: '#aaa59b',
    /** The sea: dark resin. */
    resin: '#14262b',
    /** River and lake resin, glossy. */
    water: '#2d4a4c',
    /** Painted map furniture: governorate borders, roads. */
    ink: '#3a2f22',
    road: '#5a4a36',
    faction: FACTIONS,
} as const;
