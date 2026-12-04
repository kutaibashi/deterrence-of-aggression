// crafting-motion · QAProbe
// Invisible per-frame layout logger for the QA gate (scripts/qa/run-all.mjs).
// Mount it once, last, inside the root composition's full-frame container (e.g. the root
// <AbsoluteFill>): <QAProbe enabled={props.qa} />. It measures relative to that container.
// It renders nothing; when enabled it logs one JSON line per frame with the geometry of every
// element tagged data-qa-id (and data-qa-role: text | logo | cta | primary | decor | caption).
// Optional tags: data-qa-lang="ar|en", data-qa-hold="true" (a declared hold, not dead air),
// data-qa-motion="internal" (it animates inside its box where the probe can't see: a Lottie, a
// canvas, a video; counted as moving while it shows, and STALE_FRAMES checks its pixels do change),
// data-qa-allow="overflow,collision,clip,linear" (scoped waiver, must be justified in the contract).
// Each element's rect is its VISIBLE part (cut to every overflow/clip-path clip above it) and vis its
// visible share: masked text is not present until its mask opens (references/qa-gate.md#probe).
// polygon() clips are intersected exactly with text runs (a line-by-line staircase reveal counts
// line by line). inkGap: the closest approach of each text line's ink to the ink of the line above
// (its own previous line, or another tagged text element), from each word rasterised in the same
// font on a canvas: harakat and dots running into the line above (INK_COLLISION).
// It never changes pixels, so the QA render is the final render.
import React, { useLayoutEffect, useRef } from 'react';
import { useCurrentFrame, useVideoConfig, delayRender, continueRender } from 'remotion';

// True when the element or a descendant draws something: text, an svg/img/canvas/video, a
// background colour or image, or a border. An empty box tagged only to satisfy a check is false.
const PAINT_TAGS = /^(svg|img|canvas|video|path|circle|rect|ellipse|polygon|polyline|line|text|image)$/i;
const transparent = (c: string) => !c || c === 'transparent' || /rgba?\([^)]*,\s*0(\.0+)?\)$/.test(c);
const paints = (e: Element): boolean => {
  if (PAINT_TAGS.test(e.tagName)) return true;
  const cs = getComputedStyle(e);
  if (cs.backgroundImage && cs.backgroundImage !== 'none') return true;
  if (!transparent(cs.backgroundColor)) return true;
  if (parseFloat(cs.borderTopWidth) > 0 && !transparent(cs.borderTopColor)) return true;
  return false;
};
const isPainted = (el: HTMLElement, text: string): boolean => {
  if (text || paints(el)) return true;
  const all = el.querySelectorAll('*');
  for (let i = 0; i < all.length && i < 600; i++) if (paints(all[i])) return true;
  return false;
};

type ProbeEl = {
  id: string;
  role: string;
  lang: string | null;
  text: string;
  rect: [number, number, number, number]; // x, y, w, h (transforms included): the VISIBLE part (text ink for text/caption roles, box otherwise, cut to every clip above it; zeros when nothing shows)
  vis: number; // visible share of the element's area (1 = nothing clipped; masked text waiting below its mask = 0)
  box: [number, number, number, number]; // the element's own border box
  lines: number;
  lineWords: number[]; // words on each rendered line, top to bottom
  lineText: string[][]; // the words of each line (reading order)
  clip: [number, number, number, number] | null; // intersection of every clip at or above (overflow, clip-path shapes)
  rawRect: [number, number, number, number] | null; // before clipping: text ink (text roles) or the box (for the clip check)
  colors: string[]; // distinct colours of the visible text runs
  opacity: number; // visibility: max effective opacity of its visible text (or of the element if no text)
  minOpacity: number; // settledness: min effective opacity over its text runs
  font: { family: string; weight: string; size: number; runMax: number; ls: number; loaded: boolean | null; tabular: boolean }; // size: the element's computed font-size; runMax: the largest font-size of its visible text runs (a lockup with a small outer size and a large inner span); ls: letter-spacing in em
  painted: boolean; // something visible is drawn in it (text, svg/img/canvas, a background or border): an empty tagged box is not
  scale: number; // rendered size / layout size of its box (every transform above it included): zoom (ZOOM_RATE)
  color: string;
  overflow: boolean; // wider than its box, or taller by more than the font's content-area excess, and the overflowing ink is visible (content waiting under a clip-path/overflow clip is not overflow)
  shapingDelta: { delta: number; allow: number } | null; // px: composed advance − same text shaped whole; allow = tolerance (per run of equal font size when sizes are mixed)
  inkGap: { px: number; em: number; touch: boolean; with: string | null; line: number; at: [number, number] } | null; // tightest clearance between a line's ink and the ink of the line above within ±0.3 em (with: other element id, null = own previous line; em of the lower line; negative = interleaved); touch = ink adjacent
  hold: boolean;
  internal: boolean; // data-qa-motion="internal": animates inside its box (Lottie, canvas, video)
  allow: string[];
};

const r4 = (n: number) => Math.round(n * 100) / 100;

const effectiveOpacity = (el: Element) => {
  let o = 1;
  for (let n: Element | null = el; n; n = n.parentElement) {
    const s = getComputedStyle(n);
    o *= parseFloat(s.opacity || '1');
    if (s.visibility === 'hidden' || s.display === 'none') return 0;
  }
  return o;
};

