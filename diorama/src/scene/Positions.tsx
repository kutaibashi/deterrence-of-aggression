// The regime's fixed positions on the terrain (spec 5.2, 5.3): fortified bases and airbase sets, a T-72 and a gun
// beside each one the regime still holds. When a step takes one, at its lightsOut / burnout time its lamps fade out,
// its paint turns to the taker's colour (charred if it was fought for) and the guard pulls out.
//
// A base is 1.5 units across and an airbase runway 3, larger than the terrain's mesh cells, so a rigid model would
// float over dips and sink into bumps. Each position is therefore draped: every vertex is lifted by the drawn mesh
// height under it (the flat ground parts are first subdivided finer than the terrain cells). All positions of a kind
// are merged into one mesh per material (the same draw calls as instancing); tint and lamp brightness are written
// into the vertex colours, only when they change. Positions are static, so they cast into the baked shadow map,
// which is re-rendered whenever they change.

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { BufferAttribute, BufferGeometry, Color, Matrix4, Mesh, MeshBasicMaterial, type Material } from 'three';
import { WORLD_WIDTH } from '../geo/world';
import type { Position } from '../story/positions';
import { invalidateShadows } from './Room';
import { BURNT, factionTint, groundHeight, standMatrix, toFloat, useFleet, useModelParts, type Ground, type Part, type Role } from './models';
import type { Faction } from './palette';
import { paintKey } from './plans';

export interface PositionSlot {
    id: string;
    /** Where the position is listed; x, z is where it stands after being pushed clear of its neighbours. */
    lon: number;
    lat: number;
    x: number;
    z: number;
    kind: 'base' | 'airport';
    /** State before this step's capture, and after it (the same object when nothing changes this step). */
    before: Position | null;
    after: Position | null;
    /** Clock time (ms) the change starts, and how long the lamps take to die. */
    switchAt: number;
    switchDur: number;
}

/** Where the guard stands, in the position's frame: T-72 and gun. */
const GUARD: Record<PositionSlot['kind'], { tank: [number, number]; gun: [number, number] }> = {
    base: { tank: [1.2, 0.25], gun: [-1.25, -0.2] },
    airport: { tank: [1.1, 0.9], gun: [-1.15, -0.85] },
};
const CAPACITY = 24;

/** Deterministic yaw per position, so the same base always sits the same way. */
export function yawOf(id: string): number {
    let h = 2166136261;
    for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
    return ((h >>> 0) / 4294967296) * Math.PI * 2;
}

const factionOf = (p: Position): Faction => (p.actor === 'isis' ? 'regime' : p.actor) as Faction;
function tintOf(p: Position | null, out: Color): Color {
    if (!p) return out.setRGB(1, 1, 1);
    out.copy(factionTint(factionOf(p)));
    return p.burnt ? out.lerp(BURNT, 0.82) : out;
}
const guarded = (p: Position | null) => !!p && p.actor === 'regime' && p.lit;

// ---------- draping ----------

type Attr = { array: Float32Array; size: number };

/**
 * Splits triangles (non-indexed attributes) until no edge is longer than `maxEdge`. Whether an edge is halved depends
 * only on its own length, so two triangles sharing an edge split it the same way and the draped mesh has no cracks;
 * only the long edges are halved, so a long thin runway strip is cut along its length, not into a dense grid.
 */
function subdivide(attrs: Attr[], maxEdge: number): Attr[] {
    type V = number[][]; // one value array per attribute
    const out: number[][] = attrs.map(() => []);
    const vert = (i: number): V => attrs.map((a) => Array.from(a.array.subarray(i * a.size, i * a.size + a.size)));
    const mid = (p: V, q: V): V => p.map((vals, k) => vals.map((v, j) => (v + q[k][j]) / 2));
    const long = (p: V, q: V) => Math.hypot(p[0][0] - q[0][0], p[0][1] - q[0][1], p[0][2] - q[0][2]) > maxEdge;
    const emit = (t: V[]) => t.forEach((v) => v.forEach((vals, k) => out[k].push(...vals)));
    const split = (a: V, b: V, c: V, depth: number): void => {
        const l = [long(a, b), long(b, c), long(c, a)];
        const n = l.filter(Boolean).length;
        if (n === 0 || depth > 12) return emit([a, b, c]);
        if (n === 3) {
            const ab = mid(a, b);
            const bc = mid(b, c);
            const ca = mid(c, a);
            split(a, ab, ca, depth + 1);
            split(ab, b, bc, depth + 1);
            split(ca, bc, c, depth + 1);
            split(ab, bc, ca, depth + 1);
            return;
        }
        // Rotate (keeping the winding) so the pattern starts at edge a-b.
        if (n === 1) {
            if (l[1]) return split(b, c, a, depth);
            if (l[2]) return split(c, a, b, depth);
            const m = mid(a, b);
            split(a, m, c, depth + 1);
            split(m, b, c, depth + 1);
            return;
        }
        // Two long edges: make them a-b and b-c.
        if (!l[0]) return split(b, c, a, depth);
        if (!l[1]) return split(c, a, b, depth);
        const m1 = mid(a, b);
        const m2 = mid(b, c);
        split(m1, b, m2, depth + 1);
        split(a, m1, m2, depth + 1);
        split(a, m2, c, depth + 1);
    };
    const count = attrs[0].array.length / attrs[0].size;
    for (let i = 0; i < count; i += 3) split(vert(i), vert(i + 1), vert(i + 2), 0);
    return attrs.map((a, k) => ({ array: new Float32Array(out[k]), size: a.size }));
}

