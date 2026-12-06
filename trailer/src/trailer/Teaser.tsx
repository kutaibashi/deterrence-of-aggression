// The teaser (owner 2026-12-06: "a teaser, with sounds and effects only"; "add text screen between each clip, no need
// for all the clips too. make it interesting and engaging"; then "now it looks like a video after video only").
// v4 (owner: "for a teaser, you are showing everything"): 14.5 s that hold the story back. The frozen board, still;
// drones heard on black; «ثمّ...»; three dark glimpses of the column; the count starts 1, 2, 3 and is cut off;
// «ردع العدوان · غدًا». No Saydnaya, Homs or Damascus, no «12 يومًا»: those stay for the trailer.
// v5 (owner: "its good, how to improve on it more" / "go on"): frame 0 already shows the board and the first words
// (it is the thumbnail); a beat of dead silence before the first blast; glimpses two and three shorter; the count runs
// faster and is cut on «3»; a small date line under «غدًا». 14 s.
// v6 (owner: "how to make it more epic" -> "do all of them"): the frozen board comes alive before the title (same
// frame 0001, now moving, the camera pulling back); the title slams in on a hit with dust and a front-line rule; a white
// flash opens each glimpse; a quieter opening; a far crowd under «غدًا» (in the mix). Kufam for the Arabic, then Alexandria (owner rejected Kufam, picked A on the second sheet). 15 s.
// Sound is mixed outside (scripts/teaser-mix.py) on the same frames.
import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, random, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { ArabicWords } from '../components/ArabicWords';
import { FONT } from '../fonts';
import { dur, ease } from '../motion-tokens';
import { layoutFor } from './layout';

export const TEASER_FRAMES = 450;

/** The display face for every Arabic line (candidates on the FontSheet composition). */
const DISPLAY = FONT.alexandria;
const DISPLAY_WEIGHT = 800;
/** The board comes alive here; the title slams in at TITLE. */
const ALIVE = 320;
const TITLE = 360;
/** A slow camera pull-back that keeps moving to the last frame. */
const PULL = Easing.bezier(0.25, 0.1, 0.35, 1);

const C = { night: '#0B0A08', ink: '#F3EBDC', brass: '#D9B45A' };
const pad = (n: number) => String(n).padStart(4, '0');
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/** One living plate in real time: frame `start` at global frame `from`, with a push and a brightness curve. */
const Plate: React.FC<{ id: string; from: number; to: number; start: number; push: [number, number]; light?: [number[], number[]]; blur?: number; easing?: (t: number) => number }> = ({ id, from, to, start, push, light, blur = 0, easing = ease.standard }) => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  if (f < from || f >= to) return null;
  const side = Math.max(width, height);
  const t = (f - from) / Math.max(1, to - from - 1);
  const s = interpolate(t, [0, 1], push, { easing });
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
          style={{ fontFamily: DISPLAY, fontWeight: DISPLAY_WEIGHT, fontSize: size, lineHeight: 1.35, color, textWrap: 'balance', whiteSpace: 'pre-line', textShadow: '0 0 40px rgba(0,0,0,0.95), 0 4px 18px rgba(0,0,0,0.9)' }}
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

/** The count starts and is cut off: 1, 2, 3 on black, each landing with a far shot, then nothing. */
const COUNT = { from: 280, step: 12, to: 310 };
const Count: React.FC = () => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const L = layoutFor(width, height);
  if (f < COUNT.from || f >= COUNT.to) return null;
  const k = Math.floor((f - COUNT.from) / COUNT.step);
  const local = (f - COUNT.from) % COUNT.step;
  const t = interpolate(local, [0, 4], [0, 1], { ...clamp, easing: ease.enterHero });
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
      <div data-qa-id="count" data-qa-role="primary" style={{ marginTop: height > width ? -80 : 0, fontFamily: FONT.readex, fontWeight: 600, fontSize: L.titleSize * 1.9, lineHeight: 1, color: C.ink, opacity: t, transform: `scale(${1.1 - 0.1 * t - local * 0.003})`, fontVariantNumeric: 'tabular-nums' }}>
        {k + 1}
      </div>
    </AbsoluteFill>
  );
};

/** The title slams in on a hit (scale, a puff of dust), a brass rule draws out like a front line, then «غدًا» and the dates. */
const Title: React.FC<{ from: number }> = ({ from }) => {
  const f = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const L = layoutFor(width, height);
  if (f < from) return null;
  const k = f - from;
  const slam = interpolate(k, [0, 5], [0, 1], { ...clamp, easing: ease.enterHero });
  const rule = interpolate(k, [6, 6 + dur('large', fps, 'hero')], [0, 1], { ...clamp, easing: ease.enterHero });
  const d = interpolate(f, [from + 22, from + 22 + dur('medium', fps, 'hero')], [0, 1], { ...clamp, easing: ease.enterHero });
  const w = interpolate(f, [from + 40, from + 40 + dur('medium', fps)], [0, 1], { ...clamp, easing: ease.enterHero });
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
      <Dust from={from} />
      <div style={{ textAlign: 'center', marginTop: height > width ? -80 : 0 }}>
        <div data-qa-id="teaser-title" data-qa-role="primary" data-qa-lang="ar" dir="rtl" style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: L.titleSize * 0.85, lineHeight: 1.3, color: C.ink, opacity: slam, transform: `scale(${1.35 - 0.35 * slam})`, textShadow: '0 0 50px rgba(0,0,0,0.95), 0 6px 24px rgba(0,0,0,0.9)' }}>
          ردع العدوان
        </div>
        <div style={{ height: 4, width: 460 * rule, margin: '22px auto 0', background: C.brass, boxShadow: `0 0 ${18 * rule}px rgba(217,180,90,0.6)` }} />
        <div data-qa-id="teaser-when" data-qa-role="text" data-qa-lang="ar" dir="rtl" style={{ fontFamily: DISPLAY, fontWeight: DISPLAY_WEIGHT, fontSize: L.titleSize * 0.75, color: C.brass, opacity: d, marginTop: 26, transform: `translateY(${(1 - d) * 14}px)`, textShadow: '0 0 40px rgba(0,0,0,0.95)' }}>
          غدًا
        </div>
        <div data-qa-id="teaser-dates" data-qa-role="text" dir="ltr" style={{ fontFamily: FONT.readex, fontWeight: 500, fontSize: L.titleSize * 0.26, letterSpacing: '0.08em', color: C.brass, opacity: 0.8 * w, marginTop: 30, fontVariantNumeric: 'tabular-nums', textShadow: '0 0 20px rgba(0,0,0,0.95)' }}>
          27.11.2024 · 08.12.2024
        </div>
      </div>
    </AbsoluteFill>
  );
};

