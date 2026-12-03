// control.json comes packed (pipeline/lib/packControl.mjs): every map vertex once, every distinct ring once as runs of
// vertex indices, every snapshot as ring indices. About 70 KB instead of 1.5 MB; decoded here into plain snapshots.
import type { ControlFile, LonLat, MultiLine, MultiPolygon, Ring, Snapshot } from './types';

export interface PackedControl {
    format: 'control-pack-1';
    /** lon0, lat0, lon1, lat1, … */
    points: number[];
    /** Per ring, pairs [a, b]: the vertex indices a to b, stepping by 1 up or down. */
    rings: number[][];
    /** MultiPolygon fields hold polygons of ring indices; `front` holds ring indices. */
    steps: Record<string, Record<string, number[] | number[][]>>;
}

export function unpackControl(packed: PackedControl): ControlFile {
    if (packed.format !== 'control-pack-1') throw new Error(`control.json: expected control-pack-1, got ${String(packed.format)}`);
    const { points } = packed;
    const rings: Ring[] = packed.rings.map((runs) => {
        const ring: LonLat[] = [];
        for (let k = 0; k < runs.length; k += 2) {
            const a = runs[k];
            const b = runs[k + 1];
            const step = b >= a ? 1 : -1;
            for (let i = a; i !== b + step; i += step) ring.push([points[2 * i], points[2 * i + 1]]);
        }
        return ring;
    });
    const control: ControlFile = {};
    for (const [key, fields] of Object.entries(packed.steps)) {
        const snap: Record<string, MultiPolygon | MultiLine> = {};
        for (const [field, value] of Object.entries(fields))
            snap[field] = field === 'front' ? (value as number[]).map((r) => rings[r]) : (value as number[][]).map((poly) => poly.map((r) => rings[r]));
        control[key] = snap as Snapshot;
    }
    return control;
}
