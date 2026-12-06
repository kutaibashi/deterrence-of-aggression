// A side-by-side of display faces for the teaser's words (QA only, not in the film).
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { FONT } from '../fonts';

const CANDIDATES: [string, string, number][] = [
  ['1 · Noto Kufi (now)', FONT.kufi, 700],
  ['2 · Reem Kufi', FONT.reem, 700],
  ['3 · Kufam', FONT.kufam, 900],
  ['4 · El Messiri', FONT.messiri, 700],
  ['5 · Aref Ruqaa', FONT.ruqaa, 700],
  ['6 · Amiri', FONT.amiri, 700],
];

export const FontSheet: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#0B0A08', display: 'grid', gridTemplateColumns: '1fr 1fr', gridTemplateRows: 'repeat(3, 1fr)', padding: 40, gap: 30 }}>
    {CANDIDATES.map(([label, family, w]) => (
      <div key={label} style={{ border: '1px solid #3a342a', padding: 30, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: 18 }}>
        <div style={{ fontFamily: FONT.readex, fontSize: 26, color: '#8f8676' }}>{label}</div>
        <div dir="rtl" style={{ fontFamily: family, fontWeight: w, fontSize: 120, lineHeight: 1.25, color: '#F3EBDC' }}>ردع العدوان</div>
        <div style={{ height: 3, width: 220, background: '#D9B45A' }} />
        <div dir="rtl" style={{ fontFamily: family, fontWeight: w, fontSize: 64, lineHeight: 1.3, color: '#F3EBDC' }}>والخريطةُ لا تتحرّك.</div>
        <div dir="rtl" style={{ fontFamily: family, fontWeight: w, fontSize: 80, color: '#D9B45A' }}>غدًا</div>
      </div>
    ))}
  </AbsoluteFill>
);
