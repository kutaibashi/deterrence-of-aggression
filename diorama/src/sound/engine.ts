// The optional sound (spec 5.5: off by default, no music), synthesised with the Web Audio API: no audio files. A chunk
// of its own, fetched only once the visitor turns sound on. Sober, for a memorial: a very low room tone, a soft tick
// on each step, the fighting far off (small arms while tracers fly, guns and rockets launched and landing, air strikes
// with their jet, drones buzzing and diving), the columns' rumble, a chime when a city is freed, and the celebrations
// (a freed city's crowd, the capital's bells, the final page's morning in Damascus). The voices are in synth.ts, the
// desk in core.ts. Everything passes one low master and a gentle compressor. The context is suspended while the tab
// is hidden or the sound is off.

import { soundBus, type SoundEvent } from './bus';
import { GAIN } from './cues';
import { createCore } from './core';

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

/** How far ahead the running voices are scheduled (s), and how often. */
const AHEAD = 0.35;
const TICK_MS = 100;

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
    const core = createCore(ctx, master);

    const onEvent = (e: SoundEvent) => {
        if (ctx.state !== 'running') return;
        core.handle(e, ctx.currentTime);
    };

    let on = false;
    let off: (() => void) | null = null;
    let ticker = 0;
    const tick = () => {
        if (ctx.state === 'running') core.tick(ctx.currentTime + AHEAD);
    };
    const onVisibility = () => {
        if (document.hidden) void ctx.suspend();
        else if (on) void ctx.resume();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return {
        async start() {
            on = true;
            off ??= soundBus.listen(onEvent);
            ticker ||= window.setInterval(tick, TICK_MS);
            if (!document.hidden) await ctx.resume();
            master.gain.cancelScheduledValues(ctx.currentTime);
            master.gain.setTargetAtTime(GAIN.master, ctx.currentTime, 0.6);
        },
        stop() {
            on = false;
            off?.();
            off = null;
            window.clearInterval(ticker);
            ticker = 0;
            core.hush(ctx.currentTime);
            master.gain.cancelScheduledValues(ctx.currentTime);
            master.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
            window.setTimeout(() => {
                if (!on) void ctx.suspend();
            }, 600);
        },
    };
}
