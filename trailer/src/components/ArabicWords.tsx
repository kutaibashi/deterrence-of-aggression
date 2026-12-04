// crafting-motion · ArabicWords
// Word-level, joining-safe splitter for animating Arabic (and mixed Arabic/Latin) text.
// Each word becomes ONE inline-block; spaces stay real text nodes, so line breaking and bidi work.
// Arabic never joins across a space, so animating whole words is safe. Never split Arabic into
// letters with inline-block: it breaks joining (measured +68 % width in Chrome) — see
// references/arabic-rtl.md. Latin/digit runs are bidi-isolated with <bdi dir="ltr">.
import React from 'react';

export type Segment = { text: string; isWord: boolean; ltr: boolean; index: number };

const LTR_RUN = /^[\p{Script=Latin}\p{Nd}@#%+\-.,:/$€£_]+$/u;
const ARABIC = /\p{Script=Arabic}/u;
const NO_SPACE_PUNCT = /^[.,!?،؛؟:»"')\]]+$/u;

/**
 * Split into display segments. Words keep their harakat (grapheme-safe via Intl.Segmenter);
 * punctuation that touches a word with no space is glued to it; tatweel/ZWJ stay inside the word.
 * `index` counts word segments in logical (reading) order: 0 is the first word read, which in an
 * RTL line is rendered on the right, so a stagger by `index` already runs right → left.
 */
export const segmentWords = (text: string, locale = 'ar'): Segment[] => {
  const seg = new Intl.Segmenter(locale, { granularity: 'word' });
  const raw = Array.from(seg.segment(text));
  const out: Segment[] = [];
  for (const s of raw) {
    const prev = out[out.length - 1];
    const isSpace = /^\s+$/u.test(s.segment);
    // Glue punctuation, ZWJ/ZWNJ and tatweel-joined pieces onto the previous word (no space between).
    if (prev && prev.isWord && !isSpace && (NO_SPACE_PUNCT.test(s.segment) || /^[‌‍ـ]/u.test(s.segment) || /[ـ‍]$/u.test(prev.text))) {
      prev.text += s.segment;
      continue;
    }
    // Opening punctuation glues onto the next word: hold it and prepend.
    out.push({ text: s.segment, isWord: !isSpace && (s.isWordLike ?? true), ltr: false, index: -1 });
  }
  // Merge leading opening punctuation into following word; mark LTR runs; number the words.
  const merged: Segment[] = [];
  for (let i = 0; i < out.length; i++) {
    const s = out[i];
    if (!s.isWord && !/^\s+$/u.test(s.text) && out[i + 1]?.isWord) {
      out[i + 1].text = s.text + out[i + 1].text;
      continue;
    }
    merged.push(s);
  }
  let n = 0;
  for (const s of merged) {
    if (/^\s+$/u.test(s.text)) {
      s.isWord = false;
      continue;
    }
    s.isWord = true;
    s.ltr = !ARABIC.test(s.text) && LTR_RUN.test(s.text.replace(/[^\p{L}\p{Nd}@#%+\-.,:/$€£_]/gu, '') || s.text);
    s.index = n++;
  }
  return merged;
};

export type WordStyle = (word: Segment, count: number) => React.CSSProperties;

/**
 * <ArabicWords text="..." wordStyle={(w, n) => ({ opacity: ..., transform: ... })} />
 * <ArabicWords qaId="cta" role="cta" text="تبرّع اليوم" /> tags an Arabic CTA on the span that carries the font.
 * wordStyle receives the word in reading order (w.index) and the word count. Keep transforms to
 * translate/scale/opacity on the word box; never set letter-spacing on Arabic (ignored by Chrome,
 * and wrong typographically) — use tatweel-free spacing via word-spacing if needed.
 */
export const ArabicWords: React.FC<{
  text: string;
  wordStyle?: WordStyle;
  style?: React.CSSProperties;
  lang?: string;
  qaId?: string;
  /** data-qa-role of the tagged span (it carries the font): 'text' (default), or 'cta' / 'primary' / 'caption'. */
  role?: 'text' | 'cta' | 'primary' | 'caption';
}> = ({ text, wordStyle, style, lang = 'ar', qaId, role = 'text' }) => {
  const segs = segmentWords(text, lang);
  const count = segs.filter((s) => s.isWord).length;
  return (
    <span dir="rtl" lang={lang} data-qa-id={qaId} data-qa-role={qaId ? role : undefined} data-qa-lang={lang} style={style}>
      {segs.map((s, i) =>
        s.isWord ? (
          <span key={i} style={{ display: 'inline-block', ...(wordStyle ? wordStyle(s, count) : {}) }}>
            {s.ltr ? <bdi dir="ltr">{s.text}</bdi> : s.text}
          </span>
        ) : (
          <React.Fragment key={i}>{s.text}</React.Fragment>
        ),
      )}
    </span>
  );
};
