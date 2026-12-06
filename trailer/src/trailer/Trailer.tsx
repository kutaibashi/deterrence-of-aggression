// The trailer: one edit, three canvases (9:16 master, 16:9, 1:1).
// v3 (owner 2026-12-06: v2 "didnt do its intended job of marketing for the map"; the intro must differ from the
// teaser's; "a story plus the map features"): a product trailer. Hook on Damascus at dawn; then the board's real phone
// interface, a feature per story beat (hours, celebrations, tap a town, search, the finale), between the Blender plates
// as close-ups; the phone and the laptop; the address. Words in Alexandria, one by one; titles slam; grain. No music, no
// voice; sound from the approved library (scripts/trailer-mix.py).
// Time comes only from useCurrentFrame(); every move uses a token (motion-tokens.ts).
import React from 'react';
import { AbsoluteFill, Img, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { QAProbe } from '../components/QAProbe';
import { FONT } from '../fonts';
import { dur, ease } from '../motion-tokens';
import { EndCard } from './EndCard';
import { DISPLAY, Dust as Puff, Finish, Words, clamp, shakeAt } from './fx';
import { layoutFor, type Layout } from './layout';
import { CARDS, END, FREE, RINGS, SCREENS, SHOTS, TAPS, TITLES, TURN, type Card, type Screen, type Shot } from './timeline';
import { Turn } from './Turn';

export type TrailerProps = { qa: boolean; plates?: boolean };

export const C = { night: '#0B0A08', ink: '#F3EBDC', brass: '#D9B45A', brassDeep: '#8A6A26', mute: '#BFB6A6' };

const pad = (n: number) => String(n).padStart(4, '0');
const shadow = '0 0 36px rgba(0,0,0,0.9), 0 3px 14px rgba(0,0,0,0.95)';

/** One full-screen plate: the square plate scaled to cover the canvas, cropped around its subject. */
const ShotView: React.FC<{ shot: Shot }> = ({ shot }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const t = shot.dur <= 1 ? 0 : frame / (shot.dur - 1);
  const [s0, s1] = shot.push ?? [1, 1];
  const push = interpolate(t, [0, 1], [s0, s1], { easing: ease.standard });
  const f = shot.focus ?? { x: 0.5, y: 0.5 };
  const side = shot.kind === 'plate' ? 1920 : 2160;
  const cover = Math.max(width / side, height / side) * push;
  const w = side * cover;
  const left = Math.min(0, Math.max(width - w, width / 2 - w * f.x));
  const top = Math.min(0, Math.max(height - w, height / 2 - w * f.y));
  const i = (shot.start ?? 0) + Math.min(shot.frames - 1, Math.floor((frame / shot.dur) * shot.frames));
  const src = staticFile(`${shot.kind === 'board' ? 'board' : 'plates'}/${shot.id}/${pad(i + 1)}.png`);
  return (
    <AbsoluteFill style={{ overflow: 'hidden', backgroundColor: C.night }}>
      <Img src={src} data-qa-id={`shot-${shot.id}-${shot.from}`} data-qa-role="decor" data-qa-motion="internal" style={{ position: 'absolute', left, top, width: w, height: w, filter: 'saturate(1.08) contrast(1.04)' }} />
    </AbsoluteFill>
  );
};

/** Where the phone sits on each canvas (9:16: under the headline; wide and square: beside the words). */
const phoneBox = (width: number, height: number) => {
  if (height > width) return { h: 1400, left: (1080 - 1400 * 0.5625) / 2, top: 440 };
  if (width > height) return { h: 960, left: 250, top: 60 };
  return { h: 900, left: 70, top: 90 };
};

/** Where a card sits: centre line and side insets. */
const cardBox = (L: Layout, place: Card['place'], width: number, height: number) => {
  const tall = height > width;
  const wide = width > height;
  if (place === 'turn') return { top: (L.turnCaption.top as number) + (tall ? 90 : 60), left: tall ? 90 : 96, right: tall ? 90 : 96 };
  if (place === 'head') {
    if (tall) return { top: 250, left: 80, right: 80 };
    const p = phoneBox(width, height);
    // beside the phone: the column right of it (Arabic reads from the right, so the words come first)
    return { top: height / 2, left: p.left + p.h * 0.5625 + (wide ? 80 : 40), right: wide ? 96 : 50 };
  }
  return { top: tall ? 780 : wide ? 600 : 560, left: tall ? 90 : wide ? 300 : 110, right: tall ? 90 : wide ? 300 : 110 };
};

/** The board's interface on a phone, the room behind it blurred; it rises in when a run of screens begins. */
const Phone: React.FC = () => {
  const f = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const s = SCREENS.find((x) => f >= x.from && f < x.to);
  if (!s) return null;
  const src = screenSrc(s, f);
  const runStart = runStartOf(s);
  const enter = interpolate(f, [runStart, runStart + dur('large', fps, 'hero')], [0, 1], { ...clamp, easing: ease.enterLarge });
  const p = phoneBox(width, height);
  const w = p.h * 0.5625;
  const k = p.h / 1920;
  const tap = TAPS.find((t) => f >= t.from && f < t.to);
  const ring = RINGS.find((r) => f >= r.from && f < r.to);
  return (
    <AbsoluteFill style={{ overflow: 'hidden', backgroundColor: C.night }}>
      <Img src={src} style={{ position: 'absolute', inset: -60, width: width + 120, height: height + 120, objectFit: 'cover', filter: 'blur(28px) brightness(0.3) saturate(0.8)' }} />
      <div style={{ position: 'absolute', left: p.left, top: p.top, width: w, height: p.h, opacity: enter, transform: `translateY(${(1 - enter) * 60}px) scale(${0.96 + 0.04 * enter})` }}>
        <div style={{ position: 'absolute', inset: -16, borderRadius: 64, background: 'linear-gradient(150deg,#3a3732,#141310 60%,#2a2824)', boxShadow: '0 50px 110px rgba(0,0,0,0.8), inset 0 0 0 2px rgba(255,255,255,0.08)' }} />
        <div style={{ position: 'absolute', inset: 0, borderRadius: 50, overflow: 'hidden', background: '#000' }}>
          <Img src={src} data-qa-id={`screen-${s.id}`} data-qa-role="primary" data-qa-motion="internal" style={{ width: '100%', height: '100%' }} />
          {ring ? <Ring r={ring} k={k} f={f} /> : null}
          {tap ? <Finger t={tap} k={k} f={f} /> : null}
        </div>
      </div>
    </AbsoluteFill>
  );
};

/** The first frame of the run of back-to-back screens this one belongs to (the phone rises only there). */
const runStartOf = (s: Screen) => {
  let start = s.from;
  for (;;) {
    const prev = SCREENS.find((x) => x.to === start);
    if (!prev) return start;
    start = prev.from;
  }
};

const screenSrc = (s: Screen, f: number) => {
  const k = f - s.from;
  if (s.snaps) return staticFile(`board/${s.dir}/${s.snaps[Math.min(s.snaps.length - 1, Math.floor(k / (s.hold ?? 15)))]}.png`);
  const n = s.frames ?? 1;
  return staticFile(`board/${s.dir}/${pad(Math.min(n - 1, Math.floor((k / (s.to - s.from)) * n)) + 1)}.png`);
};

/** A brass ring round a part of the interface, drawing on and breathing. */
const Ring: React.FC<{ r: (typeof RINGS)[number]; k: number; f: number }> = ({ r, k, f }) => {
  const t = interpolate(f, [r.from, r.from + 8], [0, 1], { ...clamp, easing: ease.enterHero });
  const out = interpolate(f, [r.to - 6, r.to], [1, 0], clamp);
  const pulse = 0.5 + 0.5 * Math.sin((f - r.from) / 6);
  return <div style={{ position: 'absolute', left: r.x * k, top: r.y * k, width: r.w * k, height: r.h * k, borderRadius: 18, border: `${4 + pulse * 2}px solid ${C.brass}`, boxShadow: `0 0 ${18 + pulse * 14}px rgba(217,180,90,0.7)`, opacity: t * out, transform: `scale(${1.06 - 0.06 * t})` }} />;
};

/** A fingertip: comes in, presses at `at` (a ripple), lifts. */
const Finger: React.FC<{ t: (typeof TAPS)[number]; k: number; f: number }> = ({ t, k, f }) => {
  const inP = interpolate(f, [t.from, t.from + 8], [0, 1], { ...clamp, easing: ease.enterHero });
  const out = interpolate(f, [t.to - 6, t.to], [1, 0], clamp);
  const press = interpolate(f, [t.at - 3, t.at, t.at + 4], [1, 0.82, 1], clamp);
  const ripple = interpolate(f, [t.at, t.at + 16], [0, 1], clamp);
  return (
    <>
      {f >= t.at ? <div style={{ position: 'absolute', left: t.x * k - 60, top: t.y * k - 60, width: 120, height: 120, borderRadius: '50%', border: '4px solid rgba(255,255,255,0.9)', opacity: 1 - ripple, transform: `scale(${0.4 + ripple})` }} /> : null}
      <div style={{ position: 'absolute', left: t.x * k - 38, top: t.y * k - 38, width: 76, height: 76, borderRadius: '50%', background: 'rgba(255,255,255,0.62)', boxShadow: '0 6px 20px rgba(0,0,0,0.45)', opacity: inP * out, transform: `scale(${press}) translateY(${(1 - inP) * 30}px)` }} />
    </>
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

/** «سوريا حرّة» slams in where the headlines sit, as the board's own closing card rises in the phone. */
const Free: React.FC<{ L: Layout }> = ({ L }) => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  if (f < FREE.from || f >= FREE.to) return null;
  const k = f - FREE.from;
  const slam = interpolate(k, [0, 5], [0, 1], { ...clamp, easing: ease.enterHero });
  const out = interpolate(f, [FREE.to - 8, FREE.to], [1, 0], { ...clamp, easing: ease.exit });
  const b = cardBox(L, 'head', width, height);
  return (
    <>
      <Puff from={FREE.from} cy={b.top} />
      <div data-qa-id="free" data-qa-role="primary" data-qa-lang="ar" dir="rtl" style={{ position: 'absolute', top: b.top, left: b.left, right: b.right, opacity: slam * out, textAlign: 'center', fontFamily: DISPLAY, fontWeight: 900, fontSize: L.heroSize, lineHeight: 1.3, whiteSpace: 'nowrap', color: C.ink, textShadow: shadow, transform: `translateY(-50%) scale(${1.35 - 0.35 * slam})` }}>
        سوريا حرّة
      </div>
    </>
  );
};

const SHAKES = [...TITLES.filter((t) => !t.gate).map((t) => t.from), FREE.from];

export const Trailer: React.FC<TrailerProps> = ({ qa }) => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const L = layoutFor(width, height);
  const size = { over: height > width ? 72 : width > height ? 76 : 64, head: height > width ? 70 : width > height ? 68 : 54, turn: height > width ? 68 : width > height ? 64 : 56 };
  return (
    <AbsoluteFill style={{ backgroundColor: C.night }}>
      <AbsoluteFill style={{ transform: shakeAt(f, SHAKES) }}>
        {SHOTS.map((s) => (
          <Sequence key={`${s.id}-${s.from}`} from={s.from} durationInFrames={s.dur} layout="none">
            <ShotView shot={s} />
          </Sequence>
        ))}
        <Phone />
        <Sequence from={TURN.from} durationInFrames={TURN.to - TURN.from} layout="none">
          <Turn L={L} />
        </Sequence>
        <Sequence from={END.from} durationInFrames={END.to - END.from} layout="none">
          <EndCard L={L} />
        </Sequence>
        {TITLES.map((t) => (
          <CityTitle key={t.city} {...t} L={L} />
        ))}
        <Free L={L} />
      </AbsoluteFill>
      {CARDS.map((c) => {
        const b = cardBox(L, c.place, width, height);
        return <Words key={c.id} text={c.text} from={c.from} to={c.to} size={size[c.place]} top={b.top} left={b.left} right={b.right} />;
      })}
      <Finish />
      <QAProbe enabled={qa} />
    </AbsoluteFill>
  );
};
