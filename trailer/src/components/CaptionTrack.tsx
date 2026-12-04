// crafting-motion · one state of a crafting-video caption track (scripts/captions/caption-track.mjs renders it).
// Props come from getInputProps(): every still is one cue in one state, so time never enters this component.
//
// Shaping (report 04 §6.7, references/arabic-rtl.md): each display line is ONE text node, laid out once by the
// browser (HarfBuzz) with its bidi controls (FSI…PDI, RLM) in place. The emphasis colour and the word highlight never
// split or restyle a word: a DOM Range over each word's characters gives its glyph-cluster boxes, a pill is drawn
// behind them, and an identical copy of the whole line, clipped to those boxes, paints the coloured glyphs on top.
// Joins, order and spacing are therefore the plain line's, in every state.
//
// mode "measure": every line at 100 px, logged as CAPMEASURE [widths] (the size is fitted once and frozen).
// mode "cue": the cue's lines in the column, logged as CAPGEOM {lines: [{box, textNodes, units}]}.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AbsoluteFill, continueRender, delayRender, getInputProps } from 'remotion';
import { useFontsReady } from '../fonts';

type Unit = { text: string; start: number; end: number };
type Line = { text: string; units: Unit[] };
type Cue = { id: string; lines: Line[]; flat: [number, number][]; emphasis: number[] };
type Props = {
  mode: 'measure' | 'cue';
  width: number;
  height: number;
  rtl: boolean;
  font: string;
  weight: number;
  style: 'phrase' | 'word' | 'minimal';
  colors: { text: string; box: string; accent: string; onPill: string };
  box: { padX: number; padY: number; lineHeight: number; gap: number };
  measure?: { cue: string; text: string }[];
  cue?: Cue;
  active?: number | null;
  size?: number;
  column?: [number, number, number, number];
};
type Rect = { x: number; y: number; w: number; h: number };

const textStyle = (p: Props, size: number): React.CSSProperties => ({
  fontFamily: p.font,
  fontWeight: p.weight,
  fontSize: size,
  lineHeight: p.box.lineHeight,
  whiteSpace: 'pre',
  direction: p.rtl ? 'rtl' : 'ltr',
  unicodeBidi: 'isolate',
  letterSpacing: 0, // never track Arabic (arabic-rtl.md)
  fontKerning: 'normal',
});

const Measure: React.FC<{ p: Props }> = ({ p }) => {
  const refs = useRef<(HTMLSpanElement | null)[]>([]);
  const [handle] = useState(() => delayRender('caption measure'));
  useLayoutEffect(() => {
    console.log('CAPMEASURE ' + JSON.stringify(refs.current.map((el) => (el ? el.getBoundingClientRect().width : 0))));
    continueRender(handle);
  }, [handle]);
  return (
    <AbsoluteFill style={{ opacity: 0 }}>
      {(p.measure ?? []).map((l, k) => (
        <div key={k}>
          <span ref={(el) => { refs.current[k] = el; }} style={textStyle(p, 100)}>{l.text}</span>
        </div>
      ))}
    </AbsoluteFill>
  );
};

// Glyph-cluster boxes of [start, end) in the span's single text node, relative to the span.
const unitRects = (span: HTMLSpanElement, u: Unit): Rect[] => {
  const node = span.firstChild;
  if (!node || node.nodeType !== Node.TEXT_NODE) return [];
  const range = document.createRange();
  range.setStart(node, u.start);
  range.setEnd(node, u.end);
  const o = span.getBoundingClientRect();
  return Array.from(range.getClientRects())
    .filter((r) => r.width > 0.5)
    .map((r) => ({ x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height }));
};

