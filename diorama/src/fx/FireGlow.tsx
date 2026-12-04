// The warm light a burning place throws on the ground around it after dark (fxPlans glowSites / glowLevel): this
// step's fires and the earlier steps' burnt places still smoking. One draw call: a soft additive disc lying on the
// relief at each site, no lights. Nothing is drawn by day (sky.night), the flicker holds still with reduced motion,
// and the low tier draws smaller discs. Levels are a handful of floats written per frame; nothing is allocated.

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, type RefObject } from 'react';
import { AdditiveBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, ShaderMaterial } from 'three';
import { glowLevel, type GlowSite } from './fxPlans';
import { groundHeight, type Ground } from '../scene/ground';
import { sky } from '../scene/sky';

/** Radius of the glow on the ground (world units; a base's pad is about 1.4 across), by tier. */
const RADIUS = { high: 2.2, low: 1.7 };

const VERT = /* glsl */ `
attribute float aLevel;
varying float vLevel;
varying vec2 vUv;
void main() {
    vLevel = aLevel;
    vUv = uv;
    gl_Position = aLevel > 0.001 ? projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const FRAG = /* glsl */ `
varying float vLevel;
varying vec2 vUv;
void main() {
    float r = length(vUv - 0.5) * 2.0;
    float a = pow(max(1.0 - r, 0.0), 2.0) * vLevel;
    gl_FragColor = vec4(vec3(1.0, 0.46, 0.14) * 1.8 * a, a);
}`;

export function FireGlow({ sites, ground, low, reduced, clock }: { sites: GlowSite[]; ground: Ground; low: boolean; reduced: boolean; clock: RefObject<number> }) {
    const mesh = useMemo(() => {
        const n = Math.max(sites.length, 1);
        const geo = new PlaneGeometry(1, 1);
        geo.rotateX(-Math.PI / 2);
        const level = new InstancedBufferAttribute(new Float32Array(n), 1);
        level.setUsage(DynamicDrawUsage);
        geo.setAttribute('aLevel', level);
        const mat = new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: AdditiveBlending });
        const im = new InstancedMesh(geo, mat, n);
        im.count = sites.length;
        im.frustumCulled = false;
        im.renderOrder = 2;
        im.name = 'fire-glow';
        const r = low ? RADIUS.low : RADIUS.high;
        const m = new Matrix4();
        sites.forEach((s, i) => {
            // Lifted to the highest ground under the disc, so the relief does not cut it.
            let y = groundHeight(ground, s.x, s.z);
            for (let k = 0; k < 8; k++) {
                const a = (k / 8) * Math.PI * 2;
                y = Math.max(y, groundHeight(ground, s.x + Math.cos(a) * r * 0.6, s.z + Math.sin(a) * r * 0.6));
            }
            m.makeScale(r * 2, 1, r * 2).setPosition(s.x, y + 0.05, s.z);
            im.setMatrixAt(i, m);
        });
        im.instanceMatrix.needsUpdate = true;
        return { im, level };
    }, [sites, ground, low]);
    useEffect(
        () => () => {
            mesh.im.geometry.dispose();
            (mesh.im.material as ShaderMaterial).dispose();
            mesh.im.dispose();
        },
        [mesh],
    );
    useFrame((state) => {
        const { im, level } = mesh;
        const night = sky.night;
        let any = false;
        for (let i = 0; i < sites.length; i++) {
            const v = glowLevel(sites[i], clock.current, night, state.clock.elapsedTime, reduced, i * 1.7 + 0.3);
            if (v > 0.001) any = true;
            if (level.array[i] !== v) {
                (level.array as Float32Array)[i] = v;
                level.needsUpdate = true;
            }
        }
        im.visible = any;
    });
    if (!sites.length) return null;
    return <primitive object={mesh.im} />;
}
