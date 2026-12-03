// Shared bits of the GPU-driven effects: every effect is one draw call whose particles are a pure function of the step
// clock (uTime, ms), so a frozen ?t= frame draws exactly the same thing and nothing is simulated on the CPU per frame.

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, type RefObject } from 'react';
import type { BufferGeometry, Material, PerspectiveCamera, ShaderMaterial } from 'three';

/** Particles a tier draws: low draws a third (spec 5.7). */
export const share = (n: number, low: boolean) => Math.max(1, Math.round(low ? n / 3 : n));

/** GLSL: 0..1 noise from a float. */
export const HASH_GLSL = /* glsl */ `
float hash1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
`;

/**
 * Point sprites sized in world units: gl_PointSize = size * uScale / -mvPosition.z, where uScale is the drawing
 * buffer's height over 2 tan(fov / 2). Updates uTime from the clock and uScale from the camera every frame.
 */
export function useFxUniforms(material: ShaderMaterial, clock: RefObject<number>) {
    const camera = useThree((s) => s.camera) as PerspectiveCamera;
    const gl = useThree((s) => s.gl);
    useFrame(() => {
        const u = material.uniforms;
        u.uTime.value = clock.current;
        if (u.uScale) u.uScale.value = gl.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
    });
}

/** Disposes a geometry and material when they are replaced or unmounted. */
export function useDisposeFx(geometry: BufferGeometry, material: Material) {
    useEffect(
        () => () => {
            geometry.dispose();
            material.dispose();
        },
        [geometry, material],
    );
}
