// crafting-motion · motion tokens (Remotion 4.x)
// Copy into the project (src/motion-tokens.ts) and import from there. Every timing is defined in
// seconds or at 30 fps and converted with the composition fps, so changing fps keeps the *time*.
// Provenance of each value: references/motion-vocabulary.md.
import { Easing, spring, type SpringConfig } from 'remotion';

/** Easing by role. Never use CSS ease-in-out / AE Easy Ease as a default (loops only). */
export const ease = {
  enter: Easing.bezier(0, 0, 0, 1), //            default entrance
  enterHero: Easing.bezier(0.16, 1, 0.3, 1), //   headline, kinetic type, hero
  enterLarge: Easing.bezier(0.05, 0.7, 0.1, 1), // full-bleed surfaces
  enterSoft: Easing.bezier(0.22, 1, 0.36, 1), //  secondary items, list rows
  standard: Easing.bezier(0.2, 0, 0, 1), //       on-screen move / resize
  productive: Easing.bezier(0.2, 0, 0.38, 0.9), // data viz, calm corporate
  exit: Easing.bezier(0.3, 0, 1, 1), //           leaves for good
  exitFast: Easing.bezier(0.3, 0, 0.8, 0.15), //  mid-scene clear-out
  sweep: Easing.bezier(0.85, 0, 0.15, 1), //      camera sweeps, whips, match cuts
  fade: Easing.bezier(0.34, 0.8, 0.34, 1), //     opacity / colour, never overshoots
  backOut: Easing.bezier(0.34, 1.56, 0.64, 1), // small accents only (<8 % of frame)
  linear: Easing.linear, //                       loops, tickers, ambient drift
} as const;

/** Named spring configs. Never call spring() with Remotion's bare default (16 % overshoot). */
export const springs = {
  smooth: { mass: 1, stiffness: 158, damping: 25 }, //     ζ 1.0, default spring
  snappy: { mass: 1, stiffness: 158, damping: 21 }, //     ζ 0.85, UI mockups, chips
  kineticSnap: { mass: 1, stiffness: 300, damping: 28 }, // ζ 0.81, kinetic-type slams
  bouncy: { mass: 1, stiffness: 158, damping: 18 }, //     ζ 0.70, one accent per scene
  heavy: { mass: 1.5, stiffness: 90, damping: 24 }, //     ζ ≈1.0, big logo / 3D landings
} satisfies Record<string, Partial<SpringConfig>>;

export type SpringName = keyof typeof springs;

/** spring() with a named config; `delay` in frames. */
export const springTo = (
  frame: number,
  fps: number,
  name: SpringName,
  delay = 0,
  durationInFrames?: number,
) =>
  spring({ frame: frame - delay, fps, config: springs[name], durationInFrames });

export type SizeClass = 'micro' | 'small' | 'medium' | 'large' | 'full';
export type Importance = 'incidental' | 'normal' | 'focal' | 'hero';

const DUR_30: Record<SizeClass, number> = { micro: 5, small: 8, medium: 12, large: 16, full: 20 };
const IMPORTANCE: Record<Importance, number> = { incidental: 0.85, normal: 1, focal: 1.15, hero: 1.35 };

/** Entrance duration in frames for a move class at this fps. Exits: multiply by 0.75. */
export const dur = (size: SizeClass, fps: number, importance: Importance = 'normal') =>
  Math.max(1, Math.round(((DUR_30[size] * IMPORTANCE[importance]) / 30) * fps));

/** Exit duration = 0.7–0.8 × entrance. */
export const exitDur = (entranceFrames: number) => Math.max(1, Math.round(entranceFrames * 0.75));

export type Energy = 'calm' | 'normal' | 'energetic';

/**
 * Stagger delay (frames) for item i of n. Step shrinks as n grows; total cascade capped at 15 f @30.
 * Pass i in READING order. For Arabic words/lines in the DOM that already cascades right → left:
 * leave dir unset. Use dir 'rtl' only when i is a left-to-right *position* index (e.g. bars or
 * cards laid out by x) and the cascade must start from the right.
 */
export const stagger = (
  i: number,
  n: number,
  fps: number,
  opts: { energy?: Energy; dir?: 'ltr' | 'rtl' } = {},
) => {
  const { energy = 'normal', dir = 'ltr' } = opts;
  const step30 = n <= 3 ? 4.5 : n <= 5 ? 3.5 : n <= 8 ? 2.5 : 1.5;
  const k = energy === 'calm' ? 1.25 : energy === 'energetic' ? 0.65 : 1;
  const cap30 = 15;
  const total30 = Math.min(step30 * k * Math.max(0, n - 1), cap30);
  const eff30 = n > 1 ? total30 / (n - 1) : 0;
  const idx = dir === 'rtl' ? n - 1 - i : i;
  return Math.round(((idx * eff30) / 30) * fps);
};

const HARAKAT = /[\u064B-\u065F\u0670\u0640]/g; // tashkeel U+064B–065F, superscript alef U+0670, tatweel U+0640 (digits U+0660–0669 excluded)
const CPS = { en: 15, ar: 13 } as const;

/**
 * Frames a settled text must stay readable: max(0.83 s, chars / cps) + 0.2 s acquisition.
 * Counted from the moment the text is fully in and legible. Harakat/tatweel are not counted.
 */
export const readHold = (text: string, lang: 'en' | 'ar', fps: number) => {
  const chars = text.replace(HARAKAT, '').replace(/\s+/g, ' ').trim().length;
  const seconds = Math.max(0.83, chars / CPS[lang]) + 0.2;
  return Math.ceil(seconds * fps);
};

/** Seconds → frames. 'ceil' for impacts that must never precede their sound. */
export const secToFrame = (seconds: number, fps: number, mode: 'round' | 'ceil' | 'floor' = 'round') =>
  Math[mode](seconds * fps);
