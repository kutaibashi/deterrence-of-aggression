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
} satisfies Record<string, Clip>;

export type ClipName = keyof typeof CLIPS;

/**
 * Per voice, the gain that brings its recording (as normalised: one-shots to a -1 dBFS peak, loops to -20 dBFS RMS) to
 * the loudness of the synthesised voice it stands in for at its loudest (the loudest 400 ms, K-weighted: README,
 * Sound), so each GAIN means the same with either. The new voices (bikes, fireworks, door, the clock's bell) are set
 * against their neighbours: the bikes under the rumble, the fireworks as the shots in the air, the door and the bell
 * as the bells of the capital. (Small arms stay synthesised: no recording of distant bursts exists.)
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
    // Recorded celebratory gunfire, once there is some: set by measurement against the synthesised bursts.
    gunfire: 1,
} as const;

/**
 * Recorded celebratory gunfire, when there is some: bursts (3 or more rounds) and single shots fired in the air. Empty
 * for now (no clean recording of distant bursts yet): the synthesised bursts play. To drop a set in, cut the clips
 * (scripts/sound-clips.py), list them in CLIPS, and name them here; each burst or single shot of a celebration then
 * plays one of them (picked by the plan's variant), the synthesised voice still standing in until they decode.
 */
export const BURST_CLIPS: readonly ClipName[] = [];
export const SINGLE_CLIPS: readonly ClipName[] = [];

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