type Rect = [number, number, number, number]; // x, y, w, h

// One CSS length in a basic shape → px. ref: the reference box side for %; font: the element's
// font size for em. calc() of px/%/em terms joined by + and - is handled; anything else → null
// (not computable: that clip is then ignored rather than guessed).
const len = (tok: string, ref: number, font: number, rootFont: number): number | null => {
  let t = tok.trim();
  const c = /^calc\((.*)\)$/.exec(t);
  if (c) t = c[1];
  const terms = t.replace(/\s+-\s+/g, ' +-').replace(/\s+\+\s+/g, ' +').split(' +');
  let sum = 0;
  for (const raw of terms) {
    const m = /^(-?[\d.]+(?:e-?\d+)?)(px|%|em|rem)?$/.exec(raw.trim());
    if (!m) return null;
    const v = parseFloat(m[1]);
    sum += m[2] === '%' ? (v / 100) * ref : m[2] === 'em' ? v * font : m[2] === 'rem' ? v * rootFont : v;
  }
  return sum;
};

// Split a shape's arguments on whitespace outside parentheses.
const toks = (s: string) => {
  const out: string[] = [];
  let depth = 0, cur = '';
  for (const ch of s.trim()) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (/\s/.test(ch) && depth === 0) {
      if (cur) out.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
};

// The clip-path shape's bounds in the element's own (untransformed) px, or null when there is no
// computable basic shape (none, url(), path()).
export const shapeBounds = (cp: string, w: number, h: number, font: number, rootFont = 16): [number, number, number, number] | null => {
  if (!cp || cp === 'none') return null;
  const m = /(inset|polygon|circle|ellipse|xywh|rect)\(((?:[^()]|\([^()]*\))*)\)/.exec(cp);
  if (!m) return null;
  const L = (t: string, ref: number) => len(t, ref, font, rootFont);
  const fn = m[1];
  const body = m[2];
  if (fn === 'inset') {
    const v = toks(body.split(/\s+round\s+/)[0]);
    const [t, r, b, l] = v.length === 1 ? [v[0], v[0], v[0], v[0]] : v.length === 2 ? [v[0], v[1], v[0], v[1]] : v.length === 3 ? [v[0], v[1], v[2], v[1]] : v;
    const T = L(t, h), R = L(r, w), B = L(b, h), Lf = L(l, w);
    if ([T, R, B, Lf].some((x) => x === null)) return null;
    return [Lf!, T!, w - R!, h - B!];
  }
  if (fn === 'polygon') {
    const pts = body.replace(/^\s*(nonzero|evenodd)\s*,/, '').split(',').map((p) => toks(p));
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [px, py] of pts) {
      const x = L(px ?? '', w), y = L(py ?? '', h);
      if (x === null || y === null) return null;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    return Number.isFinite(x0) ? [x0, y0, x1, y1] : null;
  }
  if (fn === 'xywh' || fn === 'rect') {
    const v = toks(body.split(/\s+round\s+/)[0]);
    if (fn === 'xywh') {
      const [x, y, ww, hh] = [L(v[0], w), L(v[1], h), L(v[2], w), L(v[3], h)];
      return [x, y, ww, hh].some((q) => q === null) ? null : [x!, y!, x! + ww!, y! + hh!];
    }
    const [t, r, b, l] = [v[0], v[1], v[2], v[3]].map((q, i) => (q === 'auto' ? (i === 1 ? `${w}px` : i === 2 ? `${h}px` : '0') : q));
    const T = L(t, h), R = L(r, w), B = L(b, h), Lf = L(l, w);
    return [T, R, B, Lf].some((q) => q === null) ? null : [Lf!, T!, R!, B!];
  }
  // circle(r at cx cy) / ellipse(rx ry at cx cy): bounding box; keywords (closest-side…) → null
  const [radii, at] = body.split(/\s+at\s+/);
  const rs = toks(radii || '50%');
  const ps = toks(at || '50% 50%').map((q) => (q === 'center' ? '50%' : q === 'left' || q === 'top' ? '0%' : q === 'right' || q === 'bottom' ? '100%' : q));
  const cx = L(ps[0] ?? '50%', w), cy = L(ps[1] ?? '50%', h);
  const diag = Math.sqrt((w * w + h * h) / 2);
  const rx = L(rs[0], fn === 'circle' ? diag : w), ry = fn === 'circle' ? rx : L(rs[1] ?? rs[0], h);
  if ([cx, cy, rx, ry].some((q) => q === null)) return null;
  return [cx! - rx!, cy! - ry!, cx! + rx!, cy! + ry!];
};

export type Pt = [number, number];

// The polygon() clip's vertices in the element's own (untransformed) px, or null for any other shape.
export const shapePolygon = (cp: string, w: number, h: number, font: number, rootFont = 16): Pt[] | null => {
  const m = /polygon\(((?:[^()]|\([^()]*\))*)\)/.exec(cp || '');
  if (!m) return null;
  const pts: Pt[] = [];
  for (const p of m[1].replace(/^\s*(nonzero|evenodd)\s*,/, '').split(',').map((q) => toks(q))) {
    const x = len(p[0] ?? '', w, font, rootFont), y = len(p[1] ?? '', h, font, rootFont);
    if (x === null || y === null) return null;
    pts.push([x, y]);
  }
  return pts.length >= 3 ? pts : null;
};

/** Signed-area magnitude of a polygon (shoelace). */
export const polyArea = (pts: Pt[]) => {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length];
    a += x0 * y1 - x1 * y0;
  }
  return Math.abs(a) / 2;
};

