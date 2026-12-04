// Static seeded grain over gradients and lit grounds: prevents banding after the platform re-encode
// (references/delivery.md#banding). Deterministic: random(seed) only, no per-frame change.
import React from 'react';
import { AbsoluteFill, random } from 'remotion';

const N = 64;
const cells = Array.from({ length: N * N }, (_, i) => Math.round(random(`dither-${i}`) * 255));
const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${N}' height='${N}' shape-rendering='crispEdges'>${cells
  .map((v, i) => `<rect x='${i % N}' y='${Math.floor(i / N)}' width='1' height='1' fill='rgb(${v},${v},${v})'/>`)
  .join('')}</svg>`;
const url = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

// id: its data-qa-id; give each Dither its own when there is more than one (ids must be unique).
export const Dither: React.FC<{ opacity?: number; id?: string }> = ({ opacity = 0.02, id = 'dither' }) => (
  <AbsoluteFill
    data-qa-id={id}
    data-qa-role="decor"
    style={{ opacity, mixBlendMode: 'overlay', backgroundImage: url, imageRendering: 'pixelated', pointerEvents: 'none' }}
  />
);
