// The dated front lines (fronts.ts): each of the last three days' front, as it stood at the end of that day, painted
// faint and dashed on the plate (the live front is the wash's solid bright line), with a small date tab. One ribbon
// geometry per kept day, rebuilt only when the day changes.

import { useEffect, useMemo } from 'react';
import { BufferGeometry, Float32BufferAttribute, MeshBasicMaterial, Vector3 } from 'three';
import type { ControlFile, GeoDay } from '../data/types';
import { toWorld } from '../geo/world';
import { formatDayMonthAr } from '../ui/format';
import { keptFronts, labelPoint, resample } from './fronts';
import { groundHeight, type Ground } from './models';
import { useTabs, type TabSpec } from './TabLayer';
import { FRONT_COLOUR } from './wash';

/** Ribbon width, sample spacing, dash and gap length (world units), and its lift off the painted relief. */
const WIDTH = 0.08;
const SAMPLE = 0.25;
const DASH = 0.7;
const GAP = 0.45;
const LIFT = 0.07;
/** Where along its longest line each age's date stands, so the three dates do not sit on top of each other. */
const LABEL_AT = [0.42, 0.58, 0.3];
/** Under every city and base name in the declutter. */
const TAB_RANK = 30;

type P = [number, number];

function ribbon(lines: P[][], ground: Ground): BufferGeometry {
    const pos: number[] = [];
    const idx: number[] = [];
    for (const line of lines) {
        const pts = resample(line, SAMPLE);
        let run = 0;
        for (let i = 1; i < pts.length; i++) {
            const [a, b] = [pts[i - 1], pts[i]];
            const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
            const mid = run + len / 2;
            run += len;
            // Dashed: only the quads whose middle falls in a dash.
            if (mid % (DASH + GAP) > DASH || len === 0) continue;
            const nx = (-(b[1] - a[1]) / len) * (WIDTH / 2);
            const nz = ((b[0] - a[0]) / len) * (WIDTH / 2);
            const base = pos.length / 3;
            for (const [x, z] of [a, b]) {
                const y = groundHeight(ground, x, z) + LIFT;
                pos.push(x + nx, y, z + nz, x - nx, y, z - nz);
            }
            // Wound to face up (seen from above).
            idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
        }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    return g;
}

export function FrontHistory({ days, index, control, ground }: { days: GeoDay[]; index: number; control: ControlFile; ground: Ground }) {
    const kept = useMemo(() => keptFronts(days, index), [days, index]);
    // Keyed by the kept days, so stepping within a day keeps the same geometries.
    const sig = kept.map((k) => k.key).join('|');
    const drawn = useMemo(
        () =>
            kept.flatMap((k) => {
                const front = control[k.key]?.front;
                if (!front?.length) return [];
                const lines = front.map((l) => l.map(([lon, lat]) => toWorld(lon, lat, ground.meta) as P));
                const material = new MeshBasicMaterial({
                    color: FRONT_COLOUR,
                    transparent: true,
                    opacity: k.opacity,
                    depthWrite: false,
                    polygonOffset: true,
                    polygonOffsetFactor: -2,
                    polygonOffsetUnits: -2,
                    toneMapped: false,
                });
                const at = labelPoint(lines, LABEL_AT[k.age - 1] ?? 0.5);
                return [{ ...k, geometry: ribbon(lines, ground), material, at }];
            }),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [sig, control, ground],
    );
    useEffect(
        () => () => {
            for (const d of drawn) {
                d.geometry.dispose();
                d.material.dispose();
            }
        },
        [drawn],
    );
    const tabs = useMemo<TabSpec[]>(
        () =>
            drawn.flatMap((d) => {
                if (!d.at) return [];
                const [x, z] = d.at;
                return [
                    {
                        id: `front:${d.day}`,
                        text: formatDayMonthAr(d.date),
                        className: `city-tab city-tab--front city-tab--age${d.age}`,
                        rank: TAB_RANK + d.age,
                        push: -1 as const,
                        anchor: new Vector3(x, groundHeight(ground, x, z) + LIFT, z),
                    },
                ];
            }),
        [drawn, ground],
    );
    useTabs(tabs);
    return (
        <group name="front-history">
            {drawn.map((d) => (
                <mesh key={d.key} geometry={d.geometry} material={d.material} renderOrder={2} />
            ))}
        </group>
    );
}
