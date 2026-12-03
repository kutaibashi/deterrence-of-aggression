// The share picture's layout, pure: sizes, where the frame of the table goes, and the text set right to left on paper.
// Text width comes from a `measure` function (canvas measureText in the page, a stand-in in tests).

export type ShareSize = 'portrait' | 'landscape';
export const SHARE_SIZES: Record<ShareSize, { width: number; height: number }> = {
    portrait: { width: 1080, height: 1350 },
    landscape: { width: 1920, height: 1080 },
};

export interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}
/** Width in pixels of `text` set in the CSS `font`. */
export type Measure = (text: string, font: string) => number;

export interface ShareText {
    /** «اليوم 7» */
    kicker: string;
    /** «الثلاثاء 3 كانون الأول 2024» */
    date: string;
    headline: string;
    /** The board's title. */
    title: string;
    /** A short address line. */
    site: string;
    /** The day's story, set below the headline where it fits whole (never cut). */
    narrative?: string;
}

export type BlockRole = keyof ShareText;
export interface TextBlock {
    role: BlockRole;
    lines: string[];
    font: string;
    size: number;
    /** Line pitch; line i is centred at box.y + lineHeight * (i + 0.5). */
    lineHeight: number;
    /** Right to left: lines start at the box's right edge. `left` sets a line from the left edge (the site line). */
    align: 'right' | 'left';
    box: Rect;
}
export interface ShareLayout {
    width: number;
    height: number;
    photo: Rect;
    /** Thin rules on the paper (y, from x to x + w). */
    rules: Rect[];
    blocks: TextBlock[];
}

const DISPLAY = '"Diorama Display", "Noto Kufi Arabic", sans-serif';
const TEXT_FACE = '"Diorama Text", "Almarai", sans-serif';
export const displayFont = (size: number, weight = 700) => `${weight} ${size}px ${DISPLAY}`;
export const textFont = (size: number, weight = 400) => `${weight} ${size}px ${TEXT_FACE}`;

/** Word wrap (breaks at spaces only). A word wider than the line keeps a line of its own. Past `maxLines` the last
 * line is cut and ends with «…», shortened until it fits. */
export function wrapLines(text: string, maxWidth: number, width: (t: string) => number, maxLines = Infinity): string[] {
    const words = text.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = '';
    for (const w of words) {
        const next = line ? `${line} ${w}` : w;
        if (!line || width(next) <= maxWidth) line = next;
        else {
            lines.push(line);
            line = w;
        }
    }
    if (line) lines.push(line);
    if (lines.length <= maxLines) return lines;
    const kept = lines.slice(0, maxLines);
    let last = `${kept[maxLines - 1]} ${lines[maxLines]}`;
    while (last.length > 1 && width(`${last}…`) > maxWidth) last = last.slice(0, -1).trimEnd();
    kept[maxLines - 1] = `${last}…`;
    return kept;
}

/** The part of a source image that covers a target of another aspect: centred, as much of the source as fits. */
export function coverCrop(srcW: number, srcH: number, dstW: number, dstH: number) {
    const aspect = dstW / dstH;
    if (srcW / srcH > aspect) {
        const sw = srcH * aspect;
        return { sx: (srcW - sw) / 2, sy: 0, sw, sh: srcH };
    }
    const sh = srcW / aspect;
    return { sx: 0, sy: (srcH - sh) / 2, sw: srcW, sh };
}

/** One line of text at the largest of `sizes` that fits `w` (the smallest, cut with «…», if none does). */
function oneLine(role: BlockRole, text: string, sizes: number[], face: (s: number) => string, x: number, y: number, w: number, measure: Measure, align: 'right' | 'left' = 'right'): TextBlock {
    const size = sizes.find((s) => measure(text, face(s)) <= w) ?? sizes[sizes.length - 1];
    const font = face(size);
    const lineHeight = Math.round(size * 1.45);
    return { role, lines: wrapLines(text, w, (t) => measure(t, font), 1), font, size, lineHeight, align, box: { x, y, w, h: lineHeight } };
}

/** The headline at the largest of `sizes` whose wrapped lines (at most `maxLines`) fit the box's height; the smallest,
 * cut, if none does. */
