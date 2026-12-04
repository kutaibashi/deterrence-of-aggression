// The turn (contract beat 13): the film is a board you can play. The freed country shrinks into a phone's screen;
// a finger scrubs the timeline back to day 1 and taps day 3 (the board flies to Aleppo); a laptop shows Hama.
// The screens are real frames of the site with its interface (scripts/turn-shots.json).
import React from 'react';
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { dur, ease } from '../motion-tokens';
import type { Layout } from './layout';

const pad = (n: number) => String(n).padStart(4, '0');
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

const SCRUB = [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
const PHONE_W = 1170;
const PHONE_H = 2532;

/** Which phone frame shows at local frame f. */
const phoneSrc = (f: number) => {
  if (f < 30) return staticFile('board/t1-scrub-d12/0001.png');
  if (f < 90) {
    const k = Math.min(SCRUB.length - 1, Math.floor((f - 30) / 5));
    return staticFile(`board/t1-scrub-d${String(SCRUB[k]).padStart(2, '0')}/0001.png`);
  }
  const i = Math.min(39, Math.floor(((f - 90) / 60) * 40));
  return staticFile(`board/t2-phone-aleppo/${pad(i + 1)}.png`);
};

const Phone: React.FC<{ L: Layout; f: number }> = ({ L, f }) => {
  const { fps } = useVideoConfig();
  const h = L.device.phoneH;
  const w = (h * PHONE_W) / PHONE_H;
  const enter = interpolate(f, [0, dur('large', fps, 'hero')], [0, 1], { ...clamp, easing: ease.enterLarge });
  // The finger: drags right → left along the timeline (RTL: later days on the left? the site's timeline runs right to left,
  // so going back in time moves the finger to the right), then taps.
  const drag = interpolate(f, [30, 90], [0.18, 0.86], { ...clamp, easing: ease.standard });
  const tap = interpolate(f, [92, 100, 110], [0, 1, 0], clamp);
  const fingerX = f < 90 ? drag : 0.78;
  const fingerOn = f >= 26 && f < 118;
  return (
    <div style={{ position: 'absolute', left: L.device.phoneX, top: L.device.phoneY, width: w, height: h, transform: `scale(${0.9 + 0.1 * enter})`, opacity: enter, transformOrigin: '50% 50%' }}>
      <div style={{ position: 'absolute', inset: -14, borderRadius: 62, background: 'linear-gradient(150deg,#3a3732,#141310 60%,#2a2824)', boxShadow: '0 40px 90px rgba(0,0,0,0.75), inset 0 0 0 2px rgba(255,255,255,0.08)' }} />
      <div style={{ position: 'absolute', inset: 0, borderRadius: 50, overflow: 'hidden', background: '#000' }}>
        <Img src={phoneSrc(f)} data-qa-id="turn-phone" data-qa-role="primary" data-qa-motion="internal" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      </div>
      {fingerOn ? (
        <div style={{ position: 'absolute', left: `${fingerX * 100}%`, top: '88%', width: 70, height: 70, marginLeft: -35, marginTop: -35, borderRadius: '50%', background: 'rgba(255,255,255,0.55)', boxShadow: `0 0 0 ${6 + tap * 18}px rgba(255,255,255,${0.25 - tap * 0.15})` }} />
      ) : null}
    </div>
  );
};

const Laptop: React.FC<{ L: Layout; f: number }> = ({ L, f }) => {
  const { fps } = useVideoConfig();
  const start = 150;
  const enter = interpolate(f, [start, start + dur('large', fps, 'hero')], [0, 1], { ...clamp, easing: ease.enterLarge });
  if (enter <= 0) return null;
  const w = L.device.laptopW;
  const h = (w * 1080) / 1920;
  const i = Math.min(39, Math.floor(((f - start) / 90) * 40));
  return (
    <div style={{ position: 'absolute', left: L.device.laptopX, top: L.device.laptopY, width: w, opacity: enter, transform: `translateY(${(1 - enter) * 30}px)` }}>
      <div style={{ position: 'relative', width: w, height: h, padding: 0, borderRadius: 14, background: '#111', boxShadow: '0 30px 80px rgba(0,0,0,0.75), 0 0 0 12px #1c1b18' }}>
        <Img src={staticFile(`board/t3-laptop-hama/${pad(Math.max(0, i) + 1)}.png`)} data-qa-id="turn-laptop" data-qa-role="decor" data-qa-motion="internal" style={{ width: '100%', height: '100%', borderRadius: 6 }} />
      </div>
      <div style={{ margin: '12px auto 0', width: w * 1.12, marginLeft: -w * 0.06, height: 18, borderRadius: '0 0 18px 18px', background: 'linear-gradient(#2c2a26,#151411)' }} />
    </div>
  );
};

export const Turn: React.FC<{ L: Layout }> = ({ L }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      {/* The room behind the screens: the freed board, blurred and dark. */}
      <Img src={staticFile('board/r12-finale/0090.png')} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(18px) brightness(0.32) saturate(0.8)' }} />
      <Laptop L={L} f={f} />
      <Phone L={L} f={f} />
    </AbsoluteFill>
  );
};
