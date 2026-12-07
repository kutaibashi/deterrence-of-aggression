// The trailer: one edit, three canvases (9:16 master, 16:9, 1:1).
// v4 (owner 2026-12-07: v3's "ideas are all over the place", "showing the last celebration as feature?", "how the
// programs and product advertise their features?"): built the way product videos are. The payoff first (the board's own
// replay: the whole country turning green), the name, three numbered features shown the same way each time (number and
// headline above, the real phone interface below, a finger doing the one thing), the miniatures up close, the devices,
// the address. Words in Alexandria; grain. No music, no voice; sound from the approved library (scripts/trailer-mix.py).
// Time comes only from useCurrentFrame(); every move uses a token (motion-tokens.ts).
import React from 'react';
import { AbsoluteFill, Img, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { QAProbe } from '../components/QAProbe';
import { FONT } from '../fonts';
import { dur, ease } from '../motion-tokens';
import { EndCard } from './EndCard';
import { DISPLAY, Dust as Puff, Finish, Words, clamp, shakeAt } from './fx';
import { layoutFor, type Layout } from './layout';
import { BRAND, CARDS, CHAPTERS, DIVES, END, LABELS, RINGS, SCREENS, SHOTS, TAPS, TURN, type Card, type Screen, type Shot } from './timeline';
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
  // after a dive the plate starts pushed in and settles, so the push into the board carries on into the miniature
  const settle = shot.dive ? interpolate(frame, [0, 22], [1.3, 1], { ...clamp, easing: ease.enterHero }) : 1;
  const push = interpolate(t, [0, 1], [s0, s1], { easing: ease.standard }) * settle;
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
  if (height > width) return { h: 1400, left: (1080 - 1400 * 0.5625) / 2, top: 470 };
  if (width > height) return { h: 960, left: 250, top: 60 };
  return { h: 900, left: 70, top: 90 };
};

/** Where a card sits: centre line and side insets. */
const cardBox = (L: Layout, place: Card['place'], width: number, height: number) => {
  const tall = height > width;
  const wide = width > height;
  if (place === 'turn') return { top: (L.turnCaption.top as number) + (tall ? 90 : 60), left: tall ? 90 : 96, right: tall ? 90 : 96 };
  if (place === 'top') return { top: tall ? 330 : wide ? 190 : 200, left: 80, right: 80 };
  if (place === 'head') {
    if (tall) return { top: 300, left: 70, right: 70 };
    const p = phoneBox(width, height);
    // beside the phone: the column right of it (Arabic reads from the right, so the words come first)
    return { top: height / 2, left: p.left + p.h * 0.5625 + (wide ? 80 : 40), right: wide ? 96 : 50 };
  }
  return { top: tall ? 400 : wide ? 220 : 230, left: tall ? 80 : 200, right: tall ? 80 : 200 };
};

/** A dive into a city: the 15 frames before `at` push in on it (gathering speed), then it fades over the plate. */
const DIVE_IN = 15;
const DIVE_OUT = 8;
const diveAt = (f: number) => {
  const d = DIVES.find((x) => f >= x.at - DIVE_IN && f < x.at + DIVE_OUT);
  if (!d) return null;
  const p = interpolate(f, [d.at - DIVE_IN, d.at + DIVE_OUT], [0, 1], { ...clamp, easing: ease.standard });
  return { d, p, scale: 1 + 3.2 * p * p, fade: interpolate(f, [d.at - 2, d.at + DIVE_OUT], [1, 0], clamp) };
};

