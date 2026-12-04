// The bases' flags and name tabs (the owner's 3 Dec request). Each drawn position has a metal mast inside a corner of
// its pad flying its holder's flag (flags.ts flagFor); at a capture the old flag comes down the mast and the new one
// goes up, on the slot's switch cue (flagState). Under the pad's near corner, a small printed tab with the position's name, in
// the city tabs' style but lighter; it joins the cities' declutter (TabLayer), where city tabs win. This file also
// publishes every pad's, guard's and gate guard's footprint (modelFootprints), so the declutter (labels.ts) pushes a
// city tab up or a base tab down (or sideways) off the models, or hides it; the models never move for a name.
//
// Draw calls: one instanced mesh for every mast and one for every cloth. The cloths read one canvas atlas drawn at
// startup (no image files) and wave in the vertex shader. Masts and flags grow with camera distance (flagScale),
// like the city pins, so they read from afar and stay miniature-sized up close. Nothing here casts into the baked
// shadow map. Instances are rewritten only when a flag moves or the scale steps, never allocated per frame.

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, type RefObject } from 'react';
import {
    CanvasTexture,
    CylinderGeometry,
    DoubleSide,
    DynamicDrawUsage,
    InstancedBufferAttribute,
    InstancedMesh,
    LinearMipmapLinearFilter,
    Matrix4,
    MeshStandardMaterial,
    PlaneGeometry,
    SRGBColorSpace,
    Vector3,
} from 'three';
import { atlasLayout, drawFlags, FLAG_IDS, flagFor, flagScale, flagState, tabLabel, type FlagId } from './flags';
import { footprintCorners } from './labels';
import { gateStands, PAD, padRect, toFrame, UNIT } from './layout';
import { groundHeight, type Ground } from './models';
import { PALETTE } from './palette';
import type { PositionSlot } from './Positions';
import { modelFootprints, useTabs, type TabSpec } from './TabLayer';

const CAPACITY = 24;
/** Mast height, the cloth's size (2:3) and the lowest the cloth comes, at scale 1 (scene units). */
const MAST_H = 0.56;
const CLOTH_W = 0.3;
const CLOTH_H = 0.2;
const FOOT = 0.05;
/**
 * Where the mast may stand in the pad's own frame (measured from base.glb / airbase.glb LOD0, 2026-12-03): the base's
 * two corners without a watch tower (the towers stand at (0.6, -0.5) and (-0.6, 0.5), the radio mast at (0, -0.4)),
 * the airbase's hangar-side ends (its runway is on +X), set in from the edge. Of the two, the one farther from the
 * viewer (smaller world z: the camera leans over the table from the south), so the cloth flies over the pad's back.
 */
const MAST_AT: Record<PositionSlot['kind'], [number, number][]> = {
    base: [
        [0.6, 0.5],
        [-0.6, -0.5],
    ],
    airport: [
        [-0.5, -1.45],
        [-0.5, 1.45],
    ],
};
/**
 * The name tab hangs under the pad's corner nearest the viewer, on the ground: it labels the pad from below like a
 * map label, and covers neither the pad nor its guard (which stand on the pad's axis, front and back).
 */
const PAD_CORNERS: Record<PositionSlot['kind'], [number, number][]> = {
    base: [
        [PAD.base.minX, PAD.base.minZ],
        [PAD.base.maxX, PAD.base.minZ],
        [PAD.base.minX, PAD.base.maxZ],
        [PAD.base.maxX, PAD.base.maxZ],
    ],
    airport: [
        [PAD.airport.minX, PAD.airport.minZ],
        [PAD.airport.maxX, PAD.airport.minZ],
        [PAD.airport.minX, PAD.airport.maxZ],
        [PAD.airport.maxX, PAD.airport.maxZ],
    ],
};
const pick = (s: PositionSlot, list: [number, number][], better: (z: number, best: number) => boolean): [number, number] => {
    let best: [number, number] = toFrame(s.x, s.z, s.yaw, list[0][0] * s.scale, list[0][1] * s.scale);
    for (const [lx, lz] of list.slice(1)) {
        const w = toFrame(s.x, s.z, s.yaw, lx * s.scale, lz * s.scale);
        if (better(w[1], best[1])) best = w;
    }
    return best;
};
/** Declutter rank of a base tab: after every city (ranks 1-3); a captured base's quiet name gives way first. */
const TAB_RANK = 10;
const QUIET_RANK = 20;
/** A base that changes hands this step (the step's card names it): its name is placed before every other base's. */
const SUBJECT_RANK = 5;
/**
 * A captured base that is only its flag (design 6.1 item 10): a smaller flag on the spot itself, and its name a little
 * nearer the viewer, below the flag.
 */
const LONE_FLAG = 0.75;
const LONE_TAB_Z = 0.22;
/**
 * Heights of the models the names keep off (LOD0 bounds of base.glb, airbase.glb, t72.glb, artillery.glb and
 * guard.glb, 2026-12-04), and a gate sentry's footprint.
 */