/** A polygon cut to an axis-aligned rect [x, y, w, h] (Sutherland–Hodgman; any polygon against a convex window). */
export const clipPolyRect = (pts: Pt[], r: [number, number, number, number]): Pt[] => {
  const edges: [(p: Pt) => boolean, (a: Pt, b: Pt) => Pt][] = [
    [(p) => p[0] >= r[0], (a, b) => { const t = (r[0] - a[0]) / (b[0] - a[0]); return [r[0], a[1] + t * (b[1] - a[1])]; }],
    [(p) => p[0] <= r[0] + r[2], (a, b) => { const x = r[0] + r[2], t = (x - a[0]) / (b[0] - a[0]); return [x, a[1] + t * (b[1] - a[1])]; }],
    [(p) => p[1] >= r[1], (a, b) => { const t = (r[1] - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), r[1]]; }],
    [(p) => p[1] <= r[1] + r[3], (a, b) => { const y = r[1] + r[3], t = (y - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), y]; }],
  ];
  let out = pts;
  for (const [inside, cut] of edges) {
    const inp = out;
    out = [];
    for (let i = 0; i < inp.length; i++) {
      const cur = inp[i], prev = inp[(i + inp.length - 1) % inp.length];
      if (inside(cur)) {
        if (!inside(prev)) out.push(cut(prev, cur));
        out.push(cur);
      } else if (inside(prev)) out.push(cut(prev, cur));
    }
    if (!out.length) return [];
  }
  // Drop collinear vertices (the zero-area spikes clipping leaves along the window's edges), so the
  // bounding box of what is left is the visible part's.
  for (let changed = true; changed && out.length > 2; ) {
    changed = false;
    for (let i = 0; i < out.length && out.length > 2; i++) {
      const a = out[(i + out.length - 1) % out.length], b = out[i], c = out[(i + 1) % out.length];
      if (Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) < 1e-6) {
        out.splice(i, 1);
        changed = true;
      }
    }
  }
  return out.length > 2 ? out : [];
};

/** A clip chain: the intersection of every rectangular clip, plus the polygon() clips (viewport px). */
export type Chain = { rect: [number, number, number, number]; polys: Pt[][] };

/**
 * Visible part of a rect under a clip chain: { area, box } where box is the bounding box of what
 * shows. Polygons are intersected exactly (several polygons: the smallest visible area of them).
 */
export const visibleOf = (r: [number, number, number, number], chain: Chain | null): { area: number; box: [number, number, number, number] | null } => {
  const c = chain ? intersect(r, chain.rect) : r;
  if (c[2] <= 0 || c[3] <= 0) return { area: 0, box: null };
  if (!chain || !chain.polys.length) return { area: c[2] * c[3], box: c };
  let best: { area: number; box: [number, number, number, number] | null } | null = null;
  for (const poly of chain.polys) {
    const q = clipPolyRect(poly, c);
    const area = q.length >= 3 ? polyArea(q) : 0;
    if (best && area >= best.area) continue;
    if (area <= 0.25) best = { area: 0, box: null };
    else {
      const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
      const x0 = Math.min(...xs), y0 = Math.min(...ys);
      best = { area, box: [x0, y0, Math.max(...xs) - x0, Math.max(...ys) - y0] };
    }
  }
  return best!;
};

// A node's own clip, in viewport px: overflow hidden/clip (its border box) intersected with its
// clip-path's bounds (inset/polygon/circle/ellipse/xywh/rect; px, %, em, calc). A negative inset
// (the house mask padding for harakat and descenders, kinetic-type.md) extends past the box.
// inset() and friends are in the element's own untransformed px; mapped through the rendered
// box (translate/scale; a rotated mask is approximated by its bounding box).
const clipRectOf = (n: Element): { rect: Rect; poly: Pt[] | null } | null => {
  const s = getComputedStyle(n);
  const clips = /(hidden|clip)/.test(s.overflow + s.overflowX + s.overflowY);
  const cp = s.clipPath;
  if (!clips && (!cp || cp === 'none')) return null;
  const b = n.getBoundingClientRect();
  let acc: Rect | null = clips ? [b.left, b.top, b.width, b.height] : null;
  let poly: Pt[] | null = null;
  if (cp && cp !== 'none') {
    const he = n as HTMLElement;
    const ow = he.offsetWidth || b.width, oh = he.offsetHeight || b.height;
    const rootFont = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const font = parseFloat(s.fontSize) || 16;
    const sb = shapeBounds(cp, ow, oh, font, rootFont);
    if (sb) {
      const sx = b.width / Math.max(1, ow), sy = b.height / Math.max(1, oh);
      const r: Rect = [b.left + sb[0] * sx, b.top + sb[1] * sy, (sb[2] - sb[0]) * sx, (sb[3] - sb[1]) * sy];
      acc = acc ? intersect(acc, r) : r;
      const pp = shapePolygon(cp, ow, oh, font, rootFont);
      if (pp) poly = pp.map(([x, y]) => [b.left + x * sx, b.top + y * sy] as Pt);
    }
  }
  return acc ? { rect: acc, poly } : null;
};

