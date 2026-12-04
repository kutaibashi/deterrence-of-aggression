// Control on the terrain (spec 5.1, 5.4): a step's snapshot painted as a tinted wash over the relief.
// Each actor's ground is a translucent coat of its faction colour with a thin darker edge of the same colour (the
// edge helps pale coats read on sand; the SFA's blue, which sand mutes most, also gets a thicker coat); SDF and Israel are
// also hatched at 45 degrees. The front line is a thin bright line over everything. The ground taken in the step
// (`gain`) goes to a separate glow canvas, so the terrain can light its edge briefly and let it fade.
// Canvas pixels are linear in lon/lat over the terrain bbox, row 0 = north, like paintBase.

import type { LonLat, MultiLine, MultiPolygon, Snapshot, TerrainMeta } from '../data/types';
import { paintHeight, type CreateCanvas } from './basePaint';
import { COAT_ALPHA, FACTIONS, type Faction } from './palette';

/** Opacity of the regime's coat (and SDF's and Israel's); each faction's is palette.COAT_ALPHA. */
export const WASH_ALPHA = COAT_ALPHA.regime;
/** The front line: bright parchment. */
export const FRONT_COLOUR = '#f3ead2';
/** Drawn hatched as well as tinted. */
const HATCHED: ReadonlySet<Faction> = new Set(['sdf', 'idf']);
/** Paint order: liberated over the other coats so its edge reads where they meet; Israel's small patches last, so no coat or edge covers them. */
const ORDER: Faction[] = ['regime', 'sfa', 'sdf', 'liberated', 'idf'];
const STRIPE_ALPHA = 0.85;
const EDGE_ALPHA = 0.9;
/** A band of stronger coat just inside each edge, as a map painter would, so pale coats still read as an area. */
const BAND_ALPHA = 0.35;
/** The edge and stripe shade: the faction colour darkened by this share. */
const SHADE = 0.4;
const KM_PER_DEG = 111.32;

/** An Israeli-held spot from a `hatch` action: centre [lon, lat] and radius. */
export interface HatchSpot {
    at_: LonLat;
    radiusKm: number;
}

type Ctx = CanvasRenderingContext2D;
type Px = (p: LonLat) => [number, number];

function projector(meta: TerrainMeta, w: number, h: number): Px {
    const [west, south, east, north] = meta.bbox;
    return ([lon, lat]) => [((lon - west) / (east - west)) * w, ((north - lat) / (north - south)) * h];
}

function shade(hex: string, by = SHADE): string {
    const c = [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - by)));
    return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

function tracePolygons(ctx: Ctx, mp: MultiPolygon, px: Px): number {
    let rings = 0;
    for (const poly of mp)
        for (const ring of poly) {
            if (ring.length < 3) continue;
            ring.forEach((p, i) => (i ? ctx.lineTo(...px(p)) : ctx.moveTo(...px(p))));
            ctx.closePath();
            rings++;
        }
    return rings;
}

/** 45-degree stripes (lines x - y = k * period) over the whole canvas; call inside a clip. */
function stripes(ctx: Ctx, w: number, h: number, period: number, colour: string) {
    ctx.beginPath();
    for (let k = -h; k < w + h; k += period) {
        ctx.moveTo(k, 0);
        ctx.lineTo(k + h, h);
    }
    ctx.strokeStyle = colour;
    ctx.globalAlpha = STRIPE_ALPHA;
    ctx.lineWidth = period / 2 / Math.SQRT2;
    ctx.stroke();
}

