// Impacts of drone strikes and sourced air strikes and shelling (spec 5.3): a short flash, a dust puff thrown out
// over the ground, then a little smoke that thins out within a few seconds. One draw call: the flash is additive and
// dust and smoke are ordinary blended puffs, both through premultiplied alpha (a particle with alpha 0 adds light).
// Aimed at the position's slot when the target is a position. No camera shake. Not drawn with reduced motion (the
// choreographer then emits no drones or events).

import { useMemo, type RefObject } from 'react';
import { BufferAttribute, BufferGeometry, Color, CustomBlending, OneFactor, OneMinusSrcAlphaFactor, Points, ShaderMaterial } from 'three';
import type { EventKind } from '../data/types';
import { hash01 } from './fxPlans';
import { share, useDisposeFx, useFxUniforms } from './gpu';
import { groundHeight, type Ground } from '../scene/ground';

export interface ImpactPlan {
    x: number;
    z: number;
    /** Clock time of the (first) hit. */
    at: number;
    kind: EventKind;
}

/** Hits per impact: a drone is one hit; an air strike two bombs; shelling a short salvo. */
const HITS: Record<EventKind, { n: number; spread: number; gap: number }> = {
    drone: { n: 1, spread: 0, gap: 0 },
    airstrike: { n: 2, spread: 0.35, gap: 180 },
    shelling: { n: 3, spread: 0.6, gap: 260 },
    raid: { n: 1, spread: 0, gap: 0 },
};
const FLASH = 2;
const DUST = 34;
const SMOKE = 26;

const VERT = /* glsl */ `
uniform float uTime;
uniform float uScale;
uniform vec2 uWind;
attribute vec3 aSeed;
attribute vec2 aHit; // kind (0 flash, 1 dust, 2 smoke), hit time
varying float vAlpha;
varying float vKind;
varying float vSeed;
void main() {
    float local = uTime - aHit.y;
    float kind = aHit.x;
    vec3 p = position;
    float size = 0.0;
    float alpha = 0.0;
    if (kind < 0.5) {
        float k = local / (200.0 + 120.0 * aSeed.y);
        size = mix(0.3, 0.75, sqrt(clamp(k, 0.0, 1.0))) * (0.7 + 0.5 * aSeed.z);
        p.y += 0.15 + 0.2 * k;
        alpha = step(0.0, local) * pow(max(1.0 - k, 0.0), 2.0);
    } else if (kind < 1.5) {
        float k = local / (1300.0 + 600.0 * aSeed.y);
        float a = aSeed.x * 6.2832;
        float out_ = (1.0 - pow(max(1.0 - k, 0.0), 3.0)) * (0.22 + 0.36 * aSeed.z);
        p += vec3(cos(a) * out_, 0.05 + k * (0.15 + 0.35 * aSeed.y), sin(a) * out_);
        size = mix(0.1, 0.42, sqrt(clamp(k, 0.0, 1.0)));
        alpha = step(0.0, local) * step(k, 1.0) * 0.6 * pow(max(1.0 - k, 0.0), 1.5) * smoothstep(0.0, 0.05, k);
    } else {
        // A short-lived column: puffs keep leaving for a few seconds, ever thinner.
        float life = 2600.0 + 900.0 * aSeed.y;
        float n = local / life + aSeed.x - 1.0;
        float age = fract(n);
        float strength = 1.0 - smoothstep(600.0, 4800.0, local);
        float a = aSeed.x * 6.2832 + age * 2.0;
        float spread = sqrt(age) * (0.12 + 0.18 * aSeed.z);
        p += vec3(cos(a) * spread + uWind.x * age * age * 1.2, 0.1 + age * (1.2 + 0.6 * aSeed.z), sin(a) * spread + uWind.y * age * age * 1.2);
        size = mix(0.25, 1.0, sqrt(age)) * (0.8 + 0.4 * aSeed.y);
        alpha = step(0.0, n) * strength * 0.5 * pow(1.0 - age, 1.4) * smoothstep(0.0, 0.08, age);
    }
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = alpha > 0.004 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = size * uScale / -mv.z;
    vAlpha = alpha;
    vKind = kind;
    vSeed = aSeed.y;
}`;

