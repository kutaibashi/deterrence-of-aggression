// Fire at a burn-out (spec 5.3, `fought`): the regime position there burns from the burn-out cue to the end of the
// step, a few flame clusters over its pad, then the smoke column (Smoke.tsx) carries on. One draw call: flame points,
// emissive (HDR) so the high tier's bloom makes them glow. Only the choreographer's `burnout` actions, which come only
// from liberated fought captures (spec 5.3.1).

import { useMemo, type RefObject } from 'react';
import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial } from 'three';
import { hash01 } from './fxPlans';
import { HASH_GLSL, share, useDisposeFx, useFxUniforms } from './gpu';
import { groundHeight, type Ground } from '../scene/ground';

export interface FirePlan {
    /** World x, z of the burning position (its slot when it is one). */
    x: number;
    z: number;
    /** Clock window (ms): flames rise from `at`, die out by `end`. */
    at: number;
    end: number;
}

const FLAMES = 150;
const CLUSTERS = 4;

const VERT = /* glsl */ `
uniform float uTime;
uniform float uScale;
attribute vec3 aSeed;
attribute vec2 aWindow;
varying float vHeat;
varying float vAlpha;
${HASH_GLSL}
void main() {
    float local = uTime - aWindow.x;
    float life = 600.0 + 520.0 * aSeed.y;
    float age = fract(local / life + aSeed.x);
    float env = smoothstep(0.0, 450.0, local) * (1.0 - smoothstep(aWindow.y - aWindow.x - 900.0, aWindow.y - aWindow.x, local));
    vec3 p = position;
    p.y += age * (0.3 + 0.4 * aSeed.z);
    p.x += sin(aSeed.x * 40.0 + uTime * 0.004) * 0.05 * age;
    p.z += cos(aSeed.y * 40.0 + uTime * 0.005) * 0.05 * age;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float on = step(0.0, local) * env;
    gl_Position = on > 0.01 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = (0.22 - 0.16 * age) * (0.7 + 0.6 * aSeed.z) * (0.55 + 0.45 * env) * uScale / -mv.z;
    vHeat = 1.0 - age;
    vAlpha = on * smoothstep(0.0, 0.08, age) * (1.0 - age) * 0.8;
}`;

const FRAG = /* glsl */ `
varying float vHeat;
varying float vAlpha;
void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float a = smoothstep(1.0, 0.0, r) * vAlpha;
    if (a < 0.01) discard;
    vec3 c = mix(vec3(0.9, 0.13, 0.015), vec3(3.0, 1.35, 0.3), vHeat * vHeat);
    gl_FragColor = vec4(c, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`;

export function Fire({ plans, ground, low, clock }: { plans: FirePlan[]; ground: Ground; low: boolean; clock: RefObject<number> }) {
    const per = share(FLAMES, low);
    const points = useMemo(() => {
        const n = plans.length * per;
        const pos = new Float32Array(n * 3);
        const seed = new Float32Array(n * 3);
        const win = new Float32Array(n * 2);
        plans.forEach((f, fi) => {
            // A few burning spots over the pad (buildings, vehicles), each a tight cluster of flames.
            const spots = Array.from({ length: CLUSTERS }, (_, c) => {
                const a = hash01(fi, c, 11) * Math.PI * 2;
                const r = c === 0 ? 0 : 0.2 + 0.35 * hash01(fi, c, 12);
                return [f.x + Math.cos(a) * r, f.z + Math.sin(a) * r, c === 0 ? 1.4 : 0.7 + 0.5 * hash01(fi, c, 13)];
            });
            for (let i = 0; i < per; i++) {
                const k = fi * per + i;
                const s = spots[i % CLUSTERS];
                const a = hash01(fi, i, 21) * Math.PI * 2;
                const r = Math.sqrt(hash01(fi, i, 22)) * 0.12 * s[2];
                const x = s[0] + Math.cos(a) * r;
                const z = s[1] + Math.sin(a) * r;
                pos.set([x, groundHeight(ground, x, z) + 0.04, z], k * 3);
                seed.set([hash01(fi, i, 23), hash01(fi, i, 24), hash01(fi, i, 25) * s[2] * 0.8], k * 3);
                win.set([f.at, f.end], k * 2);
            }
        });
        const g = new BufferGeometry();
        g.setAttribute('position', new BufferAttribute(pos, 3));
        g.setAttribute('aSeed', new BufferAttribute(seed, 3));
        g.setAttribute('aWindow', new BufferAttribute(win, 2));
        const m = new ShaderMaterial({
            vertexShader: VERT,
            fragmentShader: FRAG,
            uniforms: { uTime: { value: 0 }, uScale: { value: 500 } },
            transparent: true,
            depthWrite: false,
            blending: AdditiveBlending,
        });
        const p = new Points(g, m);
        p.frustumCulled = false;
        p.renderOrder = 3;
        p.name = 'fire';
        return p;
    }, [plans, per, ground]);
    useFxUniforms(points.material as ShaderMaterial, clock);
    useDisposeFx(points.geometry, points.material as ShaderMaterial);
    if (!plans.length) return null;
    return <primitive object={points} />;
}
