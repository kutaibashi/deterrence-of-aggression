// Pure planning for the flags on the bases (the owner's 3 Dec request: "the bases should have their names, their
// flags, and new flags after liberation"): which flag flies for a holder, how the flags are drawn into one texture
// atlas, how the old flag comes down and the new one goes up at a capture, and the name on each base's tab.
// No three.js or React here, so it is tested in node.

import type { Actor } from '../data/types';
import type { Position } from '../story/positions';
import { pinScale } from './pinScale';

export const FLAG_IDS = ['regime', 'independence', 'sdf'] as const;
export type FlagId = (typeof FLAG_IDS)[number];

/**
 * The flag over a position, by its holder:
 * - regime: the flag of the Syrian Arab Republic used until 2024;
 * - the liberating forces: the independence flag, the flag of Syria now. The data has no SNA actor (its steps are
 *   'liberated', see fleet.ts SNA_STEPS) and the SFA (southern factions) are liberation forces on this board too;
 * - sdf: its yellow flag;
 * - Israel (its positions are never drawn) and ISIS: no flag.
 */
export function flagFor(actor: Actor | null | undefined): FlagId | null {
    switch (actor) {
        case 'regime':
            return 'regime';
        case 'liberated':
        case 'sfa':
            return 'independence';
        case 'sdf':
            return 'sdf';
        default:
            return null;
    }
}

export interface FlagDesign {
    /** Equal horizontal bands, top first. */
    bands: string[];
    /** Five-pointed stars centred in the middle band at these fractions of the width. */
    stars?: { color: string; xs: number[] };
    /** A thin border round the field. */
    border?: { color: string; width: number };
}

/**
 * Colours and star layout as in Wikimedia Commons' Flag_of_Syria.svg and Flag_of_Syria_(1980–2024).svg (900 x 600):
 * the old flag's two green stars at x 300 and 600, the independence flag's three red stars at 225, 450 and 675, each
 * star 150 tall (a quarter of the height) and centred on the white band. The SDF flag is rendered simply, as a plain
 * yellow field with a thin green border (a ruling: its emblem is not drawn).
 */
export const FLAG_DESIGNS: Record<FlagId, FlagDesign> = {
    regime: { bands: ['#ce1126', '#ffffff', '#000000'], stars: { color: '#007a3d', xs: [1 / 3, 2 / 3] } },
    independence: { bands: ['#007a3d', '#ffffff', '#000000'], stars: { color: '#ce1126', xs: [1 / 4, 2 / 4, 3 / 4] } },
    sdf: { bands: ['#f7d417'], border: { color: '#2e8b3e', width: 0.06 } },
};

/** Star height as a share of the flag's height (150 of 600). */
export const STAR_HEIGHT = 0.25;

export interface AtlasCell {
    /** Canvas pixels (y down). */
    x: number;
    y: number;
    w: number;
    h: number;
    /** Texture coordinates (v up, the canvas texture's flipY). */
    u0: number;
    v0: number;
    u1: number;
    v1: number;
}

/** One column of cells, `pad` pixels round each, so mipmaps do not bleed one flag into the next. */
export function atlasLayout(count: number, cellW: number, cellH: number, pad: number): { width: number; height: number; cells: AtlasCell[] } {
    const width = cellW + pad * 2;
    const height = count * (cellH + pad * 2);
    const cells = Array.from({ length: count }, (_, i) => {
        const x = pad;
        const y = i * (cellH + pad * 2) + pad;
        return { x, y, w: cellW, h: cellH, u0: x / width, u1: (x + cellW) / width, v0: 1 - (y + cellH) / height, v1: 1 - y / height };
    });
    return { width, height, cells };
}

/** The ten points of a five-pointed star (one point up), centred at (cx, cy) with outer radius r. */
export function starPoints(cx: number, cy: number, r: number): [number, number][] {
    const inner = r * 0.381966;
    return Array.from({ length: 10 }, (_, k) => {
        const a = -Math.PI / 2 + (k * Math.PI) / 5;
        const rr = k % 2 ? inner : r;
        return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr] as [number, number];
    });
}

