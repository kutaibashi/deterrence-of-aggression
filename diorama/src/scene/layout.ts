// Pure layout of the fixed positions on the table: which way each pad is turned and where its guard (a T-72 and a
// gun) stands. No three.js or React here, so it is tested in node.

import type { Position } from '../story/positions';

/** A unit standing on the table: where (world x, z) and which way its +Z faces (dx, dz). */
export interface Stand {
    x: number;
    z: number;
    dx: number;
    dz: number;
}

export interface Guard {
    tank: Stand;
    gun: Stand;
}

/** Deterministic yaw per position, so the same base always sits the same way. */
export function yawOf(id: string): number {
    let h = 2166136261;
    for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
    return ((h >>> 0) / 4294967296) * Math.PI * 2;
}

/** A position keeps a guard while the regime holds it with its lamps on. */
export const guarded = (p: Position | null) => !!p && p.actor === 'regime' && p.lit;

/** Local (lx, lz) in a frame turned by `yaw` and centred on (x, z), to world: local +Z goes to (sin yaw, cos yaw). */
export function toFrame(x: number, z: number, yaw: number, lx: number, lz: number): [number, number] {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    return [x + lx * c + lz * s, z - lx * s + lz * c];
}

/** A model's ground rectangle in its own frame (scene units): x across, z along its +Z front. */
export interface Rect {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
}

/**
 * The pads' ground rectangles, measured from the LOD0 bounds of public/models/base.glb and airbase.glb
 * (@gltf-transform/core getBounds, 2026-12-03). The airbase's runway runs along its local Z, on its +X side.
 * Rebuild the GLBs and these must be measured again.
 */
export const PAD: Record<'base' | 'airport', Rect> = {
    base: { minX: -0.747, maxX: 0.747, minZ: -0.647, maxZ: 0.647 },
    airport: { minX: -0.668, maxX: 0.628, minZ: -1.648, maxZ: 1.648 },
};

/** The guard units' ground rectangles, from the LOD0 bounds of public/models/t72.glb and artillery.glb (same day). */
export const UNIT: Record<'tank' | 'gun', Rect> = {
    tank: { minX: -0.141, maxX: 0.141, minZ: -0.303, maxZ: 0.48 },
    gun: { minX: -0.279, maxX: 0.279, minZ: -0.204, maxZ: 0.409 },
};

// ---------- facing the front ----------

export type PadKind = keyof typeof PAD;
/** World polylines (x, z). */
export type Lines = [number, number][][];

/**
 * The side of each pad that faces the front, in its own frame: the base's gate side (+Z), the airbase's runway side
 * (+X), so a runway lies along the front rather than pointing into it and the hangars sit back from it.
 */
const FRONT_AXIS: Record<PadKind, [number, number]> = { base: [0, 1], airport: [1, 0] };
/**
 * Pads are turned in whole steps of 15 degrees: neighbours facing the same front line up with each other, and a pad
 * is only re-draped when the front swings it a full step (not on every small move of the front).
 */
export const YAW_STEP = Math.PI / 12;
/** Between a guard unit and its own pad, and between one position's footprint and the next (scene units). */
export const GUARD_GAP = 0.05;
export const FOOTPRINT_GAP = 0.08;

/** Heading of a direction: the yaw that turns local +Z onto it. */
const heading = (dx: number, dz: number) => Math.atan2(dx, dz);

/** The pad's yaw that turns its front side toward (ux, uz), in whole YAW_STEPs. */
export function yawFacing(kind: PadKind, ux: number, uz: number): number {
    const [ax, az] = FRONT_AXIS[kind];
    return Math.round((heading(ux, uz) - heading(ax, az)) / YAW_STEP) * YAW_STEP;
}

/** Heading (yaw of local +Z) of a pad's front side once the pad is turned by `yaw`. */
const frontHeading = (kind: PadKind, yaw: number) => yaw + heading(...FRONT_AXIS[kind]);

/** The nearest point on any of the polylines to (x, z), or null when there are none. */
export function nearestOn(lines: Lines, x: number, z: number): [number, number] | null {
    let best: [number, number] | null = null;
    let bestD = Infinity;
    for (const w of lines)
        for (let k = 1; k < w.length; k++) {
            const [ax, az] = w[k - 1];
            const [bx, bz] = w[k];
            const len2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1e-12;
            const t = Math.min(Math.max(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / len2, 0), 1);
            const px = ax + t * (bx - ax);
            const pz = az + t * (bz - az);
            const d = (px - x) ** 2 + (pz - z) ** 2;
            if (d < bestD) {
                bestD = d;
                best = [px, pz];
            }
        }
    return best;
}

