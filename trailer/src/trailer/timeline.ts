// The trailer's edit, in frames at 30 fps. v4 (owner 2026-12-07: v3's "ideas are all over the place", "showing the last
// celebration as feature?", "how the programs and product advertise their features?"; "think again, search online").
// Built like a product video: the payoff in the first seconds (the whole country turning green, the board's own
// replay), the name, three numbered features each shown the same way (number and headline above, the real phone
// interface below, one thing demonstrated), the wow (the miniatures up close), one call to action. No music, no voice.

export const FPS = 30;
export const DURATION = 1630; // 54.3 s

export type Shot = {
  id: string;
  from: number;
  dur: number;
  kind: 'plate' | 'board';
  /** frames on disk (folder public/<kind>s/<id>/0001.png …) */
  frames: number;
  /** first frame on disk to play (0-based) */
  start?: number;
  focus?: { x: number; y: number };
  push?: [number, number];
  /** the plate follows a dive: it starts pushed in and settles */
  dive?: boolean;
};

const P = (id: string, from: number, to: number, o: Partial<Shot> = {}): Shot => ({ id, from, dur: to - from, kind: 'plate', frames: to - from, push: [1, 1], ...o });

/**
 * Full-screen Blender plates. v7 (owner 2026-12-07: "show the city of homs celebrate then show the video, show the hama
 * fights then show النواعير"): each feature ends on a city's moment on the board, the phone dives into it, and the
 * city's miniature takes over.
 */
export const SHOTS: Shot[] = [
  P('b4-aleppo', 120, 215, { frames: 95 }), // the name, over the Citadel
  P('b8-homs', 485, 545, { start: 60, frames: 60, dive: true }), // the steps end on Homs freed
  P('b6-hama', 815, 875, { start: 30, frames: 60, dive: true }), // the tap on Hama, its fighting
  P('b9-saydnaya', 1115, 1165, { start: 60, frames: 50, dive: true }), // the search lands on the prison
  P('b11-damascus', 1195, 1245, { start: 75, frames: 50, dive: true }), // Damascus on the last day, into the devices
];

/** The phone (or the full-screen board) pushes into the city at `at`; x, y in shot coordinates (1080 × 1920). */
export const DIVES: { at: number; x: number; y: number }[] = [
  { at: 485, x: 480, y: 795 }, // Homs
  { at: 815, x: 505, y: 952 }, // Hama
  { at: 1115, x: 520, y: 930 }, // Saydnaya
  { at: 1195, x: 830, y: 1520 }, // Damascus
];

/** The landmarks' names: the only words on the wow cuts (owner 2026-12-07: show only the landmarks). */
export const LABELS: { from: number; to: number; text: string }[] = [
  { from: 489, to: 545, text: 'ساعة حمص' },
  { from: 819, to: 875, text: 'نواعير حماة' },
  { from: 1119, to: 1165, text: 'سجن صيدنايا' },
  { from: 1199, to: 1245, text: 'الجامع الأموي' },
];

/**
 * The board's interface (public/board/<dir>/, filmed by scripts/film.mjs). `frames`: numbered frames stretched over
 * the segment; `snaps`: named snapshots, each held `hold` frames. `full`: full screen (the hook), else in the phone.
 */
export type Screen = { id: string; from: number; to: number; dir: string; frames?: number; start?: number; snaps?: string[]; hold?: number; holds?: number[]; full?: boolean };
const snaps = (p: string, n: number) => Array.from({ length: n }, (_, i) => `${p}${String(i).padStart(2, '0')}`);
export const SCREENS: Screen[] = [
  { id: 'wash', from: 0, to: 120, dir: 'h1-wash', frames: 120, full: true },
  // feature 1: the steps from day 10 to Homs freed on day 12 (scripts/ui-shots-3.json), then Homs on its moment
  { id: 'steps', from: 215, to: 435, dir: 'u7-steps', snaps: snaps('m', 9), holds: [60, 20, 20, 20, 20, 20, 20, 20, 20] },
  { id: 'homs', from: 435, to: 485, dir: 'u7-homs', frames: 60 },
  { id: 'hama', from: 545, to: 625, dir: 'u3-hama', frames: 75 },
  { id: 'slip', from: 625, to: 815, dir: 'u3-hama', snaps: ['slip'], hold: 190 },
  // feature 3: «صيدنايا» typed letter by letter, Enter, the board flies to the prison and opens its card
  { id: 'search', from: 875, to: 1115, dir: 'u8-search', snaps: snaps('q', 16), holds: [24, 12, 12, 12, 12, 12, 12, 12, 20, 16, 16, 16, 16, 16, 16, 16] },
  // Damascus on the last day, the whole board (no interface), between Saydnaya and the mosque
  { id: 'damascus', from: 1165, to: 1195, dir: 'u9-damascus', frames: 30, start: 10, full: true },
];

