// The teaser (owner 2026-12-06: "a teaser, with sounds and effects only"; the trailer posts the next day).
// 15 s, five living plates in real time, then «ردع العدوان · غدًا». Sound is mixed outside (scripts/teaser-mix.sh).
import React from 'react';
import { AbsoluteFill, Img, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { FONT } from '../fonts';
import { dur, ease } from '../motion-tokens';
import { layoutFor } from './layout';

export const TEASER_FRAMES = 450;

type TShot = { id: string; from: number; dur: number; start: number };

/** Each shot plays its plate in real time from `start`. */
export const TEASER_SHOTS: TShot[] = [
  { id: 'b1-cold-open', from: 0, dur: 90, start: 120 },
  { id: 'b4-aleppo', from: 90, dur: 75, start: 60 },
  { id: 'b8-homs', from: 165, dur: 75, start: 60 },
  { id: 'b9-saydnaya', from: 240, dur: 60, start: 60 },
  { id: 'b11-damascus', from: 300, dur: 75, start: 0 },
];
export const TEASER_END = { from: 375, to: 450 };

const pad = (n: number) => String(n).padStart(4, '0');

const PlateShot: React.FC<{ s: TShot }> = ({ s }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const side = Math.max(width, height);
  return (
    <AbsoluteFill style={{ overflow: 'hidden', backgroundColor: '#0B0A08' }}>
      <Img
        src={staticFile(`plates/${s.id}/${pad(s.start + frame + 1)}.png`)}
        data-qa-id={`shot-${s.id}`}
        data-qa-role="decor"
        data-qa-motion="internal"
        style={{ position: 'absolute', width: side, height: side, left: (width - side) / 2, top: (height - side) / 2 }}
      />
    </AbsoluteFill>
  );
};

const Finish: React.FC = () => (
  <AbsoluteFill style={{ pointerEvents: 'none', background: 'radial-gradient(ellipse 80% 70% at 50% 45%, rgba(0,0,0,0) 45%, rgba(11,10,8,0.75) 100%)' }} />
);

const End: React.FC = () => {
  const f = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const L = layoutFor(width, height);
  const t = interpolate(f, [6, 6 + dur('medium', fps, 'hero')], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease.enterHero });
  const d = interpolate(f, [24, 24 + dur('medium', fps, 'hero')], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease.enterHero });
  return (
    <AbsoluteFill style={{ backgroundColor: '#0B0A08', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ textAlign: 'center', marginTop: height > width ? -120 : 0 }}>
        <div data-qa-id="teaser-title" data-qa-role="primary" data-qa-lang="ar" dir="rtl" style={{ fontFamily: FONT.kufi, fontWeight: 700, fontSize: L.titleSize, lineHeight: 1.3, color: '#F3EBDC', opacity: t, transform: `scale(${0.96 + 0.04 * t})` }}>
          ردع العدوان
        </div>
        <div data-qa-id="teaser-when" data-qa-role="text" data-qa-lang="ar" dir="rtl" style={{ fontFamily: FONT.readex, fontWeight: 600, fontSize: L.titleSize * 0.55, color: '#D9B45A', opacity: d, marginTop: 18 }}>
          غدًا
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const Teaser: React.FC<{ qa: boolean }> = () => (
  <AbsoluteFill style={{ backgroundColor: '#0B0A08' }}>
    {TEASER_SHOTS.map((s) => (
      <Sequence key={s.id} from={s.from} durationInFrames={s.dur} layout="none">
        <PlateShot s={s} />
      </Sequence>
    ))}
    <Finish />
    <Sequence from={TEASER_END.from} durationInFrames={TEASER_END.to - TEASER_END.from} layout="none">
      <End />
    </Sequence>
  </AbsoluteFill>
);