function headline(text: string, sizes: number[], box: Rect, measure: Measure, maxLines: number): TextBlock {
    for (const size of sizes) {
        const font = displayFont(size);
        const lineHeight = Math.round(size * 1.38);
        const lines = wrapLines(text, box.w, (t) => measure(t, font));
        if (lines.length <= maxLines && lines.length * lineHeight <= box.h) return { role: 'headline', lines, font, size, lineHeight, align: 'right', box: { ...box, h: lines.length * lineHeight } };
    }
    const size = sizes[sizes.length - 1];
    const font = displayFont(size);
    const lineHeight = Math.round(size * 1.38);
    const max = Math.max(1, Math.min(maxLines, Math.floor(box.h / lineHeight)));
    const lines = wrapLines(text, box.w, (t) => measure(t, font), max);
    return { role: 'headline', lines, font, size, lineHeight, align: 'right', box: { ...box, h: lines.length * lineHeight } };
}

/** A paragraph at the largest of `sizes` whose lines fit the box whole; null when none does (it is left out, not cut). */
function paragraph(text: string, sizes: number[], box: Rect, measure: Measure): TextBlock | null {
    for (const size of sizes) {
        const font = textFont(size);
        const lineHeight = Math.round(size * 1.62);
        const lines = wrapLines(text, box.w, (t) => measure(t, font));
        if (lines.length * lineHeight <= box.h) return { role: 'narrative', lines, font, size, lineHeight, align: 'right', box: { ...box, h: lines.length * lineHeight } };
    }
    return null;
}

const M = 56;

/**
 * Portrait: the frame of the table on top, the day below it, the board's title and site line along the foot.
 * Landscape: the frame on the left, the day in a column on the right (the reading side), title and site at its foot.
 */
export function layoutShare(size: ShareSize, text: ShareText, measure: Measure): ShareLayout {
    const { width, height } = SHARE_SIZES[size];
    if (size === 'portrait') {
        const photo = { x: M, y: M, w: width - 2 * M, h: 700 };
        const x = M;
        const w = width - 2 * M;
        const kicker = oneLine('kicker', text.kicker, [40, 34], (s) => displayFont(s), x, photo.y + photo.h + 26, w, measure);
        const date = oneLine('date', text.date, [30, 26, 22], (s) => textFont(s), x, kicker.box.y + kicker.box.h, w, measure);
        const footY = height - M - 44;
        const ruleY = footY - 14;
        const half = (w - 24) / 2;
        const title = oneLine('title', text.title, [30, 26, 22], (s) => textFont(s, 700), x + w - half, footY, half, measure);
        const site = oneLine('site', text.site, [26, 22, 18], (s) => textFont(s), x, footY, half, measure, 'left');
        // The site line sits on the title's centre line.
        site.box.y = title.box.y + (title.box.h - site.box.h) / 2;
        const top = date.box.y + date.box.h + 10;
        const head = headline(text.headline, [76, 68, 60, 54, 48, 42], { x, y: top, w, h: ruleY - 12 - top }, measure, 3);
        const below = head.box.y + head.box.h + 12;
        const story = text.narrative ? paragraph(text.narrative, [28, 25], { x, y: below, w, h: ruleY - 12 - below }, measure) : null;
        return { width, height, photo, rules: [{ x, y: ruleY, w, h: 2 }], blocks: [kicker, date, head, ...(story ? [story] : []), title, site] };
    }
    const colW = 560;
    const x = width - M - colW;
    const photo = { x: M, y: M, w: x - 48 - M, h: height - 2 * M };
    const kicker = oneLine('kicker', text.kicker, [46, 40, 34], (s) => displayFont(s), x, M - 6, colW, measure);
    const date = oneLine('date', text.date, [32, 28, 24], (s) => textFont(s), x, kicker.box.y + kicker.box.h, colW, measure);
    const topRule = date.box.y + date.box.h + 14;
    const site = oneLine('site', text.site, [26, 22, 18], (s) => textFont(s), x, height - M - 38, colW, measure);
    const title = oneLine('title', text.title, [32, 28, 24], (s) => textFont(s, 700), x, site.box.y - 48, colW, measure);
    const footRule = title.box.y - 16;
    const top = topRule + 28;
    const head = headline(text.headline, [84, 76, 68, 60, 54, 48], { x, y: top, w: colW, h: footRule - 16 - top }, measure, 3);
    const below = head.box.y + head.box.h + 20;
    const story = text.narrative ? paragraph(text.narrative, [30, 27, 24], { x, y: below, w: colW, h: footRule - 16 - below }, measure) : null;
    return {
        width,
        height,
        photo,
        rules: [
            { x, y: topRule, w: colW, h: 2 },
            { x, y: footRule, w: colW, h: 2 },
        ],
        blocks: [kicker, date, head, ...(story ? [story] : []), title, site],
    };
}
