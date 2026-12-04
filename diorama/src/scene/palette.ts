// The piece's colours (spec 5.4). Faction colours are validated with the dataviz palette validator against the
// sand mid-tone; the record of that run is in palette.test.ts. Change one and re-run the validator.

/**
 * Faction washes. sdf and idf are also drawn hatched. idf is the spec's dark neutral grey (OKLab L 0.39), always
 * hatched; it is the documented exception to the validator's chroma floor (see palette.test.ts).
 * Owner's review, 3 Dec (spec 6.1.4): liberated was an olive-green that read olive-yellow on the sand and the SFA's
 * slate blue all but vanished; both moved (a clearer military green, a stronger blue), the rest kept.
 */
export const FACTIONS = {
    liberated: '#2d955a',
    regime: '#a23313',
    sdf: '#c5960f',
    sfa: '#4a8fe6',
    idf: '#454545',
} as const;

export type Faction = keyof typeof FACTIONS;

/**
 * Opacity of each faction's coat over the terrain (wash.ts). Sand is close to blue's complement and mutes it, so the
 * SFA's coat is laid thicker; the others keep the coat they had.
 */
export const COAT_ALPHA: Record<Faction, number> = { liberated: 0.55, regime: 0.55, sdf: 0.55, sfa: 0.82, idf: 0.55 };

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
    plaster: '#8d8a84',
    /** The sea: dark resin. */
    resin: '#14262b',
    /** River and lake resin, glossy. */
    water: '#2d4a4c',
    /** Painted map furniture: governorate borders, roads. */
    ink: '#3a2f22',
    road: '#5a4a36',
    faction: FACTIONS,
} as const;