const intersect = (a: Rect, b: Rect): Rect => {
  const x0 = Math.max(a[0], b[0]), y0 = Math.max(a[1], b[1]);
  const x1 = Math.min(a[0] + a[2], b[0] + b[2]), y1 = Math.min(a[1] + a[3], b[1] + b[3]);
  return [x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0)];
};

// Intersection of every clipping box at or above a node (its own clip-path included): what can
// actually be seen of it. Its rect is also reported as the element's `clip` (CLIPPED_AFTER_SETTLE);
// polygon() clips are kept as polygons for the exact visible area of text runs.
const clipChain = (el: Element): Chain | null => {
  let acc: Chain | null = null;
  for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) {
    const r = clipRectOf(n);
    if (!r) continue;
    acc = acc ? { rect: intersect(acc.rect, r.rect), polys: acc.polys } : { rect: r.rect, polys: [] };
    if (r.poly) acc.polys.push(r.poly);
  }
  return acc;
};

// Visible ink of an element: union of its non-blank text runs' client rects (transforms included),
// each cut to its clipping boxes (text still behind a line mask is not on screen), plus the raw
// unclipped union (for the clip check), min/max effective opacity over the runs, and the distinct
// colours of the visible runs (a line with one accent word has two colours).
const ink = (el: HTMLElement) => {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let v = [Infinity, Infinity, -Infinity, -Infinity];
  let raw = [Infinity, Infinity, -Infinity, -Infinity];
  let minO = 1, maxO = 0, runs = 0, rawArea = 0, visArea = 0, maxSize = 0;
  const colors = new Set<string>();
  const range = document.createRange();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent || !n.textContent.trim() || !n.parentElement) continue;
    const o = effectiveOpacity(n.parentElement);
    minO = Math.min(minO, o);
    maxO = Math.max(maxO, o);
    if (o <= 0.02) continue;
    const clip = clipChain(n.parentElement);
    range.selectNodeContents(n);
    for (const r of Array.from(range.getClientRects())) {
      if (r.width <= 0 || r.height <= 0) continue;
      raw = [Math.min(raw[0], r.left), Math.min(raw[1], r.top), Math.max(raw[2], r.right), Math.max(raw[3], r.bottom)];
      const seen = visibleOf([r.left, r.top, r.width, r.height], clip);
      rawArea += r.width * r.height;
      const vis = seen.box;
      if (!vis || vis[2] <= 0.5 || vis[3] <= 0.5) continue;
      visArea += seen.area;
      v = [Math.min(v[0], vis[0]), Math.min(v[1], vis[1]), Math.max(v[2], vis[0] + vis[2]), Math.max(v[3], vis[1] + vis[3])];
      const ps = getComputedStyle(n.parentElement);
      colors.add(ps.color);
      maxSize = Math.max(maxSize, parseFloat(ps.fontSize) || 0);
      runs++;
    }
  }
  const toRect = (b: number[]): Rect | null => (Number.isFinite(b[0]) ? [r4(b[0]), r4(b[1]), r4(b[2] - b[0]), r4(b[3] - b[1])] : null);
  // vis: share of the runs' area left after clipping (runs under 2 % opacity not counted).
  return { rect: runs ? toRect(v) : null, raw: toRect(raw), vis: rawArea ? visArea / rawArea : 0, minO: maxO === 0 ? 0 : minO, maxO, colors: [...colors], maxSize };
};

// A word (client rect r of a text node under `parent`) that is mostly hidden: under a clip at or
// above it (a line waiting below its mask, the hidden rows of an odometer) or transparent. Hidden
// words are not on screen: they count for no line (WIDOW, BAD_BREAK) and no ink (INK_COLLISION).
const hiddenWord = (r: DOMRect, chain: Chain | null, opacity: number) => {
  if (opacity <= 0.02) return true;
  if (!chain) return false;
  return visibleOf([r.left, r.top, r.width, r.height], chain).area < 0.5 * r.width * r.height;
};

// Words of each rendered line, top to bottom (grouped by each word's vertical centre): catches
// widows, one-word lines and bad breaks (a line ending on a preposition or article).
const lineTexts = (el: HTMLElement): string[][] => {
  const seg = new Intl.Segmenter(undefined, { granularity: 'word' });
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const words: { y: number; x: number; w: string; rtl: boolean }[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const s = n.textContent || '';
    const rtl = n.parentElement ? getComputedStyle(n.parentElement).direction === 'rtl' : false;
    const chain = n.parentElement ? clipChain(n.parentElement) : null;
    const op = n.parentElement ? effectiveOpacity(n.parentElement) : 1;
    for (const w of seg.segment(s)) {
      if (!w.isWordLike) continue;
      range.setStart(n, w.index);
      range.setEnd(n, w.index + w.segment.length);
      const r = range.getBoundingClientRect();
      if (r.width > 0 && !hiddenWord(r, chain, op)) words.push({ y: r.top + r.height / 2, x: r.left, w: w.segment, rtl });
    }
  }
  if (!words.length) return [];
  const tol = parseFloat(getComputedStyle(el).fontSize) * 0.6;
  const lines: (typeof words)[] = [];
  for (const w of words) {
    const line = lines.find((l) => Math.abs(l[0].y - w.y) < tol);
    if (line) line.push(w);
    else lines.push([w]);
  }
  // Reading order inside a line: logical order is kept (words were collected in DOM order).
  return lines.sort((a, b) => a[0].y - b[0].y).map((l) => l.map((w) => w.w));
};

