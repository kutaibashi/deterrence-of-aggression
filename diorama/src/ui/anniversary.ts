// The anniversary: between 27 November and 8 December of any year (the visitor's local date) the board opens on the
// matching day of the battle, unless the address already names a day.

/** 27 Nov → 1 … 30 Nov → 4, 1 Dec → 5 … 8 Dec → 12; null on any other local date. */
export function anniversaryDay(now: Date): number | null {
    const m = now.getMonth();
    const d = now.getDate();
    if (m === 10 && d >= 27) return d - 26;
    if (m === 11 && d <= 8) return d + 4;
    return null;
}

/**
 * The address to open on today: the search string with `day=N&step=1` added, or null to keep it as it is. A named
 * day wins; presentation mode (?present=1) and frozen test frames (?t=) keep their own start.
 */
export function anniversarySearch(search: string, now: Date, dayCount = 12): string | null {
    const q = new URLSearchParams(search);
    if (q.has('day') || q.has('present') || q.has('t')) return null;
    const day = anniversaryDay(now);
    if (day === null || day > dayCount) return null;
    q.set('day', String(day));
    q.set('step', '1');
    return `?${q.toString()}`;
}

/** Today, as the page reads it. Tests pin it (a fixed date outside the anniversary keeps their default start). */
export const clock = { now: () => new Date() };