interface Layer {
    mesh: Mesh;
    role: Role;
    /** Base vertex colours (rgb) and each slot's vertex range in the merged mesh. */
    base: Float32Array;
    ranges: { start: number; count: number }[];
}

/** One merged, draped mesh per part for every slot of a kind. */
function buildLayers(parts: Part[], slots: PositionSlot[], ground: Ground): Layer[] {
    return parts.map((part) => {
        const src = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry;
        const count0 = src.attributes.position.count;
        const colour = src.attributes.color ? toFloat(src.attributes.color, 3) : new BufferAttribute(new Float32Array(count0 * 3).fill(1), 3);
        let attrs: Attr[] = [
            { array: src.attributes.position.array as Float32Array, size: 3 },
            { array: (src.attributes.normal ? src.attributes.normal.array : new Float32Array(count0 * 3)) as Float32Array, size: 3 },
            { array: colour.array as Float32Array, size: 3 },
        ];
        // Ground parts are cut as fine as the terrain's mesh cells, so they follow it between its vertices.
        if (part.material.name === 'ground') attrs = subdivide(attrs, WORLD_WIDTH / ground.segments);
        const [p0, n0, c0] = attrs;
        const per = p0.array.length / 3;
        const pos = new Float32Array(per * 3 * slots.length);
        const nor = new Float32Array(per * 3 * slots.length);
        const base = new Float32Array(per * 3 * slots.length);
        const ranges: Layer['ranges'] = [];
        slots.forEach((slot, si) => {
            const yaw = yawOf(slot.id);
            const c = Math.cos(yaw);
            const s = Math.sin(yaw);
            const o = si * per * 3;
            for (let i = 0; i < per; i++) {
                const lx = p0.array[i * 3];
                const ly = p0.array[i * 3 + 1];
                const lz = p0.array[i * 3 + 2];
                const wx = slot.x + lx * c + lz * s;
                const wz = slot.z - lx * s + lz * c;
                pos[o + i * 3] = wx;
                pos[o + i * 3 + 1] = ly + groundHeight(ground, wx, wz) + 0.004;
                pos[o + i * 3 + 2] = wz;
                const nx = n0.array[i * 3];
                const nz = n0.array[i * 3 + 2];
                nor[o + i * 3] = nx * c + nz * s;
                nor[o + i * 3 + 1] = n0.array[i * 3 + 1];
                nor[o + i * 3 + 2] = -nx * s + nz * c;
                base[o + i * 3] = c0.array[i * 3];
                base[o + i * 3 + 1] = c0.array[i * 3 + 1];
                base[o + i * 3 + 2] = c0.array[i * 3 + 2];
            }
            ranges.push({ start: si * per, count: per });
        });
        const g = new BufferGeometry();
        g.setAttribute('position', new BufferAttribute(pos, 3));
        g.setAttribute('normal', new BufferAttribute(nor, 3));
        g.setAttribute('color', new BufferAttribute(base.slice(), 3));
        g.computeBoundingSphere();
        let material: Material = part.material;
        if (part.role === 'light') {
            const m = (part.material as MeshBasicMaterial).clone();
            m.vertexColors = true;
            material = m;
        }
        const mesh = new Mesh(g, material);
        mesh.castShadow = part.role !== 'light';
        mesh.receiveShadow = part.role !== 'light';
        mesh.name = `positions:${part.material.name}`;
        return { mesh, role: part.role, base, ranges };
    });
}

function paintSlot(layers: Layer[], si: number, tint: Color, light: number) {
    for (const l of layers) {
        if (l.role === 'fixed') continue;
        const col = l.mesh.geometry.attributes.color as BufferAttribute;
        const arr = col.array as Float32Array;
        const { start, count } = l.ranges[si];
        for (let i = start; i < start + count; i++) {
            if (l.role === 'paint') {
                arr[i * 3] = l.base[i * 3] * tint.r;
                arr[i * 3 + 1] = l.base[i * 3 + 1] * tint.g;
                arr[i * 3 + 2] = l.base[i * 3 + 2] * tint.b;
            } else {
                arr[i * 3] = arr[i * 3 + 1] = arr[i * 3 + 2] = light;
            }
        }
        col.needsUpdate = true;
    }
}

const placeSignature = (slots: PositionSlot[]) => slots.map((s) => `${s.id}@${s.x.toFixed(3)},${s.z.toFixed(3)}`).join('|');