const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;

// Shaping check: the summed advance of the element's text runs as laid out (untransformed) vs the
// same string shaped whole in one plain span. Per-letter inline-block splitting of Arabic shows up
// as a large positive delta (measured +68 %). Wrapped text loses the collapsed space at each wrap,
// so the allowance grows by ~0.35 em per extra line. Text in mixed font sizes (a numeral + unit
// lockup) is compared per run of equal font size (consecutive text nodes), each at its own font:
// the whole string at one size would differ by hundreds of px with every join intact.
const shapedWidth = (text: string, s: CSSStyleDeclaration) => {
  const probe = document.createElement('span');
  probe.textContent = text;
  // Longhands: the computed 'font' shorthand is often '' in Chrome, which would silently use 16px.
  Object.assign(probe.style, {
    position: 'absolute', visibility: 'hidden', whiteSpace: 'nowrap',
    fontFamily: s.fontFamily, fontSize: s.fontSize, fontWeight: s.fontWeight, fontStyle: s.fontStyle,
    fontStretch: s.fontStretch, fontVariationSettings: s.fontVariationSettings,
    fontFeatureSettings: s.fontFeatureSettings, letterSpacing: s.letterSpacing,
    wordSpacing: s.wordSpacing, direction: s.direction,
  });
  document.body.appendChild(probe);
  const w = probe.getBoundingClientRect().width;
  probe.remove();
  return w;
};

const shapingDelta = (el: HTMLElement, text: string): { delta: number; allow: number } | null => {
  if (!ARABIC.test(text)) return null;
  const s = getComputedStyle(el);
  const scale = el.getBoundingClientRect().width / Math.max(1, el.offsetWidth) || 1;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  // Runs of consecutive text nodes with the same computed font size (whitespace-only nodes join
  // whichever run they sit in and are not measured on their own).
  const runs: { size: number; style: CSSStyleDeclaration; text: string; sum: number; tops: Set<number> }[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent || !n.parentElement) continue;
    const ps = getComputedStyle(n.parentElement);
    const size = parseFloat(ps.fontSize);
    const blank = !n.textContent.trim();
    let run = runs.at(-1);
    if (!blank && (!run || run.size !== size)) {
      run = { size, style: ps, text: '', sum: 0, tops: new Set() };
      runs.push(run);
    }
    if (!run) continue;
    run.text += n.textContent;
    range.selectNodeContents(n);
    for (const r of Array.from(range.getClientRects())) {
      run.sum += r.width;
      if (r.width > 0) run.tops.add(Math.round(r.top / 4));
    }
  }
  const total = runs.reduce((a, r) => a + r.sum, 0);
  if (!total) return null;
  if (runs.length <= 1) {
    // One font size: the whole element against its text shaped whole (the original check).
    const whole = shapedWidth(text, s);
    const tops = runs[0]?.tops.size ?? 1;
    const lines = Math.max(1, tops > 1 ? Math.round(el.getBoundingClientRect().height / (parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.5)) : 1);
    return { delta: r4(total / scale - whole), allow: r4(Math.max(0.5, 0.01 * whole) + (lines - 1) * 0.35 * parseFloat(s.fontSize)) };
  }
  // Mixed sizes: report the run that is furthest outside its own tolerance.
  let worst: { delta: number; allow: number } | null = null;
  for (const run of runs) {
    const t = run.text.replace(/\s+/g, ' ').trim();
    if (!t || !ARABIC.test(t)) continue;
    const whole = shapedWidth(t, run.style);
    const lines = Math.max(1, run.tops.size);
    // + 0.3 em: a space at the run's edge is measured in the layout but trimmed from the string.
    const allow = Math.max(0.5, 0.01 * whole) + (lines - 1) * 0.35 * run.size + 0.3 * run.size;
    const delta = run.sum / scale - whole;
    if (!worst || Math.abs(delta) / allow > Math.abs(worst.delta) / worst.allow) worst = { delta: r4(delta), allow: r4(allow) };
  }
  return worst;
};

