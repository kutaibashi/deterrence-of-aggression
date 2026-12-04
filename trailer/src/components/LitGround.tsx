// A lit ground instead of a flat fill (references/devices.md#grounds-lit-not-filled): one soft light,
// a vignette and static grain. A flat single-colour ground reads as a slide deck.
// x, y: where the light's centre sits (0–1 of the frame). Animate them slowly (≥3 s per move) to make
// the light an actor; the light is its own tagged box, so the QA probe sees it move (no DEAD_AIR).
// Its box is placed on whole pixels (fractional positions differ between render tabs: NONDETERMINISTIC),
// so a drift under 1 px per frame moves in whole-pixel steps; the probe sees the same steps the pixels do.
import React from 'react';
import { AbsoluteFill, useVideoConfig } from 'remotion';
import { Dither } from './Dither';

export type LitGroundProps = {
  base: string; // ground colour
  light: string; // light colour (warm where the gift lands, cool for need)
  x?: number;
  y?: number;
  size?: number; // light diameter as a fraction of the frame height
  strength?: number; // light opacity 0–1
  vignette?: number; // edge darkening 0–1
  grain?: number; // dither opacity (≈0.02)
  id?: string; // data-qa-id of the light ("light"); its dither is "dither" (or "<id>-dither" for another id). Unique per LitGround
};

export const LitGround: React.FC<LitGroundProps> = ({ base, light, x = 0.5, y = 0.38, size = 0.9, strength = 0.55, vignette = 0.45, grain = 0.02, id = 'light' }) => {
  const { width, height } = useVideoConfig();
  const d = Math.round(size * height);
  return (
    <AbsoluteFill style={{ backgroundColor: base, overflow: 'hidden' }}>
      <div
        data-qa-id={id}
        data-qa-role="decor"
        style={{
          position: 'absolute',
          width: d,
          height: d,
          left: Math.round(x * width - d / 2),
          top: Math.round(y * height - d / 2),
          borderRadius: '50%',
          // closest-side: 100 % is the disc's own edge. The default (farthest-corner) sizes the
          // gradient to the box's corner, so any stop past ~70 % lands outside the borderRadius
          // disc and the disc cuts it: a hard ring or lobed edge (GRADIENT_EDGE). Keep the last stop
          // at ≤100 % closest-side; a softer pool = an earlier fade, not a later stop.
          background: `radial-gradient(circle closest-side, ${light} 0%, transparent 100%)`,
          opacity: strength,
        }}
      />
      <AbsoluteFill style={{ background: `radial-gradient(ellipse 120% 90% at 50% 45%, transparent 55%, rgba(0,0,0,${vignette}) 100%)` }} />
      <Dither opacity={grain} id={id === 'light' ? 'dither' : `${id}-dither`} />
    </AbsoluteFill>
  );
};
