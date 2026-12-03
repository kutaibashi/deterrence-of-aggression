// Tracers and muzzle flashes along the edge being fought for (spec 5.3, `fought`): short bright streaks crossing the
// front line both ways in bursts, with a flash where each round leaves. Drawn only for the choreographer's `tracers`
// actions, which come only from liberated fought captures (fighting only between liberated and regime, spec 5.3.1).
// Two draw calls: the streaks (instanced camera-facing ribbons) and the flashes (points). Emissive (HDR) colours, so
// the high tier's bloom picks them up and nothing else.

import { useMemo, type RefObject } from 'react';
import {
    AdditiveBlending,
    BufferAttribute,
    BufferGeometry,
    DoubleSide,
    InstancedBufferAttribute,
    InstancedBufferGeometry,
    Points,
    Mesh,
    ShaderMaterial,
    Vector3,
} from 'three';
import { HASH_GLSL, useDisposeFx, useFxUniforms } from './gpu';

export interface TracerPlan {
    /** World positions (on the ground, slightly lifted) where each round leaves and where it ends. */
    lanes: { from: [number, number, number]; to: [number, number, number]; phase: number; period: number }[];
    /** Clock window of the firing (ms). */
    at: number;
    dur: number;
}

/** Shared timing logic: firing cycle, burst gate and window envelope for one lane. */
const TIMING_GLSL = /* glsl */ `
uniform float uTime;
attribute vec4 aTiming; // window start, window end, phase 0..1, period ms
attribute float aSeed;
${HASH_GLSL}
// x: 0..1 progress of the round in flight (>1 when it has landed), y: ms since it left, z: visibility 0..1
vec3 lane() {
    float period = aTiming.w;
    float local = uTime - aTiming.x + aTiming.z * period;
    float cyc = floor(local / period);
    float since = local - cyc * period;
    float k = since / (period * 0.55);
    float win = step(aTiming.x, uTime) * smoothstep(aTiming.x, aTiming.x + 120.0, uTime) * (1.0 - smoothstep(aTiming.y - 350.0, aTiming.y, uTime));
    // Bursts: about a third of the cycles are pauses.
    float burst = step(0.32, hash1(cyc * 1.731 + aSeed * 97.0));
    return vec3(k, since, win * burst);
}
`;

const STREAK_VERT = /* glsl */ `
${TIMING_GLSL}
uniform float uLen;
uniform float uWidth;
attribute vec3 aFrom;
attribute vec3 aTo;
varying float vAlong;
varying float vAlpha;
void main() {
    vec3 l = lane();
    float k = clamp(l.x, 0.0, 1.0);
    float vis = l.z * step(l.x, 1.0);
    vec3 d = aTo - aFrom;
    float len = length(d);
    vec3 dir = d / max(len, 1e-4);
    vec3 head = aFrom + d * k;
    head.y += sin(k * 3.14159) * 0.05 * len;
    float tail = min(uLen, len * k + 1e-3);
    vec3 p = head - dir * tail * (1.0 - position.x);
    vec3 view = normalize(cameraPosition - p);
    vec3 side = normalize(cross(dir, view));
    p += side * position.y * uWidth * (0.35 + 0.65 * position.x);
    vAlong = position.x;
    vAlpha = vis;
    gl_Position = vis > 0.0 ? projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const STREAK_FRAG = /* glsl */ `