// ---------- ink of stacked lines (INK_COLLISION)
// Each word is rasterised once per font on a canvas (same font, same shaper as the page) into
// column intervals of ink relative to its baseline; placed at the word's laid-out box, the lines'
// ink is compared column by column. Ink, not boxes: harakat and dots sit outside the font's
// content area, which is why box checks never saw them.
type Cols = Map<number, [number, number][]>; // column x → ink intervals [y0, y1] (inclusive)
type Profile = { adv: number; asc: number; desc: number; cols: [number, number, number][] }; // x, y0, y1 relative to the advance origin and baseline
const PROFILES = new Map<string, Profile>();
let inkCtx: CanvasRenderingContext2D | null = null;
const STRETCH: [number, string][] = [[50, 'ultra-condensed'], [62.5, 'extra-condensed'], [75, 'condensed'], [87.5, 'semi-condensed'], [100, 'normal'], [112.5, 'semi-expanded'], [125, 'expanded'], [150, 'extra-expanded'], [200, 'ultra-expanded']];
const stretchKeyword = (v: string) => {
  const n = parseFloat(v);
  if (!Number.isFinite(n)) return STRETCH.find((x) => x[1] === v)?.[1] ?? 'normal';
  return STRETCH.reduce((a, b) => (Math.abs(b[0] - n) < Math.abs(a[0] - n) ? b : a))[1];
};
const wordProfile = (word: string, s: CSSStyleDeclaration): Profile | null => {
  const fs = parseFloat(s.fontSize);
  if (!(fs > 0)) return null;
  const font = `${s.fontStyle} ${s.fontWeight} ${fs}px ${s.fontFamily}`;
  const stretch = stretchKeyword(s.fontStretch);
  const key = `${font}|${stretch}|${s.direction}|${s.fontFeatureSettings}|${word}`;
  const hit = PROFILES.get(key);
  if (hit) return hit;
  if (!inkCtx) inkCtx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const ctx = inkCtx;
  if (!ctx) return null;
  const set = () => {
    ctx.font = font;
    (ctx as unknown as { fontStretch: string }).fontStretch = stretch;
    ctx.direction = s.direction === 'rtl' ? 'rtl' : 'ltr';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  };
  set();
  const m = ctx.measureText(word);
  const W = Math.ceil(m.width + 2 * fs), H = Math.ceil(3 * fs);
  if (ctx.canvas.width < W || ctx.canvas.height < H) {
    ctx.canvas.width = Math.max(ctx.canvas.width, W);
    ctx.canvas.height = Math.max(ctx.canvas.height, H);
    set(); // resizing a canvas resets its state
  }
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#000';
  const base = 2 * fs; // room for stacked marks above, descenders below
  ctx.fillText(word, fs, base);
  const data = ctx.getImageData(0, 0, W, H).data;
  const cols: [number, number, number][] = [];
  for (let x = 0; x < W; x++) {
    let y0 = -1;
    for (let y = 0; y <= H; y++) {
      const on = y < H && data[(y * W + x) * 4 + 3] >= 100;
      if (on && y0 < 0) y0 = y;
      else if (!on && y0 >= 0) {
        cols.push([x - fs, y0 - base, y - 1 - base]);
        y0 = -1;
      }
    }
  }
  const p = { adv: m.width, asc: m.fontBoundingBoxAscent, desc: m.fontBoundingBoxDescent, cols };
  PROFILES.set(key, p);
  return p;
};

type InkLine = { base: number; size: number; cols: Cols };
/** The element's lines of ink (viewport px), top to bottom; null when a word cannot be placed. */
const inkLines = (el: HTMLElement): InkLine[] => {
  const seg = new Intl.Segmenter(undefined, { granularity: 'word' });
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const lines: InkLine[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const txt = n.textContent || '';
    if (!txt.trim() || !n.parentElement) continue;
    const s = getComputedStyle(n.parentElement);
    const fs = parseFloat(s.fontSize);
    const chain = clipChain(n.parentElement);
    const op = effectiveOpacity(n.parentElement);
    for (const w of seg.segment(txt)) {
      if (!w.segment.trim()) continue;
      range.setStart(n, w.index);
      range.setEnd(n, w.index + w.segment.length);
      const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0);
      if (rects.length !== 1) continue; // a word broken across lines or invisible: not placed
      const r = rects[0];
      if (hiddenWord(r, chain, op)) continue; // waiting under its mask: not on screen
      const p = wordProfile(w.segment, s);
      if (!p || !(p.adv > 0) || !(p.asc + p.desc > 0)) continue;
      const sx = r.width / p.adv, sy = r.height / (p.asc + p.desc);
      const base = r.top + p.asc * sy;
      let line = lines.find((l) => Math.abs(l.base - base) < 0.3 * Math.min(l.size, fs * sy));
      if (!line) {
        line = { base, size: fs * sy, cols: new Map() };
        lines.push(line);
      }
      for (const [x, y0, y1] of p.cols) {
        const X = Math.round(r.left + x * sx);
        const list = line.cols.get(X) ?? [];
        list.push([base + y0 * sy, base + y1 * sy]);
        line.cols.set(X, list);
      }
    }
  }
  return lines.sort((a, b) => a.base - b.base);
};

/**
 * Clearance between the ink of an upper line U and a lower line L (viewport px). For each column of
 * L, its highest ink against the lowest ink of U anywhere within ±w columns: the white band the eye
 * needs between two lines (a damma tucked beside the hamza of the line above reads as part of that
 * line even when the nearest pixels are 25 px apart). Negative = the lines interleave there.
 * touch: some ink of L is adjacent to (or overlaps) ink of U. at: [x, y] of the tightest spot on L.
 */
export const inkClearance = (U: Cols, L: Cols, w: number): { clear: number; touch: boolean; at: [number, number] } => {
  const ub = new Map<number, number>();
  for (const [x, iv] of U) ub.set(x, Math.max(...iv.map((q) => q[1])));
  let clear = Infinity;
  let touch = false;
  let at: [number, number] = [0, 0];
  for (const [x, li] of L) {
    const top = Math.min(...li.map((q) => q[0]));
    let low = -Infinity;
    for (let dx = -w; dx <= w; dx++) {
      const v = ub.get(x + dx);
      if (v !== undefined && v > low) low = v;
    }
    if (low > -Infinity && top - low < clear) {
      clear = top - low;
      at = [x, top];
    }
    if (touch) continue;
    for (let dx = -1; dx <= 1 && !touch; dx++) {
      const ui = U.get(x + dx);
      if (!ui) continue;
      for (const [a, b] of li) for (const [c, d] of ui) if (Math.max(a - d, c - b) <= 1) touch = true;
    }
  }
  return { clear, touch, at };
};