/** The full-screen board (the hook; Damascus before the mosque): the replay, darkened at the top under the words. */
const FullScreen: React.FC = () => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const dive = diveAt(f);
  const s = SCREENS.find((x) => x.full && f >= x.from && f < x.to) ?? (dive && f >= dive.d.at ? SCREENS.find((x) => x.full && x.to === dive.d.at) : undefined);
  if (!s) return null;
  const k = (f - s.from) / (s.to - s.from);
  const push = 1.04 + 0.06 * Math.min(1, k);
  const diving = dive && dive.d.at === s.to ? dive : null;
  const out = diving ? diving.fade : interpolate(f, [s.to - 6, s.to], [1, 0], clamp);
  const tx = diving ? (diving.d.x / 1080) * width : width / 2;
  const ty = diving ? (diving.d.y / 1920) * height : height / 2;
  const origin = `${tx}px ${ty}px`;
  // the city slides to the middle as it grows
  const slide = diving ? `translate(${(width / 2 - tx) * diving.p}px, ${(height / 2 - ty) * diving.p}px) ` : '';
  return (
    <AbsoluteFill style={{ overflow: 'hidden', backgroundColor: C.night, opacity: out }}>
      <Img src={screenSrc(s, Math.min(f, s.to - 1))} data-qa-id={`screen-${s.id}`} data-qa-role="decor" data-qa-motion="internal" style={{ position: 'absolute', inset: 0, width, height, objectFit: 'cover', transformOrigin: origin, transform: `${slide}scale(${push * (diving ? diving.scale : 1)})` }} />
      {s.id === 'wash' ? <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(11,10,8,0.82) 0%, rgba(11,10,8,0.35) 32%, rgba(11,10,8,0) 50%)' }} /> : null}
    </AbsoluteFill>
  );
};

