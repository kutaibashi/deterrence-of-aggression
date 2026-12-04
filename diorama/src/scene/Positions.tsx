// The regime's fixed positions on the terrain (spec 5.2, 5.3): fortified bases and airbase sets, a T-72 and a gun
// beside each one the regime still holds (the gun behind the pad aiming at the front, the tank before it; plans.ts
// lays them out per step). When a step takes one, at its lightsOut / burnout time its lamps fade out,
// its paint turns to the taker's colour (charred if it was fought for) and the guard pulls out.
//
// A base is 1.5 units across and an airbase runway 3, larger than the terrain's mesh cells, so a rigid model would
// float over dips and sink into bumps. Each position is therefore draped: every vertex is lifted by the drawn mesh
// height under it (the flat ground parts are first subdivided finer than the terrain cells). All positions of a kind
// are merged into one mesh per material (the same draw calls as instancing); tint and lamp brightness are written
// into the vertex colours, only when they change. Positions are static, so they cast into the baked shadow map,
// which is re-rendered whenever they change.

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, ShaderMaterial, Vector3, type Material } from 'three';
import { WORLD_WIDTH } from '../geo/world';
import type { AbandonedPiece } from '../story/collapse';
import type { Position } from '../story/positions';
import { invalidateShadows } from './Room';
import { BURNT, factionTint, groundHeight, standMatrix, toFloat, useFleet, useModelParts, type Ground, type Part, type Role } from './models';
import type { Faction } from './palette';
import { defended, fadeLeft, paintKey } from './plans';
import { gateStands, toFrame, type Guard } from './layout';
import type { Retire, TownLeftover } from './plans';
import { sky } from './sky';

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
    /** Turn of the pad about +Y (radians): its local +Z points at (sin yaw, cos yaw). */
    yaw: number;
    /**
     * Size the pad is drawn at (1 as built): smaller only where its holder's ground has no room for it at full size
     * (layout.fitPad). Scales the pad and everything placed in its frame (gate sentries, flag, name tab, leftovers).
     */
    scale: number;
    /** Where its T-72 and gun stand and face while it is guarded (planned in plans.ts); null when it has none. */
    guard: Guard | null;
    /** The regime's vehicles and guns left there after it fell (collapse.abandonedAt), in the pad's frame. */
    abandoned: AbandonedPiece[];
    /** Standing, fading away at this step's start, or gone (only its flag): plans.retirement. */
    retire: Retire;
    /** Its holder's ground has no room for it near its true place even at its smallest: it stands there, astride the front. */
    astride?: true;
}

const CAPACITY = 48;
/** Paint of equipment left behind: the regime's colour, dimmed and greyed (dust, no one tending it). */
const LEFT_PAINT = factionTint('regime').clone().lerp(new Color(0.16, 0.15, 0.14), 0.55);

