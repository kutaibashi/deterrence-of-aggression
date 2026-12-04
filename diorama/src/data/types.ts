// Types of the files the pipeline exports into public/data and public/terrain. Coordinates are [lon, lat].

export const ACTORS = ['liberated', 'regime', 'sdf', 'isis', 'sfa', 'idf'] as const;
export type Actor = (typeof ACTORS)[number];

export type PlaceKind = 'city' | 'town' | 'base' | 'airport' | 'crossing' | 'road' | 'area';

/** How a place was taken or left: fought for, entered without a fight, or handed over by a withdrawal. */
export type How = 'fought' | 'entered' | 'withdrawal';

export type LonLat = [number, number];

export interface GeoPlace {
    nameAr: string;
    lon: number;
    lat: number;
    actor: Actor;
    kind: PlaceKind;
    /** false: the place is only marked; it does not change hands. */
    capture?: false;
    how?: How;
    /** No fighting reported there. */
    quiet?: true;
    /** Where the regime's forces pulled back to from this capture (sourced): the scene draws a regime column leaving. */
    retreatTo?: LonLat;
    /** Sources report tanks or guns the regime left behind here. */
    abandoned?: true;
    approx?: true;
    sources?: string[];
}

/** raid: an operation behind the lines (fighters storming a building), drawn as one small blast at it. */
export type EventKind = 'airstrike' | 'shelling' | 'drone' | 'raid';

export interface GeoEvent {
    kind: EventKind;
    by: string;
    lat: number;
    lon: number;
    nameAr: string;
    sources: string[];
}

export interface GeoArrow {
    from: LonLat;
    to: LonLat;
    kind?: 'strike';
}

export interface GeoStep {
    id: string;
    /** HH:MM or null when only the date is known. */
    time: string | null;
    labelAr: string;
    places: GeoPlace[];
    arrows: GeoArrow[];
    events?: GeoEvent[];
    /** The city this step celebrates (its announcement), when that is not the step its ground flips on. */
    celebrate?: string;
    /** Key into the control snapshots. */
    control: string;
    share: number;
    sources: string[];
    disputed?: string;
}

export interface GeoDay {
    day: number;
    date: string;
    weekdayAr: string;
    headlineAr: string;
    narrativeAr: string;
    quote?: { textAr: string; source: string };
    stats?: { labelAr: string; value: number }[];
    shareStart: number;
    steps: GeoStep[];
}

export type Ring = LonLat[];
/** GeoJSON-style MultiPolygon coordinates: polygons of rings. */
export type MultiPolygon = Ring[][];
export type MultiLine = LonLat[][];

/** Ground held per actor; an actor with no ground is omitted, `gain` and `front` appear only when non-empty. */
export type Snapshot = {
    [A in Actor]?: MultiPolygon;
} & {
    /** Ground the liberating forces took in the step that made this snapshot. */
    gain?: MultiPolygon;
    /** Front line between the liberated and the regime. */
    front?: MultiLine;
};

export type ControlFile = Record<string, Snapshot>;

export interface Basemap {
    outline: MultiPolygon;
    governorates: MultiPolygon[];
    euphrates: LonLat[];
    highways: { id: string; line: LonLat[] }[];
    neighbours: MultiPolygon[];
    sea: { lines: string[]; lon: number; lat: number };
    cities: { nameAr: string; lon: number; lat: number; rank: 1 | 2 | 3 }[];
    neighbourLabels: { nameAr: string; lon: number; lat: number }[];
}

export interface Source {
    id: string;
    title: string;
    publisher: string;
    url: string;
    date: string;
    video?: string;
    licence?: string;
}

/** terrain.json: bounding box [west, south, east, north] and the metres that grey 0 and 65535 stand for. */
export interface TerrainMeta {
    bbox: [number, number, number, number];
    minM: number;
    maxM: number;
}

/** Decoded 16-bit greyscale PNG: raw values, row 0 = north. */
export interface HeightImage {
    data: ArrayLike<number>;
    width: number;
    height: number;
}

/** Terrain heights in scene units (true scale, before vertical exaggeration), row 0 = north. */
export interface HeightField {
    data: Float32Array;
    width: number;
    height: number;
}
