// The recorded clips of the optional sound (public/sound/, cut by scripts/sound-clips.py from CC0 recordings: see
// public/sound/PROVENANCE.json) and the pure choices made when they play (no audio here, tested in node): which
// recording a strike uses and how it is varied, where the jet's pass starts so its closest point lands on the strike,
// the part of a dive played into its impact, and how the tank and APC loops share the columns' rumble.

import { rumbleGain } from './cues';

export interface Clip {
    /** Length (s) as cut; a loop turns round exactly here. */
    seconds: number;
    loop?: boolean;
}

export const CLIPS = {
    'rumble-tank': { seconds: 12, loop: true },
    'rumble-apc': { seconds: 14, loop: true },
    moto: { seconds: 8, loop: true },
    buzz: { seconds: 4.6327, loop: true },
    wind: { seconds: 16, loop: true },
    jet: { seconds: 16.5 },
    'boom-a': { seconds: 4.2 },
    'boom-b': { seconds: 2 },
    'dive-a': { seconds: 2.4 },
    'dive-b': { seconds: 2 },
    'crowd-a': { seconds: 9, loop: true },
    'crowd-b': { seconds: 14, loop: true },
    convoy: { seconds: 6.5 },
    barrage: { seconds: 14 },
    fireworks: { seconds: 13.5 },
    bell: { seconds: 3.8 },
    door: { seconds: 2.8 },
    // Gunfire (trailer/sound/sfx/web_export.py): bursts and single shots, near and far, and two distant beds.
    'burst-a': { seconds: 1.19 },
    'burst-b': { seconds: 1.38 },
    'burst-c': { seconds: 2.6 },
    'burst-d': { seconds: 2.01 },
    'burst-e': { seconds: 1.87 },
    'burst-f': { seconds: 2.01 },
    'burst-g': { seconds: 1.29 },
    'burst-h': { seconds: 1.5157 },
    'burst-far-echo': { seconds: 5.32 },
    'single-a': { seconds: 0.48 },
    'single-b': { seconds: 0.91 },
    'single-c': { seconds: 0.6 },
    'single-d': { seconds: 0.74 },
    'single-e': { seconds: 0.84 },
    'single-f': { seconds: 0.71 },
    'single-h': { seconds: 4.81 },
    'single-i': { seconds: 4.82 },
    'single-j': { seconds: 4.82 },
    'gunbed-a': { seconds: 11.1, loop: true },
    'gunbed-b': { seconds: 9.3, loop: true },
} satisfies Record<string, Clip>;

export type ClipName = keyof typeof CLIPS;

/**
 * Per voice, the gain that brings its recording (as normalised: one-shots to a -1 dBFS peak, loops to -20 dBFS RMS) to
 * the loudness of the synthesised voice it stands in for at its loudest (the loudest 400 ms, K-weighted: README,
 * Sound), so each GAIN means the same with either. The new voices (bikes, fireworks, door, the clock's bell) are set
 * against their neighbours: the bikes under the rumble, the fireworks as the shots in the air, the door and the bell
 * as the bells of the capital.
 */
export const TRIM = {
    // Measured (synth -> recording, dB of the loudest 400 ms): strikes -9.8 (air), -9 (shell), -4 (drone), raised 7 dB,
    // short of the full match, as recorded booms are denser than the synthesised ones.
    impact: 2.24,
    launch: 2.24,
    jet: 0.72,
    dive: 0.39,
    buzz: 1,
    rumble: 0.85,
    room: 1.4,
    moto: 1,
    crowdA: 0.55,
    crowdB: 1.4,
    // The convoy's horns ride on its engines: 11 dB of the 13.6 measured, so they never jump out of the crowd.
    horn: 3.5,
    // Fireworks about as loud as the gunfire fired in the air.
    fireworks: 0.44,
    barrage: 0.57,
    // The bell matched to the synthesised bell's strike; the door 3 dB under it.
    clock: 1.9,
    door: 3,
    // Recorded gunfire (normalised to a -1 dBFS peak, as the synthesised round peaks at its gain): a burst's loudest
    // 400 ms sits 13-17 dB under its peak (levels.json), about where a synthesised burst at 10 rounds a second sits, so
    // the near clips play at the synthesised voice's own gain. The far recordings (the echoing burst, the far single
    // shots) are 7-11 dB quieter as cut: raised 3 dB (and placed nearer, core.ts), so they stay a distant layer.
    gunfire: 1,
    gunfireFar: 1.4,
    // The distant beds (peak-normalised loops of far firefights): gunbed-b is 4.5 dB hotter than gunbed-a.
    gunbedA: 1,
    gunbedB: 0.6,
} as const;

/**
 * Recorded gunfire (trailer/sound/sfx/web_export.py, CC0: public/sound/PROVENANCE.json): bursts and single shots. Each
 * burst or single shot of a celebration, and each burst of the fighting, plays one of them (shotVariant), the
 * synthesised voice still standing in until they decode. The far recordings (FAR_CLIPS) are the distant layer.
 */
export const BURST_CLIPS: readonly ClipName[] = ['burst-a', 'burst-b', 'burst-c', 'burst-d', 'burst-e', 'burst-f', 'burst-g', 'burst-h', 'burst-far-echo'];
export const SINGLE_CLIPS: readonly ClipName[] = ['single-a', 'single-b', 'single-c', 'single-d', 'single-e', 'single-f', 'single-h', 'single-i', 'single-j'];
/** Recorded far off, with the valley's echo in them: guns across the city, under the near ones. */
export const FAR_CLIPS: ReadonlySet<ClipName> = new Set<ClipName>(['burst-far-echo', 'single-h', 'single-i', 'single-j']);
/** Two loops of a far firefight, a low bed under the fighting. */
export const GUNBED_CLIPS = ['gunbed-a', 'gunbed-b'] as const satisfies readonly ClipName[];

