// Prints each model's LOD0 bounds in the model's frame (scene units): the footprints and heights that
// src/scene/layout.ts and src/scene/landmarks.ts record. Run from diorama/: node scripts/bounds.mjs citadel clock
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'models');
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
for (const name of process.argv.slice(2)) {
    const doc = await io.read(join(DIR, `${name}.glb`));
    const lod0 = doc.getRoot().listNodes().find((n) => n.getName() === 'LOD0');
    const { min, max } = getBounds(lod0);
    const f = (v) => v.toFixed(3);
    console.log(`${name.padEnd(10)} x ${f(min[0])}..${f(max[0])}  y ${f(min[1])}..${f(max[1])}  z ${f(min[2])}..${f(max[2])}`);
}