function useKind(kind: PositionSlot['kind'], lod: 0 | 1, slots: PositionSlot[], ground: Ground) {
    const parts = useModelParts(kind === 'base' ? 'base' : 'airbase', lod);
    const mine = useMemo(() => slots.filter((s) => s.kind === kind), [slots, kind]);
    // The draped geometry depends only on where the positions stand, not on the step: rebuild only when that moves.
    const sig = placeSignature(mine);
    const mineRef = useRef(mine);
    mineRef.current = mine;
    const layers = useMemo(() => (mineRef.current.length ? buildLayers(parts, mineRef.current, ground) : []), [parts, sig, ground]);
    useEffect(
        () => () =>
            layers.forEach((l) => {
                l.mesh.geometry.dispose();
                if (l.role === 'light') (l.mesh.material as Material).dispose();
            }),
        [layers],
    );
    return { mine, layers };
}

export function Positions({ slots, ground, lod, clock }: { slots: PositionSlot[]; ground: Ground; lod: 0 | 1; clock: RefObject<number> }) {
    const bases = useKind('base', lod, slots, ground);
    const airbases = useKind('airport', lod, slots, ground);
    const tank = useFleet('t72', lod, CAPACITY, { castShadow: true });
    const gun = useFleet('artillery', lod, CAPACITY, { castShadow: true });

    // Guard placements depend only on where positions stand; the slot (for its state) is looked up per frame.
    const sig = placeSignature(slots);
    const slotsRef = useRef(slots);
    slotsRef.current = slots;
    const guards = useMemo(
        () =>
            slotsRef.current.map((slot) => {
                const yaw = yawOf(slot.id);
                const c = Math.cos(yaw);
                const s = Math.sin(yaw);
                const at = ([lx, lz]: [number, number]) => [slot.x + lx * c + lz * s, slot.z - lx * s + lz * c] as const;
                const [tx, tz] = at(GUARD[slot.kind].tank);
                const [gx, gz] = at(GUARD[slot.kind].gun);
                return {
                    id: slot.id,
                    // The tank faces along the position, the gun points away from it.
                    tank: standMatrix(ground, tx, tz, s, c, new Matrix4(), { reach: 0.38 }),
                    gun: standMatrix(ground, gx, gz, gx - slot.x, gz - slot.z, new Matrix4(), { reach: 0.3 }),
                };
            }),
            [sig, ground],
    );

    const byId = useMemo(() => new Map(slots.map((s) => [s.id, s])), [slots]);
    // What was last drawn: each slot's paint key, and which guards stood (1 per guard), so nothing is rebuilt per frame.
    const state = useRef({ standing: new Uint8Array(0), painted: new Map<string, number>() });
    const tint = useMemo(() => ({ a: new Color(), b: new Color() }), []);
    const kinds = useMemo(() => [bases, airbases], [bases, airbases]);
    useEffect(() => {
        state.current = { standing: new Uint8Array(guards.length), painted: new Map() };
        invalidateShadows(3);
        // Read by scripts/shot.mjs-style checks: triangles in the draped position meshes.
        document.body.dataset.positionTris = String([...bases.layers, ...airbases.layers].reduce((n, l) => n + l.mesh.geometry.attributes.position.count / 3, 0));
    }, [bases.layers, airbases.layers, guards]);

    useFrame(() => {
        const t = clock.current;
        for (const { mine, layers } of kinds) {
            for (let si = 0; si < mine.length; si++) {
                const slot = mine[si];
                const changing = slot.before !== slot.after;
                const k = changing ? Math.min(Math.max((t - slot.switchAt) / Math.max(slot.switchDur, 1), 0), 1) : 1;
                const ease = k * k * (3 - 2 * k);
                const from = changing ? slot.before : slot.after;
                const to = slot.after ?? slot.before;
                tintOf(from, tint.a);
                tintOf(to, tint.b);
                tint.a.lerp(tint.b, ease);
                const light = (from?.lit ? 1 : 0) * (1 - ease) + (to?.lit ? 1 : 0) * ease;
                const key = paintKey(tint.a.getHex(), light);
                if (state.current.painted.get(slot.id) !== key) {
                    state.current.painted.set(slot.id, key);
                    paintSlot(layers, si, tint.a, light);
                }
            }
        }
        let n = 0;
        let changed = false;
        const { standing: stood } = state.current;
        const regime = factionTint('regime');
        for (let gi = 0; gi < guards.length; gi++) {
            const g = guards[gi];
            const slot = byId.get(g.id);
            const standing = slot ? (slot.before !== slot.after && t < slot.switchAt ? slot.before : slot.after) : null;
            const up = slot && guarded(standing) ? 1 : 0;
            if (stood[gi] !== up) {
                stood[gi] = up;
                changed = true;
            }
            if (!up) continue;
            tank.fleet.set(n, g.tank, regime);
            gun.fleet.set(n, g.gun, regime);
            n++;
        }
        tank.fleet.commit(n);
        gun.fleet.commit(n);
        if (changed) invalidateShadows(2);
    });

    return (
        <group name="positions">
            {[...bases.layers, ...airbases.layers].map((l) => (
                <primitive key={l.mesh.uuid} object={l.mesh} />
            ))}
            {tank.element}
            {gun.element}
        </group>
    );
}