/**
 * inkGap per element (id → gap): for every line of every present text element, the clearance to the
 * ink of the line above it, i.e. its own previous line or a line of another present element whose
 * baseline sits 0.5–2.5 em higher; the tightest one (in em of the lower line) is kept. Nested tagged
 * elements (one inside the other) are not compared.
 */
const inkGaps = (items: { id: string; el: HTMLElement; allow: string[] }[], scale: number) => {
  const out = new Map<string, { px: number; em: number; touch: boolean; with: string | null; line: number; at: [number, number] }>();
  const L = items.map((it) => ({ ...it, lines: inkLines(it.el) }));
  for (const lo of L) {
    lo.lines.forEach((line, k) => {
      const cands: { cols: Cols; with: string | null }[] = [];
      if (k > 0) cands.push({ cols: lo.lines[k - 1].cols, with: null });
      for (const up of L) {
        if (up === lo || up.el.contains(lo.el) || lo.el.contains(up.el)) continue;
        for (const u of up.lines) {
          const dy = line.base - u.base;
          if (dy > 0.5 * Math.min(line.size, u.size) && dy < 2.5 * Math.max(line.size, u.size)) cands.push({ cols: u.cols, with: up.id });
        }
      }
      const w = Math.ceil(INK_WINDOW_EM * line.size);
      for (const c of cands) {
        const { clear, touch, at } = inkClearance(c.cols, line.cols, w);
        if (!Number.isFinite(clear)) continue;
        const px = clear * scale;
        const em = clear / line.size;
        const prev = out.get(lo.id);
        if (!prev || (touch && !prev.touch) || (touch === prev.touch && em < prev.em)) out.set(lo.id, { px: r4(px), em: Math.round(em * 1000) / 1000, touch, with: c.with, line: k, at });
      }
    });
  }
  return out;
};
/** Half-width of the window in which a line's ink is compared with the line above (em of the lower line). */
export const INK_WINDOW_EM = 0.3;

// Scroll overflow only counts when ink that is on screen leaves the box: content waiting under a
// clip (a line below its mask inside a multi-line block) scrolls but is not seen. Elements without
// text keep the scroll test alone.
const inkOutside = (k: { rect: Rect | null } | null, b: DOMRect, tolV: number) => {
  if (!k) return true;
  if (!k.rect) return false;
  const [x, y, w, h] = k.rect;
  return x < b.left - 1 || x + w > b.right + 1 || y < b.top - tolV || y + h > b.bottom + tolV;
};

