// The voices played from recordings (public/sound/, loaded by library.ts once sound is on), beside the synthesised
// ones in synth.ts: written against BaseAudioContext like them, placed with the same place() (distance and side) and
// sent to the same buses. Each stands in for a synthesised voice at the same GAIN (scaled by TRIM, samples.ts), or is
// new: the motorcycles, the fireworks, Saydnaya's cell door, the bell of Idlib's clock tower.

import { APPROACH_MS } from '../scene/plans';
import { GAIN } from './cues';
import { diveSpan, JET_PEAK_S, jetStart, TRIM, type Hit } from './samples';
import { place, type Bus, type Kit } from './synth';

interface Play {
    level: number;
    rate?: number;
    /** s into the buffer. */
    offset?: number;
    /** s of the buffer's own time to play (default: to its end). */
    dur?: number;
    fadeIn?: number;
    fadeOut?: number;
}

/** A buffer played once into `out` at t; returns its gain (for a fade at the caller's time) and its end time. */
export function play(k: Kit, buf: AudioBuffer, out: AudioNode, t: number, p: Play): { gain: GainNode; end: number } {
    const { ctx } = k;
    const rate = p.rate ?? 1;
    const offset = Math.min(p.offset ?? 0, Math.max(0, buf.duration - 0.01));
    const span = Math.min(p.dur ?? Infinity, buf.duration - offset) / rate;
    const end = t + span;
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.playbackRate.value = rate;
    const g = ctx.createGain();
    const fin = p.fadeIn ?? 0;
    const fout = Math.min(p.fadeOut ?? 0.02, span / 2);
    g.gain.setValueAtTime(fin > 0 ? 0 : p.level, t);
    if (fin > 0) g.gain.linearRampToValueAtTime(p.level, t + fin);
    g.gain.setValueAtTime(p.level, Math.max(t + fin, end - fout));
    g.gain.linearRampToValueAtTime(0, end);
    s.connect(g).connect(out);
    s.start(t, offset);
    s.stop(end + 0.01);
    return { gain: g, end };
}

/** Where each strike is heard from (as synth.impact): an air strike's bomb, a shell, a drone's warhead. */
const IMPACT_FAR = { airstrike: 0.7, shelling: 0.75, drone: 0.65 } as const;

/** A strike lands: a recorded distant explosion, varied per hit (samples.boomVariant). */
export function impact(k: Kit, bus: Bus, buf: AudioBuffer, t: number, kind: 'drone' | 'airstrike' | 'shelling', weight: number, hit: Hit): void {
    const life = (buf.duration - hit.offset) / hit.rate + 0.2;
    const out = place(k, bus, IMPACT_FAR[kind], (Math.random() - 0.5) * 0.6, t, life);
    play(k, buf, out, t, { level: GAIN.thud * weight * TRIM.impact, rate: hit.rate, offset: hit.offset, fadeOut: 0.3 });
}

/** Tube guns firing far off: three reports, the far thud played deep (a rocket ripple stays synthesised). */
export function launch(k: Kit, bus: Bus, buf: AudioBuffer, t: number): void {
    for (let i = 0; i < 3; i++) {
        const at = t + i * (0.32 + Math.random() * 0.18);
        const rate = 0.62 + Math.random() * 0.1;
        const out = place(k, bus, 0.92, -0.5 + Math.random() * 0.3, at, buf.duration / rate + 0.2);
        play(k, buf, out, at, { level: GAIN.launch * TRIM.launch * (1 - i * 0.12), rate, fadeOut: 0.3 });
    }
}

/** The F-15's pass: its closest point lands where the approach ends (as synth.jet peaks), moving across the sky. */
export function jet(k: Kit, bus: Bus, buf: AudioBuffer, t: number, approach = APPROACH_MS / 1000): void {
    const { delay, offset } = jetStart(approach);
    const start = t + delay;
    const pass = t + approach;
    const tail = 4;
    const end = pass + tail;
    const dir = Math.random() < 0.5 ? -1 : 1;
    const out = place(k, bus, 0.55, 0, t, end - t + 0.3);
    const pan = k.ctx.createStereoPanner();
    pan.pan.setValueAtTime(-0.7 * dir, start);
    pan.pan.linearRampToValueAtTime(0, pass);
    pan.pan.linearRampToValueAtTime(0.7 * dir, end);
    pan.connect(out);
    play(k, buf, pan, start, { level: GAIN.jet * TRIM.jet, offset, dur: JET_PEAK_S - offset + tail, fadeIn: Math.min(0.4, approach / 3), fadeOut: 2.5 });
}

/** A drone's dive: the end of a recorded (generated) rotor rise, sped up, cut at the impact. */
export function dive(k: Kit, bus: Bus, buf: AudioBuffer, t: number, dur: number, near: number, pan: number): void {
    const { offset, rate } = diveSpan(buf.duration, dur);
    const out = place(k, bus, 0.6 - near * 0.35, pan, t, dur + 0.2);
    play(k, buf, out, t, { level: GAIN.dive * TRIM.dive, rate, offset, dur: dur * rate, fadeIn: Math.min(0.12, dur / 3), fadeOut: 0.02 });
}