const factionOf = (p: Position): Faction => (p.actor === 'isis' ? 'regime' : p.actor) as Faction;
function tintOf(p: Position | null, out: Color): Color {
    if (!p) return out.setRGB(1, 1, 1);
    out.copy(factionTint(factionOf(p)));
    return p.burnt ? out.lerp(BURNT, 0.82) : out;
}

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
    /** Positions as built, and each slot's centre on the ground: a fading position shrinks toward it. */
    orig: Float32Array;
    centres: [number, number, number][];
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
            const yaw = slot.yaw;
            const k = slot.scale;
            const c = Math.cos(yaw);
            const s = Math.sin(yaw);
            const o = si * per * 3;
            for (let i = 0; i < per; i++) {
                const lx = p0.array[i * 3] * k;
                const ly = p0.array[i * 3 + 1] * k;
                const lz = p0.array[i * 3 + 2] * k;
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
        const centres = slots.map((s) => [s.x, groundHeight(ground, s.x, s.z), s.z] as [number, number, number]);
        return { mesh, role: part.role, base, ranges, orig: pos.slice(), centres };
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

/** Shrinks a slot's draped pad toward its centre on the ground (k = 1 as built, 0 a point: nothing to see). */
function shrinkSlot(layers: Layer[], si: number, k: number) {
    for (const l of layers) {
        const attr = l.mesh.geometry.attributes.position as BufferAttribute;
        const arr = attr.array as Float32Array;
        const [cx, cy, cz] = l.centres[si];
        const { start, count } = l.ranges[si];
        for (let i = start * 3; i < (start + count) * 3; i += 3) {
            arr[i] = cx + (l.orig[i] - cx) * k;
            arr[i + 1] = cy + (l.orig[i + 1] - cy) * k;
            arr[i + 2] = cz + (l.orig[i + 2] - cz) * k;
        }
        attr.needsUpdate = true;
    }
}

const at = (p: { x: number; z: number }) => `${p.x.toFixed(3)},${p.z.toFixed(3)}`;
const standSig = (p: { x: number; z: number; dx: number; dz: number }) => `${at(p)}>${p.dx.toFixed(3)},${p.dz.toFixed(3)}`;
/** Where each pad stands and which way it is turned: the draped meshes depend only on this. */
const padSignature = (slots: PositionSlot[]) => slots.map((s) => `${s.id}@${at(s)}~${s.yaw.toFixed(4)}x${s.scale}${s.retire[0]}`).join('|');
/** Where each guard stands and faces: the guard matrices depend only on this. */
const guardSignature = (slots: PositionSlot[]) => slots.map((s) => (s.guard ? `${s.id}:${standSig(s.guard.tank)}|${standSig(s.guard.gun)}` : '')).join('|');

function useKind(kind: PositionSlot['kind'], lod: 0 | 1, slots: PositionSlot[], ground: Ground) {
    const parts = useModelParts(kind === 'base' ? 'base' : 'airbase', lod);
    // A captured position that is only its flag has no pad (design 6.1 item 10).
    const mine = useMemo(() => slots.filter((s) => s.kind === kind && s.retire !== 'gone'), [slots, kind]);
    // The draped geometry depends only on where the positions stand, not on the step: rebuild only when that moves.
    const sig = padSignature(mine);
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

// ---------- night glow ----------
// After dark the lamps of a lit position glow (sky.night): a soft warm halo over each pad, so lights out reads at a
// glance. One point sprite per position; its brightness follows the position's lamps (they die at the capture cue).

const HALO_VERT = /* glsl */ `
uniform float uScale;
uniform float uNight;
attribute float aLit;
varying float vA;
void main() {
    vA = aLit * uNight;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = vA > 0.001 ? uScale * 2.6 / -mv.z : 0.0;
    gl_Position = projectionMatrix * mv;
}`;

const HALO_FRAG = /* glsl */ `
varying float vA;
void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float a = pow(max(1.0 - r, 0.0), 2.2) * vA;
    gl_FragColor = vec4(vec3(1.0, 0.68, 0.36) * 0.85 * a, a);
}`;

function useHalos(slots: PositionSlot[], ground: Ground) {
    const camera = useThree((s) => s.camera) as PerspectiveCamera;
    const size = useThree((s) => s.size);
    const dpr = useThree((s) => s.viewport.dpr);
    const material = useMemo(
        () =>
            new ShaderMaterial({
                vertexShader: HALO_VERT,
                fragmentShader: HALO_FRAG,
                uniforms: { uScale: { value: 1 }, uNight: { value: 0 } },
                transparent: true,
                depthWrite: false,
                blending: AdditiveBlending,
            }),
        [],
    );
    const sig = padSignature(slots);
    const slotsRef = useRef(slots);
    slotsRef.current = slots;
    const geometry = useMemo(() => {
        const list = slotsRef.current;
        const pos = new Float32Array(list.length * 3);
        list.forEach((s, i) => {
            pos[i * 3] = s.x;
            pos[i * 3 + 1] = groundHeight(ground, s.x, s.z) + 0.35;
            pos[i * 3 + 2] = s.z;
        });
        const g = new BufferGeometry();
        g.setAttribute('position', new BufferAttribute(pos, 3));
        g.setAttribute('aLit', new BufferAttribute(new Float32Array(list.length), 1));
        return g;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sig, ground]);
    useEffect(() => () => geometry.dispose(), [geometry]);
    useEffect(() => () => material.dispose(), [material]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const index = useMemo(() => new Map(slotsRef.current.map((s, i) => [s.id, i])), [geometry]);
    useFrame(() => {
        material.uniforms.uNight.value = sky.night;
        material.uniforms.uScale.value = (size.height * dpr) / (2 * Math.tan((camera.fov * Math.PI) / 360));
    });
    const set = (id: string, lit: number) => {
        const i = index.get(id);
        if (i === undefined) return;
        const a = geometry.attributes.aLit as BufferAttribute;
        if (a.array[i] === lit) return;
        (a.array as Float32Array)[i] = lit;
        a.needsUpdate = true;
    };
    return { element: <points geometry={geometry} material={material} frustumCulled={false} renderOrder={2} />, set };
}

export function Positions({ slots, leftovers = [], ground, lod, clock }: { slots: PositionSlot[]; leftovers?: TownLeftover[]; ground: Ground; lod: 0 | 1; clock: RefObject<number> }) {
    const bases = useKind('base', lod, slots, ground);
    const airbases = useKind('airport', lod, slots, ground);
    const tank = useFleet('t72', lod, CAPACITY, { castShadow: true });
    const gun = useFleet('artillery', lod, CAPACITY, { castShadow: true });
    const sentry = useFleet('guard', lod, CAPACITY * 3);
    const halos = useHalos(slots, ground);
    // The lamps burn brighter after dark (a little dimmer by day): their unlit material's colour, per frame.
    const lampBase = useRef(new Map<Material, Color>());

    // Guard matrices depend only on where the guards stand (planned per step); the slot (for its state) is looked up per frame.
    const sig = guardSignature(slots);
    const slotsRef = useRef(slots);
    slotsRef.current = slots;
    const guards = useMemo(
        () =>
            slotsRef.current.flatMap((slot) => {
                const g = slot.guard;
                if (!g) return [];
                return [
                    {
                        id: slot.id,
                        tank: standMatrix(ground, g.tank.x, g.tank.z, g.tank.dx, g.tank.dz, new Matrix4(), { reach: 0.38 }),
                        gun: standMatrix(ground, g.gun.x, g.gun.z, g.gun.dx, g.gun.dz, new Matrix4(), { reach: 0.3 }),
                    },
                ];
            }),
        [sig, ground],
    );

    // Defenders at each pad's gate (layout.gateStands), standing while the guard does; they depend only on the pads.
    const pads = padSignature(slots);
    const sentries = useMemo(
        () =>
            slotsRef.current.flatMap((slot) =>
                gateStands(slot.kind).map((g) => {
                    const [x, z] = toFrame(slot.x, slot.z, slot.yaw, g.x * slot.scale, g.z * slot.scale);
                    const c = Math.cos(slot.yaw);
                    const s = Math.sin(slot.yaw);
                    return { id: slot.id, m: standMatrix(ground, x, z, g.dx * c + g.dz * s, -g.dx * s + g.dz * c, new Matrix4(), { reach: 0.05 }) };
                }),
            ),
        [pads, ground],
    );

    // Equipment left behind, askew where it was abandoned; it depends only on the pads and the pieces.
    // Cities where equipment was abandoned (Aleppo) carry theirs around the city, with no pad (yaw 0).
    const leftSig =
        slots.map((s) => (s.abandoned.length ? `${s.id}@${at(s)}~${s.yaw.toFixed(4)}x${s.scale}:${s.abandoned.length}/${s.switchAt}${s.retire[0]}` : '')).join('|') +
        '#' +
        leftovers.map((t) => `${t.id}@${at(t)}:${t.pieces.length}/${t.switchAt}:${t.pieces.map((p) => +p.fromSwitch).join('')}${t.retire[0]}`).join('|');
    const leftoversRef = useRef(leftovers);
    leftoversRef.current = leftovers;
    const left = useMemo(
        () =>
            [...slotsRef.current, ...leftoversRef.current.map((t) => ({ ...t, yaw: 0, scale: 1, abandoned: t.pieces }))].flatMap((slot) =>
                slot.abandoned.map((p) => {
                    const [x, z] = toFrame(slot.x, slot.z, slot.yaw, p.x * slot.scale, p.z * slot.scale);
                    const h = slot.yaw + p.heading;
                    const centre = new Vector3(slot.x, groundHeight(ground, slot.x, slot.z), slot.z);
                    return { kind: p.kind, fromSwitch: p.fromSwitch, switchAt: slot.switchAt, fading: slot.retire === 'fading', centre, m: standMatrix(ground, x, z, Math.sin(h), Math.cos(h), new Matrix4(), { reach: p.kind === 'tank' ? 0.38 : 0.3 }) };
                }),
            ),
        [leftSig, ground],
    );

    const byId = useMemo(() => new Map(slots.map((s) => [s.id, s])), [slots]);
    // What was last drawn: each slot's paint key, and which guards stood (1 per guard), so nothing is rebuilt per frame.
    const state = useRef({ standing: new Uint8Array(0), painted: new Map<string, number>(), left: 0, shrunk: new Map<string, number>() });
    const shrink = useMemo(() => ({ m: new Matrix4(), s: new Matrix4(), t: new Matrix4() }), []);
    const tint = useMemo(() => ({ a: new Color(), b: new Color() }), []);
    const kinds = useMemo(() => [bases, airbases], [bases, airbases]);
    useEffect(() => {
        state.current = { standing: new Uint8Array(guards.length), painted: new Map(), left: 0, shrunk: new Map() };
        invalidateShadows(3);
        // Read by scripts/shot.mjs-style checks: triangles in the draped position meshes.
        document.body.dataset.positionTris = String([...bases.layers, ...airbases.layers].reduce((n, l) => n + l.mesh.geometry.attributes.position.count / 3, 0));
    }, [bases.layers, airbases.layers, guards]);

    useFrame(() => {
        const t = clock.current;
        let shrinking = false;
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
                halos.set(slot.id, light);
                const key = paintKey(tint.a.getHex(), light);
                if (state.current.painted.get(slot.id) !== key) {
                    state.current.painted.set(slot.id, key);
                    paintSlot(layers, si, tint.a, light);
                }
                // A position captured last step makes way for its flag (design 6.1 item 10).
                if (slot.retire === 'fading') {
                    const k = fadeLeft(t);
                    if (state.current.shrunk.get(slot.id) !== k) {
                        state.current.shrunk.set(slot.id, k);
                        shrinkSlot(layers, si, k);
                        shrinking = true;
                    }
                }
            }
        }
        const glow = 0.7 + sky.night * 1.1;
        for (const { layers } of kinds)
            for (const l of layers) {
                if (l.role !== 'light') continue;
                const m = l.mesh.material as MeshBasicMaterial;
                let base = lampBase.current.get(m);
                if (!base) lampBase.current.set(m, (base = m.color.clone()));
                m.color.copy(base).multiplyScalar(glow);
            }
        let n = 0;
        let changed = false;
        const { standing: stood } = state.current;
        const regime = factionTint('regime');
        for (let gi = 0; gi < guards.length; gi++) {
            const g = guards[gi];
            const slot = byId.get(g.id);
            const up = slot && defended(slot, t) ? 1 : 0;
            if (stood[gi] !== up) {
                stood[gi] = up;
                changed = true;
            }
            if (!up) continue;
            tank.fleet.set(n, g.tank, regime);
            gun.fleet.set(n, g.gun, regime);
            n++;
        }
        let nt = n;
        let ng = n;
        for (const piece of left) {
            if (piece.fromSwitch && t < piece.switchAt) continue;
            let m = piece.m;
            if (piece.fading) {
                const k = fadeLeft(t);
                if (k <= 0.001) continue;
                const c = piece.centre;
                m = shrink.m.makeTranslation(-c.x, -c.y, -c.z).premultiply(shrink.s.makeScale(k, k, k)).premultiply(shrink.t.makeTranslation(c.x, c.y, c.z)).multiply(piece.m);
            }
            if (piece.kind === 'tank') tank.fleet.set(nt++, m, LEFT_PAINT);
            else gun.fleet.set(ng++, m, LEFT_PAINT);
        }
        if (left.length && (state.current.left !== nt + ng)) {
            state.current.left = nt + ng;
            changed = true;
        }
        tank.fleet.commit(nt);
        gun.fleet.commit(ng);
        let ns = 0;
        for (const st of sentries) {
            const slot = byId.get(st.id);
            if (slot && defended(slot, t)) sentry.fleet.set(ns++, st.m, regime);
        }
        sentry.fleet.commit(ns);
        if (changed || shrinking) invalidateShadows(2);
    });

    return (
        <group name="positions">
            {[...bases.layers, ...airbases.layers].map((l) => (
                <primitive key={l.mesh.uuid} object={l.mesh} />
            ))}
            {tank.element}
            {gun.element}
            {sentry.element}
            {halos.element}
        </group>
    );
}