/** The part of a canvas 2D context the flags are drawn with (a DOM canvas in the page, @napi-rs/canvas in tests). */
export interface FlagPainter {
    fillStyle: unknown;
    strokeStyle: unknown;
    lineWidth: number;
    fillRect(x: number, y: number, w: number, h: number): void;
    strokeRect(x: number, y: number, w: number, h: number): void;
    beginPath(): void;
    moveTo(x: number, y: number): void;
    lineTo(x: number, y: number): void;
    closePath(): void;
    fill(): void;
}

/** Draws every flag into its atlas cell. The edge colours bleed into the padding, so mipmaps do not darken the edges. */
export function drawFlags(g: FlagPainter, layout: { cells: AtlasCell[] }, pad = 4) {
    FLAG_IDS.forEach((id, i) => {
        const { x, y, w, h } = layout.cells[i];
        const d = FLAG_DESIGNS[id];
        const band = h / d.bands.length;
        const last = d.bands.length - 1;
        d.bands.forEach((col, b) => {
            g.fillStyle = col;
            g.fillRect(x - pad, y + b * band - (b === 0 ? pad : 0), w + pad * 2, band + (b === 0 ? pad : 0) + (b === last ? pad : 0));
        });
        if (d.border) {
            const bw = d.border.width * h;
            g.strokeStyle = d.border.color;
            g.lineWidth = bw;
            g.strokeRect(x + bw / 2, y + bw / 2, w - bw, h - bw);
        }
        if (d.stars) {
            // A star STAR_HEIGHT tall (top point to the lower points) spans 1.809 outer radii; centred on the band.
            const r = (STAR_HEIGHT * h) / (1 + Math.cos(Math.PI / 5));
            const cy = y + h / 2 - (STAR_HEIGHT * h) / 2 + r;
            g.fillStyle = d.stars.color;
            for (const fx of d.stars.xs) {
                g.beginPath();
                starPoints(x + fx * w, cy, r).forEach(([px, py], k) => (k ? g.lineTo(px, py) : g.moveTo(px, py)));
                g.closePath();
                g.fill();
            }
        }
    });
}

export interface FlagState {
    /** Which flag is on the mast: the holder's before the capture, or after it. */
    show: 'old' | 'new';
    /** How far up the mast it is: 1 at the top, 0 at the foot. */
    hoist: number;
}

const ease = (k: number) => k * k * (3 - 2 * k);

/**
 * The flag on a position's mast at step clock `t`, for a capture that starts at `at` and takes `dur` (the slot's
 * switchAt / switchDur, the cue that puts its lamps out or sets it on fire): the old flag comes down in the first
 * half, the new one goes up in the second, so the two are never up at once. The new flag starts up 600 ms after the
 * cue (with the 1200 ms cue), after a burning base's fire has peaked (450 ms, fx/Fire.tsx). No duration (reduced
 * motion): an instant swap at `at`.
 */
export function flagState(t: number, at: number, dur: number): FlagState {
    if (dur <= 0) return t < at ? { show: 'old', hoist: 1 } : { show: 'new', hoist: 1 };
    const k = (t - at) / dur;
    if (k < 0) return { show: 'old', hoist: 1 };
    if (k >= 1) return { show: 'new', hoist: 1 };
    if (k < 0.5) return { show: 'old', hoist: 1 - ease(k * 2) };
    return { show: 'new', hoist: ease(k * 2 - 1) };
}

/** Largest size of a mast and its flag, at the whole-table view. */
const FLAG_MAX_SCALE = 3;
/**
 * Mast and flag size by camera distance: true miniature size at the close step views (where the city pins are at
 * their smallest), growing with the pins as the camera pulls back, so a flag still reads at the whole-table view.
 */
export function flagScale(distance: number): number {
    const s = pinScale(distance) / pinScale(0);
    return Math.min(Math.round(s * 20) / 20, FLAG_MAX_SCALE);
}

/** The text on a base's tab: the position's name as the data lists it. */
export function tabLabel(p: Position | null): string {
    return p?.nameAr.trim() ?? '';
}