/** A fingertip on the phone (shot coordinates, 1080 × 1920): it presses at `at`. */
export const TAPS: { from: number; at: number; to: number; x: number; y: number }[] = [
  // «التالي», once per step (the next snapshot lands a frame after each press)
  ...Array.from({ length: 8 }, (_, k) => {
    const at = 275 + 20 * k - 2;
    return { from: at - 10, at, to: at + 10, x: 300, y: 1448 };
  }),
  { from: 605, at: 623, to: 640, x: 505, y: 952 }, // Hama's name on the board
];

/** A brass ring round a part of the interface (shot coordinates). */
export const RINGS: { from: number; to: number; x: number; y: number; w: number; h: number }[] = [
  { from: 222, to: 272, x: 24, y: 1100, w: 1032, h: 265 }, // the step card: what happened, with its sources
  { from: 700, to: 812, x: 24, y: 1640, w: 1032, h: 180 }, // the place card's sources
  { from: 882, to: 980, x: 8, y: 8, w: 1064, h: 92 }, // the search field
];

/** The three features: a brass number above the headline while the chapter runs. */
export const CHAPTERS: { n: number; from: number; to: number }[] = [
  { n: 1, from: 215, to: 472 },
  { n: 2, from: 545, to: 802 },
  { n: 3, from: 875, to: 1102 },
];

/** The name: «ردع العدوان» slams in over the Citadel, the line under it follows. */
export const BRAND = { from: 124, to: 213 };

/** The board on a phone and a laptop (Turn.tsx), then the end card (EndCard.tsx). */
export const TURN = { from: 1245, to: 1485 };
export const END = { from: 1485, to: 1630 };

/**
 * Words. `place`: 'top' (the hook, over the map), 'head' (above the phone), 'over' (on a plate), 'turn' (over the devices).
 * Each stays up at least as long as it takes to read (13 Arabic characters a second).
 */
export type Card = { id: string; from: number; to: number; text: string; place: 'top' | 'over' | 'head' | 'turn' };
export const CARDS: Card[] = [
  { id: 'hook', from: -20, to: 118, text: 'اثنا عشرَ يومًا\nحرّرت سوريا.', place: 'top' },
  { id: 'f1', from: 222, to: 470, text: 'تابِع المعركة\nخطوةً بخطوة.', place: 'head' },
  { id: 'f2a', from: 552, to: 660, text: 'اضغط على أيّ بلدة.', place: 'head' },
  { id: 'f2b', from: 666, to: 800, text: 'متى تحرّرت، وكيف،\nوبأيّ مصدر.', place: 'head' },
  { id: 'f3', from: 882, to: 1100, text: 'ابحث عن بلدتك.', place: 'head' },
  { id: 'back', from: 1255, to: 1365, text: 'عُد إلى أيّ يوم،\nوإلى أيّ ساعةٍ فيه.', place: 'turn' },
  { id: 'free', from: 1371, to: 1482, text: 'مجّانًا في متصفّحك،\nعلى الهاتف والحاسوب.', place: 'turn' },
];

/** Kept for the type's other users; v4 has no city titles. */
export const TITLES: { from: number; to: number; city: string; date: string; low?: boolean; gate?: boolean }[] = [];
export const FREE = { from: -1, to: -1 };