/** The board's interface on a phone, the room behind it blurred; it rises in when a run of screens begins. */
const Phone: React.FC = () => {
  const f = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const dive = diveAt(f);
  // past `at` the phone keeps its last screen while it fades over the plate
  const s = SCREENS.find((x) => !x.full && f >= x.from && f < x.to) ?? (dive && f >= dive.d.at ? SCREENS.find((x) => !x.full && x.to === dive.d.at) : undefined);
  if (!s) return null;
  const src = screenSrc(s, Math.min(f, s.to - 1));
  const runStart = runStartOf(s);
  const enter = interpolate(f, [runStart, runStart + (runStart === SCREENS.find((x) => !x.full)!.from ? dur('large', fps, 'hero') : dur('medium', fps))], [0, 1], { ...clamp, easing: ease.enterLarge });
  const p = phoneBox(width, height);
  const w = p.h * 0.5625;
  const k = p.h / 1920;
  const tap = TAPS.find((t) => f >= t.from && f < t.to);
  const ring = RINGS.find((r) => f >= r.from && f < r.to);
  const diving = dive && dive.d.at === s.to ? dive : null;
  const ox = p.left + (diving?.d.x ?? 0) * k;
  const oy = p.top + (diving?.d.y ?? 0) * k;
  // the city slides to the middle of the canvas as the phone grows round it
  const dv = diving ? { transformOrigin: `${ox}px ${oy}px`, transform: `translate(${(width / 2 - ox) * diving.p}px, ${(height / 2 - oy) * diving.p}px) scale(${diving.scale})`, opacity: diving.fade } : {};
  return (
    <AbsoluteFill style={{ overflow: 'hidden', backgroundColor: C.night, ...dv }}>
      <Img src={src} style={{ position: 'absolute', inset: -60, width: width + 120, height: height + 120, objectFit: 'cover', filter: 'blur(28px) brightness(0.28) saturate(0.8)' }} />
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

/** The first frame of the run of back-to-back phone screens this one belongs to (the phone rises only there). */
const runStartOf = (s: Screen) => {
  let start = s.from;
  for (;;) {
    const prev = SCREENS.find((x) => !x.full && x.to === start);
    if (!prev) return start;
    start = prev.from;
  }
};

const screenSrc = (s: Screen, f: number) => {
  const k = f - s.from;
  if (s.snaps) {
    let i = 0;
    if (s.holds) {
      for (let acc = s.holds[0]; i < s.snaps.length - 1 && k >= acc; ) acc += s.holds[++i];
    } else i = Math.min(s.snaps.length - 1, Math.floor(k / (s.hold ?? 15)));
    return staticFile(`board/${s.dir}/${s.snaps[i]}.png`);
  }
  const n = s.frames ?? 1;
  return staticFile(`board/${s.dir}/${pad((s.start ?? 0) + Math.min(n - 1, Math.floor((k / (s.to - s.from)) * n)) + 1)}.png`);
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
  const inP = interpolate(f, [t.from, t.from + 6], [0, 1], { ...clamp, easing: ease.enterHero });
  const out = interpolate(f, [t.to - 5, t.to], [1, 0], clamp);
  const press = interpolate(f, [t.at - 3, t.at, t.at + 4], [1, 0.82, 1], clamp);
  const ripple = interpolate(f, [t.at, t.at + 14], [0, 1], clamp);
  return (
    <>
      {f >= t.at ? <div style={{ position: 'absolute', left: t.x * k - 60, top: t.y * k - 60, width: 120, height: 120, borderRadius: '50%', border: '4px solid rgba(255,255,255,0.9)', opacity: 1 - ripple, transform: `scale(${0.4 + ripple})` }} /> : null}
      <div style={{ position: 'absolute', left: t.x * k - 38, top: t.y * k - 38, width: 76, height: 76, borderRadius: '50%', background: 'rgba(255,255,255,0.62)', boxShadow: '0 6px 20px rgba(0,0,0,0.45)', opacity: inP * out, transform: `scale(${press}) translateY(${(1 - inP) * 30}px)` }} />
    </>
  );
};

/** The feature's number, small and brass, above its headline: «1 / 3». */
const ChapterMark: React.FC<{ L: Layout }> = ({ L }) => {
  const f = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const c = CHAPTERS.find((x) => f >= x.from && f < x.to);
  if (!c) return null;
  // each feature is its own chapter (a landmark plays between them), so the mark comes in and goes with it
  const t = interpolate(f, [c.from + 4, c.from + 4 + dur('small', fps)], [0, 1], { ...clamp, easing: ease.enterHero });
  const out = interpolate(f, [c.to - 10, c.to], [1, 0], { ...clamp, easing: ease.exit });
  const b = cardBox(L, 'head', width, height);
  const tall = height > width;
  const top = tall ? 128 : (b.top as number) - 190;
  return (
    <div style={{ position: 'absolute', top, left: b.left, right: b.right, textAlign: 'center', opacity: out }}>
      <div data-qa-id={`chapter-${c.n}`} data-qa-role="text" style={{ display: 'inline-flex', alignItems: 'center', gap: 18, fontFamily: FONT.readex, fontWeight: 600, fontSize: tall ? 46 : 40, color: C.brass, textShadow: shadow, direction: 'ltr', opacity: t, transform: `translateY(${(1 - t) * 14}px)` }}>
        <span style={{ display: 'inline-block', width: 54, height: 3, background: C.brass, opacity: 0.8 }} />
        <span>
          {c.n}
          <span style={{ color: C.mute, fontWeight: 400 }}> / {CHAPTERS.length}</span>
        </span>
        <span style={{ display: 'inline-block', width: 54, height: 3, background: C.brass, opacity: 0.8 }} />
      </div>
    </div>
  );
};

/** The name slams in over the Citadel, a brass rule draws out, then what it is. */
const Brand: React.FC<{ L: Layout }> = ({ L }) => {
  const f = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  if (f < BRAND.from || f >= BRAND.to) return null;
  const k = f - BRAND.from;
  const tall = height > width;
  const slam = interpolate(k, [0, 5], [0, 1], { ...clamp, easing: ease.enterHero });
  const rule = interpolate(k, [6, 6 + dur('large', fps, 'hero')], [0, 1], { ...clamp, easing: ease.enterHero });
  const sub = interpolate(k, [18, 18 + dur('medium', fps)], [0, 1], { ...clamp, easing: ease.enterHero });
  const out = interpolate(f, [BRAND.to - 10, BRAND.to], [1, 0], { ...clamp, easing: ease.exit });
  const top = tall ? 640 : height * 0.36;
  return (
    <>
      <Puff from={BRAND.from} cy={top + L.heroSize * 0.6} />
      <div style={{ position: 'absolute', top, left: 40, right: 40, textAlign: 'center', opacity: out }}>
        <div data-qa-id="brand" data-qa-role="primary" data-qa-lang="ar" dir="rtl" style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: L.heroSize * 1.05, lineHeight: 1.3, whiteSpace: 'nowrap', color: C.ink, opacity: slam, textShadow: shadow, transform: `scale(${1.35 - 0.35 * slam})` }}>
          ردع العدوان
        </div>
        <div style={{ height: 4, width: 360 * rule, margin: '10px auto 0', background: C.brass, boxShadow: `0 0 ${14 * rule}px rgba(217,180,90,0.55)` }} />
        <div data-qa-id="brand-sub" data-qa-role="text" data-qa-lang="ar" dir="rtl" style={{ fontFamily: FONT.readex, fontWeight: 500, fontSize: tall ? 60 : 52, color: C.brass, textShadow: shadow, marginTop: 22, opacity: sub, transform: `translateY(${(1 - sub) * 12}px)` }}>
          مجسّمٌ تفاعليّ للمعركة
        </div>
      </div>
    </>
  );
};

