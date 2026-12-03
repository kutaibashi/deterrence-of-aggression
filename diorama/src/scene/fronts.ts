// The dated front lines (spec addition, owner 4 Dec): each past day's front line, as it stood at the end of that day,
// kept faint on the plate with a small date. Only the last three days show, newest strongest; none on day 1 and none
// on the memorial. Pure: which lines and where their dates go. FrontHistory.tsx draws them from the same control
// snapshots the live front line is painted from (the wash, scene/wash.ts).
import type { GeoDay } from '../data/types';
import { positionOf } from '../playback/playback';

/** Opacity by age: yesterday's line, the day before's, and the one before that. */
export const FRONT_OPACITY = [0.5, 0.32, 0.18];

export interface KeptFront {
    day: number;
    date: string;
    /** The control snapshot of the day's last step. */
    key: string;
    /** 1 = yesterday. */
    age: number;
    opacity: number;
}

/** The kept front lines while the flat step `index` is on show, newest first. */
export function keptFronts(days: GeoDay[], index: number): KeptFront[] {
    const p = positionOf(index, days);
    if (p.memorial) return [];
    const out: KeptFront[] = [];
    for (let age = 1; age <= FRONT_OPACITY.length; age++) {
        const d = days.find((x) => x.day === p.day - age);
        if (!d || !d.steps.length) break;
        out.push({ day: d.day, date: d.date, key: d.steps[d.steps.length - 1].control, age, opacity: FRONT_OPACITY[age - 1] });
    }
    return out;
}

type P = [number, number];

/** The line with extra points so no two are farther apart than `step` (it then follows the relief it lies on). */
export function resample(line: P[], step: number): P[] {
    const out: P[] = [];
    line.forEach((p, i) => {
        if (i > 0) {
            const a = line[i - 1];
            const n = Math.ceil(Math.hypot(p[0] - a[0], p[1] - a[1]) / step);
            for (let k = 1; k < n; k++) out.push([a[0] + ((p[0] - a[0]) * k) / n, a[1] + ((p[1] - a[1]) * k) / n]);
        }
        out.push(p);
    });
    return out;
}

const length = (line: P[]) => line.reduce((n, p, i) => (i ? n + Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) : 0), 0);

/** The point `share` of the way along the longest of `lines` (where its date tab stands), or null. */
export function labelPoint(lines: P[][], share: number): P | null {
    let best: P[] | null = null;
    let bestLen = -1;
    for (const l of lines) {
        const n = length(l);
        if (l.length > 1 && n > bestLen) {
            best = l;
            bestLen = n;
        }
    }
    if (!best) return null;
    let left = bestLen * share;
    for (let i = 1; i < best.length; i++) {
        const [a, b] = [best[i - 1], best[i]];
        const seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (left <= seg || i === best.length - 1) {
            const k = seg > 0 ? Math.min(left / seg, 1) : 0;
            return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
        }
        left -= seg;
    }
    return best[0];
}
