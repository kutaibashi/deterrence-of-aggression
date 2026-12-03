// The places of the story as the page looks them up: by name (the search, the name tabs) or by a tap on the table.
// Pure: no DOM, no three. One entry per place, at the step where it changed hands (the first mention with capture not
// false; a place only ever marked keeps its first mention), and what its slip (PlaceSlip.tsx) shows.
import type { GeoDay, GeoPlace, GeoStep } from '../data/types';
import { citation, formatDateAr, hourOf, type SourceIndex } from './format';
import { HOLDER_AR, howWords } from './wording';

/**
 * A name as the search compares it: no tashkeel or tatweel, أ إ آ ٱ as ا, ة as ه, ى as ي, spaces trimmed and
 * collapsed.
 */
export function normalizeAr(s: string): string {
    return s
        .replace(/[ً-ٰٟـ]/g, '')
        .replace(/[أإآٱ]/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/ى/g, 'ي')
        .replace(/\s+/g, ' ')
        .trim();
}

export interface PlaceEntry {
    /** normalizeAr(nameAr): one entry per key. */
    key: string;
    nameAr: string;
    lon: number;
    lat: number;
    /** Where it changed hands: day number, flat step index (playback), step number in the day (1-based). */
    day: number;
    index: number;
    stepNo: number;
    date: string;
    /** false: the place is only ever marked, it never changes hands in the story. */
    changed: boolean;
    place: GeoPlace;
    step: GeoStep;
}

export function placeIndex(days: GeoDay[]): PlaceEntry[] {
    const byKey = new Map<string, PlaceEntry>();
    let index = 0;
    for (const d of days) {
        d.steps.forEach((step, i) => {
            for (const place of step.places) {
                const key = normalizeAr(place.nameAr);
                const had = byKey.get(key);
                const changed = place.capture !== false;
                if (had && (had.changed || !changed)) continue;
                byKey.set(key, { key, nameAr: place.nameAr.trim(), lon: place.lon, lat: place.lat, day: d.day, index: index + i, stepNo: i + 1, date: d.date, changed, place, step });
            }
        });
        index += d.steps.length;
    }
    return [...byKey.values()];
}

/** The entry with this name (compared normalised), if any. */
export function findPlace(entries: PlaceEntry[], name: string): PlaceEntry | undefined {
    const key = normalizeAr(name);
    return entries.find((e) => e.key === key);
}

export interface SlipSource {
    id: string;
    text: string;
    url: string;
    title: string;
}

export interface SlipData {
    name: string;
    day: number;
    /** «5 كانون الأول 2024». */
    date: string;
    /** The step's hour, or «خلال اليوم». */
    hour: string;
    label: string;
    /** بعد قتال / دون قتال / بعد انسحاب الطرف الآخر; empty when no source says. */
    how: string;
    /** The holder after the step, by its legend name. */
    holder: string;
    disputed?: string;
    sources: SlipSource[];
    /** The step in the battle as text. */
    textHref: string;
}

export function slipData(e: PlaceEntry, index: SourceIndex): SlipData {
    const ids = [...new Set([...(e.place.sources ?? []), ...e.step.sources])].filter((id) => index[id]);
    return {
        name: e.nameAr,
        day: e.day,
        date: formatDateAr(e.date),
        hour: hourOf(e.step.time),
        label: e.step.labelAr,
        how: howWords(e.place),
        holder: HOLDER_AR[e.place.actor],
        ...(e.step.disputed ? { disputed: e.step.disputed } : {}),
        sources: ids.map((id) => ({ id, text: citation(id, index), url: index[id].url, title: index[id].title })),
        textHref: `?text=1#${e.step.id}`,
    };
}

/** Strips the article from a normalised word. */
const bare = (w: string) => (w.startsWith('ال') && w.length > 3 ? w.slice(2) : w);

/**
 * Places whose name matches `query` (normalised): the whole name first, then names that start with it, then names with
 * a word (article or not) that starts with it, then names that hold it anywhere; ties in story order. `limit` at most.
 */
export function searchPlaces(entries: PlaceEntry[], query: string, limit = 8): PlaceEntry[] {
    const q = normalizeAr(query);
    if (!q) return [];
    const qb = bare(q);
    const rank = (key: string) => {
        if (key === q) return 0;
        if (key.startsWith(q)) return 1;
        if (key.split(' ').some((w) => w.startsWith(q) || bare(w).startsWith(qb))) return 2;
        if (key.includes(q)) return 3;
        return -1;
    };
    return entries
        .map((e) => ({ e, r: rank(e.key) }))
        .filter((x) => x.r >= 0)
        .sort((a, b) => a.r - b.r || a.e.index - b.e.index)
        .slice(0, limit)
        .map((x) => x.e);
}

/** The key of the anchor nearest (x, y) within `radius` px, or null. */
export function nearestOnScreen(points: { key: string; x: number; y: number }[], x: number, y: number, radius: number): string | null {
    let best: string | null = null;
    let bestD = radius * radius;
    for (const p of points) {
        const d = (p.x - x) ** 2 + (p.y - y) ** 2;
        if (d <= bestD) {
            bestD = d;
            best = p.key;
        }
    }
    return best;
}

/** Gap between the place and its slip, and the slip's least margin to the window's edge (px). */
const SLIP_GAP = 14;
const SLIP_MARGIN = 8;

/** Where a `w` x `h` slip goes for a place at (x, y) in a `vw` x `vh` window: above it, or below when the top is short. */
export function slipPosition(x: number, y: number, w: number, h: number, vw: number, vh: number): { left: number; top: number; below: boolean } {
    const left = Math.min(Math.max(x - w / 2, SLIP_MARGIN), Math.max(SLIP_MARGIN, vw - w - SLIP_MARGIN));
    const above = y - SLIP_GAP - h;
    if (above >= SLIP_MARGIN) return { left, top: above, below: false };
    return { left, top: Math.min(y + SLIP_GAP, Math.max(SLIP_MARGIN, vh - h - SLIP_MARGIN)), below: true };
}