/** One actor's coat: tint, optional hatch, inner band, darker edge. `trace` lays the path down. */
function coat(ctx: Ctx, w: number, h: number, faction: Faction, trace: () => number) {
    const colour = FACTIONS[faction];
    const hatched = HATCHED.has(faction);
    ctx.beginPath();
    if (!trace()) return;
    const edge = shade(colour);
    ctx.globalAlpha = COAT_ALPHA[faction];
    ctx.fillStyle = colour;
    ctx.fill('evenodd');
    ctx.save();
    ctx.clip('evenodd');
    ctx.globalAlpha = BAND_ALPHA;
    ctx.strokeStyle = colour;
    ctx.lineJoin = 'round';
    ctx.lineWidth = w / 110;
    ctx.stroke();
    // stripes() lays its own path, so the coat's path is traced again for the edge.
    if (hatched) stripes(ctx, w, h, Math.max(4, Math.round(w / 170)), edge);
    ctx.restore();
    if (hatched) {
        ctx.beginPath();
        trace();
    }
    ctx.globalAlpha = EDGE_ALPHA;
    ctx.strokeStyle = edge;
    ctx.lineWidth = Math.max(1, w / 600);
    ctx.lineJoin = 'round';
    ctx.stroke();
}

function front(ctx: Ctx, lines: MultiLine, px: Px, w: number) {
    ctx.beginPath();
    let n = 0;
    for (const line of lines) {
        if (line.length < 2) continue;
        line.forEach((p, i) => (i ? ctx.lineTo(...px(p)) : ctx.moveTo(...px(p))));
        n++;
    }
    if (!n) return;
    const width = Math.max(1.5, w / 700);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    // A soft dark casing so the bright line holds on pale sand too.
    ctx.globalAlpha = 0.45;
    ctx.strokeStyle = '#1e1a14';
    ctx.lineWidth = width * 2.4;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = FRONT_COLOUR;
    ctx.lineWidth = width;
    ctx.stroke();
}

/**
 * Paints a snapshot's wash, `size` pixels wide (height from the bbox aspect). `hatches` adds Israeli-held spots from
 * `hatch` actions (circles of hatched idf coat). Straight (unpremultiplied) RGBA; transparent where nobody is drawn.
 */
export function paintWash(snapshot: Snapshot, meta: TerrainMeta, size: number, createCanvas: CreateCanvas, hatches: HatchSpot[] = []): HTMLCanvasElement {
    const w = size;
    const h = paintHeight(meta, size);
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d')!;
    const px = projector(meta, w, h);
    for (const actor of ORDER) {
        const mp = snapshot[actor];
        if (mp?.length) coat(ctx, w, h, actor, () => tracePolygons(ctx, mp, px));
    }
    if (hatches.length)
        coat(ctx, w, h, 'idf', () => {
            for (const { at_, radiusKm } of hatches) {
                const [cx, cy] = px(at_);
                const [ex] = px([at_[0] + radiusKm / (KM_PER_DEG * Math.cos((at_[1] * Math.PI) / 180)), at_[1]]);
                const [, ey] = px([at_[0], at_[1] + radiusKm / KM_PER_DEG]);
                ctx.moveTo(cx + (ex - cx), cy);
                ctx.ellipse(cx, cy, ex - cx, cy - ey, 0, 0, Math.PI * 2);
                ctx.closePath();
            }
            return hatches.length;
        });
    if (snapshot.front?.length) front(ctx, snapshot.front, px, w);
    ctx.globalAlpha = 1;
    return canvas;
}

/**
 * The glow of the ground taken in this step: white, strongest at the gain's edge and fading inwards (the strokes are
 * clipped to the gain), with a faint fill. Only alpha matters. Null when the step took no ground.
 */
export function paintGlow(snapshot: Snapshot, meta: TerrainMeta, size: number, createCanvas: CreateCanvas): HTMLCanvasElement | null {
    const gain = snapshot.gain;
    if (!gain?.length) return null;
    const w = size;
    const h = paintHeight(meta, size);
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d')!;
    const px = projector(meta, w, h);
    ctx.beginPath();
    if (!tracePolygons(ctx, gain, px)) return null;
    ctx.save();
    ctx.clip('evenodd');
    ctx.fillStyle = '#fff';
    ctx.globalAlpha = 0.12;
    ctx.fill('evenodd');
    ctx.strokeStyle = '#fff';
    ctx.lineJoin = 'round';
    const unit = Math.max(1, w / 512);
    for (const [width, alpha] of [
        [14, 0.12],
        [8, 0.2],
        [4, 0.35],
        [2, 0.8],
    ] as const) {
        ctx.globalAlpha = alpha;
        ctx.lineWidth = width * unit;
        ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    return canvas;
}