export interface Shot {
    clip: ClipName;
    /** Playback rate (pitch and length together), about 4% either way. */
    rate: number;
    pan: number;
}

/**
 * One gun's shot or burst, recorded: a random clip of its kind (a near one, or for the distant layer one of the far
 * recordings), never the clip heard just before (`last`), only among the decoded ones (`has`); pitched a touch either
 * way and nudged across the stereo field. When its own pool has nothing else, the other layer's clips of any kind
 * stand in; null when nothing new has decoded (the synthesised voice plays).
 */
export function shotVariant(kind: 'burst' | 'single', layer: 'near' | 'distant', pan: number, r: () => number, last: ClipName | null, has: (name: ClipName) => boolean): Shot | null {
    const ok = (n: ClipName) => n !== last && has(n);
    const near = (kind === 'burst' ? BURST_CLIPS : SINGLE_CLIPS).filter((n) => !FAR_CLIPS.has(n));
    const far = [...FAR_CLIPS];
    const anyNear = [...BURST_CLIPS, ...SINGLE_CLIPS].filter((n) => !FAR_CLIPS.has(n));
    const pools = layer === 'distant' ? [far, anyNear] : [near, far.filter((n) => (kind === 'burst' ? BURST_CLIPS : SINGLE_CLIPS).includes(n)), anyNear];
    for (const pool of pools) {
        const choice = pool.filter(ok);
        if (!choice.length) continue;
        const clip = choice[Math.min(choice.length - 1, Math.floor(r() * choice.length))];
        return { clip, rate: 0.96 + 0.08 * r(), pan: Math.max(-1, Math.min(1, pan + (r() * 2 - 1) * 0.15)) };
    }
    return null;
}

/**
 * The distant gun beds for this many tracer lanes firing (shares of the bed's level, 0..1): gunbed-a carries a little
 * fire, gunbed-b joins as more lanes fire; their combined loudness (root of the summed squares) grows with the square
 * root of the lanes to 1 at twelve.
 */
export function gunbedMix(lanes: number): { a: number; b: number } {
    if (lanes <= 0) return { a: 0, b: 0 };
    const g = Math.min(1, Math.sqrt(lanes / 12));
    const b = Math.min(1, Math.max(0, (lanes - 2) / 8)) * Math.SQRT1_2;
    return { a: g * Math.sqrt(1 - b * b), b: g * b };
}

/** Where a clip is fetched from, in the order to try: Opus in WebM where the browser says it plays it, then AAC. */
export function clipUrls(name: ClipName, opus: boolean): string[] {
    return [...(opus ? [`./sound/${name}.webm`] : []), `./sound/${name}.m4a`];
}

/** The F-15's closest point, s into its clip. */
export const JET_PEAK_S = 5;

/**
 * The jet's pass for an approach of `approach` s: started `delay` s from now, `offset` s into the clip, so its
 * closest point is heard as the approach ends (where the synthesised pass peaks).
 */
export function jetStart(approach: number): { delay: number; offset: number } {
    const offset = Math.max(0, JET_PEAK_S - approach);
    return { delay: Math.max(0, approach - JET_PEAK_S), offset };
}

/** How fast a dive's clip plays (its rotor's pitch a little higher, as it screams down). */
const DIVE_RATE = 1.5;

/** The end of a dive's clip played over `dur` s, sped up, so the recorded rise ends at the impact. */
export function diveSpan(clipSeconds: number, dur: number): { offset: number; rate: number } {
    return { offset: Math.max(0, clipSeconds - dur * DIVE_RATE), rate: DIVE_RATE };
}

export interface Hit {
    clip: ClipName;
    /** Playback rate (pitch and length together). */
    rate: number;
    /** s into the clip it starts from (a few ms: the attack never quite the same). */
    offset: number;
}

const between = (r: () => number, a: number, b: number) => a + (b - a) * r();

/**
 * A strike's recording, varied per hit: an air strike's bomb is the city boom played deep, a drone's warhead the far
 * thud played sharp, shelling either; each a few semitones either way and a few ms into its attack.
 */
export function boomVariant(kind: 'drone' | 'airstrike' | 'shelling', r: () => number): Hit {
    const pick = r();
    switch (kind) {
        case 'airstrike':
            return { clip: pick < 0.8 ? 'boom-a' : 'boom-b', rate: between(r, 0.74, 0.9), offset: between(r, 0, 0.012) };
        case 'shelling':
            return { clip: pick < 0.5 ? 'boom-a' : 'boom-b', rate: between(r, 0.88, 1.06), offset: between(r, 0, 0.02) };
        case 'drone':
            return { clip: pick < 0.75 ? 'boom-b' : 'boom-a', rate: between(r, 1.05, 1.25), offset: between(r, 0, 0.02) };
    }
}

/**
 * The columns' rumble as two loops: the wheeled APC (most of the liberating columns are pickups and APCs) carries one
 * column, the tank joins as more move. Their combined loudness (root of the summed squares) is the rumble's gain.
 */
export function rumbleMix(n: number): { apc: number; tank: number } {
    const g = rumbleGain(n);
    if (g === 0) return { apc: 0, tank: 0 };
    const tank = Math.min(1, Math.max(0, (n - 1) / 3)) * Math.SQRT1_2;
    return { apc: g * Math.sqrt(1 - tank * tank), tank: g * tank };
}