// ---------- rectangles on the ground ----------

/** A rectangle on the ground: its frame's centre (x, z) and yaw, and its extent in that frame. */
export interface Placed {
    x: number;
    z: number;
    yaw: number;
    rect: Rect;
}

function cornersOf({ x, z, yaw, rect: r }: Placed): [number, number][] {
    return [
        toFrame(x, z, yaw, r.minX, r.minZ),
        toFrame(x, z, yaw, r.maxX, r.minZ),
        toFrame(x, z, yaw, r.maxX, r.maxZ),
        toFrame(x, z, yaw, r.minX, r.maxZ),
    ];
}

/**
 * Separating-axis test of two rectangles. Returns null when they are apart by at least `gap`, else how far b must
 * move along (nx, nz) (a unit vector from a toward b) to clear a by `gap`.
 */
export function penetration(a: Placed, b: Placed, gap = 0): { depth: number; nx: number; nz: number } | null {
    const ca = cornersOf(a);
    const cb = cornersOf(b);
    let best: { depth: number; nx: number; nz: number } | null = null;
    for (const yaw of [a.yaw, b.yaw])
        for (const [nx, nz] of [
            [Math.cos(yaw), -Math.sin(yaw)],
            [Math.sin(yaw), Math.cos(yaw)],
        ]) {
            let a0 = Infinity;
            let a1 = -Infinity;
            let b0 = Infinity;
            let b1 = -Infinity;
            for (const [x, z] of ca) {
                const p = x * nx + z * nz;
                a0 = Math.min(a0, p);
                a1 = Math.max(a1, p);
            }
            for (const [x, z] of cb) {
                const p = x * nx + z * nz;
                b0 = Math.min(b0, p);
                b1 = Math.max(b1, p);
            }
            // Push b toward the side it is already more on.
            const forward = b1 + b0 >= a1 + a0;
            const depth = forward ? a1 + gap - b0 : b1 + gap - a0;
            if (depth <= 0) return null;
            if (!best || depth < best.depth) best = forward ? { depth, nx, nz } : { depth, nx: -nx, nz: -nz };
        }
    return best;
}

// ---------- the guard ----------

export interface GuardInput {
    kind: PadKind;
    x: number;
    z: number;
    yaw: number;
    /** The hostile front nearest the holder, as world polylines (empty when there is none). */
    front: Lines;
    /** Whether world (x, z) is the holder's own ground. */
    inside: (x: number, z: number) => boolean;
    /** The pad's size (padRect); 1 when omitted. */
    scale?: number;
    /** Footprints no unit may stand on (the landmarks): a spot on one is turned round the pad like one off its ground. */
    keepOff?: Placed[];
}

/** Turns tried around the pad, in order, when a unit's preferred spot is not on its holder's own ground. */
const TURNS = Array.from({ length: 25 }, (_, i) => (i === 0 ? 0 : (Math.ceil(i / 2) * (i % 2 ? 1 : -1) * Math.PI) / 12));

/**
 * Where the guard stands: the gun behind the pad (on the side away from the front) aiming at the front over it, the
 * tank on the front side facing the front, each just clear of the pad. A spot off the holder's own ground is turned
 * around the pad, 15 degrees at a time either way, to the nearest one on it. No guard when either unit has nowhere
 * to stand (a position surrounded by enemy ground).
 */
