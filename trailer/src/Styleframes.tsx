// Concept styleframes (references/concept.md, step 5): three stills per concept, at finished quality,
// rendered as boards by `node <skill>/scripts/concept/styleframes.mjs <project>`.
// The image is the real board: frozen-clock grabs of the built diorama (public/grabs, scripts/grab.mjs).
// Self-contained on purpose: imports no composition.
import React from 'react';
import { AbsoluteFill, Img, staticFile } from 'remotion';
import { QAProbe } from './components/QAProbe';
import { FONT } from './fonts';

export type StyleframesProps = { qa: boolean; concept: number; frame: number };

const C = { night: '#0B0A08', ink: '#F3EBDC', brass: '#D9B45A', brassDeep: '#8A6A26', green: '#5FA35A', mute: '#BFB6A6' };

const kufi: React.CSSProperties = { fontFamily: FONT.kufi, color: C.ink, direction: 'rtl', textAlign: 'center', whiteSpace: 'pre-line' };
const body: React.CSSProperties = { fontFamily: FONT.readex, color: C.mute, direction: 'rtl', textAlign: 'center' };

/** A grab of the board, cropped by zoom around (x, y) (0–1 of the grab), with a grade. */
const Board: React.FC<{ src: string; zoom?: number; x?: number; y?: number; grade?: string; style?: React.CSSProperties }> = ({ src, zoom = 1, x = 0.5, y = 0.5, grade = 'none', style }) => (
  <AbsoluteFill style={{ overflow: 'hidden', ...style }}>
    <Img
      src={staticFile(`grabs/${src}.png`)}
      data-qa-id={`board-${src}`}
      data-qa-role="decor"
      style={{ position: 'absolute', width: 1080 * zoom, height: 1920 * zoom, left: 540 - 1080 * zoom * x, top: 960 - 1920 * zoom * y, filter: grade }}
    />
  </AbsoluteFill>
);

/** Night falls off the edges: the room's own darkness. */
const Vignette: React.FC<{ strength?: number }> = ({ strength = 0.8 }) => (
  <AbsoluteFill style={{ background: `radial-gradient(ellipse 75% 60% at 50% 42%, rgba(0,0,0,0) 35%, rgba(11,10,8,${strength}) 100%)` }} />
);

/** Grey dust over the frozen board: speckle + a flat grey veil. */
const Dust: React.FC<{ style?: React.CSSProperties }> = ({ style }) => (
  <AbsoluteFill
    style={{
      background:
        'radial-gradient(circle at 20% 30%, rgba(200,195,185,0.10) 0 1px, transparent 2px) 0 0/7px 7px, radial-gradient(circle at 70% 60%, rgba(210,205,195,0.08) 0 1px, transparent 2px) 0 0/11px 11px, rgba(150,145,135,0.28)',
      ...style,
    }}
  />
);

/** The brass plate: the board's day plate, engraved. */
const Plate: React.FC<{ children: React.ReactNode; top: number; id: string; width?: number }> = ({ children, top, id, width = 480 }) => (
  <div
    data-qa-id={id}
    data-qa-role="cta"
    data-qa-lang="ar"
    style={{
      position: 'absolute',
      top,
      left: (1080 - width) / 2,
      width,
      padding: '30px 0 34px',
      borderRadius: 10,
      background: `linear-gradient(160deg, #F0D488 0%, ${C.brass} 38%, #B58E3C 70%, ${C.brassDeep} 100%)`,
      boxShadow: '0 18px 50px rgba(0,0,0,0.6), inset 0 2px 0 rgba(255,240,200,0.6), inset 0 -3px 0 rgba(90,60,20,0.6)',
      color: '#2A1E0A',
      fontFamily: FONT.readex,
      fontWeight: 600,
      fontSize: 60,
      textAlign: 'center',
      whiteSpace: 'pre-line',
      lineHeight: 1.5,
    }}
  >
    {children}
  </div>
);

const Title: React.FC<{ id: string; top: number; size: number; children: string; color?: string; role?: string; glow?: boolean }> = ({ id, top, size, children, color = C.ink, role = 'text', glow }) => (
  <div
    data-qa-id={id}
    data-qa-role={role}
    data-qa-lang="ar"
    style={{ ...kufi, position: 'absolute', top, left: 192, right: 192, fontWeight: 700, fontSize: size, lineHeight: 1.35, color, textShadow: glow ? '0 0 40px rgba(0,0,0,0.9), 0 4px 18px rgba(0,0,0,0.9)' : '0 4px 24px rgba(0,0,0,0.85)' }}
  >
    {children}
  </div>
);

