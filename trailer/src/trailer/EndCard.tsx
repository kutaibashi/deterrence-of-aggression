// The end card (contract beat 14): the brass plate, the board's own record, with the address.
import React from 'react';
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { FONT } from '../fonts';
import { dur, ease } from '../motion-tokens';
import type { Layout } from './layout';
import { DISPLAY } from './fx';

const brass = '#D9B45A';

export const EndCard: React.FC<{ L: Layout }> = ({ L }) => {
  const f = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const enter = interpolate(f, [0, dur('large', fps, 'hero')], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease.enterHero });
  const w = L.plate.width;
  return (
    <AbsoluteFill>
      <Img src={staticFile('board/r12-finale/0090.png')} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(10px) brightness(0.38)' }} />
      <div
        data-qa-id="end-title"
        data-qa-role="primary"
        data-qa-lang="ar"
        dir="rtl"
        style={{ position: 'absolute', ...L.hero, top: (L.hero.top as number) - 40, textAlign: 'center', whiteSpace: 'nowrap', fontFamily: DISPLAY, fontWeight: 800, fontSize: L.endSize, color: '#F3EBDC', opacity: enter, textShadow: '0 4px 30px rgba(0,0,0,0.9)' }}
      >
        مجسّم تفاعليّ
      </div>
      <div
        data-qa-id="end-plate"
        data-qa-role="cta"
        style={{
          position: 'absolute',
          top: L.plate.top,
          left: (width - w) / 2,
          width: w,
          padding: '26px 0 30px',
          borderRadius: 10,
          background: `linear-gradient(160deg, #F0D488 0%, ${brass} 38%, #B58E3C 70%, #8A6A26 100%)`,
          boxShadow: '0 18px 50px rgba(0,0,0,0.6), inset 0 2px 0 rgba(255,240,200,0.6), inset 0 -3px 0 rgba(90,60,20,0.6)',
          color: '#2A1E0A',
          textAlign: 'center',
          opacity: enter,
          transform: `translateY(${(1 - enter) * 16}px)`,
        }}
      >
        <div data-qa-lang="ar" dir="rtl" style={{ fontFamily: FONT.readex, fontWeight: 600, fontSize: 60, lineHeight: 1.3 }}>
          افتح المجسّم
        </div>
        <div style={{ fontFamily: FONT.readex, fontWeight: 500, fontSize: 32, lineHeight: 1.3, direction: 'ltr', marginTop: 8, whiteSpace: 'pre-line' }}>{'kutaibashikhani.com\n/deterrence-of-aggression'}</div>
      </div>
      <div
        data-qa-id="end-devices"
        data-qa-role="text"
        data-qa-lang="ar"
        dir="rtl"
        style={{ position: 'absolute', top: (L.hero.top as number) + L.endSize * 1.3, left: 0, right: 0, textAlign: 'center', fontFamily: FONT.readex, fontWeight: 500, fontSize: 48, color: '#BFB6A6', opacity: enter }}
      >
        على الهاتف والحاسوب
      </div>
    </AbsoluteFill>
  );
};