export function placeGuard({ kind, x, z, yaw, front, inside, scale = 1, keepOff = [] }: GuardInput): Guard | null {
    const pad: Placed = { x, z, yaw, rect: padRect(kind, scale) };
    const ahead = frontHeading(kind, yaw);
    const facing = (ux: number, uz: number, fallback: number): [number, number] => {
        const f = nearestOn(front, ux, uz);
        if (f && Math.hypot(f[0] - ux, f[1] - uz) > 1e-6) return [f[0] - ux, f[1] - uz];
        return [Math.sin(fallback), Math.cos(fallback)];
    };
    // The position's whole footprint (its pad-frame box round the pad and the units placed so far) keeps off them.
    const offLandmarks = (units: (readonly ['tank' | 'gun', Stand])[]) => {
        if (!keepOff.length) return true;
        const box = footprintWith(kind, x, z, yaw, units, scale);
        return keepOff.every((k) => !penetration(k, box));
    };
    const place = (unit: 'tank' | 'gun', base: number, avoid: { stand: Stand; at: Placed } | null): { stand: Stand; at: Placed } | null => {
        for (const turn of TURNS) {
            const h = base + turn;
            const ux = Math.sin(h);
            const uz = Math.cos(h);
            // Walk out from the pad's centre until the unit (facing the front from there) is clear of the pad.
            for (let r = 0.3; r < 3; r += 0.02) {
                const px = x + ux * r;
                const pz = z + uz * r;
                const [dx, dz] = facing(px, pz, ahead);
                const at: Placed = { x: px, z: pz, yaw: heading(dx, dz), rect: UNIT[unit] };
                if (penetration(pad, at, GUARD_GAP)) continue;
                if (!inside(px, pz) || (avoid && penetration(avoid.at, at, GUARD_GAP))) break;
                const stand: Stand = { x: px, z: pz, dx, dz };
                const units: (readonly ['tank' | 'gun', Stand])[] = avoid ? [['gun', avoid.stand], [unit, stand]] : [[unit, stand]];
                if (!offLandmarks(units)) break;
                return { stand, at };
            }
        }
        return null;
    };
    const gun = place('gun', ahead + Math.PI, null);
    if (!gun) return null;
    const tank = place('tank', ahead, gun);
    if (!tank) return null;
    return { tank: tank.stand, gun: gun.stand };
}

/**
 * A position's footprint, in its pad's frame: the pad and its guard units, grown by half the gap between footprints
 * (so two footprints that just touch leave FOOTPRINT_GAP between what they hold).
 */
export function footprint(kind: PadKind, x: number, z: number, yaw: number, guard: Guard | null, scale = 1): Placed {
    return footprintWith(
        kind,
        x,
        z,
        yaw,
        guard
            ? [
                  ['tank', guard.tank],
                  ['gun', guard.gun],
              ]
            : [],
        scale,
    );
}

/** footprint() with any of the guard's units (placeGuard tests a spot with the units placed so far). */
function footprintWith(kind: PadKind, x: number, z: number, yaw: number, units: (readonly ['tank' | 'gun', Stand])[], scale: number): Placed {
    const r = padRect(kind, scale);
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    for (const [unit, st] of units)
        for (const [wx, wz] of cornersOf({ x: st.x, z: st.z, yaw: heading(st.dx, st.dz), rect: UNIT[unit] })) {
            // World back to the pad's frame (the inverse of toFrame).
            const ox = wx - x;
            const oz = wz - z;
            const lx = ox * c - oz * s;
            const lz = ox * s + oz * c;
            r.minX = Math.min(r.minX, lx);
            r.maxX = Math.max(r.maxX, lx);
            r.minZ = Math.min(r.minZ, lz);
            r.maxZ = Math.max(r.maxZ, lz);
        }
    const g = FOOTPRINT_GAP / 2;
    return { x, z, yaw, rect: { minX: r.minX - g, maxX: r.maxX + g, minZ: r.minZ - g, maxZ: r.maxZ + g } };
}

// ---------- pads on their own ground ----------

/** A pad's ground rectangle at `scale` (1 is the model as built). */
export function padRect(kind: PadKind, scale = 1): Rect {
    const r = PAD[kind];
    return { minX: r.minX * scale, maxX: r.maxX * scale, minZ: r.minZ * scale, maxZ: r.maxZ * scale };
}

/**
 * Points a pad is tested at, as fractions (u across, v along) of its rectangle: its centre, corners, a 3 x 3 interior
 * grid and SIDE_SAMPLES points along each side. Centre and corners first, as they reject most spots.
 */
const SIDE_SAMPLES = 12;
const SAMPLE_UV: [number, number][] = (() => {
    const out: [number, number][] = [
        [0.5, 0.5],
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
    ];
    for (let k = 1; k < SIDE_SAMPLES; k++) {
        const t = k / SIDE_SAMPLES;
        out.push([t, 0], [1, t], [1 - t, 1], [0, 1 - t]);
    }
    for (const u of [0.25, 0.5, 0.75]) for (const v of [0.25, 0.5, 0.75]) if (u !== 0.5 || v !== 0.5) out.push([u, v]);
    return out;
})();

