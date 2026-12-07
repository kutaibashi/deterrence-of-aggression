// The end card. v4 (owner 2026-12-07: "needs better design, a qr code, and my website logo and name"):
// the name of the board and what it is; a brass-framed QR code that opens it (scripts/qr.py, the board's URL),
// held still long enough to scan, with the address under it; the owner's signature at the foot, the site's own mark
// (logo-mark.svg in its dark-mode colours) and his name in the site's face (IBM Plex Sans Arabic 700).
import React from 'react';
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { FONT } from '../fonts';
import { dur, ease } from '../motion-tokens';
import type { Layout } from './layout';
import { DISPLAY, clamp } from './fx';

const brass = '#D9B45A';
const ink = '#F3EBDC';
const mute = '#BFB6A6';
const shadow = '0 4px 30px rgba(0,0,0,0.9)';
const URL_TEXT = 'kutaibashikhani.com/deterrence-of-aggression';

export const EndCard: React.FC<{ L: Layout }> = () => {
  const f = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const tall = height > width;
  const wide = width > height;
  const inAt = (at: number, size: 'small' | 'medium' | 'large' = 'medium') => interpolate(f, [at, at + dur(size, fps, size === 'large' ? 'hero' : undefined)], [0, 1], { ...clamp, easing: ease.enterHero });
  const title = inAt(0, 'large');
  const sub = inAt(10);
  const card = inAt(16, 'large');
  const sign = inAt(34);

  // sizes per canvas
  const qr = tall ? 440 : wide ? 400 : 330;
  const titleSize = tall ? 124 : wide ? 112 : 96;
  const subSize = tall ? 50 : wide ? 44 : 40;

  const Title = (
    <div style={{ textAlign: 'center' }}>
      <div data-qa-id="end-title" data-qa-role="primary" data-qa-lang="ar" dir="rtl" style={{ fontFamily: DISPLAY, fontWeight: 900, fontSize: titleSize, lineHeight: 1.25, color: ink, whiteSpace: 'nowrap', textShadow: shadow, opacity: title, transform: `scale(${1.08 - 0.08 * title})` }}>
        ردع العدوان
      </div>
      <div style={{ height: 3, width: 260 * sub, margin: '18px auto 0', background: brass }} />
      <div data-qa-id="end-sub" data-qa-role="text" data-qa-lang="ar" dir="rtl" style={{ fontFamily: FONT.readex, fontWeight: 500, fontSize: subSize, color: brass, marginTop: 20, opacity: sub, textShadow: shadow }}>
        المعركة يومًا بيوم، في مجسّمٍ تفاعليّ
      </div>
    </div>
  );

  const Code = (
    <div style={{ textAlign: 'center', opacity: card, transform: `translateY(${(1 - card) * 24}px)` }}>
      <div style={{ display: 'inline-block', padding: 18, borderRadius: 14, background: `linear-gradient(160deg, #F0D488 0%, ${brass} 38%, #B58E3C 70%, #8A6A26 100%)`, boxShadow: '0 24px 60px rgba(0,0,0,0.65), inset 0 2px 0 rgba(255,240,200,0.6), inset 0 -3px 0 rgba(90,60,20,0.6)' }}>
        <Img src={staticFile('brand/qr.svg')} data-qa-id="end-qr" data-qa-role="cta" style={{ display: 'block', width: qr, height: qr, borderRadius: 4 }} />
      </div>
      <div data-qa-id="end-scan" data-qa-role="cta" data-qa-lang="ar" dir="rtl" style={{ fontFamily: FONT.readex, fontWeight: 600, fontSize: tall ? 58 : 50, color: ink, marginTop: 34, textShadow: shadow }}>
        امسح الرمز وافتح المجسّم
      </div>
      <div data-qa-id="end-url" data-qa-role="cta" style={{ fontFamily: FONT.readex, fontWeight: 500, fontSize: tall ? 34 : 30, color: mute, marginTop: 12, direction: 'ltr', letterSpacing: 0.5 }}>
        {URL_TEXT}
      </div>
    </div>
  );

  const Sign = (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 26, direction: 'rtl', opacity: sign, transform: `translateY(${(1 - sign) * 12}px)` }}>
      <Img src={staticFile('brand/logo-mark-dark.svg')} data-qa-id="end-logo" data-qa-role="logo" style={{ width: tall ? 92 : 80, height: tall ? 92 : 80 }} />
      <div style={{ textAlign: 'right' }}>
        <div data-qa-id="end-name" data-qa-role="text" data-qa-lang="ar" dir="rtl" style={{ fontFamily: FONT.plex, fontWeight: 700, fontSize: tall ? 52 : 46, color: '#E8E2D4', lineHeight: 1.25 }}>
          محمد قتيبة شيخاني
        </div>
        <div style={{ fontFamily: FONT.readex, fontWeight: 400, fontSize: tall ? 30 : 26, color: mute, direction: 'ltr', textAlign: 'right', marginTop: 4 }}>kutaibashikhani.com</div>
      </div>
    </div>
  );

  return (
    <AbsoluteFill>
      <Img src={staticFile('board/r12-finale/0090.png')} style={{ position: 'absolute', inset: -40, width: width + 80, height: height + 80, objectFit: 'cover', filter: 'blur(16px) brightness(0.26) saturate(0.85)' }} />
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse at 50% 45%, rgba(11,10,8,0) 0%, rgba(11,10,8,0.55) 75%)' }} />
      {tall ? (
        <>
          <div style={{ position: 'absolute', top: 230, left: 40, right: 40 }}>{Title}</div>
          <div style={{ position: 'absolute', top: 620, left: 0, right: 0 }}>{Code}</div>
          <div style={{ position: 'absolute', top: 1390, left: 0, right: 0 }}>
            <div style={{ height: 1, width: 520 * sign, margin: '0 auto 44px', background: 'rgba(217,180,90,0.45)' }} />
            {Sign}
          </div>
        </>
      ) : (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: wide ? 'row-reverse' : 'column', alignItems: 'center', justifyContent: 'center', gap: wide ? 140 : 40 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: wide ? 90 : 36, alignItems: 'center' }}>
            {Title}
            {Sign}
          </div>
          {Code}
        </div>
      )}
    </AbsoluteFill>
  );
};
