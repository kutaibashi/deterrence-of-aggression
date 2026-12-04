// Smoke columns over burn-outs (spec 5.3, `fought`): a dark column rises from the burn-out cue, leans with the wind,
// and thins over the next three steps (fxPlans.smokeWeight, mirrored in the shader). One draw call: soft points with
// normal blending, so the smoke reads dark against the lit terrain. Not drawn with reduced motion.

import { useMemo, type RefObject } from 'react';
import { BufferAttribute, BufferGeometry, Color, NormalBlending, Points, ShaderMaterial } from 'three';
import { STEP_END_MS } from '../scene/plans';
import { hash01, SMOKE_FADE_STEPS } from './fxPlans';
import { share, useDisposeFx, useFxUniforms } from './gpu';
import { groundHeight, type Ground } from '../scene/ground';

export interface SmokePlan {
    x: number;
    z: number;
    /** Steps since its burn-out (0 = this step), and when it started rising in its own step's clock. */
    age: number;
    at: number;
}

const PUFFS = 160;
/** A column's age in older steps is counted on the plain step hold (a new day's longer hold only keeps it longer). */
const STEP_MS = STEP_END_MS;

const VERT = /* glsl */ `
uniform float uTime;
uniform float uScale;
uniform float uStepMs;
uniform float uFade;
uniform vec2 uWind;
attribute vec3 aSeed;
attribute vec2 aCol; // age in steps, start time in its own step
varying float vAlpha;
varying float vShade;
varying float vSeed;
float weight(float age, float t) {
    if (age < 0.5) return 1.0;
    return clamp(1.0 - (age - 1.0 + clamp(t / uStepMs, 0.0, 1.0)) / uFade, 0.0, 1.0);
}
void main() {
    // Time since the column started rising, counted across steps.
    float local = uTime - aCol.y + aCol.x * uStepMs;
    float life = 4600.0 + 1800.0 * aSeed.y;
    float n = local / life + aSeed.x - 1.0;
    float age = fract(n);
    float on = step(0.0, n) * weight(aCol.x, uTime);
    vec3 p = position;
    float rise = age * (3.6 + 1.6 * aSeed.z);
    float spread = age * (0.25 + 0.35 * aSeed.z);
    float a = aSeed.x * 6.2832 + age * 2.0;
    p += vec3(cos(a) * spread + uWind.x * age * age * 2.6, rise, sin(a) * spread + uWind.y * age * age * 2.6);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = on > 0.005 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = mix(0.3, 1.5, age) * (0.8 + 0.4 * aSeed.y) * uScale / -mv.z;
    vAlpha = on * pow(1.0 - age, 1.4) * smoothstep(0.0, 0.07, age);
    vShade = age;
    vSeed = aSeed.y;
}`;

const FRAG = /* glsl */ `
uniform vec3 uDark;
uniform vec3 uLight;
uniform float uOpacity;
varying float vAlpha;
varying float vShade;
varying float vSeed;
void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r = length(c) * 2.0;
    float lump = 0.14 * sin(atan(c.y, c.x) * 4.0 + vSeed * 29.0);
    float a = smoothstep(1.0, 0.1, r + lump) * vAlpha * uOpacity;
    if (a < 0.004) discard;
    // Darkest low in the column, greying as it rises and spreads.
    gl_FragColor = vec4(mix(uDark, uLight, smoothstep(0.1, 0.9, vShade)), a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`;

export function Smoke({ plans, ground, low, clock }: { plans: SmokePlan[]; ground: Ground; low: boolean; clock: RefObject<number> }) {
    const per = share(PUFFS, low);
    const points = useMemo(() => {
        const n = plans.length * per;
        const pos = new Float32Array(n * 3);
        const seed = new Float32Array(n * 3);
        const col = new Float32Array(n * 2);
        plans.forEach((s, si) => {
            const y = groundHeight(ground, s.x, s.z) + 0.15;
            for (let i = 0; i < per; i++) {
                const k = si * per + i;
                const a = hash01(si, i, 31) * Math.PI * 2;
                const r = Math.sqrt(hash01(si, i, 32)) * 0.28;
                pos.set([s.x + Math.cos(a) * r, y, s.z + Math.sin(a) * r], k * 3);
                // Evenly spread emission phases, so a fresh column builds up smoothly.
                seed.set([(i + hash01(si, i, 33)) / per, hash01(si, i, 34), hash01(si, i, 35)], k * 3);
                col.set([s.age, s.at], k * 2);
            }
        });
        const g = new BufferGeometry();
        g.setAttribute('position', new BufferAttribute(pos, 3));
        g.setAttribute('aSeed', new BufferAttribute(seed, 3));
        g.setAttribute('aCol', new BufferAttribute(col, 2));
        const m = new ShaderMaterial({
            vertexShader: VERT,
            fragmentShader: FRAG,
            uniforms: {
                uTime: { value: 0 },
                uScale: { value: 500 },
                uStepMs: { value: STEP_MS },
                uFade: { value: SMOKE_FADE_STEPS },
                // A light wind towards the east-south-east, the same everywhere on the table.
                uWind: { value: [0.55, 0.2] },
                uDark: { value: new Color(0.035, 0.032, 0.03) },
                uLight: { value: new Color(0.16, 0.15, 0.14) },
                uOpacity: { value: 0.78 },
            },
            transparent: true,
            depthWrite: false,
            blending: NormalBlending,
        });
        const p = new Points(g, m);
        p.frustumCulled = false;
        p.renderOrder = 4;
        p.name = 'smoke';
        return p;
    }, [plans, per, ground]);
    useFxUniforms(points.material as ShaderMaterial, clock);
    useDisposeFx(points.geometry, points.material as ShaderMaterial);
    if (!plans.length) return null;
    return <primitive object={points} />;
}