/** A puff of dust thrown out from the title when it lands: seeded grains flying outward, slowing, fading. */
const Dust: React.FC<{ from: number }> = ({ from }) => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const k = f - from;
  if (k < 0 || k > 40) return null;
  const cx = width / 2;
  const cy = height / 2 + (height > width ? -120 : -20);
  const t = 1 - Math.exp(-k / 9);
  return (
    <svg width={width} height={height} style={{ position: 'absolute', inset: 0 }} data-qa-id="title-dust" data-qa-role="decor" data-qa-motion="internal">
      {Array.from({ length: 70 }, (_, i) => {
        const a = random(`da${i}`) * Math.PI * 2;
        const v = 120 + random(`dv${i}`) * 420;
        const r = 1.5 + random(`dr${i}`) * 4;
        const x = cx + Math.cos(a) * v * t * 1.3;
        const y = cy + Math.sin(a) * v * t * 0.55 + k * k * 0.04;
        const o = interpolate(k, [0, 3, 40], [0, 0.55, 0], clamp) * (0.4 + random(`do${i}`) * 0.6);
        return <circle key={i} cx={x} cy={y} r={r} fill="#C9B79A" opacity={o} />;
      })}
    </svg>
  );
};

/** A two-frame white-hot flash, as if the blast lit the room. Hits are at least 0.8 s apart (flash safety). */
const Flash: React.FC<{ at: number[] }> = ({ at }) => {
  const f = useCurrentFrame();
  const h = at.find((a) => f >= a && f < a + 3);
  if (h === undefined) return null;
  const o = [0.85, 0.4, 0.12][f - h];
  return <AbsoluteFill style={{ background: '#FFF4E0', opacity: o, mixBlendMode: 'screen' }} />;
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

/** The frozen board: one still frame of the front, pushed in slowly. Nothing on it moves. */
const Frozen: React.FC = () => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  if (f >= 150) return null;
  const side = Math.max(width, height);
  const s = interpolate(f, [0, 149], [1.0, 1.07], { easing: ease.standard });
  const b = interpolate(f, [0, 135, 150], [0.9, 0.9, 0], clamp);
  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Img src={staticFile('plates/b1-cold-open/0001.png')} data-qa-id="frozen" data-qa-role="decor" style={{ position: 'absolute', width: side, height: side, left: (width - side) / 2, top: (height - side) / 2, transform: `scale(${s})`, filter: `brightness(${b}) saturate(0.55)` }} />
    </AbsoluteFill>
  );
};

/** Three dark glimpses of the advance, black between them. */
const GLIMPSES = [
  { id: 'b4-aleppo', from: 225, to: 241, start: 40 },
  { id: 'b1-cold-open', from: 249, to: 257, start: 170 },
  { id: 'b4-aleppo', from: 263, to: 272, start: 120 },
];

export const Teaser: React.FC<{ qa: boolean }> = () => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const L = layoutFor(width, height);
  const big = L.titleSize * 0.72;
  return (
    <AbsoluteFill style={{ backgroundColor: C.night }}>
      <AbsoluteFill style={{ transform: shakeAt(f, [225, 249, 263, TITLE]) }}>
        {/* 0-5 s: the frozen board, still; four years, and the map does not move */}
        <Frozen />
        <Words text="أربعُ سنوات..." from={-24} to={72} size={big} />
        <Words text={"والخريطةُ\nلا تتحرّك."} from={78} to={145} size={big} />
        {/* 5-7.2 s: black; drones are heard before anything is seen; «ثمّ...»; then 0.3 s of nothing */}
        <Words text="ثمّ..." from={186} to={214} size={big * 1.2} />
        {/* 7.5-9.5 s: three glimpses of the advance, each on a blast */}
        {GLIMPSES.map((g) => (
          <Plate key={g.from} id={g.id} from={g.from} to={g.to} start={g.start} push={[1.18, 1.1]} light={[[g.from, g.from + 2, g.to - 3, g.to], [1.3, 0.75, 0.75, 0.2]]} />
        ))}
        <Flash at={GLIMPSES.map((g) => g.from)} />
        {/* 9.3-10.3 s: the count starts, and is cut off on «3» */}
        <Count />
        {/* 10.7-15 s: the same board, frame 0001, now alive; the camera pulls back; it dims under the title */}
        <Plate id="b1-cold-open" from={ALIVE} to={TEASER_FRAMES} start={0} push={[1.3, 1.0]} easing={PULL} light={[[ALIVE, ALIVE + 20, TITLE - 4, TITLE + 10], [0.15, 1.0, 1.0, 0.45]]} />
      </AbsoluteFill>
      {/* 12-15 s: the name lands, and when */}
      <Title from={TITLE} />
      <Finish />
    </AbsoluteFill>
  );
};
