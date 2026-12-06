// The trailer: one edit, three canvases (9:16 master, 16:9, 1:1), all cropped from square 2160 px plates.
// Time comes only from useCurrentFrame(); every move uses a token (motion-tokens.ts).
// v2 (owner 2026-12-06: "make it with the same standards" as the teaser, "remove the music and voice over"): no voice,
// no music; a frozen opening that comes alive; words that arrive one by one in Alexandria; the day count running on
// from the teaser's to 12, each board clip on a blast (flash and shake); city titles that slam in; grain. Sound: real
// library recordings only (scripts/trailer-mix.py).
import React from 'react';
import { AbsoluteFill, Img, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { QAProbe } from '../components/QAProbe';
import { FONT } from '../fonts';
import { DISPLAY, Dust as Puff, Finish, Flash, Words, clamp, shakeAt } from './fx';
import { dur, ease } from '../motion-tokens';
import { EndCard } from './EndCard';
import { layoutFor, type Layout } from './layout';
import { BLASTS, CARDS, DAYS, END, FREE, FROZEN_TO, SHOTS, TITLES, TURN, type Shot } from './timeline';
import { Turn } from './Turn';

export type TrailerProps = { qa: boolean; plates?: boolean };

export const C = { night: '#0B0A08', ink: '#F3EBDC', brass: '#D9B45A', brassDeep: '#8A6A26', mute: '#BFB6A6' };

const pad = (n: number) => String(n).padStart(4, '0');

const GRADES: Record<NonNullable<Shot['grade']>, string> = {
  frozen: 'grayscale(1) brightness(0.55) contrast(1.1)',
  night: 'saturate(0.7) brightness(0.55) contrast(1.15) hue-rotate(-8deg)',
  dawn: 'saturate(1.1) brightness(0.92) sepia(0.12)',
  none: 'saturate(1.08) contrast(1.04)',
};

/** One shot: the square plate scaled to cover the canvas, cropped around its subject, with a slow push. */
const ShotView: React.FC<{ shot: Shot; plates: boolean }> = ({ shot, plates }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const t = shot.dur <= 1 ? 0 : frame / (shot.dur - 1);
  const [s0, s1] = shot.push ?? [1, 1.04];
  const push = interpolate(t, [0, 1], [s0, s1], { easing: ease.standard });
  const usePlate = shot.kind === 'board' || plates || !shot.still;
  const zoom = usePlate ? 1 : (shot.stillFocus?.zoom ?? 1);
  const f = usePlate ? (shot.focus ?? { x: 0.5, y: 0.5 }) : { x: shot.stillFocus?.x ?? 0.5, y: shot.stillFocus?.y ?? 0.5 };
  // Source size in canvas pixels: the plate covers the canvas, then the shot's zoom and push.
  const side = shot.kind === 'plate' ? 1920 : 2160;
  const srcW = usePlate ? side : 1080;
  const srcH = usePlate ? side : 1920;
  const cover = Math.max(width / srcW, height / srcH) * zoom * push;
  const w = srcW * cover;
  const h = srcH * cover;
  // Keep the subject at the canvas centre, never showing past the plate's edge.
  const left = Math.min(0, Math.max(width - w, width / 2 - w * f.x));
  const top = Math.min(0, Math.max(height - h, height / 2 - h * f.y));
  const i = Math.min(shot.frames - 1, Math.floor((frame / shot.dur) * shot.frames));
  const src = usePlate ? staticFile(`${shot.kind === 'board' ? 'board' : 'plates'}/${shot.id}/${pad(i + 1)}.png`) : staticFile(`grabs/${shot.still}.png`);
  return (
    <AbsoluteFill style={{ overflow: 'hidden', backgroundColor: C.night }}>
      <Img src={src} data-qa-id={`shot-${shot.id}`} data-qa-role="decor" data-qa-motion="internal" style={{ position: 'absolute', left, top, width: w, height: h, filter: GRADES[shot.grade ?? 'none'] }} />
    </AbsoluteFill>
  );
};

const shadow = '0 0 36px rgba(0,0,0,0.9), 0 3px 14px rgba(0,0,0,0.95)';

/** The frozen board: frame 0001 of the cold open, still and drained, pushed in slowly; dark at its end. */
const Frozen: React.FC = () => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  if (f >= FROZEN_TO) return null;
  const side = Math.max(width, height);
  const s = interpolate(f, [0, FROZEN_TO - 1], [1.0, 1.07], { easing: ease.standard });
  const b = interpolate(f, [0, FROZEN_TO - 15, FROZEN_TO], [0.9, 0.9, 0.1], clamp);
  return (
    <AbsoluteFill style={{ overflow: 'hidden', backgroundColor: C.night }}>
      <Img src={staticFile('plates/b1-cold-open/0001.png')} data-qa-id="frozen" data-qa-role="decor" style={{ position: 'absolute', width: side, height: side, left: (width - side) / 2, top: (height - side) / 2, transform: `scale(${s})`, filter: `brightness(${b}) saturate(0.55)` }} />
    </AbsoluteFill>
  );
};