/** A spell of fireworks far off over a freed city: `dur` s of the recording, from a point picked by `v`. */
export function fireworks(k: Kit, bus: Bus, buf: AudioBuffer, trim: number, t: number, level: number, pan: number, dur: number, v: number): void {
    const room = Math.max(0, buf.duration - dur);
    const offset = room * (((v * 7919) % 1000) / 1000);
    const out = place(k, bus, 0.82, pan, t, dur + 0.5);
    play(k, buf, out, t, { level: GAIN.fireworks * trim * level, offset, dur, fadeIn: 0.15, fadeOut: 1.2 });
}

/**
 * One gun, recorded: a burst or single shot (fired in the air for joy, or in the fighting), at `rate` (its pitch varied
 * per shot: samples.shotVariant), placed at `far` and quieter with it as the synthesised burst is; `trim` matches the
 * recording to the synthesised voice (TRIM.gunfire, or TRIM.gunfireFar for the far recordings).
 */
export function gunfire(k: Kit, bus: Bus, buf: AudioBuffer, t: number, level: number, pan: number, far: number, rate: number, trim: number): void {
    const out = place(k, bus, far, pan, t, buf.duration / rate + 0.3);
    play(k, buf, out, t, { level: level * trim * (1 - far * 0.45), rate, fadeOut: 0.15 });
}

/** A single recorded strike or clank heard from across the valley: Idlib's bell, Saydnaya's cell door. */
export function single(k: Kit, bus: Bus, buf: AudioBuffer, t: number, level: number, pan: number, far: number): void {
    const out = place(k, bus, far, pan, t, buf.duration + 0.2);
    play(k, buf, out, t, { level, fadeOut: 0.3 });
}

/** Where a crowd of people is heard from (as synth.crowd): across the city. */
const CROWD_FAR = 0.78;

/**
 * A crowd far off, recorded (a parade's cheering and whistles, or applause and cheers, by `v`), looped under the same
 * swell as the synthesised crowd: in over a few seconds, held, out over the last four (a held bed until stopped).
 * Returns its stop.
 */
export function crowd(k: Kit, bus: Bus, buf: AudioBuffer, seconds: number, trim: number, t: number, level: number, dur: number, pan: number, hold: boolean): (t: number) => void {
    const { ctx } = k;
    const life = hold ? 3600 : dur + 0.5;
    const out = place(k, bus, CROWD_FAR, pan, t, life);
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.loopEnd = Math.min(seconds, buf.duration);
    // Never two crowds in step: each from its own point, a hair faster or slower.
    s.playbackRate.value = 0.96 + Math.random() * 0.08;
    const env = ctx.createGain();
    const peak = level * GAIN.crowd * trim;
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(peak, t + Math.min(4, dur * 0.3));
    if (!hold) {
        env.gain.setValueAtTime(peak, t + Math.max(dur - 4, 0.1));
        env.gain.linearRampToValueAtTime(0, t + dur);
    }
    s.connect(env).connect(out);
    s.start(t, Math.random() * s.loopEnd);
    s.stop(t + life);
    return (at) => {
        env.gain.cancelScheduledValues(at);
        env.gain.setTargetAtTime(0, at, 0.6);
    };
}

/** Car and motorbike horns of a celebrating convoy, recorded: a couple of seconds of it, from a point picked by `v`. */
export function horns(k: Kit, bus: Bus, buf: AudioBuffer, t: number, level: number, pan: number, v: number): void {
    const dur = 1.8 + ((v * 13) % 100) / 60;
    const offset = Math.max(0, buf.duration - dur) * (((v * 7919) % 1000) / 1000);
    const out = place(k, bus, 0.7 + ((v * 13) % 25) / 100, pan, t, dur + 0.4);
    play(k, buf, out, t, { level: GAIN.horn * TRIM.horn * level, offset, dur, fadeIn: 0.15, fadeOut: 0.5 });
}

/** A bed that loops a recording: its level set live, faded in and out. */
export interface Bed {
    set(level: number, t: number, tau?: number): void;
}

export function bed(k: Kit, buf: AudioBuffer, out: AudioNode, seconds: number, rate = 1): Bed {
    const { ctx } = k;
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    // The loop turns at its cut length (an encoder may pad the end), from a random point so two beds never align.
    s.loopStart = 0;
    s.loopEnd = Math.min(seconds, buf.duration);
    s.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = 0;
    s.connect(g).connect(out);
    s.start(ctx.currentTime, Math.random() * s.loopEnd);
    return {
        set(level, t, tau = 0.5) {
            g.gain.setTargetAtTime(level, t, tau);
        },
    };
}
