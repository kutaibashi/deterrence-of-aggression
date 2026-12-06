// The teaser (owner 2026-12-06: "a teaser, with sounds and effects only"; "add text screen between each clip, no need
// for all the clips too. make it interesting and engaging"; then "now it looks like a video after video only").
// v3, 18 s: one continuous piece. Text lands over the picture instead of on cards between clips; the count of the
// twelve days races over flashes of all six cities; a blast shakes the frame; Damascus bursts in on a firework and
// the title lands over it. Sound is mixed outside (scripts/teaser-mix.py) on the same frames.
import React from 'react';
import { AbsoluteFill, Img, interpolate, random, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { ArabicWords } from '../components/ArabicWords';
import { FONT } from '../fonts';
import { dur, ease } from '../motion-tokens';
import { layoutFor } from './layout';

export const TEASER_FRAMES = 540;

const C = { night: '#0B0A08', ink: '#F3EBDC', brass: '#D9B45A' };
const pad = (n: number) => String(n).padStart(4, '0');
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/** One living plate in real time: frame `start` at global frame `from`, with a push and a brightness curve. */
const Plate: React.FC<{ id: string; from: number; to: number; start: number; push: [number, number]; light?: [number[], number[]]; blur?: number }> = ({ id, from, to, start, push, light, blur = 0 }) => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  if (f < from || f >= to) return null;
  const side = Math.max(width, height);
  const t = (f - from) / Math.max(1, to - from - 1);
  const s = interpolate(t, [0, 1], push, { easing: ease.standard });
  const b = light ? interpolate(f, light[0], light[1], clamp) : 1;
  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Img
        src={staticFile(`plates/${id}/${pad(start + (f - from) + 1)}.png`)}
        data-qa-id={`shot-${id}`}
        data-qa-role="decor"
        data-qa-motion="internal"
        style={{ position: 'absolute', width: side, height: side, left: (width - side) / 2, top: (height - side) / 2, transform: `scale(${s})`, filter: `brightness(${b})${blur ? ` blur(${blur}px)` : ''}` }}
      />
    </AbsoluteFill>
  );
};

/** Words arrive one by one (right to left) and leave together. */
const Words: React.FC<{ text: string; from: number; to: number; size: number; color?: string; top?: string }> = ({ text, from, to, size, color = C.ink, top = '42%' }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (f < from || f >= to) return null;
  const local = f - from;
  const d = dur('small', fps, 'focal');
  const out = interpolate(f, [to - 10, to], [1, 0], { ...clamp, easing: ease.exit });
  const rule = interpolate(local, [4, 4 + dur('medium', fps)], [0, 1], { ...clamp, easing: ease.enterHero });
  return (
    <AbsoluteFill style={{ alignItems: 'center', opacity: out }}>
      <div style={{ position: 'absolute', top, left: 100, right: 100, textAlign: 'center', transform: 'translateY(-50%)' }}>
        <ArabicWords
          text={text}
          qaId={`words-${from}`}
          role="primary"
          style={{ fontFamily: FONT.kufi, fontWeight: 700, fontSize: size, lineHeight: 1.35, color, textWrap: 'balance', textShadow: '0 0 40px rgba(0,0,0,0.95), 0 4px 18px rgba(0,0,0,0.9)' }}
          wordStyle={(w) => {
            const t = interpolate(local, [w.index * 5, w.index * 5 + d], [0, 1], { ...clamp, easing: ease.enterHero });
            return { opacity: t, transform: `translateY(${(1 - t) * 18}px)`, filter: `blur(${(1 - t) * 6}px)` };
          }}
        />
        <div style={{ height: 3, width: 220 * rule, margin: '26px auto 0', background: C.brass, opacity: 0.85 }} />
      </div>
    </AbsoluteFill>
  );
};

/** The count: twelve flashes of the cities, one day each, the number over them; 12 lands in brass. */
const COUNT = { from: 240, step: 5, hold: 306 };
const DAYS = ['b8-homs', 'b6-hama', 'b1-cold-open', 'b4-aleppo', 'b9-saydnaya', 'b11-damascus', 'b8-homs', 'b6-hama', 'b4-aleppo', 'b1-cold-open', 'b9-saydnaya', 'b11-damascus'];
const DAY_START: Record<string, number> = { 'b8-homs': 100, 'b6-hama': 40, 'b1-cold-open': 150, 'b4-aleppo': 110, 'b9-saydnaya': 120, 'b11-damascus': 20 };

