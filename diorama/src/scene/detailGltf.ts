// Fetches a landmark's detailed model (landmarkDetail.ts says which and when) with three's own GLTFLoader and meshopt
// decoder, which ship inside the `three` package. Its own chunk (Landmarks.tsx imports it on the first approach), so
// neither the first view nor a device that never comes near a landmark downloads the loader.

import type { Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { detailLoader } from './landmarkDetail';

let gltf: GLTFLoader | null = null;

/** The detailed model's scene for a landmark, fetched once; null when it has none or the fetch failed. */
export const loadLandmarkDetail = detailLoader<Object3D>((url) => {
    gltf ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    return gltf.loadAsync(url).then((g) => g.scene);
});
