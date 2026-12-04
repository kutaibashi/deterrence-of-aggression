// Light follows the plate's clock (spec 6.1 item 3): the hour each step shows on the brass plate sets the table's
// light. Daylight comes in through the west window slit: cool and low at dawn, neutral by day, warm and low at dusk,
// gone at night, when only the pendant lamps' pools light the map. The values are keyframes over the day, linearly
// interpolated, so the light never jumps between two hours; a step change eases from the last step's light to the
// new one (stepLight), or jumps with reduced motion. Pure: the scene (Daylight.tsx) applies it to the lights.

export type Phase = 'dawn' | 'day' | 'dusk' | 'night';
export type RGB = [number, number, number];

export interface Light {
    phase: Phase;
    /** Daylight through the window: linear colour and intensity (directional light). */
    sun: { color: RGB; intensity: number };
    /** Sky/ground fill (hemisphere light intensity) and its sky colour. */
    ambient: number;
    sky: RGB;
    /** The pendant lamps (key spot and the second pool), a multiplier on their design intensity. */
    lamps: number;
    /** The cool rim from behind the table, a multiplier on its design intensity. */
    rim: number;
    /** Multiply on the room's baked texture (its bake is the lamp-lit room at night). */
    room: RGB;
    /** 0 by day, 1 at night: how strongly the bases' own lamps glow. */
    night: number;
}

/** Steps with no hour on the plate («خلال اليوم») are drawn in the middle of the day. */
export const UNTIMED_HOUR = 12;
/** The memorial (8 December): the morning after Damascus fell, early light. */
export const MEMORIAL_HOUR = 7.0;
/** How long the light takes to change at a step change (with the camera's 2 s flight). */
export const LIGHT_MS = 2400;
/** The least light the map ever gets (readability units, see readability()). */
export const READABLE_MIN = 0.4;

/** "06:35" → 6.5833; null or empty → UNTIMED_HOUR. */
export function hourOf(time: string | null | undefined): number {
    const m = time ? /^(\d{1,2}):(\d{2})/.exec(time) : null;
    if (!m) return UNTIMED_HOUR;
    return (Number(m[1]) % 24) + Number(m[2]) / 60;
}

/** Phase boundaries: night until 05:00, dawn until 07:30, day until 16:45, dusk until 19:45, then night. */
export function phaseAt(hour: number): Phase {
    const h = ((hour % 24) + 24) % 24;
    if (h < 5) return 'night';
    if (h < 7.5) return 'dawn';
    if (h < 16.75) return 'day';
    if (h < 19.75) return 'dusk';
    return 'night';
}

type Key = Omit<Light, 'phase'>;

const NIGHT: Key = { sun: { color: [0.5, 0.6, 0.85], intensity: 0 }, ambient: 0.07, sky: [0.3, 0.36, 0.52], lamps: 0.88, rim: 0.25, room: [0.85, 0.85, 0.9], night: 1 };
const DAWN: Key = { sun: { color: [0.42, 0.58, 1.0], intensity: 0.55 }, ambient: 0.12, sky: [0.4, 0.5, 0.75], lamps: 0.6, rim: 0.8, room: [0.92, 0.98, 1.12], night: 0.35 };
const DAY: Key = { sun: { color: [1.0, 0.96, 0.9], intensity: 1.15 }, ambient: 0.2, sky: [0.5, 0.54, 0.62], lamps: 0.75, rim: 1.0, room: [1.3, 1.28, 1.22], night: 0 };
const DUSK: Key = { sun: { color: [1.0, 0.46, 0.18], intensity: 0.9 }, ambient: 0.12, sky: [0.55, 0.4, 0.36], lamps: 0.65, rim: 0.7, room: [1.15, 0.95, 0.78], night: 0.4 };

/** Keyframes over the day (hour, light); 0 and 24 are the same night. */
const KEYS: [number, Key][] = [
    [0, NIGHT],
    [4.75, NIGHT],
    [6.25, DAWN],
    [8.0, DAY],
    [16.25, DAY],
    [18.25, DUSK],
    [20.0, NIGHT],
    [24, NIGHT],
];

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const lerp3 = (a: RGB, b: RGB, k: number): RGB => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

function mixKey(a: Key, b: Key, k: number): Key {
    return {
        sun: { color: lerp3(a.sun.color, b.sun.color, k), intensity: lerp(a.sun.intensity, b.sun.intensity, k) },
        ambient: lerp(a.ambient, b.ambient, k),
        sky: lerp3(a.sky, b.sky, k),
        lamps: lerp(a.lamps, b.lamps, k),
        rim: lerp(a.rim, b.rim, k),
        room: lerp3(a.room, b.room, k),
        night: lerp(a.night, b.night, k),
    };
}

/** The light at an hour of the day (0..24, wraps). */
export function lightAt(hour: number): Light {
    const h = hour === 24 ? 0 : ((hour % 24) + 24) % 24;
    let i = 0;
    while (i < KEYS.length - 2 && KEYS[i + 1][0] <= h) i++;
    const [h0, k0] = KEYS[i];
    const [h1, k1] = KEYS[i + 1];
    const k = Math.min(Math.max((h - h0) / (h1 - h0), 0), 1);
    return { phase: phaseAt(h), ...mixKey(k0, k1, k) };
}

/** Between two lights (k 0..1); the phase is the nearer end's. */
export function mixLight(a: Light, b: Light, k: number): Light {
    if (k <= 0) return a;
    if (k >= 1) return b;
    return { phase: k < 0.5 ? a.phase : b.phase, ...mixKey(a, b, k) };
}

const ease = (k: number) => k * k * (3 - 2 * k);

/** The light `elapsed` ms into a step that changed the light from `from` to `to`; reduced motion jumps. */
export function stepLight(from: Light, to: Light, elapsed: number, reduced: boolean): Light {
    if (reduced || elapsed >= LIGHT_MS) return to;
    return mixLight(from, to, ease(Math.max(elapsed, 0) / LIGHT_MS));
}

const luma = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/**
 * A rough measure of the light on the map (lamp pools, daylight, fill), in the units the bounds are written in:
 * the night (lamps and fill only) must stay at or above READABLE_MIN.
 */
export function readability(l: Light): number {
    return l.lamps * 0.4 + l.sun.intensity * luma(l.sun.color) * 0.6 + l.ambient;
}