const URL_LINE = 'kutaibashikhani.com\n/deterrence-of-aggression';

const CONCEPTS: Record<number, React.ReactNode[]> = {
  // 1 · الخريطة الجامدة (split / before–after): four still years under dust, then twelve days that did not stop.
  1: [
    <AbsoluteFill key="o">
      <Board src="d1-wide" zoom={1.25} x={0.42} y={0.48} grade="grayscale(1) brightness(0.55) contrast(1.1)" />
      <Dust />
      <Vignette strength={0.92} />
      <div data-qa-id="sf1-light" data-qa-role="primary" style={{ position: 'absolute', left: 300, top: 560, width: 480, height: 480, borderRadius: '50%', background: 'radial-gradient(circle, rgba(255,214,150,0.18), rgba(255,214,150,0) 70%)' }} />
    </AbsoluteFill>,
    <AbsoluteFill key="s">
      <Board src="d3-aleppo" zoom={1.1} grade="saturate(1.15) contrast(1.05)" />
      <Board src="d3-aleppo" zoom={1.1} grade="grayscale(1) brightness(0.5)" style={{ clipPath: 'polygon(0 0, 46% 0, 62% 100%, 0 100%)' }} />
      <Dust style={{ clipPath: 'polygon(0 0, 46% 0, 62% 100%, 0 100%)' }} />
      <div data-qa-id="sf1-trail" data-qa-role="primary" style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, background: 'linear-gradient(97deg, transparent 49.2%, rgba(255,236,190,0.95) 50%, transparent 50.8%)', transform: 'skewX(-4.8deg)', filter: 'blur(3px)' }} />
      <Vignette strength={0.7} />
      <Title id="sf1-line" top={420} size={110} glow>{'أربع سنوات\nلم تتحرك'}</Title>
    </AbsoluteFill>,
    <AbsoluteFill key="e">
      <Board src="fin-end" zoom={1.15} y={0.5} grade="saturate(1.1) brightness(0.8)" />
      <Vignette strength={0.9} />
      <Title id="sf1-end" top={470} size={130} color={C.ink} role="primary" glow>{'سوريا حرّة'}</Title>
      <div data-qa-id="sf1-dates" data-qa-role="text" data-qa-lang="ar" style={{ ...body, position: 'absolute', top: 680, left: 192, right: 192, fontSize: 44, lineHeight: 1.4, fontWeight: 500, color: C.ink }}>
        12 يوماً · 27 تشرين الثاني – 8 كانون الأول 2024
      </div>
      <Plate id="sf1-cta" top={990}>{'المجسّم كاملاً\n'}<span style={{ fontSize: 32, fontWeight: 500, lineHeight: 1.3, direction: 'ltr', display: 'block' }}>{URL_LINE}</span></Plate>
    </AbsoluteFill>,
  ],

  // 2 · أربعة وخمسون عاماً (rewind): the year runs back to 1970 in grey; then twelve days forward in green.
  2: [
    <AbsoluteFill key="o">
      <Board src="d1-wide" zoom={1.05} grade="grayscale(1) brightness(0.62) contrast(1.15)" />
      <Vignette strength={0.85} />
      <div data-qa-id="sf2-year" data-qa-role="primary" style={{ position: 'absolute', top: 470, left: 192, right: 192, textAlign: 'center', fontFamily: FONT.readex, fontWeight: 700, fontSize: 260, color: C.ink, letterSpacing: 0, fontVariantNumeric: 'tabular-nums', textShadow: '0 6px 40px rgba(0,0,0,0.9)' }}>
        2024
      </div>
    </AbsoluteFill>,
    <AbsoluteFill key="s">
      <Board src="d1-late" zoom={1.2} grade="grayscale(1) brightness(0.4) contrast(1.2) blur(2px)" />
      <Vignette strength={0.95} />
      <div data-qa-id="sf2-1970" data-qa-role="primary" style={{ position: 'absolute', top: 360, left: 192, right: 192, textAlign: 'center', fontFamily: FONT.readex, fontWeight: 700, fontSize: 300, color: C.ink, fontVariantNumeric: 'tabular-nums', textShadow: '0 6px 40px rgba(0,0,0,0.9)' }}>
        1970
      </div>
      <Title id="sf2-line" top={690} size={110} color={C.brass}>{'54 عاماً'}</Title>
    </AbsoluteFill>,
    <AbsoluteFill key="e">
      <Board src="fin-end" zoom={1.1} grade="grayscale(1) brightness(0.55)" />
      <Board src="fin-end" zoom={1.1} grade="saturate(1.3) brightness(0.85)" style={{ maskImage: 'radial-gradient(ellipse 55% 45% at 50% 50%, black 40%, transparent 75%)' }} />
      <Vignette strength={0.85} />
      <Title id="sf2-end" top={440} size={130} role="primary" glow>{'54 عاماً'}</Title>
      <Title id="sf2-end2" top={640} size={72} glow>{'انتهت في 12 يوماً'}</Title>
      <Plate id="sf2-cta" top={990}>{'المجسّم كاملاً\n'}<span style={{ fontSize: 32, fontWeight: 500, lineHeight: 1.3, direction: 'ltr', display: 'block' }}>{URL_LINE}</span></Plate>
    </AbsoluteFill>,
  ],

  // 3 · دوائر المدن (match cut): each city's circle answers the last; the last circle is the brass plate.
  3: [
    <AbsoluteFill key="o">
      <Board src="fin-aleppo" zoom={2.4} x={0.475} y={0.47} grade="saturate(1.1) contrast(1.08)" />
      <Vignette strength={0.9} />
      <Title id="sf3-city" top={330} size={150} role="primary" glow>{'حلب'}</Title>
      <div data-qa-id="sf3-date" data-qa-role="text" data-qa-lang="ar" style={{ ...body, position: 'absolute', top: 545, left: 192, right: 192, fontSize: 52, fontWeight: 500, color: C.ink }}>
        29 تشرين الثاني
      </div>
    </AbsoluteFill>,
    <AbsoluteFill key="s">
      <Board src="fin-hama" zoom={2.4} x={0.475} y={0.47} grade="saturate(1.1)" />
      <Board src="fin-homs" zoom={3.4} x={0.485} y={0.45} grade="saturate(1.1)" style={{ clipPath: 'polygon(50% 0, 100% 0, 100% 100%, 50% 100%)' }} />
      <div data-qa-id="sf3-ring" data-qa-role="primary" style={{ position: 'absolute', left: 536, top: 0, width: 8, height: 1920, background: `linear-gradient(transparent, ${C.brass} 30%, ${C.brass} 70%, transparent)`, boxShadow: '0 0 40px rgba(217,180,90,0.7)' }} />
      <Vignette strength={0.85} />
      <Title id="sf3-pair" top={330} size={110} glow>{'حماة ← حمص'}</Title>
    </AbsoluteFill>,
    <AbsoluteFill key="e">
      <Board src="fin-damascus" zoom={2.0} x={0.475} y={0.47} grade="saturate(1.1) brightness(0.7)" />
      <Vignette strength={0.9} />
      <Title id="sf3-end" top={330} size={150} role="primary" glow>{'دمشق'}</Title>
      <div data-qa-id="sf3-enddate" data-qa-role="text" data-qa-lang="ar" style={{ ...body, position: 'absolute', top: 545, left: 192, right: 192, fontSize: 52, fontWeight: 500, color: C.ink }}>
        فجر 8 كانون الأول 2024
      </div>
      <Plate id="sf3-cta" top={990}>{'ردع العدوان\n'}<span style={{ fontSize: 32, fontWeight: 500, lineHeight: 1.3, direction: 'ltr', display: 'block' }}>{URL_LINE}</span></Plate>
    </AbsoluteFill>,
  ],
};

export const Styleframes: React.FC<StyleframesProps> = ({ qa, concept, frame }) => {
  const node = (CONCEPTS[concept] ?? [])[frame - 1];
  return (
    <AbsoluteFill style={{ backgroundColor: C.night }}>
      {node ?? null}
      <QAProbe enabled={qa} />
    </AbsoluteFill>
  );
};