const FRAG = /* glsl */ `
uniform vec3 uFlash;
uniform vec3 uDust;
uniform vec3 uSmoke;
varying float vAlpha;
varying float vKind;
varying float vSeed;
void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r = length(c) * 2.0;
    vec4 o;
    if (vKind < 0.5) {
        float a = pow(max(1.0 - r, 0.0), 1.6) * vAlpha;
        if (a < 0.004) discard;
        o = vec4(uFlash * a, 0.0); // additive
    } else {
        float lump = 0.14 * sin(atan(c.y, c.x) * 5.0 + vSeed * 31.0);
        float a = smoothstep(1.0, 0.15, r + lump) * vAlpha;
        if (a < 0.004) discard;
        o = vec4((vKind < 1.5 ? uDust : uSmoke) * a, a); // premultiplied
    }
    gl_FragColor = o;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`;

export function Impact({ plans, ground, low, clock }: { plans: ImpactPlan[]; ground: Ground; low: boolean; clock: RefObject<number> }) {
    const counts = useMemo(() => ({ flash: share(FLASH, low), dust: share(DUST, low), smoke: share(SMOKE, low) }), [low]);
    const points = useMemo(() => {
        const hits = plans.flatMap((p, pi) => {
            const h = HITS[p.kind];
            return Array.from({ length: h.n }, (_, i) => {
                const a = hash01(pi, i, 41) * Math.PI * 2;
                const r = i === 0 ? 0 : h.spread * (0.5 + 0.5 * hash01(pi, i, 42));
                return { x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r, at: p.at + i * h.gap, id: pi * 7 + i };
            });
        });
        const per = counts.flash + counts.dust + counts.smoke;
        const n = hits.length * per;
        const pos = new Float32Array(n * 3);
        const seed = new Float32Array(n * 3);
        const hit = new Float32Array(n * 2);
        let k = 0;
        for (const h of hits) {
            const y = groundHeight(ground, h.x, h.z) + 0.03;
            const kinds = [...Array(counts.flash).fill(0), ...Array(counts.dust).fill(1), ...Array(counts.smoke).fill(2)];
            kinds.forEach((kind, i) => {
                const jitter = kind === 2 ? 0.12 : 0.04;
                const a = hash01(h.id, i, 43) * Math.PI * 2;
                const r = hash01(h.id, i, 44) * jitter;
                pos.set([h.x + Math.cos(a) * r, y, h.z + Math.sin(a) * r], k * 3);
                const sx = kind === 2 ? (i - counts.flash - counts.dust + hash01(h.id, i, 45)) / counts.smoke : hash01(h.id, i, 45);
                seed.set([sx, hash01(h.id, i, 46), hash01(h.id, i, 47)], k * 3);
                hit.set([kind, h.at], k * 2);
                k++;
            });
        }
        const g = new BufferGeometry();
        g.setAttribute('position', new BufferAttribute(pos, 3));
        g.setAttribute('aSeed', new BufferAttribute(seed, 3));
        g.setAttribute('aHit', new BufferAttribute(hit, 2));
        const m = new ShaderMaterial({
            vertexShader: VERT,
            fragmentShader: FRAG,
            uniforms: {
                uTime: { value: 0 },
                uScale: { value: 500 },
                uWind: { value: [0.55, 0.2] },
                uFlash: { value: new Color(6.0, 3.8, 1.5) },
                uDust: { value: new Color(0.17, 0.135, 0.095) },
                uSmoke: { value: new Color(0.06, 0.055, 0.05) },
            },
            transparent: true,
            depthWrite: false,
            blending: CustomBlending,
            blendSrc: OneFactor,
            blendDst: OneMinusSrcAlphaFactor,
        });
        const p = new Points(g, m);
        p.frustumCulled = false;
        p.renderOrder = 4;
        p.name = 'impacts';
        return p;
    }, [plans, counts, ground]);
    useFxUniforms(points.material as ShaderMaterial, clock);
    useDisposeFx(points.geometry, points.material as ShaderMaterial);
    if (!plans.length) return null;
    return <primitive object={points} />;
}