/** Whether the whole pad, at `scale`, turned by `yaw` and centred on (x, z), stands on ground `inside` accepts. */
export function padInside(kind: PadKind, x: number, z: number, yaw: number, inside: (x: number, z: number) => boolean, scale = 1): boolean {
    const r = padRect(kind, scale);
    return SAMPLE_UV.every(([u, v]) => inside(...toFrame(x, z, yaw, r.minX + (r.maxX - r.minX) * u, r.minZ + (r.maxZ - r.minZ) * v)));
}

/** Farthest a pad is looked for from where it stands, and the grid it is looked for on (scene units). */
const FIT_REACH = 3;
const FIT_GRID = 0.1;
/** Turns tried, as whole YAW_STEPs either way, and what one step costs against moving (scene units). */
const FIT_TURNS = 6;
const TURN_COST = 0.1;
/**
 * Sizes a pad may be drawn at, largest first, when it fits nowhere within reach at full size: a pocket of ground
 * smaller than the model (the SDF's pocket around Menagh) gets a smaller pad rather than one astride the front.
 */
export const PAD_SCALES = [1, 0.85, 0.7, 0.6, 0.5, 0.4, 0.35];

/** Every offset (dx, dz, turn steps) within FIT_REACH, cheapest first: distance moved plus TURN_COST per step. */
const FIT_OFFSETS: { dx: number; dz: number; d: number; turn: number; cost: number }[] = (() => {
    const out: { dx: number; dz: number; d: number; turn: number; cost: number }[] = [];
    const n = Math.round(FIT_REACH / FIT_GRID);
    for (let i = -n; i <= n; i++)
        for (let j = -n; j <= n; j++) {
            const d = Math.hypot(i, j) * FIT_GRID;
            if (d > FIT_REACH) continue;
            for (let t = -FIT_TURNS; t <= FIT_TURNS; t++) out.push({ dx: i * FIT_GRID, dz: j * FIT_GRID, d, turn: t, cost: d + Math.abs(t) * TURN_COST });
        }
    return out.sort((a, b) => a.cost - b.cost || Math.abs(a.turn) - Math.abs(b.turn));
})();

/**
 * `inside` remembered on a grid of `cell`-sized cells within `reach` of (x0, z0) (asked at the nearest cell centre;
 * exact beyond): a quick, approximate first look before the exact test.
 */
export function gridded(inside: (x: number, z: number) => boolean, x0: number, z0: number, reach: number, cell = FIT_GRID / 2): (x: number, z: number) => boolean {
    const n = Math.ceil(reach / cell);
    const side = 2 * n + 1;
    const memo = new Int8Array(side * side);
    return (x, z) => {
        const i = Math.round((x - x0) / cell) + n;
        const j = Math.round((z - z0) / cell) + n;
        if (i < 0 || j < 0 || i >= side || j >= side) return inside(x, z);
        const k = j * side + i;
        if (!memo[k]) memo[k] = inside(x0 + (i - n) * cell, z0 + (j - n) * cell) ? 1 : -1;
        return memo[k] > 0;
    };
}

export interface FitInput {
    kind: PadKind;
    x: number;
    z: number;
    yaw: number;
    /** Whether world (x, z) is the holder's own ground. */
    inside: (x: number, z: number) => boolean;
    /** How far the pad may end from `origin` (default: from where it stands). */
    maxShift: number;
    origin?: [number, number];
    /** Sizes to try, largest first (default: full size only). */
    scales?: number[];
    /** A quick, approximate `inside` for the first look (gridded); built here when omitted. */
    quick?: (x: number, z: number) => boolean;
    /** Refuses a spot (say, one on another position's footprint). */
    clear?: (pad: Placed, scale: number) => boolean;
}

export interface Fit {
    x: number;
    z: number;
    yaw: number;
    scale: number;
}

/**
 * The nearest spot and turn at which a pad stands wholly on its holder's own ground: where it is when it already
 * does, else the cheapest move (and, failing that, turn in whole YAW_STEPs, up to 90 degrees either way) that does,
 * within `maxShift` of its origin and accepted by `clear`; at the largest of `scales` that fits anywhere. Null when
 * none does.
 */