const MODEL_H = { base: 0.42, airport: 0.27, tank: 0.25, gun: 0.16, sentry: 0.2 } as const;
const SENTRY = { minX: -0.04, maxX: 0.04, minZ: -0.03, maxZ: 0.13 };

/** The flags drawn once into a canvas, one 3:2 cell each (flags.ts atlasLayout). */
function buildAtlas() {
    const layout = atlasLayout(FLAG_IDS.length, 192, 128, 4);
    const c = document.createElement('canvas');
    c.width = layout.width;
    c.height = layout.height;
    const g = c.getContext('2d')!;
    drawFlags(g, layout);
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    t.minFilter = LinearMipmapLinearFilter;
    return { texture: t, cells: layout.cells };
}

const WAVE_GLSL = /* glsl */ `
attribute vec4 aUv;
uniform float uTime;
uniform float uAmp;
// The cloth's sideways offset at x (0 at the mast, growing toward the fly end), and its slope.
float clothPhase(float x) { return x * 26.0 - uTime * 4.2 + instanceMatrix[3].x * 3.1 + instanceMatrix[3].z * 1.7; }
float clothWave(float x) { return sin(clothPhase(x)) * uAmp * (x / ${CLOTH_W.toFixed(3)}); }
float clothSlope(float x) { return cos(clothPhase(x)) * 26.0 * uAmp * (x / ${CLOTH_W.toFixed(3)}) + sin(clothPhase(x)) * uAmp / ${CLOTH_W.toFixed(3)}; }
`;

function clothMaterial(texture: CanvasTexture) {
    const m = new MeshStandardMaterial({ map: texture, roughness: 0.85, metalness: 0, side: DoubleSide, name: 'flag' });
    const uniforms = { uTime: { value: 0 }, uAmp: { value: 0.012 } };
    m.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', `#include <common>\n${WAVE_GLSL}`)
            .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = mix(aUv.xy, aUv.zw, uv);')
            .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(vec3(-clothSlope(position.x), 0.0, 1.0));')
            .replace(
                '#include <begin_vertex>',
                'vec3 transformed = position;\ntransformed.z += clothWave(position.x);\ntransformed.y -= 0.12 * position.x * position.x / ' + CLOTH_W.toFixed(3) + ';',
            );
    };
    m.customProgramCacheKey = () => 'flag-cloth';
    return { material: m, uniforms };
}

