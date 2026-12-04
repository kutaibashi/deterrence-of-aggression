// The optional sound (spec 5.5: off by default, no music), synthesised with the Web Audio API: no audio files. A chunk
// of its own, fetched only once the visitor turns sound on. Sober, for a memorial: a very low room tone with slow
// movement, a soft paper-and-brass tick when the step changes, distant low thuds for the sourced strikes, one shared
// engine rumble under the columns on the move, and a short warm chime when a city is freed. Everything passes one low
// master and a gentle compressor. The context is suspended while the tab is hidden or the sound is off.

import { soundBus, type SoundEvent } from './bus';
import { GAIN, rumbleGain } from './cues';

export interface SoundEngine {
    /** Fades in (resuming the context: call it from the visitor's gesture). */
    start(): Promise<void>;
    /** Fades out and suspends. */
    stop(): void;
}

let engine: SoundEngine | null = null;

/** The one engine of the page, built on first use. */
export function soundEngine(): SoundEngine {
    engine ??= build();
    return engine;
}

function noiseBuffer(ctx: AudioContext, seconds: number, brown: boolean): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        if (brown) {
            last = (last + 0.02 * white) / 1.02;
            d[i] = last * 3.5;
        } else d[i] = white;
    }
    // A short crossfade of the ends, so the loop has no click at its seam.
    const fade = Math.floor(ctx.sampleRate * 0.05);
    for (let i = 0; i < fade; i++) {
        const k = i / fade;
        d[len - fade + i] = d[len - fade + i] * (1 - k) + d[i] * k;
    }
    return buf;
}

function build(): SoundEngine {
    const ctx = new AudioContext({ latencyHint: 'playback' });
    const master = ctx.createGain();
    master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20;
    comp.ratio.value = 3;
    comp.attack.value = 0.01;
    comp.release.value = 0.4;
    master.connect(comp).connect(ctx.destination);

    const white = noiseBuffer(ctx, 2, false);
    const brown = noiseBuffer(ctx, 6, true);
    const loop = (buffer: AudioBuffer) => {
        const s = ctx.createBufferSource();
        s.buffer = buffer;
        s.loop = true;
        s.loopEnd = buffer.duration - 0.05;
        return s;
    };
    const lfo = (hz: number, depth: number, target: AudioParam) => {
        const o = ctx.createOscillator();
        o.frequency.value = hz;
        const g = ctx.createGain();
        g.gain.value = depth;
        o.connect(g).connect(target);
        o.start();
    };

    // Room tone: brown noise under a low filter that drifts, its level breathing very slowly.
    const roomFilter = ctx.createBiquadFilter();
    roomFilter.type = 'lowpass';
    roomFilter.frequency.value = 240;
    roomFilter.Q.value = 0.5;
    const roomGain = ctx.createGain();
    roomGain.gain.value = GAIN.room;
    const room = loop(brown);
    room.connect(roomFilter).connect(roomGain).connect(master);
    lfo(0.045, 90, roomFilter.frequency);
    lfo(0.07, GAIN.room * 0.35, roomGain.gain);
    room.start();

    // Engine rumble: one voice for all the columns, its level set by how many move.
    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.value = 95;
    rumbleFilter.Q.value = 0.9;
    const rumbleGainNode = ctx.createGain();
    rumbleGainNode.gain.value = 0;
    const rumble = loop(brown);
    rumble.playbackRate.value = 0.8;
    rumble.connect(rumbleFilter).connect(rumbleGainNode).connect(master);
    lfo(0.35, 18, rumbleFilter.frequency);
    rumble.start();

    /** An envelope on a gain: from 0 up to `peak` in `attack` s, then down by exponential decay over `decay` s. */
    const envelope = (g: AudioParam, t: number, peak: number, attack: number, decay: number) => {
        g.setValueAtTime(0.0001, t);
        g.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
        g.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    };

    // A soft paper-and-brass tick: a breath of filtered noise and a small high ring.
    const click = () => {
        const t = ctx.currentTime + 0.01;
        const n = ctx.createBufferSource();
        n.buffer = white;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1700;
        bp.Q.value = 0.9;
        const ng = ctx.createGain();
        envelope(ng.gain, t, GAIN.click, 0.004, 0.07);
        n.connect(bp).connect(ng).connect(master);
        n.start(t, Math.random(), 0.12);
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = 2350;
        const og = ctx.createGain();
        envelope(og.gain, t + 0.006, GAIN.click * 0.18, 0.003, 0.16);
        o.connect(og).connect(master);
        o.start(t);
        o.stop(t + 0.25);
    };

    // A distant thud: a low falling sine and dark noise, softened by distance; never sharp.
    const thud = (weight: number) => {
        const t = ctx.currentTime + 0.02 + Math.random() * 0.12;
        const far = ctx.createBiquadFilter();
        far.type = 'lowpass';
        far.frequency.value = 320;
        far.connect(master);
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(72, t);
        o.frequency.exponentialRampToValueAtTime(36, t + 0.7);
        const og = ctx.createGain();
        envelope(og.gain, t, GAIN.thud * weight, 0.012, 1.5);
        o.connect(og).connect(far);
        o.start(t);
        o.stop(t + 1.7);
        const n = ctx.createBufferSource();
        n.buffer = brown;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(260, t);
        lp.frequency.exponentialRampToValueAtTime(70, t + 1);
        const ng = ctx.createGain();
        envelope(ng.gain, t, GAIN.thud * weight * 0.7, 0.02, 1.1);
        n.connect(lp).connect(ng).connect(far);
        n.start(t, Math.random() * 4, 1.3);
    };

    // A short warm chime: a soft fundamental with a fifth and an octave, slow to fade.
    const chime = () => {
        const t = ctx.currentTime + 0.03;
        for (const [hz, share] of [
            [392, 1],
            [587.33, 0.42],
            [784, 0.16],
        ] as const) {
            const o = ctx.createOscillator();
            o.type = 'sine';
            o.frequency.value = hz;
            const g = ctx.createGain();
            envelope(g.gain, t, GAIN.chime * share, 0.025, 2.6);
            o.connect(g).connect(master);
            o.start(t);
            o.stop(t + 2.8);
        }
    };

    const onEvent = (e: SoundEvent) => {
        if (ctx.state !== 'running') return;
        if (e.type === 'step') click();
        else if (e.type === 'thud') thud(e.weight);
        else if (e.type === 'chime') chime();
        else if (e.type === 'moving') rumbleGainNode.gain.setTargetAtTime(rumbleGain(e.count), ctx.currentTime, 0.5);
        // drones, dive, firefight, celebrate and finale: not voiced yet.
    };

    let on = false;
    let off: (() => void) | null = null;
    const onVisibility = () => {
        if (document.hidden) void ctx.suspend();
        else if (on) void ctx.resume();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return {
        async start() {
            on = true;
            off ??= soundBus.listen(onEvent);
            if (!document.hidden) await ctx.resume();
            master.gain.cancelScheduledValues(ctx.currentTime);
            master.gain.setTargetAtTime(GAIN.master, ctx.currentTime, 0.6);
        },
        stop() {
            on = false;
            off?.();
            off = null;
            rumbleGainNode.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
            master.gain.cancelScheduledValues(ctx.currentTime);
            master.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
            window.setTimeout(() => {
                if (!on) void ctx.suspend();
            }, 600);
        },
    };
}
