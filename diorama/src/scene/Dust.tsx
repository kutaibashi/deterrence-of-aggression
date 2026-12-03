// Dust behind moving columns: soft sand puffs raised from each unit's tail on a fixed time grid, so the trail is a
// pure function of the step clock (a frozen ?t= frame draws the same dust). Puffs grow, rise a little and fade.
// Low tier: a third of the puffs. Not drawn with reduced motion (the Director leaves it out).

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, type RefObject } from 'react';
import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, NormalBlending, Points, ShaderMaterial, type PerspectiveCamera } from 'three';
import { unitPose, VEHICLE_SIZE, type ColumnPlan } from './Columns';
import { DUST_LIFE_MS, leaderSpeed, puffRange, PUFF_MS } from './fleet';
import { groundHeight, type Ground } from './models';
import { PALETTE } from './palette';
import type { Tier } from './Room';

const MAX_UNITS = 40;

const vertex = /* glsl */ `
attribute float aAge;
attribute float aStrength;
attribute float aSeed;
uniform float uScale;
varying float vAlpha;
varying float vSeed;
void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float size = mix(0.22, 0.85, sqrt(aAge)) * (0.8 + 0.4 * aSeed);
    gl_PointSize = size * uScale / -mv.z;
    vAlpha = aStrength * pow(1.0 - aAge, 1.5) * smoothstep(0.0, 0.06, aAge);
    vSeed = aSeed;
}`;

const fragment = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vAlpha;
varying float vSeed;
void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r = length(c) * 2.0;
    // A lumpy edge, different per puff.
    float lump = 0.12 * sin(atan(c.y, c.x) * 5.0 + vSeed * 31.0);
    float a = smoothstep(1.0, 0.15, r + lump) * vAlpha * uOpacity;
    if (a < 0.004) discard;
    gl_FragColor = vec4(uColor, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`;

const hash = (a: number, b: number, c: number) => {
    const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
    return s - Math.floor(s);
};

export function Dust({ columns, ground, tier, clock }: { columns: ColumnPlan[]; ground: Ground; tier: Tier; clock: RefObject<number> }) {
    const every = tier === 'high' ? PUFF_MS : PUFF_MS * 3;
    const capacity = MAX_UNITS * Math.ceil(DUST_LIFE_MS / every + 1);
    const camera = useThree((s) => s.camera) as PerspectiveCamera;
    const gl = useThree((s) => s.gl);
    const points = useMemo(() => {
        const g = new BufferGeometry();
        const attr = (size: number) => new BufferAttribute(new Float32Array(capacity * size), size).setUsage(DynamicDrawUsage);
        g.setAttribute('position', attr(3));
        g.setAttribute('aAge', attr(1));
        g.setAttribute('aStrength', attr(1));
        g.setAttribute('aSeed', attr(1));
        g.setDrawRange(0, 0);
        const m = new ShaderMaterial({
            vertexShader: vertex,
            fragmentShader: fragment,
            uniforms: {
                uScale: { value: 500 },
                // Sand in the lamp, a shade darker than the terrain so it reads over it.
                uColor: { value: new Color(PALETTE.sandLight).multiplyScalar(0.62) },
                uOpacity: { value: 0.55 },
            },
            transparent: true,
            depthWrite: false,
            blending: NormalBlending,
        });
        const p = new Points(g, m);
        p.frustumCulled = false;
        p.renderOrder = 2;
        p.name = 'dust';
        return p;
    }, [capacity]);
    useEffect(
        () => () => {
            points.geometry.dispose();
            (points.material as ShaderMaterial).dispose();
        },
        [points],
    );

    // Scratch reused every frame: the puff range and a unit's pose.
    const scratch = useMemo(() => ({ range: { lo: 0, hi: -1 }, pose: { x: 0, z: 0, dx: 0, dz: 0 } }), []);

    useFrame(() => {
        const t = clock.current;
        const g = points.geometry;
        const pos = g.attributes.position as BufferAttribute;
        const age = g.attributes.aAge as BufferAttribute;
        const strength = g.attributes.aStrength as BufferAttribute;
        const seed = g.attributes.aSeed as BufferAttribute;
        const { range, pose: p } = scratch;
        let n = 0;
        fill: for (let ci = 0; ci < columns.length; ci++) {
            const c = columns[ci];
            puffRange(t, c.at, c.dur, every, DUST_LIFE_MS, range);
            for (let ui = 0; ui < c.models.length; ui++) {
                // Fighters on foot raise no plume.
                if (c.models[ui] === 'walker') continue;
                const half = VEHICLE_SIZE[c.models[ui]]?.[0] ?? 0.25;
                for (let slot = range.hi; slot >= range.lo; slot--) {
                    if (n >= capacity) break fill;
                    const te = slot * every;
                    unitPose(c, ui, te, p);
                    const s = hash(ci, ui, te);
                    const k = (t - te) / DUST_LIFE_MS;
                    const side = (hash(ui, te, ci) - 0.5) * 0.25;
                    const back = half + 0.05 + k * 0.25;
                    const x = p.x - p.dx * back - p.dz * side;
                    const z = p.z - p.dz * back + p.dx * side;
                    pos.setXYZ(n, x, groundHeight(ground, x, z) + 0.06 + k * 0.32, z);
                    age.setX(n, k);
                    strength.setX(n, 0.35 + 0.65 * leaderSpeed(te, c.at, c.dur));
                    seed.setX(n, s);
                    n++;
                }
            }
        }
        g.setDrawRange(0, n);
        pos.needsUpdate = true;
        age.needsUpdate = true;
        strength.needsUpdate = true;
        seed.needsUpdate = true;
        const m = points.material as ShaderMaterial;
        m.uniforms.uScale.value = gl.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
    });

    return <primitive object={points} />;
}
