// A side-by-side of display faces for the teaser's words (QA only, not in the film).
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { FONT } from '../fonts';

// Round 2 (owner rejected Kufam: "i dont like the font").
const CANDIDATES: [string, string, number][] = [
  ['A · Alexandria', FONT.alexandria, 800],
  ['B · IBM Plex Sans Arabic', FONT.plex, 700],
  ['C · Tajawal', FONT.tajawal, 700],
  ['D · Almarai', FONT.almarai, 700],
  ['E · Markazi Text', FONT.markazi, 700],
  ['F · Vazirmatn', FONT.vazir, 800],
  ['G · Cairo', FONT.cairo, 800],
  ['H · Readex Pro', FONT.readex, 700],
  ['I · El Messiri', FONT.messiri, 700],
];

export const FontSheet: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#0B0A08', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gridTemplateRows: 'repeat(3, 1fr)', padding: 40, gap: 30 }}>
    {CANDIDATES.map(([label, family, w]) => (
      <div key={label} style={{ border: '1px solid #3a342a', padding: 30, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: 18 }}>
        <div style={{ fontFamily: FONT.readex, fontSize: 26, color: '#8f8676' }}>{label}</div>
        <div dir="rtl" style={{ fontFamily: family, fontWeight: w, fontSize: 96, lineHeight: 1.25, color: '#F3EBDC' }}>ردع العدوان</div>
        <div style={{ height: 3, width: 220, background: '#D9B45A' }} />
        <div dir="rtl" style={{ fontFamily: family, fontWeight: w, fontSize: 48, lineHeight: 1.3, color: '#F3EBDC' }}>والخريطةُ لا تتحرّك.</div>
        <div dir="rtl" style={{ fontFamily: family, fontWeight: w, fontSize: 64, color: '#D9B45A' }}>غدًا</div>
      </div>
    ))}
  </AbsoluteFill>
);
