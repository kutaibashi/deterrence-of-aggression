// The trailer's edit: every shot and every line of text, in frames at 30 fps (qa/motion-contract.md §3).
// Shots read square 2160 px plates: Blender hero plates (public/plates/<id>/), board frames filmed from the live board
// (public/board/<id>/, scripts/film.mjs) and the real interface (public/board/t*, scripts/turn-shots.json).

export const FPS = 30;
export const DURATION = 2100; // 70 s

export type Shot = {
  id: string;
  from: number;
  dur: number;
  kind: 'plate' | 'board';
  /** plates are 1920 px squares (Blender deliver), board frames 2160 */
  /** frames on disk (folder public/<kind>s/<id>/0001.png …) */
  frames: number;
  /** until a Blender plate exists: a still of the board standing in for it (public/grabs/<still>.png), graded */
  still?: string;
  stillFocus?: { x: number; y: number; zoom: number };
  grade?: 'frozen' | 'night' | 'dawn' | 'none';
  /** subject position in the square plate (0–1), so each aspect crops around it */
  focus?: { x: number; y: number };
  /** slow push: scale at the start and the end of the shot */
  push?: [number, number];
};

const P = (id: string, from: number, to: number, o: Partial<Shot> = {}): Shot => ({ id, from, dur: to - from, kind: 'plate', frames: to - from, ...o });
const B = (id: string, from: number, to: number, frames: number, o: Partial<Shot> = {}): Shot => ({ id, from, dur: to - from, kind: 'board', frames, ...o });

export const SHOTS: Shot[] = [
  // delivered living plates (owner picks 2026-12-06): the camera moves inside the plate, so no push
  // 0-170 the frozen board is drawn by Trailer.tsx (frame 0001, still); here the board comes alive from frame 0001
  P('b1-cold-open', 170, 240, { grade: 'none', push: [1.12, 1.0] }),
  P('b2-break', 240, 360, { still: 'd3-aleppo', stillFocus: { x: 0.5, y: 0.5, zoom: 1.1 }, grade: 'none', push: [1.04, 1.12] }),
  B('r3a-d1s2', 360, 400, 40),
  B('r3b-d2s5', 400, 440, 40),
  B('r3c-d3s7', 440, 480, 40),
  P('b4-aleppo', 480, 660, { grade: 'none', push: [1, 1] }),
  B('r5a-d4s3', 660, 700, 40),
  B('r5b-d6s1', 700, 740, 40),
  B('r5c-d9s1', 740, 780, 40),
  P('b6-hama', 780, 900, { grade: 'none', push: [1, 1] }),
  B('r7a-d9s3', 900, 940, 40),
  B('r7b-d10s1', 940, 980, 40),
  B('r7c-d11s4', 980, 1020, 40),
  P('b8-homs', 1020, 1200, { grade: 'none', push: [1, 1] }),
  P('b9-saydnaya', 1200, 1380, { grade: 'none', push: [1, 1] }),
  B('r10a-d12s1', 1380, 1440, 60),
  B('r10b-d12s2', 1440, 1500, 60),
  B('r10c-d12s3', 1500, 1560, 60),
  P('b11-damascus', 1560, 1710, { grade: 'none', push: [1, 1] }),
  B('r12-finale', 1710, 1800, 90, { push: [1.0, 1.05] }),
];

/** The turn (1800–2040) and the end card (2040–2100) are drawn by Turn.tsx and EndCard.tsx. */
export const TURN = { from: 1800, to: 2040 };
export const END = { from: 2040, to: 2100 };

/** The frozen opening: frame 0001 of the cold open, still, until FROZEN_TO. */
export const FROZEN_TO = 170;

/**
 * On-screen words (owner 2026-12-06: no music, no voice-over; the trailer to the teaser's standard). The voice-over
 * script's lines become words that arrive one by one, split so each card holds at most two short lines and stays up
 * at least as long as it takes to read (13 Arabic characters a second).
 */
export type Card = { id: string; from: number; to: number; text: string; place?: 'turn' };
export const CARDS: Card[] = [
  { id: 'c1', from: -24, to: 84, text: 'أربعُ سنوات...' },
  { id: 'c2', from: 90, to: 166, text: 'والخريطةُ\nلا تتحرّك.' },
  { id: 'c3', from: 252, to: 356, text: 'حتى فجرِ\nالسابعِ والعشرين\nمن تشرين الثاني.' },
  // each city title lands alone first (TITLES), then its words take the screen
  { id: 'c4', from: 570, to: 656, text: 'في ثلاثةِ أيّامٍ،\nعادت حلب.' },
  { id: 'c5', from: 844, to: 898, text: 'المدينةُ\nالتي لم تنسَ.' },
  { id: 'c6', from: 1104, to: 1196, text: 'عاصمةُ الثورة.' },
  { id: 'c7', from: 1264, to: 1306, text: 'انفتحت أبوابٌ' },
  { id: 'c8', from: 1308, to: 1378, text: 'ظنّ السوريّون\nأنّها لن تُفتح أبدًا.' },
  { id: 'c9', from: 1444, to: 1556, text: 'أربعةٌ وخمسون عامًا...\nانتهت في\nاثني عشرَ يومًا.' },
  { id: 'c10', from: 1634, to: 1708, text: 'وأشرقت دمشق.' },
  { id: 'c11', from: 1815, to: 1922, text: 'اثنا عشرَ يومًا...\nبين يديك.', place: 'turn' },
  { id: 'c12', from: 1928, to: 2034, text: 'اختر اليوم والمدينة،\nوتابع المعركة بنفسك.', place: 'turn' },
];

/** The day count runs on from the teaser's (cut at 3) to 12: each board clip lands on a hit with its own day. */
export const DAYS: { from: number; to: number; day: number }[] = [
  { from: 360, to: 400, day: 1 },
  { from: 400, to: 440, day: 2 },
  { from: 440, to: 480, day: 3 },
  { from: 660, to: 700, day: 4 },
  { from: 700, to: 740, day: 6 },
  { from: 740, to: 780, day: 9 },
  { from: 900, to: 940, day: 9 },
  { from: 940, to: 980, day: 10 },
  { from: 980, to: 1020, day: 11 },
  { from: 1380, to: 1442, day: 12 },
];

/** Blasts: a two-frame flash and a shake (the break, every board-clip cut). At least 1.3 s apart (flash safety). */
export const BLASTS = [240, 360, 400, 440, 660, 700, 740, 900, 940, 980, 1380, 1440, 1500];

/** City titles on the hero shots. */
export const TITLES: { from: number; to: number; city: string; date: string; low?: boolean; gate?: boolean }[] = [
  { from: 490, to: 566, city: 'حلب', date: '29 تشرين الثاني' },
  { from: 790, to: 842, city: 'حماة', date: '5 كانون الأول' },
  { from: 1030, to: 1102, city: 'حمص', date: '8 كانون الأول', low: true },
  { from: 1210, to: 1262, city: 'صيدنايا', date: 'فُتح السجن في 8 كانون الأول', gate: true },
  { from: 1570, to: 1632, city: 'دمشق', date: 'فجر 8 كانون الأول 2024' },
];

/** «سوريا حرّة» slams in over the freed country. */
export const FREE = { from: 1716, to: 1800 };