const CueView: React.FC<{ p: Props }> = ({ p }) => {
  const cue = p.cue as Cue;
  const size = p.size as number;
  const [x0, , x1, y1] = p.column as [number, number, number, number];
  const spans = useRef<(HTMLSpanElement | null)[]>([]);
  const lineEls = useRef<(HTMLDivElement | null)[]>([]);
  const [rects, setRects] = useState<Rect[][][] | null>(null); // [line][unit] → boxes
  const [handle] = useState(() => delayRender('caption geometry'));

  useLayoutEffect(() => {
    setRects(cue.lines.map((l, li) => {
      const el = spans.current[li];
      return el ? l.units.map((u) => unitRects(el, u)) : l.units.map(() => []);
    }));
  }, [cue]);

  useEffect(() => {
    if (!rects) return;
    const lines = cue.lines.map((l, li) => {
      const el = spans.current[li];
      const b = lineEls.current[li]?.getBoundingClientRect();
      return {
        box: b ? [b.left, b.top, b.right, b.bottom] : [0, 0, 0, 0],
        textNodes: el ? Array.from(el.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE).length + el.children.length : 0,
        units: l.units.map((u, ui) => ({ text: u.text, rects: rects[li][ui].map((r) => [r.x, r.y, r.w, r.h].map((v) => Math.round(v * 10) / 10)) })),
      };
    });
    console.log('CAPGEOM ' + JSON.stringify({ cue: cue.id, active: p.active ?? null, lines }));
    continueRender(handle);
  }, [rects, cue, p.active, handle]);

  const flatIndex = (li: number, ui: number) => cue.flat.findIndex(([a, b]) => a === li && b === ui);
  const emphasis = p.style === 'minimal' ? [] : cue.emphasis;
  const padX = p.box.padX * size;
  const padY = p.box.padY * size;
  const grow = 0.06 * size; // clip slack so glyph overhangs (dots, kashida tails) take the colour too
  const pillX = 0.12 * size;

  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', left: x0, width: x1 - x0, bottom: p.height - y1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: p.box.gap * size }}>
        {cue.lines.map((l, li) => {
          const boxes = rects?.[li] ?? [];
          const isActive = (ui: number) => p.style === 'word' && p.active != null && flatIndex(li, ui) === p.active;
          const accentUnits = l.units.map((_, ui) => ui).filter((ui) => emphasis.includes(flatIndex(li, ui)) && !isActive(ui));
          const activeUnits = l.units.map((_, ui) => ui).filter(isActive);
          const clip = (ui: number, color: string) => (boxes[ui] ?? []).map((r, k) => (
            <div key={`${ui}-${k}`} style={{ position: 'absolute', left: padX + r.x - grow, top: 0, width: r.w + 2 * grow, height: '100%', overflow: 'hidden' }}>
              <span style={{ ...textStyle(p, size), position: 'absolute', left: -(r.x - grow), top: padY, color }}>{l.text}</span>
            </div>
          ));
          return (
            <div key={li} ref={(el) => { lineEls.current[li] = el; }} style={{ position: 'relative', display: 'flex', background: p.colors.box, padding: `${padY}px ${padX}px`, borderRadius: 0.16 * size }}>
              {activeUnits.flatMap((ui) => (boxes[ui] ?? []).map((r, k) => (
                // Vertically the pill spans the line's own box, not the Range box (an Arabic font's content area is
                // taller than the 1.5 line height and would spill out of the caption box).
                <div key={`pill-${ui}-${k}`} style={{ position: 'absolute', left: padX + r.x - pillX, top: 0.4 * padY, width: r.w + 2 * pillX, height: `calc(100% - ${0.8 * padY}px)`, background: p.colors.accent, borderRadius: 0.14 * size }} />
              )))}
              <span
                ref={(el) => { spans.current[li] = el; }}
                data-qa-id={`caption-${cue.id}-${li}`}
                data-qa-role="caption"
                data-qa-lang={p.rtl ? 'ar' : 'en'}
                style={{ ...textStyle(p, size), position: 'relative', display: 'inline-block', color: p.colors.text }}
              >
                {l.text}
              </span>
              {accentUnits.flatMap((ui) => clip(ui, p.colors.accent))}
              {activeUnits.flatMap((ui) => clip(ui, p.colors.onPill))}
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

export const CaptionTrack: React.FC = () => {
  const p = getInputProps() as unknown as Props;
  const ready = useFontsReady();
  if (!ready) return null;
  if (p.mode === 'measure') return <Measure p={p} />;
  if (!p.cue) return null;
  return <CueView p={p} />;
};