/** A small name tag on a landmark cut. */
const Label: React.FC<{ from: number; to: number; text: string }> = ({ from, to, text }) => {
  const f = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  if (f < from || f >= to) return null;
  const t = interpolate(f, [from, from + dur('small', fps)], [0, 1], { ...clamp, easing: ease.enterHero });
  const out = interpolate(f, [to - 6, to], [1, 0], clamp);
  const tall = height > width;
  return (
    <div style={{ position: 'absolute', top: tall ? 1160 : height - 200, left: 0, right: 0, textAlign: 'center', opacity: t * out }}>
      <span data-qa-id={`label-${from}`} data-qa-role="text" data-qa-lang="ar" dir="rtl" style={{ display: 'inline-block', padding: '12px 30px', borderTop: `3px solid ${C.brass}`, background: 'rgba(11,10,8,0.62)', fontFamily: FONT.readex, fontWeight: 600, fontSize: tall ? 60 : 50, color: C.ink, transform: `translateY(${(1 - t) * 12}px)` }}>
        {text}
      </span>
    </div>
  );
};

const SHAKES = [BRAND.from];

export const Trailer: React.FC<TrailerProps> = ({ qa }) => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const L = layoutFor(width, height);
  const tall = height > width;
  const wide = width > height;
  const size: Record<Card['place'], number> = { top: tall ? 96 : wide ? 88 : 76, over: tall ? 84 : wide ? 76 : 64, head: tall ? 84 : wide ? 68 : 54, turn: tall ? 68 : wide ? 64 : 56 };
  return (
    <AbsoluteFill style={{ backgroundColor: C.night }}>
      <AbsoluteFill style={{ transform: shakeAt(f, SHAKES) }}>
        {SHOTS.map((s) => (
          <Sequence key={`${s.id}-${s.from}`} from={s.from} durationInFrames={s.dur} layout="none">
            <ShotView shot={s} />
          </Sequence>
        ))}
        <FullScreen />
        <Phone />
        <Sequence from={TURN.from} durationInFrames={TURN.to - TURN.from} layout="none">
          <Turn L={L} />
        </Sequence>
        <Sequence from={END.from} durationInFrames={END.to - END.from} layout="none">
          <EndCard L={L} />
        </Sequence>
        <Brand L={L} />
        {LABELS.map((l) => (
          <Label key={l.from} {...l} />
        ))}
      </AbsoluteFill>
      <ChapterMark L={L} />
      {CARDS.map((c) => {
        const b = cardBox(L, c.place, width, height);
        return <Words key={c.id} text={c.text} from={c.from} to={c.to} size={size[c.place]} top={b.top} left={b.left} right={b.right} />;
      })}
      <Finish />
      <QAProbe enabled={qa} />
    </AbsoluteFill>
  );
};
