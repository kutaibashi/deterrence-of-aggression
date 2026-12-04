// Placing the name tabs on screen (the owner's 3 Dec review, spec 6.1.4: names clear of the models). Pure: screen
// boxes in, a move or a hide per label out; Terrain.tsx measures the tabs and projects the models' footprints.

import { toFrame, type Rect } from './layout';

/** A screen rectangle, CSS px, y down. */
export interface Box {
    left: number;
    top: number;
    right: number;
    bottom: number;
}

export interface LabelIn {
    /** Where the label sits unmoved. */
    box: Box;
    /** Placed in rank order (lower first); a placed label is never moved by a later one. */
    rank: number;
    /** The way it may be pushed: +1 down (a base's tab, which hangs under its pad), -1 up (a city's, on its pin). */
    push: 1 | -1;
    /** The position the label names, if any. */
    owner?: string;
    /**
     * Where it was placed last frame, if it was. Placement runs every frame while the camera moves, so a label keeps
     * its last push while that still clears (it does not hop to whichever push is cheapest this frame), drops the push
     * once it is clearly free where it stands, and a hidden label comes back only when it clearly fits: decisions
     * change only when they must, with a margin each way so a label on the edge does not flicker.
     */
    last?: Placement;
}

export interface Obstacle {
    box: Box;
    owner?: string;
    /** The pad the owner's label hangs from: its own label may touch it. */
    host?: boolean;
}

export interface Placement {
    visible: boolean;
    dx: number;
    dy: number;
}

/** How far a label may be pushed (px), the grid it is pushed on, and the gaps kept to labels and to models. */
const REACH = 44;
const STEP = 4;
const LABEL_GAP = 2;
const MODEL_GAP = 1;
/** A sideways push costs this much more than one along the label's own direction. */
const SIDEWAYS = 1.6;
/** The extra clearance (px) a label needs to come back, or to drop its push, over what it needs to stay. */
const HYSTERESIS = 4;

const hit = (a: Box, b: Box, gap: number, dx: number, dy: number) =>
    a.left + dx < b.right + gap && a.right + dx > b.left - gap && a.top + dy < b.bottom + gap && a.bottom + dy > b.top - gap;

const offsets = new Map<number, [number, number][]>();
/** Moves within `reach`, along the push direction (+y) or sideways but never against it, cheapest first. */
function movesWithin(reach: number): [number, number][] {
    let list = offsets.get(reach);
    if (list) return list;
    list = [];
    const n = Math.floor(reach / STEP);
    for (let j = 0; j <= n; j++)
        for (let i = -n; i <= n; i++) {
            const dx = i * STEP;
            const dy = j * STEP;
            if (Math.hypot(dx, dy) <= reach) list.push([dx, dy]);
        }
    list.sort((a, b) => Math.abs(a[1]) + SIDEWAYS * Math.abs(a[0]) - (Math.abs(b[1]) + SIDEWAYS * Math.abs(b[0])) || Math.abs(a[0]) - Math.abs(b[0]));
    offsets.set(reach, list);
    return list;
}

/**
 * Where each label goes: in rank order, the cheapest move (none, if it is clear) that keeps it off every label already
 * placed and off every model's footprint (except the pad its own name hangs from), pushed only its own way or
 * sideways and never farther than `reach`; hidden when no such move exists. Returned in the input's order.
 */
export function placeLabels(labels: LabelIn[], obstacles: Obstacle[], { reach = REACH }: { reach?: number } = {}): Placement[] {
    const out: Placement[] = labels.map(() => ({ visible: false, dx: 0, dy: 0 }));
    const placed: Box[] = [];
    const order = labels.map((l, i) => ({ l, i })).sort((a, b) => a.l.rank - b.l.rank || a.i - b.i);
    const moves = movesWithin(reach);
    for (const { l, i } of order) {
        const near = obstacles.filter((o) => !(o.host && o.owner !== undefined && o.owner === l.owner) && hit(l.box, o.box, MODEL_GAP + HYSTERESIS + reach, 0, 0));
        const nearLabels = placed.filter((p) => hit(l.box, p, LABEL_GAP + HYSTERESIS + reach, 0, 0));
        const clear = (dx: number, dy: number, extra: number) =>
            !near.some((o) => hit(l.box, o.box, MODEL_GAP + extra, dx, dy)) && !nearLabels.some((p) => hit(l.box, p, LABEL_GAP + extra, dx, dy));
        const take = (dx: number, dy: number) => {
            out[i] = { visible: true, dx, dy };
            placed.push({ left: l.box.left + dx, right: l.box.right + dx, top: l.box.top + dy, bottom: l.box.bottom + dy });
        };
        const last = l.last;
        if (last?.visible) {
            const pushed = last.dx !== 0 || last.dy !== 0;
            if (pushed && clear(0, 0, HYSTERESIS)) {
                take(0, 0);
                continue;
            }
            if (clear(last.dx, last.dy, 0)) {
                take(last.dx, last.dy);
                continue;
            }
        }
        // A label that was hidden needs the margin to come back; a new one or one that lost its place does not. One
        // that lost its place takes the clear place nearest the old one (it slides on, rather than jumping across).
        const extra = last && !last.visible ? HYSTERESIS : 0;
        const cands = moves.map(([mx, my]): [number, number] => [mx, my === 0 ? 0 : my * l.push]);
        if (last?.visible) {
            const d = (c: [number, number]) => Math.hypot(c[0] - last.dx, c[1] - last.dy);
            cands.sort((a, b) => d(a) - d(b));
        }
        for (const [dx, dy] of cands) {
            if (!clear(dx, dy, extra)) continue;
            take(dx, dy);
            break;
        }
    }
    return out;
}

/** The bounds of some screen points. */
export function screenBox(points: [number, number][]): Box {
    const b = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    for (const [x, y] of points) {
        b.left = Math.min(b.left, x);
        b.right = Math.max(b.right, x);
        b.top = Math.min(b.top, y);
        b.bottom = Math.max(b.bottom, y);
    }
    return b;
}

/** The eight corners (world x, y, z) of a model's footprint `rect`, turned by `yaw` about (x, z), from `y0` up `height`. */
export function footprintCorners(x: number, z: number, yaw: number, rect: Rect, y0: number, height: number): [number, number, number][] {
    const out: [number, number, number][] = [];
    for (const [lx, lz] of [
        [rect.minX, rect.minZ],
        [rect.maxX, rect.minZ],
        [rect.maxX, rect.maxZ],
        [rect.minX, rect.maxZ],
    ]) {
        const [wx, wz] = toFrame(x, z, yaw, lx, lz);
        out.push([wx, y0, wz], [wx, y0 + height, wz]);
    }
    return out;
}
