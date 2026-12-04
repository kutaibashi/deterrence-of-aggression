// The hour strip under the day buttons (HourStrip.tsx): where each step of a day falls between 00:00 and 24:00.
// Pure: steps in, positions out. A step with no hour (time null) is never given one: it is spread evenly in the gap
// between its known neighbours (midnight at either end of the day) and drawn as a different tick.

const DAY_MINUTES = 24 * 60;

/** "HH:MM" as minutes after midnight. */
export const minutesOf = (time: string) => {
    const [h, m] = time.split(':').map(Number);
    return h * 60 + m;
};

/** Where each step falls in the day, 0 (00:00) to 1 (24:00); untimed steps share the gap round them evenly. */
export function tickTimes(steps: { time: string | null }[]): { at: number; timed: boolean }[] {
    const known = steps.map((s) => (s.time === null ? null : minutesOf(s.time) / DAY_MINUTES));
    const out = known.map((at) => ({ at: at ?? 0, timed: at !== null }));
    let i = 0;
    while (i < known.length) {
        if (known[i] !== null) {
            i++;
            continue;
        }
        let j = i;
        while (j < known.length && known[j] === null) j++;
        // A run of untimed steps i..j-1 between the known step before (or midnight) and the one after (or midnight).
        const lo = i > 0 ? (known[i - 1] as number) : 0;
        const hi = j < known.length ? (known[j] as number) : 1;
        const n = j - i;
        for (let k = 0; k < n; k++) out[i + k].at = lo + ((hi - lo) * (k + 1)) / (n + 1);
        i = j;
    }
    return out;
}

/**
 * Display positions for sorted points `xs` (0..1): each at least `gap` from the next, in the same order, inside 0..1.
 * Points closer than that are opened round the middle of their cluster (clusters that then touch merge), so a tick
 * stays as near its real hour as the strip allows. When the strip cannot hold them all, the gap shrinks to fit.
 */
export function spread(xs: number[], gap: number): number[] {
    const n = xs.length;
    if (n === 0) return [];
    const g = n > 1 ? Math.min(gap, 1 / (n - 1)) : 0;
    // Clusters of consecutive points: first index, count, and the mean of their wanted positions (centre).
    type Cluster = { first: number; count: number; sum: number };
    const clusters: Cluster[] = [];
    const startOf = (c: Cluster) => {
        const width = g * (c.count - 1);
        return Math.min(Math.max(c.sum / c.count - width / 2, 0), 1 - width);
    };
    for (let i = 0; i < n; i++) {
        clusters.push({ first: i, count: 1, sum: xs[i] });
        // Merge back while this cluster runs into the one before it.
        while (clusters.length > 1) {
            const b = clusters[clusters.length - 1];
            const a = clusters[clusters.length - 2];
            if (startOf(a) + g * (a.count - 1) + g <= startOf(b) + 1e-12) break;
            clusters.splice(clusters.length - 2, 2, { first: a.first, count: a.count + b.count, sum: a.sum + b.sum });
        }
    }
    const out = new Array<number>(n);
    for (const c of clusters) {
        const s = startOf(c);
        for (let k = 0; k < c.count; k++) out[c.first + k] = s + g * k;
    }
    return out;
}

export interface Tick {
    id: string;
    /** Where the step falls in the day (0..1), real or spread. */
    at: number;
    timed: boolean;
    /** Where the tick is drawn (0..1 from the strip's start, 00:00), after keeping ticks `gap` apart. */
    x: number;
}

/** The ticks of one day's steps, in the data's order (already chronological). */
export function dayTicks(steps: { id: string; time: string | null }[], gap: number): Tick[] {
    const times = tickTimes(steps);
    const xs = spread(
        times.map((t) => t.at),
        gap,
    );
    return steps.map((s, i) => ({ id: s.id, at: times[i].at, timed: times[i].timed, x: xs[i] }));
}