/** The board comes alive: it rises out of the dark over the first 20 frames after the freeze. */
const Wake: React.FC = () => {
  const f = useCurrentFrame();
  if (f < FROZEN_TO || f >= FROZEN_TO + 20) return null;
  const o = interpolate(f, [FROZEN_TO, FROZEN_TO + 20], [0.85, 0], { ...clamp, easing: ease.exit });
  return <AbsoluteFill style={{ background: C.night, opacity: o }} />;
};

/** Where a card's centre line sits, and how far in from the sides, on each canvas. */
const cardBox = (L: Layout, place: 'turn' | undefined, width: number, height: number) => {
  const tall = height > width;
  if (place === 'turn') return { top: (L.turnCaption.top as number) + (tall ? 90 : 60), side: tall ? 90 : (L.turnCaption.left as number) };
  // alone on screen (titles and days have their own moments), so centred in the picture's upper half
  return { top: tall ? 780 : width > height ? 600 : 560, side: tall ? 90 : width > height ? 300 : 110 };
};

/** The day, landing with its board clip: «اليوم» small, the number large. */
const Day: React.FC<{ from: number; to: number; day: number; L: Layout }> = ({ from, to, day, L }) => {
  const f = useCurrentFrame();
  if (f < from || f >= to) return null;
  const k = f - from;
  const t = interpolate(k, [0, 4], [0, 1], { ...clamp, easing: ease.enterHero });
  const out = interpolate(f, [to - 6, to], [1, 0], { ...clamp, easing: ease.exit });
  return (
    <div style={{ position: 'absolute', ...L.title, textAlign: 'center', opacity: t * out }}>
      <div data-qa-id={`day-label-${from}`} data-qa-role="text" data-qa-lang="ar" dir="rtl" style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: L.dateSize, color: C.brass, textShadow: shadow }}>
        اليوم
      </div>
      <div data-qa-id={`day-${from}`} data-qa-role="primary" style={{ fontFamily: FONT.readex, fontWeight: 600, fontSize: L.titleSize * 1.25, lineHeight: 1, color: C.ink, textShadow: shadow, transform: `scale(${1.1 - 0.1 * t - Math.min(k, 40) * 0.002})`, fontVariantNumeric: 'tabular-nums' }}>
        {day}
      </div>
    </div>
  );
};

