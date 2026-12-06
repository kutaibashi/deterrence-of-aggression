// Shared picture effects of the teaser and the trailer (one standard for both): the display face, words that arrive
// one by one, the title's dust, the blast flash and shake, grain and the room's dark edges.
import React from 'react';
import { AbsoluteFill, interpolate, random, useCurrentFrame, useVideoConfig } from 'remotion';
import { ArabicWords } from '../components/ArabicWords';
import { FONT } from '../fonts';
import { dur, ease } from '../motion-tokens';

export const C = { night: '#0B0A08', ink: '#F3EBDC', brass: '#D9B45A', mute: '#BFB6A6' };
export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
/** The display face for every Arabic line (owner picked Alexandria on the second font sheet). */
export const DISPLAY = FONT.alexandria;
export const DISPLAY_WEIGHT = 800;

/** Words arrive one by one (right to left) and leave together. */
export const Words: React.FC<{ text: string; from: number; to: number; size: number; color?: string; top?: string | number; side?: number; left?: number; right?: number }> = ({ text, from, to, size, color = C.ink, top = '42%', side = 100, left, right }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (f < from || f >= to) return null;
  const local = f - from;
  const d = dur('small', fps, 'focal');
  const out = interpolate(f, [to - 10, to], [1, 0], { ...clamp, easing: ease.exit });
  const rule = interpolate(local, [4, 4 + dur('medium', fps)], [0, 1], { ...clamp, easing: ease.enterHero });
  return (
    <AbsoluteFill style={{ alignItems: 'center', opacity: out }}>
      <div style={{ position: 'absolute', top, left: left ?? side, right: right ?? side, textAlign: 'center', transform: 'translateY(-50%)' }}>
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

/** A puff of dust thrown out from the title when it lands: seeded grains flying outward, slowing, fading. */
export const Dust: React.FC<{ from: number; cy?: number }> = ({ from, cy: cyAt }) => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const k = f - from;
  if (k < 0 || k > 40) return null;
  const cx = width / 2;
  const cy = cyAt ?? height / 2 + (height > width ? -120 : -20);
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
export const Flash: React.FC<{ at: number[] }> = ({ at }) => {
  const f = useCurrentFrame();
  const h = at.find((a) => f >= a && f < a + 3);
  if (h === undefined) return null;
  const o = [0.85, 0.4, 0.12][f - h];
  return <AbsoluteFill style={{ background: '#FFF4E0', opacity: o, mixBlendMode: 'screen' }} />;
};

/** Film grain, a new seed every frame, and the room's dark edges. */
export const Finish: React.FC = () => {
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
export const shakeAt = (f: number, hits: number[]) => {
  for (const h of hits) {
    const k = f - h;
    if (k >= 0 && k < 12) {
      const a = 14 * Math.exp(-k / 3.5);
      return `translate(${(random(`sx${f}`) - 0.5) * 2 * a}px, ${(random(`sy${f}`) - 0.5) * 2 * a}px)`;
    }
  }
  return 'none';
};

