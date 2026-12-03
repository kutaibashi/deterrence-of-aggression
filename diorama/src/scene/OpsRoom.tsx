// The operations room around the table (spec 6.1 item 8), built and lit in Blender (blender/build_room.py): walls
// with a painted dado, map and status boards, a clock, filing cabinets, a radio rack, a second desk, sandbags at the
// window slit, the table's underframe. Its light is baked into two atlases (floor and walls; furniture), so it draws
// with unlit materials: four draw calls (two meshes and the two clock hands), no lights, no shadows. The atlases are
// tinted by the hour (sky.room, a uniform multiply). The high tier loads the 2048 atlases, the low tier the 1024 ones.
// TableScene mounts it only after the table's first frame, so it never delays the card or the map.

import { useGLTF, useTexture } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { Color, Mesh, MeshBasicMaterial, SRGBColorSpace, type Object3D, type Texture } from 'three';
import { sky } from './sky';
import type { Tier } from './tier';

/** Scene units per metre (the room is authored in metres), and the floor's height. */
const SCALE = 80;
const FLOOR_Y = -76.7;
/** Overall brightness of the baked room: low, so the table stays the brightest thing in the frame. */
const ROOM_GAIN = 0.38;

export const roomUrl = (file: string) => `./room/${file}`;

export function OpsRoom({ tier, onReady }: { tier: Tier; onReady?: () => void }) {
    const size = tier === 'high' ? 2048 : 1024;
    const gltf = useGLTF(roomUrl('room.glb'), false, true) as unknown as { scene: Object3D };
    const [shellMap, propsMap] = useTexture([roomUrl(`shell-${size}.webp`), roomUrl(`props-${size}.webp`)]) as Texture[];
    const { root, materials, hands } = useMemo(() => {
        const mats: MeshBasicMaterial[] = [];
        const found: { hour?: Object3D; minute?: Object3D } = {};
        const make = (map: Texture) => {
            map.colorSpace = SRGBColorSpace;
            map.flipY = false;
            map.anisotropy = 4;
            map.needsUpdate = true;
            const m = new MeshBasicMaterial({ map, fog: false });
            mats.push(m);
            return m;
        };
        const shell = make(shellMap);
        const props = make(propsMap);
        const handMat = new MeshBasicMaterial({ color: '#0b0a09', fog: false });
        const root = gltf.scene.clone(true);
        root.traverse((o) => {
            const mesh = o as Mesh;
            if (!mesh.isMesh) return;
            mesh.castShadow = mesh.receiveShadow = false;
            mesh.matrixAutoUpdate = false;
            mesh.updateMatrix();
            if (o.name.startsWith('shell')) mesh.material = shell;
            else if (o.name.startsWith('props')) mesh.material = props;
            else {
                mesh.material = handMat;
                mesh.matrixAutoUpdate = true;
                if (o.name.startsWith('clock_hour')) found.hour = o;
                if (o.name.startsWith('clock_minute')) found.minute = o;
            }
        });
        return { root, materials: [...mats, handMat], hands: found };
    }, [gltf, shellMap, propsMap]);
    useEffect(() => () => materials.forEach((m) => m.dispose()), [materials]);
    useEffect(() => {
        document.body.dataset.room = String(size);
        onReady?.();
    }, [root, size, onReady]);

    const tint = useMemo(() => new Color(), []);
    useFrame(() => {
        const [r, g, b] = sky.room;
        tint.setRGB(r * ROOM_GAIN, g * ROOM_GAIN, b * ROOM_GAIN);
        materials[0].color.copy(tint);
        materials[1].color.copy(tint);
        // The wall clock shows the plate's hour (it turns clockwise as seen from the room: negative about +Z).
        const h = sky.hour;
        if (hands.hour) hands.hour.rotation.z = -((h % 12) / 12) * Math.PI * 2;
        if (hands.minute) hands.minute.rotation.z = -(h % 1) * Math.PI * 2;
    });

    return <primitive object={root} scale={SCALE} position={[0, FLOOR_Y, 0]} />;
}