uniform vec3 uHot;
uniform vec3 uTail;
varying float vAlong;
varying float vAlpha;
void main() {
    vec3 c = mix(uTail, uHot, vAlong * vAlong);
    gl_FragColor = vec4(c, vAlpha * (0.2 + 0.8 * vAlong));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`;

const FLASH_VERT = /* glsl */ `
${TIMING_GLSL}
uniform float uScale;
uniform float uSize;
varying float vAlpha;
void main() {
    vec3 l = lane();
    float f = l.z * (1.0 - smoothstep(0.0, 70.0, l.y));
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = f > 0.01 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = uSize * (0.7 + 0.6 * hash1(aSeed * 13.0 + floor(l.y))) * uScale / -mv.z;
    vAlpha = f;
}`;

const FLASH_FRAG = /* glsl */ `
uniform vec3 uHot;
varying float vAlpha;
void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r = length(c) * 2.0;
    // A small four-point star: bright core, short spikes.
    float star = max(1.0 - r, 0.0);
    star = star * star + 0.6 * max(0.0, 1.0 - abs(c.x) * 16.0) * max(0.0, 1.0 - r) + 0.6 * max(0.0, 1.0 - abs(c.y) * 16.0) * max(0.0, 1.0 - r);
    float a = star * vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(uHot, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`;

const HOT = new Vector3(7.0, 4.6, 1.7);
const TAIL = new Vector3(2.4, 0.55, 0.08);

export function Tracers({ plans, clock }: { plans: TracerPlan[]; clock: RefObject<number> }) {
    const n = plans.reduce((s, p) => s + p.lanes.length, 0);
    const lanes = useMemo(() => {
        const from = new Float32Array(n * 3);
        const to = new Float32Array(n * 3);
        const timing = new Float32Array(n * 4);
        const seed = new Float32Array(n);
        let i = 0;
        for (const p of plans)
            for (const l of p.lanes) {
                from.set(l.from, i * 3);
                to.set(l.to, i * 3);
                timing.set([p.at, p.at + p.dur, l.phase, l.period], i * 4);
                seed[i] = (i * 0.618034) % 1;
                i++;
            }
        return { from, to, timing, seed };
    }, [plans, n]);

    const streaks = useMemo(() => {
        const g = new InstancedBufferGeometry();
        g.setAttribute('position', new BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0]), 3));
        g.setIndex([0, 1, 2, 2, 1, 3]);
        g.setAttribute('aFrom', new InstancedBufferAttribute(lanes.from, 3));
        g.setAttribute('aTo', new InstancedBufferAttribute(lanes.to, 3));
        g.setAttribute('aTiming', new InstancedBufferAttribute(lanes.timing, 4));
        g.setAttribute('aSeed', new InstancedBufferAttribute(lanes.seed, 1));
        g.instanceCount = n;
        const m = new ShaderMaterial({
            vertexShader: STREAK_VERT,
            fragmentShader: STREAK_FRAG,
            uniforms: { uTime: { value: 0 }, uLen: { value: 0.34 }, uWidth: { value: 0.03 }, uHot: { value: HOT }, uTail: { value: TAIL } },
            // The ribbon's winding depends on the view, so draw both faces.
            side: DoubleSide,
            transparent: true,
            depthWrite: false,
            blending: AdditiveBlending,
        });
        const mesh = new Mesh(g, m);
        mesh.frustumCulled = false;
        mesh.renderOrder = 3;
        mesh.name = 'tracers';
        return mesh;
    }, [lanes, n]);

    const flashes = useMemo(() => {
        const g = new BufferGeometry();
        g.setAttribute('position', new BufferAttribute(lanes.from, 3));
        g.setAttribute('aTiming', new BufferAttribute(lanes.timing, 4));
        g.setAttribute('aSeed', new BufferAttribute(lanes.seed, 1));
        const m = new ShaderMaterial({
            vertexShader: FLASH_VERT,
            fragmentShader: FLASH_FRAG,
            uniforms: { uTime: { value: 0 }, uScale: { value: 500 }, uSize: { value: 0.2 }, uHot: { value: HOT } },
            transparent: true,
            depthWrite: false,
            blending: AdditiveBlending,
        });
        const p = new Points(g, m);
        p.frustumCulled = false;
        p.renderOrder = 3;
        p.name = 'muzzle-flashes';
        return p;
    }, [lanes]);

    useFxUniforms(streaks.material as ShaderMaterial, clock);
    useFxUniforms(flashes.material as ShaderMaterial, clock);
    useDisposeFx(streaks.geometry, streaks.material as ShaderMaterial);
    useDisposeFx(flashes.geometry, flashes.material as ShaderMaterial);

    if (n === 0) return null;
    return (
        <>
            <primitive object={streaks} />
            <primitive object={flashes} />
        </>
    );
}
