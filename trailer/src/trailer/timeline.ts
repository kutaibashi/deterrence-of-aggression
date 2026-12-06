// The trailer's edit, in frames at 30 fps. v3 (owner 2026-12-06: v2 "didnt do its intended job of marketing for the
// map"; "the intro shouldnt be the same as the teaser"; "make it a story plus the map features"): a product trailer.
// The story of the twelve days is the thread; each beat shows a thing the visitor can do, on the board's real phone
// interface (public/board/u*, filmed by scripts/film.mjs from scripts/ui-shots.json); the Blender plates are the
// cinematic close-ups between them. No music, no voice.

export const FPS = 30;
export const DURATION = 2100; // 70 s

export type Shot = {
  id: string;
  from: number;
  dur: number;
  kind: 'plate' | 'board';
  /** frames on disk (folder public/<kind>s/<id>/0001.png …) */
  frames: number;
  /** first frame on disk to play (0-based) */
  start?: number;
  still?: string;
  stillFocus?: { x: number; y: number; zoom: number };
  grade?: 'frozen' | 'night' | 'dawn' | 'none';
  focus?: { x: number; y: number };
  push?: [number, number];
};

const P = (id: string, from: number, to: number, o: Partial<Shot> = {}): Shot => ({ id, from, dur: to - from, kind: 'plate', frames: to - from, grade: 'none', push: [1, 1], ...o });

/** Full-screen Blender plates (the miniatures up close). */
export const SHOTS: Shot[] = [
  P('b11-damascus', 0, 90, { frames: 75 }), // the hook: Damascus at dawn, fireworks (frames 0-74)
  P('b4-aleppo', 240, 420),
  P('b6-hama', 570, 690),
  P('b8-homs', 1020, 1200),
  P('b9-saydnaya', 1200, 1380),
  P('b11-damascus', 1380, 1455, { start: 75, frames: 75 }), // the rest of the Damascus plate, never repeated
];

/**
 * The board's interface in a phone. Each segment plays a filmed shot (public/board/<dir>/): `frames` numbered
 * frames stretched over the segment, or a list of named snapshots (`snaps`), each held `hold` frames.
 */
export type Screen = { id: string; from: number; to: number; dir: string; frames?: number; snaps?: string[]; hold?: number };
export const SCREENS: Screen[] = [
  { id: 'day1', from: 90, to: 240, dir: 'u1-d1', frames: 75 },
  { id: 'aleppo', from: 420, to: 570, dir: 'u2-aleppo', frames: 105 },
  { id: 'hama', from: 690, to: 770, dir: 'u3-hama', frames: 75 },
  { id: 'hama-slip', from: 770, to: 840, dir: 'u3-hama', snaps: ['slip'], hold: 70 },
  { id: 'search', from: 840, to: 1020, dir: 'u4-search', snaps: ['s00', 's01', 's02', 's03', 's04', 's05', 's06', 's07', 's08', 's09', 's10', 's11'], hold: 15 },
  { id: 'finale', from: 1455, to: 1695, dir: 'u5-finale', frames: 230 },
];

/** A finger on the phone (screen coordinates of the 1080 × 1920 shot): a tap at `at`. */
export const TAPS: { from: number; at: number; to: number; x: number; y: number }[] = [
  { from: 750, at: 768, to: 790, x: 505, y: 952 }, // Hama's name on the board
];

/** A brass ring drawn round a part of the interface (shot coordinates). */
export const RINGS: { from: number; to: number; x: number; y: number; w: number; h: number }[] = [
  { from: 170, to: 238, x: 40, y: 1500, w: 1000, h: 270 }, // the day buttons and the hour strip
  { from: 846, to: 930, x: 8, y: 8, w: 1064, h: 92 }, // the search field
];

/** The turn (the board on a phone and a laptop) and the end card are drawn by Turn.tsx and EndCard.tsx. */
export const TURN = { from: 1695, to: 1935 };
export const END = { from: 1935, to: 2100 };

/**
 * Words. `place`: 'over' (on a full-screen plate, upper half), 'head' (above the phone), 'turn' (over the devices).
 * Each stays up at least as long as it takes to read (13 Arabic characters a second).
 */
export type Card = { id: string; from: number; to: number; text: string; place: 'over' | 'head' | 'turn' };
export const CARDS: Card[] = [
  { id: 'hook', from: -20, to: 88, text: 'اثنا عشرَ يومًا\nغيّرت سوريا.', place: 'over' },
  { id: 'what', from: 96, to: 166, text: 'عِشها خطوةً خطوة،\nعلى مجسّمٍ تفاعليّ.', place: 'head' },
  { id: 'hours', from: 170, to: 238, text: 'كلّ خطوةٍ\nفي ساعتها الحقيقيّة.', place: 'head' },
  { id: 'aleppo', from: 330, to: 418, text: 'في ثلاثةِ أيّامٍ،\nعادت حلب.', place: 'over' },
  { id: 'cities', from: 426, to: 568, text: 'كلّ مدينةٍ\nتحتفل يوم تحرّرها.', place: 'head' },
  { id: 'tap', from: 696, to: 776, text: 'اضغط على أيّ بلدة...', place: 'head' },
  { id: 'slip', from: 780, to: 838, text: 'متى تحرّرت،\nومن أين نعرف.', place: 'head' },
  { id: 'search', from: 846, to: 1018, text: 'وابحث عن بلدتك.', place: 'head' },
  { id: 'homs', from: 1104, to: 1196, text: 'عاصمةُ الثورة.', place: 'over' },
  { id: 'gates', from: 1264, to: 1306, text: 'انفتحت أبوابٌ', place: 'over' },
  { id: 'never', from: 1308, to: 1378, text: 'ظنّ السوريّون\nأنّها لن تُفتح أبدًا.', place: 'over' },
  { id: 'finale', from: 1462, to: 1640, text: 'وفي الختام،\nالمعركةُ كلّها\nفي مشهدٍ واحد.', place: 'head' },
  { id: 'devices', from: 1705, to: 1815, text: 'على الهاتف والحاسوب.', place: 'turn' },
  { id: 'pick', from: 1821, to: 1932, text: 'اختر اليوم والمدينة،\nوتابع المعركة بنفسك.', place: 'turn' },
];

/** City titles on the plates: each slams in alone, then its words follow. Saydnaya lands like a gate (no dust). */
export const TITLES: { from: number; to: number; city: string; date: string; low?: boolean; gate?: boolean }[] = [
  { from: 250, to: 326, city: 'حلب', date: '29 تشرين الثاني' },
  { from: 580, to: 688, city: 'حماة', date: '5 كانون الأول' },
  { from: 1030, to: 1102, city: 'حمص', date: '8 كانون الأول', low: true },
  { from: 1210, to: 1262, city: 'صيدنايا', date: 'فُتح السجن في 8 كانون الأول', gate: true },
  { from: 1385, to: 1455, city: 'دمشق', date: 'فجر 8 كانون الأول 2024' },
];

/** «سوريا حرّة» slams in above the phone as the board's own closing card rises. */
export const FREE = { from: 1655, to: 1695 };