/** A city's name slams in (Saydnaya's lands like a gate shutting: no dust), a brass rule draws out, then the date. */
const CityTitle: React.FC<{ from: number; to: number; city: string; date: string; low?: boolean; gate?: boolean; L: Layout }> = ({ from, to, city, date, low, gate, L }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (f < from || f >= to) return null;
  const k = f - from;
  const slam = interpolate(k, [0, gate ? 3 : 5], [0, 1], { ...clamp, easing: ease.enterHero });
  const rule = interpolate(k, [6, 6 + dur('large', fps, 'hero')], [0, 1], { ...clamp, easing: ease.enterHero });
  const d = interpolate(k, [16, 16 + dur('medium', fps)], [0, 1], { ...clamp, easing: ease.enterHero });
  const out = interpolate(f, [to - 10, to], [1, 0], { ...clamp, easing: ease.exit });
  const box = low ? L.titleLow : L.title;
  return (
    <>
      {gate ? null : <Puff from={from} cy={(box.top as number) + L.titleSize * 0.65} />}
      <div style={{ position: 'absolute', ...box, opacity: out, textAlign: 'center' }}>
        <div data-qa-id={`title-${city}`} data-qa-role="primary" data-qa-lang="ar" dir="rtl" style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: L.titleSize, lineHeight: 1.3, color: C.ink, opacity: slam, textShadow: shadow, transform: `scale(${(gate ? 1.12 : 1.35) - (gate ? 0.12 : 0.35) * slam})` }}>
          {city}
        </div>
        <div style={{ height: 4, width: 300 * rule, margin: '8px auto 0', background: C.brass, boxShadow: `0 0 ${14 * rule}px rgba(217,180,90,0.55)` }} />
        <div data-qa-id={`date-${city}`} data-qa-role="text" data-qa-lang="ar" dir="rtl" style={{ fontFamily: FONT.readex, fontWeight: 500, fontSize: L.dateSize, color: C.brass, textShadow: shadow, marginTop: 14, opacity: d, transform: `translateY(${(1 - d) * 10}px)` }}>
          {date}
        </div>
      </div>
    </>
  );
};

/** «سوريا حرّة» slams in over the freed country, with dust. */
const Free: React.FC<{ L: Layout }> = ({ L }) => {
  const f = useCurrentFrame();
  if (f < FREE.from || f >= FREE.to) return null;
  const k = f - FREE.from;
  const slam = interpolate(k, [0, 5], [0, 1], { ...clamp, easing: ease.enterHero });
  const out = interpolate(f, [FREE.to - 10, FREE.to], [1, 0], { ...clamp, easing: ease.exit });
  return (
    <>
      <Puff from={FREE.from} cy={(L.hero.top as number) + L.heroSize * 0.65} />
      <div data-qa-id="free" data-qa-role="primary" data-qa-lang="ar" dir="rtl" style={{ position: 'absolute', ...L.hero, opacity: slam * out, textAlign: 'center', fontFamily: DISPLAY, fontWeight: 900, fontSize: L.heroSize, lineHeight: 1.3, whiteSpace: 'nowrap', color: C.ink, textShadow: shadow, transform: `scale(${1.35 - 0.35 * slam})` }}>
        سوريا حرّة
      </div>
    </>
  );
};

const SHAKES = [...BLASTS, ...TITLES.filter((t) => !t.gate).map((t) => t.from), FREE.from];

export const Trailer: React.FC<TrailerProps> = ({ qa, plates = false }) => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const L = layoutFor(width, height);
  const cardSize = height > width ? 70 : width > height ? 76 : 64;
  return (
    <AbsoluteFill style={{ backgroundColor: C.night }}>
      <AbsoluteFill style={{ transform: shakeAt(f, SHAKES) }}>
        <Frozen />
        {SHOTS.map((s) => (
          <Sequence key={s.id} from={s.from} durationInFrames={s.dur} layout="none">
            <ShotView shot={s} plates={plates} />
          </Sequence>
        ))}
        <Wake />
        <Sequence from={TURN.from} durationInFrames={TURN.to - TURN.from} layout="none">
          <Turn L={L} />
        </Sequence>
        <Sequence from={END.from} durationInFrames={END.to - END.from} layout="none">
          <EndCard L={L} />
        </Sequence>
        <Flash at={BLASTS} />
        {DAYS.map((d) => (
          <Day key={d.from} {...d} L={L} />
        ))}
        {TITLES.map((t) => (
          <CityTitle key={t.city} {...t} L={L} />
        ))}
        <Free L={L} />
      </AbsoluteFill>
      {CARDS.map((c) => {
        const b = cardBox(L, c.place, width, height);
        return <Words key={c.id} text={c.text} from={c.from} to={c.to} size={cardSize} top={b.top} side={b.side} />;
      })}
      <Finish />
      <QAProbe enabled={qa} />
    </AbsoluteFill>
  );
};