const fontLoaded = (family: string): boolean | null => {
  const first = family.split(',')[0].trim().replace(/^["']|["']$/g, '');
  let found = false;
  let loaded = false;
  document.fonts.forEach((f) => {
    if (f.family.replace(/^["']|["']$/g, '') === first) {
      found = true;
      if (f.status === 'loaded') loaded = true;
    }
  });
  return found ? loaded : null; // null = not a web font (system/generic): the gate decides
};

export const QAProbe: React.FC<{ enabled?: boolean; scene?: string }> = ({ enabled = false, scene }) => {
  const frame = useCurrentFrame();
  const { width, height, fps, durationInFrames } = useVideoConfig();
  // Full-frame reference box: every rect is converted into composition coordinates against it.
  // (Remotion can measure a tab's first frame while the page is parked off-screen; viewport
  // coordinates are then ~1e6 px off. Composition coordinates are always right.)
  const frameRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!enabled) return;
    const handle = delayRender(`QAProbe frame ${frame}`);
    // Wait for fonts so the measurement matches the captured pixels.
    // Wait for fonts AND for the composition to be laid out at its real size: Remotion mounts a
    // tab's first frame in a hidden 0×0 container, then moves it into view without a new frame.
    const sized = () =>
      new Promise<void>((resolve) => {
        const t0 = Date.now();
        const check = () => {
          const r = frameRef.current?.getBoundingClientRect();
          if ((r && r.width > 0 && r.height > 0) || Date.now() - t0 > 5000) resolve();
          else setTimeout(check, 16);
        };
        check();
      });
    // Measure, wait a beat, measure again; report only when two readings agree (≤1 s). Components
    // that re-render after mount (fonts ready, fitted sizes) are then measured in their final state.
    const measure = () => {
      const fb = frameRef.current!.getBoundingClientRect();
      const sx = width / (fb.width || width);
      const sy = height / (fb.height || height);
      const toComp = (r: [number, number, number, number] | null): [number, number, number, number] | null =>
        r && [r4((r[0] - fb.x) * sx), r4((r[1] - fb.y) * sy), r4(r[2] * sx), r4(r[3] * sy)];
      const els: ProbeEl[] = [];
      const inkable: { id: string; el: HTMLElement; allow: string[]; i: number }[] = [];
      document.querySelectorAll<HTMLElement>('[data-qa-id]').forEach((el) => {
        const b = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
        const role = el.dataset.qaRole || 'decor';
        const k = text ? ink(el) : null;
        const boxR: [number, number, number, number] = [r4(b.x), r4(b.y), r4(b.width), r4(b.height)];
        const useInk = text && (role === 'text' || role === 'caption');
        const opacity = k ? k.maxO : effectiveOpacity(el);
        // Visible part: ink runs cut to their clips (text roles), or the box cut to every clip at or
        // above it, its own clip-path included (other roles). vis = visible share of the area.
        const chain = clipChain(el);
        // Box roles keep the clip's bounding box (a graphic shaped by a polygon is not "clipped").
        const boxVis = chain ? intersect([b.x, b.y, b.width, b.height], chain.rect) : ([b.x, b.y, b.width, b.height] as Rect);
        const boxArea = b.width * b.height;
        const vis = useInk ? k!.vis : boxArea > 0 ? (boxVis[2] * boxVis[3]) / boxArea : 0;
        const visRect: Rect = useInk ? (k!.rect ? k!.rect : [0, 0, 0, 0]) : boxVis[2] > 0.5 && boxVis[3] > 0.5 ? (boxVis.map(r4) as Rect) : [0, 0, 0, 0];
        const allow = (el.dataset.qaAllow || '').split(',').map((x) => x.trim()).filter(Boolean);
        // Fully shown text (present): its ink is compared with the line above (INK_COLLISION).
        if (text && role !== 'decor' && role !== 'logo' && opacity >= 0.95 && vis >= 0.95 && !allow.includes('ink')) inkable.push({ id: el.dataset.qaId!, el, allow, i: els.length });
        els.push({
          id: el.dataset.qaId!,
          role,
          lang: el.dataset.qaLang || el.closest('[lang]')?.getAttribute('lang') || null,
          text,
          rect: visRect[2] > 0 ? toComp(visRect)! : [0, 0, 0, 0],
          vis: r4(vis),
          box: toComp(boxR)!,
          lines: el.getClientRects().length,
          ...(() => {
            const lt = text && (role === 'text' || role === 'caption' || role === 'cta') ? lineTexts(el) : [];
            return { lineWords: lt.map((l) => l.length), lineText: lt };
          })(),
          clip: toComp((chain?.rect.map(r4) as Rect) ?? null),
          rawRect: useInk ? (k!.raw ? toComp(k!.raw) : null) : toComp(boxR),
          painted: isPainted(el, text),
          colors: k ? k.colors : [],
          opacity: r4(opacity),
          minOpacity: r4(k ? k.minO : opacity),
          font: {
            family: s.fontFamily,
            weight: s.fontWeight,
            size: parseFloat(s.fontSize),
            runMax: k && k.maxSize ? k.maxSize : parseFloat(s.fontSize),
            ls: s.letterSpacing === 'normal' ? 0 : Math.round(((parseFloat(s.letterSpacing) || 0) / (parseFloat(s.fontSize) || 16)) * 1000) / 1000,
            loaded: text ? fontLoaded(s.fontFamily) : null,
            tabular: /tabular-nums/.test(s.fontVariantNumeric),
          },
          color: s.color,
          // Vertical: a line box shorter than the font's content area (e.g. line-height 1.1 with Readex
          // Pro's 1.25 em) scrolls by up to ~0.3 em without any visible overflow; only more counts.
          overflow: (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + Math.max(1, 0.3 * parseFloat(s.fontSize))) && inkOutside(k, b, 0.3 * parseFloat(s.fontSize) * (b.height / Math.max(1, el.offsetHeight) || 1)),
          scale: Math.round(Math.sqrt((b.width / Math.max(1e-6, el.offsetWidth || b.width)) * (b.height / Math.max(1e-6, el.offsetHeight || b.height))) * 1000) / 1000,
          shapingDelta: text ? shapingDelta(el, text) : null,
          inkGap: null,
          hold: el.dataset.qaHold === 'true',
          internal: el.dataset.qaMotion === 'internal',
          allow,
        });
      });
      if (inkable.length) {
        const gaps = inkGaps(inkable, sx);
        for (const it of inkable) {
          const g = gaps.get(it.id);
          if (g) els[it.i].inkGap = { ...g, at: [r4((g.at[0] - fb.x) * sx), r4((g.at[1] - fb.y) * sy)] };
        }
      }
      return { fb, els };
    };
    const settle = async () => {
      let prev = JSON.stringify(measure());
      for (let i = 0; i < 25; i++) {
        await new Promise((r) => setTimeout(r, 40));
        const next = JSON.stringify(measure());
        if (next === prev) break;
        prev = next;
      }
      return JSON.parse(prev) as { fb: { x: number; y: number; width: number; height: number }; els: ProbeEl[] };
    };
    document.fonts.ready.then(sized).then(settle).then(({ fb, els }) => {
      // One line per frame; the runner captures it with onBrowserLog.
      console.log('QAPROBE ' + JSON.stringify({ frame, scene: scene ?? null, width, height, fps, durationInFrames, frameBox: [r4(fb.x), r4(fb.y), r4(fb.width), r4(fb.height)], viewport: [window.innerWidth, window.innerHeight], els }));
      continueRender(handle);
    });
  }, [enabled, frame, scene, width, height, fps, durationInFrames]);

  if (!enabled) return null;
  // Invisible: no pixels change, so the QA render is still the final render.
  return <div ref={frameRef} style={{ position: 'absolute', inset: 0, visibility: 'hidden', pointerEvents: 'none' }} />;
};
