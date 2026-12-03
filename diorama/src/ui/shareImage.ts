// The share picture: the table's current frame on a sheet of paper with the day, its date and headline, the board's
// title and a site line. Drawn on a 2D canvas in the page's own Arabic faces (shaped right to left by the browser).
//
// The frame is read from the table's WebGL canvas without touching the scene: R3F renders in its own
// requestAnimationFrame callback, which it books first thing each frame, so a callback booked now runs right after the
// next render, while the drawing buffer still holds that frame (preserveDrawingBuffer stays off).
import { coverCrop, displayFont, layoutShare, textFont, type ShareSize, type ShareText } from './shareLayout';

const INK = '#1c1307';
const INK_SOFT = '#3d2f1b';
const RUST = '#7a2a10';
const PARCHMENT = '#ece3c8';
const COLOUR: Record<string, string> = { kicker: RUST, date: INK_SOFT, headline: INK, title: INK, site: INK_SOFT };

type Frame = HTMLCanvasElement | HTMLImageElement;

/** A copy of the table's next rendered frame, or null when there is no live table (or it reads back blank). */
export function grabTableFrame(): Promise<HTMLCanvasElement | null> {
    const gl = document.querySelector<HTMLCanvasElement>('.page--live canvas');
    if (!gl || !gl.width || !gl.height) return Promise.resolve(null);
    return new Promise((resolve) => {
        requestAnimationFrame(() => {
            const copy = document.createElement('canvas');
            copy.width = gl.width;
            copy.height = gl.height;
            const ctx = copy.getContext('2d');
            if (!ctx) return resolve(null);
            ctx.drawImage(gl, 0, 0);
            // A blank read (a browser that cleared the buffer): a few pixels across the middle are all transparent.
            const row = ctx.getImageData(0, Math.floor(copy.height / 2), copy.width, 1).data;
            let seen = 0;
            for (let i = 3; i < row.length; i += 4 * 16) seen += row[i];
            resolve(seen > 0 ? copy : null);
        });
    });
}

/** The still of the table (the no-WebGL page's picture), for when there is no live frame. */
function loadStill(): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('still.webp'));
        img.src = './still.webp';
    });
}

/** The faces the picture uses, loaded (they may not be in use on the page yet). */
async function fontsIn() {
    const sample = 'اليوم 12 ردع العدوان';
    await Promise.all([displayFont(48), textFont(30), textFont(30, 700)].map((f) => document.fonts.load(f, sample).catch(() => [])));
    await document.fonts.ready;
}

function paper(ctx: CanvasRenderingContext2D, w: number, h: number) {
    ctx.fillStyle = PARCHMENT;
    ctx.fillRect(0, 0, w, h);
    const light = ctx.createRadialGradient(w * 0.2, h * 0.08, 0, w * 0.2, h * 0.08, Math.max(w, h) * 0.7);
    light.addColorStop(0, 'rgb(255 255 255 / 0.32)');
    light.addColorStop(1, 'rgb(255 255 255 / 0)');
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, w, h);
    const age = ctx.createRadialGradient(w * 0.85, h * 0.92, 0, w * 0.85, h * 0.92, Math.max(w, h) * 0.6);
    age.addColorStop(0, 'rgb(150 120 70 / 0.16)');
    age.addColorStop(1, 'rgb(150 120 70 / 0)');
    ctx.fillStyle = age;
    ctx.fillRect(0, 0, w, h);
    // The sheet's edge darkens a little, like the cards on the page.
    const edge = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.45, w / 2, h / 2, Math.max(w, h) * 0.75);
    edge.addColorStop(0, 'rgb(120 90 40 / 0)');
    edge.addColorStop(1, 'rgb(120 90 40 / 0.22)');
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, w, h);
}

/** Draws the picture onto a new canvas. */
export function drawShare(size: ShareSize, frame: Frame, text: ShareText): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    const layout = layoutShare(size, text, (t, font) => {
        ctx.font = font;
        return ctx.measureText(t).width;
    });
    canvas.width = layout.width;
    canvas.height = layout.height;
    paper(ctx, layout.width, layout.height);

    const { photo } = layout;
    const fw = frame instanceof HTMLImageElement ? frame.naturalWidth : frame.width;
    const fh = frame instanceof HTMLImageElement ? frame.naturalHeight : frame.height;
    const c = coverCrop(fw, fh, photo.w, photo.h);
    ctx.save();
    ctx.shadowColor = 'rgb(40 25 10 / 0.45)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#2b2116';
    ctx.fillRect(photo.x - 3, photo.y - 3, photo.w + 6, photo.h + 6);
    ctx.restore();
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(frame, c.sx, c.sy, c.sw, c.sh, photo.x, photo.y, photo.w, photo.h);

    ctx.fillStyle = 'rgb(60 40 20 / 0.45)';
    for (const r of layout.rules) ctx.fillRect(r.x, r.y, r.w, r.h);

    ctx.textBaseline = 'middle';
    for (const b of layout.blocks) {
        ctx.font = b.font;
        ctx.fillStyle = COLOUR[b.role] ?? INK;
        // The site line is a Latin address: set left to right, whichever edge it hangs from.
        ctx.direction = b.role === 'site' ? 'ltr' : 'rtl';
        ctx.textAlign = b.align;
        const x = b.align === 'right' ? b.box.x + b.box.w : b.box.x;
        b.lines.forEach((line, i) => ctx.fillText(line, x, b.box.y + b.lineHeight * (i + 0.5)));
    }
    return canvas;
}

/** The picture as a PNG: the live table's frame if there is one, the still otherwise. */
export async function makeSharePng(size: ShareSize, text: ShareText): Promise<Blob> {
    const [frame] = await Promise.all([grabTableFrame(), fontsIn()]);
    const canvas = drawShare(size, frame ?? (await loadStill()), text);
    return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/png'));
}

/**
 * Hands the PNG over: the share sheet on a touch device that can share files (phones), a download otherwise.
 * Resolves to what happened ('cancelled' when the visitor closed the share sheet).
 */
export async function deliver(blob: Blob, fileName: string, title: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
    const file = new File([blob], fileName, { type: 'image/png' });
    const touch = window.matchMedia?.('(pointer: coarse)').matches;
    if (touch && navigator.canShare?.({ files: [file] })) {
        try {
            await navigator.share({ files: [file], title });
            return 'shared';
        } catch (e) {
            if ((e as Error).name === 'AbortError') return 'cancelled';
            // Share refused (e.g. the tap's activation ran out while drawing): fall back to the download.
        }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return 'downloaded';
}
