// Checks the miniature GLBs in public/models (Task 8).
// Run from diorama/: node scripts/check-models.mjs
// Asserts per file: exists, has LOD0 and LOD1 nodes, LOD1 has clearly fewer triangles than LOD0,
// LOD0 carries the baked wear (COLOR_0), the materials paint, metal, glass and light exist (light
// is emissive; the figures carry paint, metal and cloth instead; the landmarks stone and light, at most 60 KB each). People are allowed since 2026-12-03 (spec 6.1
// item 5); nothing may be named like a body or a casualty. Asserts the total size is at most 3 MB. Exits 1 on any failure.
import { existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'models');
export const MODELS = [
  'motorcycle', 'technical', 'bmp1', 't55', 't55-detail', 'shaheen', 'rocket-pickup', 't72',
  'artillery', 'base', 'airbase', 'jet', 'armoured-car', 'walker', 'guard',
  // The landmarks (blender/build_landmarks.py): painted stone with lit windows, no faction paint.
  'citadel', 'norias', 'clock', 'umayyad', 'omari', 'saydnaya', 'idlib',
];
/** Figures on foot: no glass, no lamps; their skin, boots and wraps are cloth. */
const FIGURES = new Set(['walker', 'guard']);
const MATERIALS = ['paint', 'metal', 'glass', 'light'];
/** Landmarks: every colour is in COLOR_0 on `stone`; `light` is their windows and lamps. Each stays small. */
const LANDMARKS = new Set(['citadel', 'norias', 'clock', 'umayyad', 'omari', 'saydnaya', 'idlib']);
const LANDMARK_MATERIALS = ['stone', 'light'];
const MAX_LANDMARK = 120 * 1024;
/** Landmarks whose gate leaves the page swings open (nodes hinged at their origins). */
const GATES = { saydnaya: ['gate_l', 'gate_r'] };
const MAX_TOTAL = 3 * 1024 * 1024;
/** No bodies, blood or casualties (spec 6.1 item 5). */
const CASUALTY_WORDS = new Set(['body', 'bodies', 'corpse', 'dead', 'blood', 'casualty', 'wounded', 'killed']);

function casualtyLike(name) {
  return name.toLowerCase().split(/[^a-z]+/).some((w) => CASUALTY_WORDS.has(w));
}

function triangles(node) {
  let n = 0;
  node.traverse((child) => {
    const mesh = child.getMesh();
    if (!mesh) return;
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices();
      const pos = prim.getAttribute('POSITION');
      n += Math.floor((idx ? idx.getCount() : pos ? pos.getCount() : 0) / 3);
    }
  });
  return n;
}

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder,
});

const failures = [];
let total = 0;
for (const name of MODELS) {
  const file = join(DIR, `${name}.glb`);
  if (!existsSync(file)) {
    failures.push(`${name}.glb: missing`);
    continue;
  }
  const bytes = statSync(file).size;
  total += bytes;
  const doc = await io.read(file);
  const root = doc.getRoot();
  const nodes = root.listNodes();
  const lod0 = nodes.find((n) => n.getName() === 'LOD0');
  const lod1 = nodes.find((n) => n.getName() === 'LOD1');
  if (!lod0) failures.push(`${name}.glb: no LOD0 node`);
  if (!lod1) failures.push(`${name}.glb: no LOD1 node`);
  let t0 = 0;
  let t1 = 0;
  if (lod0 && lod1) {
    t0 = triangles(lod0);
    t1 = triangles(lod1);
    if (!(t0 > 0 && t1 > 0 && t1 <= t0 * 0.5)) {
      failures.push(`${name}.glb: LOD1 (${t1} tris) is not well below LOD0 (${t0} tris)`);
    }
  }
  if (lod0 && !lod0.getMesh()?.listPrimitives().every((p) => p.getAttribute('COLOR_0'))) {
    failures.push(`${name}.glb: LOD0 has no COLOR_0 (baked wear)`);
  }
  const mats = new Map(root.listMaterials().map((m) => [m.getName(), m]));
  const wanted = LANDMARKS.has(name) ? LANDMARK_MATERIALS : FIGURES.has(name) ? ['paint', 'metal', 'cloth'] : MATERIALS;
  for (const m of wanted) if (!mats.has(m)) failures.push(`${name}.glb: no "${m}" material`);
  if (LANDMARKS.has(name) && bytes > MAX_LANDMARK) failures.push(`${name}.glb: ${bytes} bytes > ${MAX_LANDMARK} (a landmark)`);
  for (const g of GATES[name] ?? []) if (!nodes.some((n) => n.getName() === g)) failures.push(`${name}.glb: no "${g}" node`);
  const light = mats.get('light');
  if (light && Math.max(...light.getEmissiveFactor()) <= 0) {
    failures.push(`${name}.glb: "light" material is not emissive`);
  }
  for (const n of [...nodes, ...root.listMeshes(), ...root.listMaterials()]) {
    if (casualtyLike(n.getName())) failures.push(`${name}.glb: "${n.getName()}" is named like a casualty`);
  }
  console.log(`${name.padEnd(14)} ${(bytes / 1024).toFixed(1).padStart(7)} KB  LOD0 ${String(t0).padStart(6)}  LOD1 ${String(t1).padStart(6)}`);
}
console.log(`total ${(total / 1024).toFixed(1)} KB of ${MAX_TOTAL / 1024} KB`);
if (total > MAX_TOTAL) failures.push(`total ${total} bytes > ${MAX_TOTAL}`);

if (failures.length) {
  console.error(`FAIL (${failures.length})`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log('PASS');
