// Packs the diorama's control snapshots for the wire. The 49 snapshots are cut from one shared set of map vertices
// (about 1,900 points behind some 41,000 ring positions), and most rings repeat from step to step. So the packed file
// keeps each point once, each distinct ring once as runs of point indices, and each snapshot as ring indices:
// about 4% of the plain JSON, decoded on the page (diorama/src/data/controlPack.ts) into the same snapshots.
//
//   { format: 'control-pack-1',
//     points: [lon0, lat0, lon1, lat1, ...],
//     rings:  [[a0, b0, a1, b1, ...], ...]   each pair a run of point indices from a to b, stepping by 1 either way
//     steps:  { d1s1: { liberated: [[ring, ring], ...], front: [ring, ...], ... }, ... } }
//
// MultiPolygon fields (actors, gain) hold polygons of ring indices; `front` (a MultiLine) holds ring indices.

export const CONTROL_PACK_FORMAT = 'control-pack-1';

/** Point indices as runs: [3,4,5,9,8] → [3,5, 9,8]. A run steps by +1 or -1; a lone index is [i, i]. */
export function toRuns(indices) {
    const out = [];
    let i = 0;
    while (i < indices.length) {
        const a = indices[i];
        let j = i;
        const step = indices[i + 1] - a;
        if (step === 1 || step === -1) while (indices[j + 1] - indices[j] === step) j++;
        out.push(a, indices[j]);
        i = j + 1;
    }
    return out;
}

export function fromRuns(runs) {
    const out = [];
    for (let k = 0; k < runs.length; k += 2) {
        const a = runs[k];
        const b = runs[k + 1];
        const step = b >= a ? 1 : -1;
        for (let v = a; v !== b + step; v += step) out.push(v);
    }
    return out;
}

export function packControl(control) {
    const pointIds = new Map();
    const points = [];
    const ringIds = new Map();
    const rings = [];
    const point = ([lon, lat]) => {
        const key = `${lon},${lat}`;
        let id = pointIds.get(key);
        if (id === undefined) {
            id = points.length / 2;
            pointIds.set(key, id);
            points.push(lon, lat);
        }
        return id;
    };
    const ring = (positions) => {
        const runs = toRuns(positions.map(point));
        const key = runs.join(',');
        let id = ringIds.get(key);
        if (id === undefined) {
            id = rings.length;
            ringIds.set(key, id);
            rings.push(runs);
        }
        return id;
    };
    const steps = {};
    for (const [key, snap] of Object.entries(control)) {
        const out = {};
        for (const [field, value] of Object.entries(snap)) out[field] = field === 'front' ? value.map(ring) : value.map((poly) => poly.map(ring));
        steps[key] = out;
    }
    return { format: CONTROL_PACK_FORMAT, points, rings, steps };
}

export function unpackControl(packed) {
    if (packed.format !== CONTROL_PACK_FORMAT) throw new Error(`control: expected ${CONTROL_PACK_FORMAT}, got ${packed.format}`);
    const { points } = packed;
    const rings = packed.rings.map((runs) => fromRuns(runs).map((i) => [points[2 * i], points[2 * i + 1]]));
    const control = {};
    for (const [key, snap] of Object.entries(packed.steps)) {
        const out = {};
        for (const [field, value] of Object.entries(snap)) out[field] = field === 'front' ? value.map((r) => rings[r]) : value.map((poly) => poly.map((r) => rings[r]));
        control[key] = out;
    }
    return control;
}