export function fitPad({ kind, x, z, yaw, inside, quick: given, maxShift, origin = [x, z], scales = [1], clear }: FitInput): Fit | null {
    const reach = Math.min(FIT_REACH, maxShift + Math.hypot(x - origin[0], z - origin[1]));
    const r = PAD[kind];
    const quick = given ?? gridded(inside, x, z, reach + Math.hypot(r.maxX - r.minX, r.maxZ - r.minZ));
    for (const scale of scales)
        for (const o of FIT_OFFSETS) {
            if (o.cost > reach + FIT_TURNS * TURN_COST + 1e-9) break;
            if (o.d > reach + 1e-9) continue;
            const px = x + o.dx;
            const pz = z + o.dz;
            if (Math.hypot(px - origin[0], pz - origin[1]) > maxShift + 1e-9) continue;
            const py = yaw + o.turn * YAW_STEP;
            // Cheapest test first: the remembered grid, then the neighbours, then the exact ground.
            if (!padInside(kind, px, pz, py, quick, scale)) continue;
            if (clear && !clear({ x: px, z: pz, yaw: py, rect: padRect(kind, scale) }, scale)) continue;
            if (!padInside(kind, px, pz, py, inside, scale)) continue;
            return { x: px, z: pz, yaw: py, scale };
        }
    return null;
}

// ---------- keeping positions apart ----------

/** How many sweeps over all pairs separate() makes at most before it gives up. */
const SEPARATE_PASSES = 400;

/**
 * Moves overlapping footprints apart until none overlap (or SEPARATE_PASSES sweeps). Each overlapping pair is pushed
 * apart along its least-overlap axis, half each; when one side's half would carry its centre off its holder's own
 * ground and the other's would not, the other takes the whole push. `obstacles` (the landmarks' footprints) never
 * move, and a `pinned` box (a camp on a hill's summit) never moves while its neighbour can. Returns the new centres,
 * in order; true places are the starting ones.
 */
export function separate(
    boxes: Placed[],
    inside: ((x: number, z: number) => boolean)[],
    obstacles: Placed[] = [],
    pinned: boolean[] = [],
): [number, number][] {
    const at = boxes.map((b) => ({ ...b }));
    for (let pass = 0; pass < SEPARATE_PASSES; pass++) {
        let moved = false;
        // A fixed footprint (a landmark) never moves: whatever overlaps it takes the whole push.
        for (const f of obstacles)
            for (const b of at) {
                const p = penetration(f, b);
                if (!p) continue;
                b.x += p.nx * (p.depth + 1e-4);
                b.z += p.nz * (p.depth + 1e-4);
                moved = true;
            }
        for (let i = 0; i < at.length; i++)
            for (let j = i + 1; j < at.length; j++) {
                const p = penetration(at[i], at[j]);
                if (!p) continue;
                const d = p.depth + 1e-4;
                let wi = 0.5;
                const iOk = inside[i](at[i].x - p.nx * d * 0.5, at[i].z - p.nz * d * 0.5);
                const jOk = inside[j](at[j].x + p.nx * d * 0.5, at[j].z + p.nz * d * 0.5);
                if (pinned[i] && !pinned[j]) wi = 0;
                else if (pinned[j] && !pinned[i]) wi = 1;
                else if (!iOk && jOk) wi = 0;
                else if (iOk && !jOk) wi = 1;
                at[i].x -= p.nx * d * wi;
                at[i].z -= p.nz * d * wi;
                at[j].x += p.nx * d * (1 - wi);
                at[j].z += p.nz * d * (1 - wi);
                moved = true;
            }
        if (!moved) break;
    }
    return at.map((b) => [b.x, b.z]);
}

// ---------- defenders ----------

/**
 * Where a held position's defenders stand, in its pad's frame (x across, z along its +Z, facing out): two at a
 * base's gate (the gap in the middle of its +Z berm) and one in it; two by an airbase's control tower, facing the
 * runway. Measured against base.glb and airbase.glb (gate at z 0.59, tower at x -0.45, z 0.62).
 */
export function gateStands(kind: PadKind): Stand[] {
    if (kind === 'base')
        return [
            { x: -0.17, z: 0.68, dx: -0.12, dz: 0.99 },
            { x: 0.17, z: 0.68, dx: 0.12, dz: 0.99 },
            { x: 0.02, z: 0.62, dx: 0, dz: 1 },
        ];
    return [
        { x: -0.3, z: 0.74, dx: 1, dz: 0.1 },
        { x: -0.3, z: 0.5, dx: 1, dz: -0.1 },
    ];
}
