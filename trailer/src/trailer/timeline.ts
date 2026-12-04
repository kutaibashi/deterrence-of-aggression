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
  P('b1-cold-open', 0, 240, { still: 'd1-wide', stillFocus: { x: 0.42, y: 0.48, zoom: 1.25 }, grade: 'frozen', push: [1.0, 1.08] }),
  P('b2-break', 240, 360, { still: 'd3-aleppo', stillFocus: { x: 0.5, y: 0.5, zoom: 1.1 }, grade: 'none', push: [1.04, 1.12] }),
  B('r3a-d1s2', 360, 400, 40),
  B('r3b-d2s5', 400, 440, 40),
  B('r3c-d3s7', 440, 480, 40),
  P('b4-aleppo', 480, 660, { still: 'fin-aleppo', stillFocus: { x: 0.475, y: 0.47, zoom: 2.2 }, grade: 'dawn', push: [1.0, 1.1] }),
  B('r5a-d4s3', 660, 700, 40),
  B('r5b-d6s1', 700, 740, 40),
  B('r5c-d9s1', 740, 780, 40),
  P('b6-hama', 780, 900, { still: 'fin-hama', stillFocus: { x: 0.475, y: 0.47, zoom: 2.2 }, grade: 'none', push: [1.0, 1.08] }),
  B('r7a-d9s3', 900, 940, 40),
  B('r7b-d10s1', 940, 980, 40),
  B('r7c-d11s4', 980, 1020, 40),
  P('b8-homs', 1020, 1200, { still: 'fin-homs', stillFocus: { x: 0.485, y: 0.45, zoom: 2.4 }, grade: 'none', push: [1.0, 1.1] }),
  P('b9-saydnaya', 1200, 1380, { still: 'fin-saydnaya', stillFocus: { x: 0.475, y: 0.47, zoom: 2.4 }, grade: 'night', push: [1.0, 1.12] }),
  B('r10a-d12s1', 1380, 1440, 60),
  B('r10b-d12s2', 1440, 1500, 60),
  B('r10c-d12s3', 1500, 1560, 60),
  P('b11-damascus', 1560, 1710, { still: 'fin-damascus', stillFocus: { x: 0.475, y: 0.47, zoom: 2.0 }, grade: 'dawn', push: [1.0, 1.1] }),
  B('r12-finale', 1710, 1800, 90, { push: [1.0, 1.05] }),
];

/** The turn (1800–2040) and the end card (2040–2100) are drawn by Turn.tsx and EndCard.tsx. */
export const TURN = { from: 1800, to: 2040 };
export const END = { from: 2040, to: 2100 };

/** Burned-in captions of the voice-over (qa/vo-script.md). Times are the script's windows until the voice is aligned. */
export type Line = { id: string; from: number; to: number; text: string };
export const LINES: Line[] = [
  { id: 'L1', from: 30, to: 230, text: 'أربعُ سنوات... والخريطةُ لا تتحرّك.\nخطوطٌ جامدة، ومدنٌ تنتظر.' },
  { id: 'L2', from: 250, to: 355, text: 'حتى فجرِ السابعِ والعشرين\nمن تشرين الثاني.' },
  { id: 'L3', from: 500, to: 650, text: 'في ثلاثةِ أيّامٍ، عادت حلب.' },
  { id: 'L4', from: 790, to: 895, text: 'ثمّ حماة...\nالمدينةُ التي لم تنسَ.' },
  { id: 'L5', from: 1040, to: 1190, text: 'ثمّ حمص، عاصمةُ الثورة.' },
  { id: 'L6', from: 1215, to: 1375, text: 'وفي صيدنايا، انفتحت أبوابٌ\nظنّ السوريّون أنّها لن تُفتح أبدًا.' },
  { id: 'L7', from: 1390, to: 1555, text: 'أربعةٌ وخمسون عامًا...\nانتهت في اثني عشرَ يومًا.' },
  { id: 'L8', from: 1570, to: 1705, text: 'وفي فجرِ الثامنِ من كانون الأوّل،\nأشرقت دمشق.' },
  { id: 'L10', from: 1815, to: 2030, text: 'اثنا عشرَ يومًا... بين يديك.\nاختر اليوم، والمدينة، وتابع المعركة بنفسك.' },
];

/** City titles on the hero shots. */
export const TITLES: { from: number; to: number; city: string; date: string }[] = [
  { from: 520, to: 655, city: 'حلب', date: '29 تشرين الثاني' },
  { from: 800, to: 895, city: 'حماة', date: '5 كانون الأول' },
  { from: 1050, to: 1195, city: 'حمص', date: '8 كانون الأول' },
  { from: 1230, to: 1375, city: 'صيدنايا', date: 'فُتح السجن في 8 كانون الأول' },
  { from: 1590, to: 1705, city: 'دمشق', date: 'فجر 8 كانون الأول 2024' },
];
