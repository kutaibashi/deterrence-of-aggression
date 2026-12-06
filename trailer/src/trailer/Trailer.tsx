// The trailer: one edit, three canvases (9:16 master, 16:9, 1:1), all cropped from square 2160 px plates.
// Time comes only from useCurrentFrame(); every move uses a token (motion-tokens.ts).
import React from 'react';
import { AbsoluteFill, Img, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { QAProbe } from '../components/QAProbe';
import { FONT } from '../fonts';
import { dur, ease } from '../motion-tokens';
import { EndCard } from './EndCard';
import { layoutFor, type Layout } from './layout';
import { END, LINES, SHOTS, TITLES, TURN, type Shot } from './timeline';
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

/** The room's darkness at the edges, and grain. */
const Finish: React.FC = () => (
  <AbsoluteFill style={{ pointerEvents: 'none' }}>
    <AbsoluteFill style={{ background: 'radial-gradient(ellipse 80% 70% at 50% 45%, rgba(0,0,0,0) 45%, rgba(11,10,8,0.75) 100%)' }} />
  </AbsoluteFill>
);

/** Grey dust over the frozen board (the cold open, until the swarm's line clears it). */
const Dust: React.FC = () => (
  <AbsoluteFill
    style={{
      background:
        'radial-gradient(circle at 20% 30%, rgba(200,195,185,0.10) 0 1px, transparent 2px) 0 0/7px 7px, radial-gradient(circle at 70% 60%, rgba(210,205,195,0.08) 0 1px, transparent 2px) 0 0/11px 11px, rgba(150,145,135,0.28)',
    }}
  />
);

/** Fade in and out by token: entrance enterHero, exit by the exit curve. */
const useInOut = (from: number, to: number) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const d = dur('medium', fps, 'hero');
  const inP = interpolate(frame, [from, from + d], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease.enterHero });
  const outP = interpolate(frame, [to - Math.round(d * 0.75), to], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease.exit });
  return Math.min(inP, outP);
};

const shadow = '0 0 36px rgba(0,0,0,0.9), 0 3px 14px rgba(0,0,0,0.95)';

const Caption: React.FC<{ id: string; from: number; to: number; text: string; L: Layout }> = ({ id, from, to, text, L }) => {
  const o = useInOut(from, to);
  if (o <= 0) return null;
  return (
    <div
      data-qa-id={`cap-${id}`}
      data-qa-role="caption"
      data-qa-lang="ar"
      dir="rtl"
      style={{ position: 'absolute', ...(from >= TURN.from ? L.turnCaption : L.caption), opacity: o, transform: `translateY(${(1 - o) * 12}px)`, fontFamily: FONT.readex, fontWeight: 600, fontSize: L.captionSize, lineHeight: 1.45, color: C.ink, textAlign: 'center', whiteSpace: 'pre-line', textShadow: shadow, textWrap: 'balance' }}
    >
      {text}
    </div>
  );
};

const CityTitle: React.FC<{ from: number; to: number; city: string; date: string; low?: boolean; L: Layout }> = ({ from, to, city, date, low, L }) => {
  const o = useInOut(from, to);
  if (o <= 0) return null;
  return (
    <div style={{ position: 'absolute', ...(low ? L.titleLow : L.title), opacity: o, textAlign: 'center' }}>
      <div data-qa-id={`title-${city}`} data-qa-role="primary" data-qa-lang="ar" dir="rtl" style={{ fontFamily: FONT.kufi, fontWeight: 700, fontSize: L.titleSize, lineHeight: 1.3, color: C.ink, textShadow: shadow, transform: `scale(${0.96 + 0.04 * o})` }}>
        {city}
      </div>
      <div data-qa-id={`date-${city}`} data-qa-role="text" data-qa-lang="ar" dir="rtl" style={{ fontFamily: FONT.readex, fontWeight: 500, fontSize: L.dateSize, color: C.brass, textShadow: shadow, marginTop: 6 }}>
        {date}
      </div>
    </div>
  );
};

/** The quiet label of the first seconds: the film is an interactive board. */
const OpenLabel: React.FC<{ L: Layout }> = ({ L }) => {
  const o = useInOut(15, 150);
  if (o <= 0) return null;
  return (
    <div data-qa-id="open-label" data-qa-role="text" data-qa-lang="ar" dir="rtl" style={{ position: 'absolute', ...L.title, opacity: o * 0.92, textAlign: 'center', fontFamily: FONT.readex, fontWeight: 500, fontSize: L.dateSize, color: C.mute, textShadow: shadow }}>
      ردع العدوان · مجسّم تفاعليّ
    </div>
  );
};

/** «سوريا حرّة» over the freed country. */
const Free: React.FC<{ L: Layout }> = ({ L }) => {
  const o = useInOut(1716, 1800);
  if (o <= 0) return null;
  return (
    <div data-qa-id="free" data-qa-role="primary" data-qa-lang="ar" dir="rtl" style={{ position: 'absolute', ...L.hero, opacity: o, textAlign: 'center', fontFamily: FONT.kufi, fontWeight: 700, fontSize: L.heroSize, lineHeight: 1.3, whiteSpace: 'nowrap', color: C.ink, textShadow: shadow, transform: `scale(${0.95 + 0.05 * o})` }}>
      سوريا حرّة
    </div>
  );
};

export const Trailer: React.FC<TrailerProps> = ({ qa, plates = false }) => {
  const { width, height } = useVideoConfig();
  const L = layoutFor(width, height);
  return (
    <AbsoluteFill style={{ backgroundColor: C.night }}>
      {SHOTS.map((s) => (
        <Sequence key={s.id} from={s.from} durationInFrames={s.dur} layout="none">
          <ShotView shot={s} plates={plates} />
          {s.id === 'b1-cold-open' && s.still && !plates ? <Dust /> : null}
        </Sequence>
      ))}
      <Sequence from={TURN.from} durationInFrames={TURN.to - TURN.from} layout="none">
        <Turn L={L} />
      </Sequence>
      <Sequence from={END.from} durationInFrames={END.to - END.from} layout="none">
        <EndCard L={L} />
      </Sequence>
      <Finish />
      <OpenLabel L={L} />
      {TITLES.map((t) => (
        <CityTitle key={t.city} {...t} L={L} />
      ))}
      <Free L={L} />
      {LINES.map((l) => (
        <Caption key={l.id} {...l} L={L} />
      ))}
      <QAProbe enabled={qa} />
    </AbsoluteFill>
  );
};