export function Flags({ slots, ground, clock, focus, reduced }: { slots: PositionSlot[]; ground: Ground; clock: RefObject<number>; focus?: Vector3; reduced: boolean }) {
    const camera = useThree((s) => s.camera);
    const atlas = useMemo(buildAtlas, []);
    const meshes = useMemo(() => {
        const mastGeo = new CylinderGeometry(0.011, 0.014, 1, 6, 1);
        mastGeo.translate(0, 0.5, 0);
        const masts = new InstancedMesh(mastGeo, new MeshStandardMaterial({ color: PALETTE.gunmetal, metalness: 0.85, roughness: 0.38, name: 'mast' }), CAPACITY);
        const clothGeo = new PlaneGeometry(CLOTH_W, CLOTH_H, 10, 2);
        // The hoist edge on the mast (x = 0), the top edge at the attachment point (y = 0).
        clothGeo.translate(CLOTH_W / 2, -CLOTH_H / 2, 0);
        const cloth = clothMaterial(atlas.texture);
        const cloths = new InstancedMesh(clothGeo, cloth.material, CAPACITY);
        const uv = new InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4);
        uv.setUsage(DynamicDrawUsage);
        clothGeo.setAttribute('aUv', uv);
        for (const im of [masts, cloths]) {
            im.instanceMatrix.setUsage(DynamicDrawUsage);
            im.count = 0;
            im.frustumCulled = false;
            im.castShadow = false;
            im.receiveShadow = true;
        }
        masts.name = 'flags:masts';
        cloths.name = 'flags:cloths';
        return { masts, cloths, uv, uniforms: cloth.uniforms };
    }, [atlas]);
    useEffect(
        () => () => {
            for (const im of [meshes.masts, meshes.cloths]) {
                im.geometry.dispose();
                (im.material as MeshStandardMaterial).dispose();
                im.dispose();
            }
            atlas.texture.dispose();
        },
        [meshes, atlas],
    );

    // Where each mast and name tab stand (world), from the slot's pad; only changes when the pads move.
    const feet = useMemo(
        () =>
            slots.slice(0, CAPACITY).map((s) => {
                if (s.retire === 'gone') {
                    const tz = s.z + LONE_TAB_Z;
                    return { x: s.x, z: s.z, y: groundHeight(ground, s.x, s.z) + 0.004, tab: [s.x, groundHeight(ground, s.x, tz), tz] as [number, number, number], lone: true };
                }
                const [x, z] = pick(s, MAST_AT[s.kind], (z, best) => z < best);
                const [tx, tz] = pick(s, PAD_CORNERS[s.kind], (z, best) => z > best);
                return { x, z, y: groundHeight(ground, x, z) + 0.004, tab: [tx, groundHeight(ground, tx, tz), tz] as [number, number, number], lone: false };
            }),
        [slots, ground],
    );
    // The name tabs (TabLayer): each hangs under its pad's near corner (its top centre on the anchor, see
    // .city-tab--base); a captured base's quiet name gives way first.
    const tabs = useMemo<TabSpec[]>(
        () =>
            feet.map((f, i) => ({
                id: `base:${slots[i].id}`,
                text: tabLabel(slots[i].after ?? slots[i].before),
                className: f.lone ? 'city-tab city-tab--base city-tab--quiet' : 'city-tab city-tab--base',
                rank: f.lone ? QUIET_RANK : slots[i].before !== slots[i].after ? SUBJECT_RANK : TAB_RANK,
                push: 1,
                owner: slots[i].id,
                anchor: new Vector3(...f.tab),
            })),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [feet],
    );
    useTabs(tabs);
    // The models the names must keep off (the declutter in TabLayer.tsx): each pad, its guard and its gate sentries.
    useEffect(() => {
        modelFootprints.current = slots.flatMap((s) => {
            if (s.retire === 'gone') return [];
            const y = groundHeight(ground, s.x, s.z);
            const boxes = [{ owner: s.id, host: true, corners: footprintCorners(s.x, s.z, s.yaw, padRect(s.kind, s.scale), y, MODEL_H[s.kind] * s.scale) }];
            if (s.guard)
                for (const [unit, st] of [
                    ['tank', s.guard.tank],
                    ['gun', s.guard.gun],
                ] as const)
                    boxes.push({ owner: s.id, host: false, corners: footprintCorners(st.x, st.z, Math.atan2(st.dx, st.dz), UNIT[unit], groundHeight(ground, st.x, st.z), MODEL_H[unit]) });
            for (const g of gateStands(s.kind)) {
                const [x, z] = toFrame(s.x, s.z, s.yaw, g.x * s.scale, g.z * s.scale);
                boxes.push({ owner: s.id, host: false, corners: footprintCorners(x, z, 0, SENTRY, groundHeight(ground, x, z), MODEL_H.sentry) });
            }
            return boxes;
        });
        return () => {
            modelFootprints.current = [];
        };
    }, [slots, ground]);
    // What was last written per mast: the cloth's flag (index, -1 none) and hoist, and the scale.
    const last = useMemo(() => ({ flag: new Int8Array(CAPACITY).fill(-2), hoist: new Float32Array(CAPACITY).fill(-1), scale: 0 }), [feet]);
    const m = useMemo(() => new Matrix4(), []);

    useFrame((state) => {
        const t = clock.current;
        const s = flagScale(focus ? camera.position.distanceTo(focus) : 150);
        const rescale = s !== last.scale;
        if (rescale) last.scale = s;
        meshes.uniforms.uTime.value = reduced ? 0 : state.clock.elapsedTime;
        const { masts, cloths, uv } = meshes;
        let moved = false;
        for (let i = 0; i < feet.length; i++) {
            const slot = slots[i];
            const f = feet[i];
            const before = flagFor(slot.before?.actor);
            const after = flagFor(slot.after?.actor);
            const st = slot.before === slot.after || before === after ? null : flagState(t, slot.switchAt, slot.switchDur);
            const id: FlagId | null = st && st.show === 'old' ? before : after;
            const hoist = st ? st.hoist : 1;
            const fi = id ? FLAG_IDS.indexOf(id) : -1;
            if (!rescale && last.flag[i] === fi && Math.abs(last.hoist[i] - hoist) < 1e-4) continue;
            moved = true;
            const sf = f.lone ? s * LONE_FLAG : s;
            if (rescale || last.flag[i] === -2) {
                m.makeScale(sf, MAST_H * sf, sf).setPosition(f.x, f.y, f.z);
                masts.setMatrixAt(i, m);
            }
            last.flag[i] = fi;
            last.hoist[i] = hoist;
            const top = FOOT + CLOTH_H + hoist * (MAST_H - 0.015 - FOOT - CLOTH_H);
            const k = fi < 0 ? 0 : sf;
            m.makeScale(k, k, k).setPosition(f.x + 0.012 * sf, f.y + top * sf, f.z);
            cloths.setMatrixAt(i, m);
            if (fi >= 0) {
                const c = atlas.cells[fi];
                uv.setXYZW(i, c.u0, c.v0, c.u1, c.v1);
            }
        }
        if (masts.count !== feet.length) {
            masts.count = cloths.count = feet.length;
            moved = true;
        }
        if (moved) {
            masts.instanceMatrix.needsUpdate = true;
            cloths.instanceMatrix.needsUpdate = true;
            uv.needsUpdate = true;
        }
    });

    return (
        <group name="flags">
            <primitive object={meshes.masts} />
            <primitive object={meshes.cloths} />
        </group>
    );
}
