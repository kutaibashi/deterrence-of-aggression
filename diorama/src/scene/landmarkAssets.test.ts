// The detailed landmark GLBs (blender/build_detailed_landmarks.py -> scripts/optimize-landmarks.mjs): each exists, stays
// in budget, carries what the page's Landmarks.tsx relies on (the LOD0 node, the stone and light materials with the
// baked COLOR_0, Saydnaya's gate leaves), and stands on the simple model's footprint, so landmarks.ts's rect and height
// (the pads, labels, layout, the fighting kept off) hold for both.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { getBounds, NodeIO, type Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { beforeAll, describe, expect, it } from 'vitest';
import { DETAILED_MODELS, detailUrl } from './landmarkDetail';
import { LANDMARKS } from './landmarks';

const PUBLIC = fileURLToPath(new URL('../../public', import.meta.url));
const file = (url: string) => join(PUBLIC, url.replace(/^\.\//, ''));
/** Per landmark, gzipped as served (meshopt inside): about 150 KB. All of them together: about 1 MB on disk. */
const MAX_GZIP = 150 * 1024;
const MAX_TOTAL = 1024 * 1024;
/** How far the detailed bounds may stray from the simple model's footprint and height (scene units). */
const FIT = 0.01;

const docs = new Map<string, Document>();
beforeAll(async () => {
    await MeshoptDecoder.ready;
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
    for (const m of DETAILED_MODELS) if (existsSync(file(detailUrl(m)))) docs.set(m, await io.read(file(detailUrl(m))));
});

describe('the detailed landmark GLBs', () => {
    it.each(DETAILED_MODELS)('%s exists and is under budget (gzipped)', (m) => {
        const path = file(detailUrl(m));
        expect(existsSync(path), path).toBe(true);
        expect(gzipSync(readFileSync(path), { level: 9 }).length).toBeLessThanOrEqual(MAX_GZIP);
    });
    it('all of them together stay within the total budget', () => {
        const total = DETAILED_MODELS.reduce((n, m) => n + statSync(file(detailUrl(m))).size, 0);
        expect(total).toBeLessThanOrEqual(MAX_TOTAL);
    });
    it.each(DETAILED_MODELS)('%s: one LOD0 node, stone and light only, baked colour', (m) => {
        const doc = docs.get(m)!;
        const names = doc.getRoot().listNodes().map((n) => n.getName());
        expect(names).toContain('LOD0');
        expect(names).not.toContain('LOD1');
        const mats = doc.getRoot().listMaterials().map((x) => x.getName()).sort();
        expect(mats).toEqual(['light', 'stone']);
        const lod0 = doc.getRoot().listNodes().find((n) => n.getName() === 'LOD0')!;
        for (const prim of lod0.getMesh()!.listPrimitives()) expect(prim.getAttribute('COLOR_0')).not.toBeNull();
        const light = doc.getRoot().listMaterials().find((x) => x.getName() === 'light')!;
        expect(Math.max(...light.getEmissiveFactor())).toBeGreaterThan(0);
    });
    it("Saydnaya keeps its two gate leaves, where the simple model's stand (so they swing the same)", async () => {
        const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
        const simple = (await io.read(join(PUBLIC, 'models', 'saydnaya.glb'))).getRoot().listNodes();
        const nodes = docs.get('saydnaya')!.getRoot().listNodes();
        for (const g of ['gate_l', 'gate_r']) {
            const n = nodes.find((x) => x.getName() === g);
            expect(n, g).toBeDefined();
            const want = simple.find((x) => x.getName() === g)!.getTranslation();
            const got = n!.getTranslation();
            for (let i = 0; i < 3; i++) expect(Math.abs(got[i] - want[i])).toBeLessThanOrEqual(0.005);
        }
    });
    it.each(DETAILED_MODELS)("%s stands on the simple model's footprint and height (landmarks.ts)", (m) => {
        const def = LANDMARKS.find((l) => l.model === m)!;
        const lod0 = docs.get(m)!.getRoot().listNodes().find((n) => n.getName() === 'LOD0')!;
        const { min, max } = getBounds(lod0);
        expect(min[0]).toBeCloseTo(def.rect.minX, 1);
        expect(Math.abs(min[0] - def.rect.minX)).toBeLessThanOrEqual(FIT);
        expect(Math.abs(max[0] - def.rect.maxX)).toBeLessThanOrEqual(FIT);
        expect(Math.abs(min[2] - def.rect.minZ)).toBeLessThanOrEqual(FIT);
        expect(Math.abs(max[2] - def.rect.maxZ)).toBeLessThanOrEqual(FIT);
        expect(Math.abs(max[1] - def.height)).toBeLessThanOrEqual(FIT);
    });
});
