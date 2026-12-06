// The teaser (owner 2026-12-06: "a teaser, with sounds and effects only"; then "add text screen between each clip,
// no need for all the clips too. make it interesting and engaging"). 18 s: four living plates in real time, a text
// card before each, ending «ردع العدوان · غدًا». Sound is mixed outside (scripts/teaser-mix.py).
import React from 'react';
import { AbsoluteFill, Img, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { ArabicWords } from '../components/ArabicWords';
import { FONT } from '../fonts';
import { dur, ease } from '../motion-tokens';
import { layoutFor } from './layout';

export const TEASER_FRAMES = 540;

type Clip = { kind: 'clip'; id: string; from: number; dur: number; start: number };
type Card = { kind: 'card'; from: number; dur: number; text: string; counter?: boolean };

/** In order. Clips play their plate in real time from `start`; cards are text on the night ground. */
export const TEASER: (Clip | Card)[] = [
  { kind: 'card', from: 0, dur: 45, text: 'أربعُ سنوات...' },
  { kind: 'clip', id: 'b1-cold-open', from: 45, dur: 75, start: 130 },
  { kind: 'card', from: 120, dur: 45, text: 'حتى فجرِ 27 تشرين الثاني' },
  { kind: 'clip', id: 'b4-aleppo', from: 165, dur: 75, start: 90 },
  { kind: 'card', from: 240, dur: 60, text: 'يومًا', counter: true },
  { kind: 'clip', id: 'b9-saydnaya', from: 300, dur: 60, start: 60 },
  { kind: 'card', from: 360, dur: 30, text: 'حتى دمشق.' },
  { kind: 'clip', id: 'b11-damascus', from: 390, dur: 75, start: 0 },
];
export const TEASER_END = { from: 465, to: 540 };

const C = { night: '#0B0A08', ink: '#F3EBDC', brass: '#D9B45A' };
const pad = (n: number) => String(n).padStart(4, '0');

const PlateShot: React.FC<{ s: Clip }> = ({ s }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const side = Math.max(width, height);
  return (
    <AbsoluteFill style={{ overflow: 'hidden', backgroundColor: C.night }}>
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

/** A brass rule that draws out from the centre under the words: the board's record. */
const Rule: React.FC<{ p: number }> = ({ p }) => (
  <div style={{ height: 3, width: 220 * p, margin: '28px auto 0', background: C.brass, opacity: 0.85 }} />
);

/** Words arrive one by one (right to left), held still, then the card cuts. */
const TextCard: React.FC<{ c: Card }> = ({ c }) => {
  const f = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const L = layoutFor(width, height);
  const step = 5;
  const d = dur('small', fps, 'focal');
  const rule = interpolate(f, [4, 4 + dur('medium', fps)], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease.enterHero });
  return (
    <AbsoluteFill style={{ backgroundColor: C.night, alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ textAlign: 'center', padding: '0 120px', marginTop: height > width ? -80 : 0 }}>
        <ArabicWords
          text={c.text}
          qaId={`card-${c.from}`}
          role="primary"
          style={{ fontFamily: FONT.kufi, fontWeight: 700, fontSize: L.titleSize * 0.72, lineHeight: 1.35, color: C.ink, textWrap: 'balance' }}
          wordStyle={(w) => {
            const t = interpolate(f, [w.index * step, w.index * step + d], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease.enterHero });
            return { opacity: t, transform: `translateY(${(1 - t) * 18}px)`, filter: `blur(${(1 - t) * 6}px)` };
          }}
        />
        <Rule p={rule} />
      </div>
    </AbsoluteFill>
  );
};

/** The twelve days race past: 1 → 12 on an easing that slows into 12, then «يومًا» lands under it. */
const CounterCard: React.FC<{ c: Card }> = ({ c }) => {
  const f = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const L = layoutFor(width, height);
  const run = 34;
  const n = Math.max(1, Math.min(12, 1 + Math.floor(interpolate(f, [0, run], [0, 11.999], { extrapolateRight: 'clamp', easing: ease.standard }))));
  const landed = n === 12;
  const at = Math.ceil(run * 0.62); // the eased count reaches 12 here
  const word = interpolate(f, [at, at + dur('small', fps, 'focal')], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease.enterHero });
  return (
    <AbsoluteFill style={{ backgroundColor: C.night, alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ textAlign: 'center', marginTop: height > width ? -80 : 0 }}>
        <div data-qa-id="card-counter" data-qa-role="primary" style={{ fontFamily: FONT.readex, fontWeight: 600, fontSize: L.titleSize * 1.9, lineHeight: 1, color: landed ? C.brass : C.ink, fontVariantNumeric: 'tabular-nums', transform: `scale(${landed ? 1 : 0.92})` }}>
          {n}
        </div>
        <div data-qa-id="card-days" data-qa-role="text" data-qa-lang="ar" dir="rtl" style={{ fontFamily: FONT.kufi, fontWeight: 700, fontSize: L.titleSize * 0.6, color: C.ink, opacity: word, marginTop: 10, transform: `translateY(${(1 - word) * 14}px)` }}>
          {c.text}
        </div>
      </div>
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
  const t = interpolate(f, [4, 4 + dur('medium', fps, 'hero')], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease.enterHero });
  const d = interpolate(f, [26, 26 + dur('medium', fps, 'hero')], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease.enterHero });
  return (
    <AbsoluteFill style={{ backgroundColor: C.night, alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ textAlign: 'center', marginTop: height > width ? -80 : 0 }}>
        <div data-qa-id="teaser-title" data-qa-role="primary" data-qa-lang="ar" dir="rtl" style={{ fontFamily: FONT.kufi, fontWeight: 700, fontSize: L.titleSize, lineHeight: 1.3, color: C.ink, opacity: t, transform: `scale(${0.96 + 0.04 * t})` }}>
          ردع العدوان
        </div>
        <Rule p={t} />
        <div data-qa-id="teaser-when" data-qa-role="text" data-qa-lang="ar" dir="rtl" style={{ fontFamily: FONT.kufi, fontWeight: 700, fontSize: L.titleSize * 0.75, color: C.brass, opacity: d, marginTop: 26, transform: `translateY(${(1 - d) * 14}px)` }}>
          غدًا
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const Teaser: React.FC<{ qa: boolean }> = () => (
  <AbsoluteFill style={{ backgroundColor: C.night }}>
    {TEASER.map((s) => (
      <Sequence key={s.from} from={s.from} durationInFrames={s.dur} layout="none">
        {s.kind === 'clip' ? <PlateShot s={s} /> : s.counter ? <CounterCard c={s} /> : <TextCard c={s} />}
      </Sequence>
    ))}
    <Finish />
    <Sequence from={TEASER_END.from} durationInFrames={TEASER_END.to - TEASER_END.from} layout="none">
      <End />
    </Sequence>
  </AbsoluteFill>
);