const Count: React.FC = () => {
  const f = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const L = layoutFor(width, height);
  if (f < COUNT.from || f >= COUNT.hold) return null;
  const k = Math.min(11, Math.floor((f - COUNT.from) / COUNT.step));
  const landed = f >= COUNT.from + 11 * COUNT.step;
  const id = DAYS[k];
  const local = (f - COUNT.from) % COUNT.step;
  const word = interpolate(f, [COUNT.from + 11 * COUNT.step, COUNT.from + 11 * COUNT.step + dur('small', fps, 'focal')], [0, 1], { ...clamp, easing: ease.enterHero });
  const side = Math.max(width, height);
  return (
    <AbsoluteFill>
      {!landed ? (
        <Img src={staticFile(`plates/${id}/${pad(DAY_START[id] + k * COUNT.step + local + 1)}.png`)} style={{ position: 'absolute', width: side, height: side, left: (width - side) / 2, top: (height - side) / 2, transform: `scale(${1.12 - local * 0.012})`, filter: 'brightness(0.42) saturate(0.85)' }} />
      ) : null}
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center', marginTop: height > width ? -80 : 0 }}>
          <div data-qa-id="count" data-qa-role="primary" style={{ fontFamily: FONT.readex, fontWeight: 600, fontSize: L.titleSize * 1.9, lineHeight: 1, color: landed ? C.brass : C.ink, fontVariantNumeric: 'tabular-nums', textShadow: '0 0 50px rgba(0,0,0,0.9)', transform: `scale(${landed ? 1 : 1.04 - local * 0.01})` }}>
            {k + 1}
          </div>
          <div data-qa-id="count-days" data-qa-role="text" data-qa-lang="ar" dir="rtl" style={{ fontFamily: FONT.kufi, fontWeight: 700, fontSize: L.titleSize * 0.6, color: C.ink, opacity: word, marginTop: 10, transform: `translateY(${(1 - word) * 14}px)` }}>
            يومًا
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/** The title over the fireworks, then «غدًا». */
const Title: React.FC<{ from: number }> = ({ from }) => {
  const f = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const L = layoutFor(width, height);
  if (f < from) return null;
  const t = interpolate(f, [from, from + dur('medium', fps, 'hero')], [0, 1], { ...clamp, easing: ease.enterHero });
  const d = interpolate(f, [from + 22, from + 22 + dur('medium', fps, 'hero')], [0, 1], { ...clamp, easing: ease.enterHero });
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ textAlign: 'center', marginTop: height > width ? -80 : 0 }}>
        <div data-qa-id="teaser-title" data-qa-role="primary" data-qa-lang="ar" dir="rtl" style={{ fontFamily: FONT.kufi, fontWeight: 700, fontSize: L.titleSize, lineHeight: 1.3, color: C.ink, opacity: t, transform: `scale(${1.08 - 0.08 * t})`, textShadow: '0 0 50px rgba(0,0,0,0.95)' }}>
          ردع العدوان
        </div>
        <div style={{ height: 3, width: 260 * t, margin: '22px auto 0', background: C.brass }} />
        <div data-qa-id="teaser-when" data-qa-role="text" data-qa-lang="ar" dir="rtl" style={{ fontFamily: FONT.kufi, fontWeight: 700, fontSize: L.titleSize * 0.75, color: C.brass, opacity: d, marginTop: 26, transform: `translateY(${(1 - d) * 14}px)`, textShadow: '0 0 40px rgba(0,0,0,0.95)' }}>
          غدًا
        </div>
      </div>
    </AbsoluteFill>
  );
};

/** Film grain, a new seed every frame, and the room's dark edges. */
const Finish: React.FC = () => {
  const f = useCurrentFrame();
  const x = Math.floor(random(`gx${f}`) * 200);
  const y = Math.floor(random(`gy${f}`) * 200);
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse 80% 70% at 50% 45%, rgba(0,0,0,0) 45%, rgba(11,10,8,0.78) 100%)' }} />
      <svg width="100%" height="100%" style={{ position: 'absolute', inset: 0, opacity: 0.09, mixBlendMode: 'overlay' }}>
        <filter id="grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={f % 97} />
        </filter>
        <rect x={-x} y={-y} width="120%" height="120%" filter="url(#grain)" />
      </svg>
    </AbsoluteFill>
  );
};

/** A blast shakes the frame: a few frames of decaying random offset. */
const shakeAt = (f: number, hits: number[]) => {
  for (const h of hits) {
    const k = f - h;
    if (k >= 0 && k < 12) {
      const a = 14 * Math.exp(-k / 3.5);
      return `translate(${(random(`sx${f}`) - 0.5) * 2 * a}px, ${(random(`sy${f}`) - 0.5) * 2 * a}px)`;
    }
  }
  return 'none';
};

export const Teaser: React.FC<{ qa: boolean }> = () => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const L = layoutFor(width, height);
  const big = L.titleSize * 0.72;
  return (
    <AbsoluteFill style={{ backgroundColor: C.night }}>
      <AbsoluteFill style={{ transform: shakeAt(f, [108, 396]) }}>
        {/* 0-4 s: «أربعُ سنوات...» on black, the frozen front fading up under it; a blast at 3.6 s dips to black */}
        <Plate id="b1-cold-open" from={25} to={120} start={110} push={[1.0, 1.1]} light={[[25, 50, 112, 120], [0, 1, 1, 0]]} />
        <Words text="أربعُ سنوات..." from={0} to={72} size={big} />
        {/* 4-8 s: the date over the dark column; the engine's revs light it up */}
        <Plate id="b4-aleppo" from={120} to={240} start={60} push={[1.02, 1.12]} light={[[120, 150, 168], [0.18, 0.25, 1]]} />
        <Words text="حتى فجرِ 27 تشرين الثاني 2024" from={124} to={170} size={big * 0.86} />
        {/* 8-10.2 s: the twelve days */}
        <Count />
        {/* 10.2-12.2 s: Saydnaya, out of silence */}
        <Plate id="b9-saydnaya" from={306} to={366} start={60} push={[1.0, 1.07]} light={[[306, 322, 356, 366], [0, 1, 1, 0]]} />
        {/* 12.2-13.2 s: «حتى دمشق.» on black, then Damascus bursts in on a firework and the title lands over it */}
        <Words text="حتى دمشق." from={366} to={396} size={big} />
        <Plate id="b11-damascus" from={396} to={540} start={4} push={[1.14, 1.0]} light={[[396, 400, 462, 482], [1.25, 1, 1, 0.5]]} />
      </AbsoluteFill>
      <Title from={468} />
      <Finish />
    </AbsoluteFill>
  );
};
