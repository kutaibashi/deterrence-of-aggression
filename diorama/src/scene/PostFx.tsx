// High tier post (spec 5.7): ambient occlusion, depth of field focused on the camera's target, bloom on emissives
// only (tracers, flashes, fire: colours above 1 in the HDR buffer), ACES tone mapping, SMAA, then the room's
// vignette and a little grain. The low tier draws none of this.

import { Bloom, DepthOfField, EffectComposer, N8AO, Noise, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { useFrame, useThree } from '@react-three/fiber';
import { ToneMappingMode, type DepthOfFieldEffect } from 'postprocessing';
import { useRef } from 'react';
import type { Vector3 } from 'three';

export function PostFx({ focus }: { focus: Vector3 }) {
    const dof = useRef<DepthOfFieldEffect>(null);
    const camera = useThree((s) => s.camera);
    useFrame(() => {
        const e = dof.current;
        if (!e?.target) return;
        e.target.copy(focus);
        // Keep the in-focus band in proportion to how far the camera stands: the step's front sharp, the room soft.
        e.cocMaterial.worldFocusRange = Math.max(18, camera.position.distanceTo(focus) * 0.75);
    });
    return (
        <EffectComposer multisampling={0}>
            <N8AO aoRadius={1.6} distanceFalloff={1.0} intensity={2.0} quality="medium" halfRes />
            <DepthOfField ref={dof} target={focus} worldFocusRange={70} bokehScale={3} />
            <Bloom intensity={0.9} luminanceThreshold={1.0} luminanceSmoothing={0.12} mipmapBlur />
            <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
            <SMAA />
            <Vignette offset={0.28} darkness={0.75} />
            <Noise opacity={0.05} premultiply />
        </EffectComposer>
    );
}
