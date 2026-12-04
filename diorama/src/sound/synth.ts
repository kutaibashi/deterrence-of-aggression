// The voices of the optional sound, synthesised with the Web Audio API (no audio files): written against
// BaseAudioContext so the page's live context and an OfflineAudioContext (renders for listening) play the same code.
// Distance is the main instrument: a far voice loses its top and sends most of itself to one shared valley reverb,
// so the fighting sounds a long way off and the celebrations come from across a city.

import { GAIN } from './cues';

/** Where a voice goes: straight to the master, and to the shared reverb. */
export interface Bus {
    dry: AudioNode;
    wet: AudioNode;
}

export interface Kit {
    ctx: BaseAudioContext;
    white: AudioBuffer;
    brown: AudioBuffer;
    pink: AudioBuffer;
}

export function noiseBuffer(ctx: BaseAudioContext, seconds: number, colour: 'white' | 'brown' | 'pink'): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        if (colour === 'brown') {
            last = (last + 0.02 * w) / 1.02;
            d[i] = last * 3.5;
        } else if (colour === 'pink') {
            // Paul Kellet's economy filter.
            b0 = 0.99765 * b0 + w * 0.099046;
            b1 = 0.963 * b1 + w * 0.2965164;
            b2 = 0.57 * b2 + w * 1.0526913;
            d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2;
        } else d[i] = w;
    }
    // A short crossfade of the ends, so the loop has no click at its seam.
    const fade = Math.floor(ctx.sampleRate * 0.05);
    for (let i = 0; i < fade; i++) {
        const k = i / fade;
        d[len - fade + i] = d[len - fade + i] * (1 - k) + d[i] * k;
    }
    return buf;
}

export function makeKit(ctx: BaseAudioContext): Kit {
    return { ctx, white: noiseBuffer(ctx, 2, 'white'), brown: noiseBuffer(ctx, 6, 'brown'), pink: noiseBuffer(ctx, 4, 'pink') };
}

/**
 * The shared reverb: a valley seen from far off. A stereo impulse of decaying noise that darkens as it fades, with
 * a few early slaps (walls, hillsides) for gunfire to echo from.
 */
export function valleyVerb(ctx: BaseAudioContext, seconds = 3.2): ConvolverNode {
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        let y = 0;
        for (let i = 0; i < len; i++) {
            const t = i / rate;
            const a = 0.85 - 0.75 * Math.min(1, t / seconds);
            y += a * (Math.random() * 2 - 1 - y);
            d[i] = t < 0.025 ? 0 : y * Math.exp((-6.9 * t) / (seconds * 0.85));
        }
        for (const [at, g] of [
            [0.11 + ch * 0.013, 0.5],
            [0.23 - ch * 0.02, 0.32],
            [0.41 + ch * 0.03, 0.2],
        ]) {
            const i0 = Math.floor(at * rate);
            for (let k = 0; k < 200; k++) d[i0 + k] += (Math.random() * 2 - 1) * g * Math.exp(-k / 60);
        }
    }
    const conv = ctx.createConvolver();
    conv.normalize = true;
    conv.buffer = buf;
    return conv;
}

/** From 0 up to `peak` in `attack` s, then down by exponential decay over `decay` s. */
export function envelope(g: AudioParam, t: number, peak: number, attack: number, decay: number): void {
    g.setValueAtTime(0.0001, t);
    g.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
    g.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

/**
 * A voice's place: `far` 0 (close) .. 1 (the far edge of the city) darkens it and moves it into the reverb; `pan`
 * -1..1 left to right. Returns the node to play into; it disconnects itself after `life` s.
 */
export function place(k: Kit, bus: Bus, far: number, pan: number, t: number, life: number): AudioNode {
    const { ctx } = k;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 9000 * (1 - far * 0.8);
    lp.Q.value = 0.5;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    const dry = ctx.createGain();
    dry.gain.value = 1 - far * 0.72;
    const wet = ctx.createGain();
    wet.gain.value = 0.12 + far * 0.4;
    lp.connect(p);
    p.connect(dry).connect(bus.dry);
    p.connect(wet).connect(bus.wet);
    // Let go of the chain once its voice is done (the reverb keeps its own tail).
    const keep = ctx.createConstantSource();
    keep.offset.value = 0;
    keep.connect(lp);
    keep.onended = () => {
        lp.disconnect();
        p.disconnect();
        dry.disconnect();
        wet.disconnect();
    };
    keep.start(t);
    keep.stop(t + life);
    return lp;
}

function noise(k: Kit, buf: AudioBuffer, t: number, dur: number): AudioBufferSourceNode {
    const s = k.ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.start(t, Math.random() * (buf.duration - 0.1));
    s.stop(t + dur);
    return s;
}

function filter(k: Kit, type: BiquadFilterType, hz: number, q = 0.7): BiquadFilterNode {
    const f = k.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    return f;
}

function gainEnv(k: Kit, t: number, peak: number, attack: number, decay: number): GainNode {
    const g = k.ctx.createGain();
    g.gain.value = 0;
    envelope(g.gain, t, peak, attack, decay);
    return g;
}

function osc(k: Kit, type: OscillatorType, hz: number, t: number, dur: number): OscillatorNode {
    const o = k.ctx.createOscillator();
    o.type = type;
    o.frequency.value = hz;
    o.start(t);
    o.stop(t + dur);
    return o;
}

// ---------- the fighting ----------

/** One round of small arms: a crack, a short bark, a low push of air. */
function round(k: Kit, out: AudioNode, t: number, level: number): void {
    noise(k, k.white, t, 0.02).connect(filter(k, 'highpass', 2200)).connect(gainEnv(k, t, level * 0.9, 0.0008, 0.014)).connect(out);
    noise(k, k.white, t, 0.08).connect(filter(k, 'bandpass', 750, 0.8)).connect(gainEnv(k, t, level * 0.7, 0.001, 0.05)).connect(out);
    const o = osc(k, 'sine', 120, t, 0.1);
    o.frequency.exponentialRampToValueAtTime(55, t + 0.06);
    o.connect(gainEnv(k, t, level * 0.45, 0.002, 0.07)).connect(out);
}

/** A burst: `rounds` at `rate` per second, a touch uneven, the first the loudest. */
export function burst(k: Kit, bus: Bus, t: number, b: { rounds: number; rate: number; pan: number; far: number }, gain: number = GAIN.shot): void {
    const dur = b.rounds / b.rate;
    const out = place(k, bus, b.far, b.pan, t, dur + 0.4);
    for (let i = 0; i < b.rounds; i++) {
        const at = t + i / b.rate + (Math.random() - 0.5) * 0.012;
        round(k, out, Math.max(t, at), gain * (1 - b.far * 0.45) * (i === 0 ? 1 : 0.7 + Math.random() * 0.25));
    }
}

/** A far gun's report: a deep boom rolling off the hills. */
function boom(k: Kit, out: AudioNode, t: number, level: number, low: number): void {
    const o = osc(k, 'sine', low, t, 1.2);
    o.frequency.exponentialRampToValueAtTime(low * 0.55, t + 0.8);
    o.connect(gainEnv(k, t, level, 0.006, 0.9)).connect(out);
    const lp = filter(k, 'lowpass', 600);
    lp.frequency.setValueAtTime(600, t);
    lp.frequency.exponentialRampToValueAtTime(90, t + 0.7);
    noise(k, k.brown, t, 1).connect(lp).connect(gainEnv(k, t, level * 0.9, 0.004, 0.75)).connect(out);
}

/** A shelling salvo going out: tube guns, three booms; or a rocket launcher's ripple of whooshes. */
export function launch(k: Kit, bus: Bus, t: number, rocket: boolean): void {
    if (!rocket) {
        for (let i = 0; i < 3; i++) {
            const at = t + i * (0.32 + Math.random() * 0.18);
            boom(k, place(k, bus, 0.92, -0.5 + Math.random() * 0.3, at, 1.4), at, GAIN.launch * (1 - i * 0.12), 52 + Math.random() * 8);
        }
        return;
    }
    const pan = -0.6 + Math.random() * 0.3;
    for (let i = 0; i < 6; i++) {
        const at = t + i * 0.24 + Math.random() * 0.05;
        const out = place(k, bus, 0.88, pan + i * 0.03, at, 1.4);
        const bp = filter(k, 'bandpass', 380, 1.1);
        bp.frequency.setValueAtTime(380, at);
        bp.frequency.exponentialRampToValueAtTime(1500, at + 0.9);
        noise(k, k.white, at, 1).connect(bp).connect(gainEnv(k, at, GAIN.launch * 0.9, 0.05, 0.85)).connect(out);
        boom(k, out, at, GAIN.launch * 0.4, 70);
    }
}

/** A jet's pass: the roar grows over its approach (s), is overhead, then falls in pitch as it goes. */
export function jet(k: Kit, bus: Bus, t: number, approach: number): void {
    const pass = t + approach;
    const end = pass + 3;
    const dir = Math.random() < 0.5 ? -1 : 1;
    const out = place(k, bus, 0.55, 0, t, end - t + 0.2);
    const pan = k.ctx.createStereoPanner();
    pan.pan.setValueAtTime(-0.7 * dir, t);
    pan.pan.linearRampToValueAtTime(0, pass);
    pan.pan.linearRampToValueAtTime(0.7 * dir, end);
    const g = k.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(GAIN.jet * 0.25, t + approach * 0.6);
    g.gain.exponentialRampToValueAtTime(GAIN.jet, pass + 0.1);
    g.gain.exponentialRampToValueAtTime(GAIN.jet * 0.3, pass + 1.2);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    pan.connect(g).connect(out);
    const lp = filter(k, 'lowpass', 500, 0.9);
    lp.frequency.setValueAtTime(500, t);
    lp.frequency.exponentialRampToValueAtTime(2600, pass);
    lp.frequency.exponentialRampToValueAtTime(520, end);
    noise(k, k.brown, t, end - t).connect(lp);
    const hiss = filter(k, 'bandpass', 3800, 3);
    hiss.frequency.setValueAtTime(3800, pass - 0.4);
    hiss.frequency.exponentialRampToValueAtTime(2300, pass + 1);
    const hg = k.ctx.createGain();
    hg.gain.value = 0.18;
    noise(k, k.white, t, end - t)
        .connect(hiss)
        .connect(hg)
        .connect(pan);
    lp.connect(pan);
}

/** A strike lands, by its kind: an air strike's bomb (deep, long), a drone's warhead (short, higher), a shell. */
export function impact(k: Kit, bus: Bus, t: number, kind: 'drone' | 'airstrike' | 'shelling', weight: number): void {
    const level = GAIN.thud * weight;
    const spec = {
        airstrike: { far: 0.7, low: 50, fall: 0.5, dur: 2.4, crack: 0.5, noiseHz: 700, body: 1 },
        shelling: { far: 0.75, low: 68, fall: 0.55, dur: 1.3, crack: 0.45, noiseHz: 1000, body: 0.85 },
        drone: { far: 0.65, low: 105, fall: 0.5, dur: 0.6, crack: 0.6, noiseHz: 1600, body: 0.6 },
    }[kind];
    const out = place(k, bus, spec.far, (Math.random() - 0.5) * 0.6, t, spec.dur + 0.5);
    noise(k, k.white, t, 0.05).connect(filter(k, 'lowpass', 3200)).connect(gainEnv(k, t, level * spec.crack, 0.001, 0.035)).connect(out);
    const o = osc(k, 'sine', spec.low, t, spec.dur + 0.2);
    o.frequency.exponentialRampToValueAtTime(spec.low * spec.fall, t + spec.dur * 0.6);
    o.connect(gainEnv(k, t, level * spec.body, 0.01, spec.dur)).connect(out);
    const lp = filter(k, 'lowpass', spec.noiseHz);
    lp.frequency.setValueAtTime(spec.noiseHz, t);
    lp.frequency.exponentialRampToValueAtTime(70, t + spec.dur * 0.8);
    noise(k, k.brown, t, spec.dur + 0.1)
        .connect(lp)
        .connect(gainEnv(k, t, level * 0.8 * spec.body, 0.012, spec.dur * 0.85))
        .connect(out);
    if (kind === 'airstrike') {
        // The ground's long roll after a heavy bomb.
        noise(k, k.brown, t + 0.15, 3).connect(filter(k, 'lowpass', 160)).connect(gainEnv(k, t + 0.15, level * 0.35, 0.4, 2.4)).connect(out);
    }
}

/** The drones' buzz: thin propeller engines, up to three heard apart. Set its level, nearness and side live. */
export interface Buzz {
    set(gain: number, count: number, t: number): void;
    ear(near: number, pan: number, t: number): void;
    /**
     * Swaps the synthesised engines for a recorded buzz loop (`play` starts it into the given node at a playback rate
     * and returns its level control): one loop, a second a little higher for two or more drones.
     */
    adopt(play: (into: AudioNode, rate: number) => (level: number, t: number) => void, t: number): void;
}

export function buzz(k: Kit, bus: Bus): Buzz {
    const { ctx } = k;
    const master = ctx.createGain();
    master.gain.value = 0;
    const tone = filter(k, 'lowpass', 3000, 0.6);
    const pan = ctx.createStereoPanner();
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    master.connect(tone).connect(pan);
    pan.connect(bus.dry);
    pan.connect(wet).connect(bus.wet);
    // The synthesised engines pass `synth`, faded out once a recording is adopted.
    const synth = ctx.createGain();
    synth.connect(master);
    const engines = [148, 157, 171].map((hz, i) => {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = hz;
        // The engine's revs wander a little.
        const wob = ctx.createOscillator();
        wob.frequency.value = 0.23 + i * 0.11;
        const wg = ctx.createGain();
        wg.gain.value = 2.5;
        wob.connect(wg).connect(o.frequency);
        const hp = filter(k, 'highpass', 380, 0.7);
        const whine = filter(k, 'peaking', 2300 + i * 260, 2.5);
        whine.gain.value = 5;
        // The blades: a fast flutter on the level.
        const am = ctx.createGain();
        am.gain.value = 0.75;
        const flutter = ctx.createOscillator();
        flutter.frequency.value = 27 + i * 3;
        const fg = ctx.createGain();
        fg.gain.value = 0.22;
        flutter.connect(fg).connect(am.gain);
        const g = ctx.createGain();
        g.gain.value = 0;
        o.connect(hp).connect(whine).connect(am).connect(g).connect(synth);
        o.start();
        wob.start();
        flutter.start();
        return g;
    });
    let near = 0.5;
    let level = 0;
    let drones = 0;
    let loops: ((level: number, t: number) => void)[] = [];
    const apply = (t: number) => {
        master.gain.setTargetAtTime(level * (0.35 + 0.65 * near), t, 0.25);
        tone.frequency.setTargetAtTime(1400 + 4200 * near, t, 0.25);
    };
    const voices = (t: number) => {
        engines.forEach((g, i) => g.gain.setTargetAtTime(drones > i ? (i === 0 ? 1 : 0.7) : 0, t, 0.3));
        loops.forEach((set, i) => set(drones > i ? (i === 0 ? 1 : 0.7) : 0, t));
    };
    return {
        set(gain, count, t) {
            level = gain;
            drones = count;
            voices(t);
            apply(t);
        },
        adopt(play, t) {
            if (loops.length) return;
            loops = [play(master, 1), play(master, 1.07)];
            synth.gain.setTargetAtTime(0, t, 0.3);
            voices(t);
        },
        ear(n, p, t) {
            near = n;
            pan.pan.setTargetAtTime(p, t, 0.2);
            apply(t);
        },
    };
}

/** A drone's dive: its engine screams up in pitch and level over `dur` s, cut at the impact. */
export function dive(k: Kit, bus: Bus, t: number, dur: number, near: number, pan: number): void {
    const t0 = t;
    const end = t0 + dur;
    const out = place(k, bus, 0.6 - near * 0.35, pan, t0, end - t0 + 0.2);
    const o = osc(k, 'sawtooth', 160, t0, end - t0);
    o.frequency.setValueAtTime(160, t0);
    o.frequency.exponentialRampToValueAtTime(360, end);
    const bp = filter(k, 'bandpass', 1100, 1.2);
    bp.frequency.setValueAtTime(1100, t0);
    bp.frequency.exponentialRampToValueAtTime(2900, end);
    const g = k.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(GAIN.dive, end - 0.02);
    g.gain.linearRampToValueAtTime(0, end);
    o.connect(bp).connect(g).connect(out);
    const air = filter(k, 'bandpass', 900, 0.9);
    air.frequency.setValueAtTime(900, t0);
    air.frequency.exponentialRampToValueAtTime(2400, end);
    const ag = k.ctx.createGain();
    ag.gain.setValueAtTime(0.0001, t0);
    ag.gain.exponentialRampToValueAtTime(GAIN.dive * 0.6, end - 0.02);
    ag.gain.linearRampToValueAtTime(0, end);
    noise(k, k.white, t0, end - t0)
        .connect(air)
        .connect(ag)
        .connect(out);
}

// ---------- the celebrations ----------

/** A crowd far off: a breathing roar of many voices; returns a stop for a held bed. */
export function crowd(k: Kit, bus: Bus, t: number, level: number, dur: number, pan: number, hold: boolean): (t: number) => void {
    const { ctx } = k;
    const life = hold ? 3600 : dur + 0.5;
    const out = place(k, bus, 0.78, pan, t, life);
    const env = ctx.createGain();
    // A slow, even swell in (an exponential ramp would sit silent, then burst in at its end).
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level * GAIN.crowd, t + Math.min(4, dur * 0.3));
    if (!hold) {
        env.gain.setValueAtTime(level * GAIN.crowd, t + dur - 4);
        env.gain.linearRampToValueAtTime(0, t + dur);
    }
    // The swell: slow, uneven surges.
    const swell = ctx.createGain();
    swell.gain.value = 0.75;
    for (const [hz, depth] of [
        [0.13, 0.15],
        [0.31, 0.1],
        [0.071, 0.12],
    ]) {
        const o = osc(k, 'sine', hz * (0.85 + Math.random() * 0.3), t, life);
        const g = ctx.createGain();
        g.gain.value = depth;
        o.connect(g).connect(swell.gain);
    }
    swell.connect(env).connect(out);
    const src = noise(k, k.pink, t, life);
    // Many open vowels at once: three formants that drift.
    for (const [hz, q, share, drift, dhz] of [
        [680, 1.4, 0.8, 90, 0.09],
        [1180, 1.8, 0.65, 160, 0.06],
        [2600, 2.4, 0.28, 220, 0.11],
    ]) {
        const f = filter(k, 'bandpass', hz, q);
        const d = osc(k, 'sine', dhz, t, life);
        const dg = ctx.createGain();
        dg.gain.value = drift;
        d.connect(dg).connect(f.frequency);
        const g = ctx.createGain();
        g.gain.value = share;
        src.connect(f).connect(g).connect(swell);
    }
    return (at) => {
        env.gain.cancelScheduledValues(at);
        env.gain.setTargetAtTime(0, at, 0.6);
    };
}

/** One voice rising out of the crowd: a shout of joy ("ah!", "oh!", "eh!"), wordless. */
export function shout(k: Kit, bus: Bus, t: number, level: number, pan: number): void {
    const f0 = Math.random() < 0.6 ? 190 + Math.random() * 140 : 300 + Math.random() * 220;
    const dur = 0.35 + Math.random() * 0.6;
    const out = place(k, bus, 0.65 + Math.random() * 0.3, pan, t, dur + 0.2);
    const o = osc(k, 'sawtooth', f0, t, dur);
    // Each its own shape: how far it rises, where it peaks, how far it falls.
    const peakAt = 0.15 + Math.random() * 0.4;
    o.frequency.setValueAtTime(f0 * (0.85 + Math.random() * 0.1), t);
    o.frequency.exponentialRampToValueAtTime(f0 * (1.02 + Math.random() * 0.2), t + dur * peakAt);
    o.frequency.exponentialRampToValueAtTime(f0 * (0.65 + Math.random() * 0.25), t + dur);
    const vowels = [
        [760, 1250],
        [520, 920],
        [560, 1850],
    ];
    const [f1, f2] = vowels[Math.floor(Math.random() * vowels.length)];
    const g = k.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + 0.06);
    g.gain.setValueAtTime(level, t + dur * 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    for (const [hz, q, s] of [
        [f1, 5, 1],
        [f2, 7, 0.55],
        [2700, 8, 0.2],
    ]) {
        const sg = k.ctx.createGain();
        sg.gain.value = s;
        o.connect(filter(k, 'bandpass', hz, q)).connect(sg).connect(g);
    }
    g.connect(out);
}

/** A two-finger whistle of joy, rising and falling. */
export function whistle(k: Kit, bus: Bus, t: number, level: number, pan: number): void {
    const f = 2100 + Math.random() * 700;
    const dur = 0.45 + Math.random() * 0.4;
    const out = place(k, bus, 0.7, pan, t, dur + 0.2);
    const o = osc(k, 'sine', f, t, dur);
    o.frequency.setValueAtTime(f * 0.85, t);
    o.frequency.exponentialRampToValueAtTime(f * 1.12, t + dur * 0.35);
    o.frequency.exponentialRampToValueAtTime(f * 0.9, t + dur);
    o.connect(gainEnv(k, t, level, 0.03, dur)).connect(out);
}

/** A crowd clapping together: one smeared beat of many hands. */
export function clap(k: Kit, bus: Bus, t: number, level: number): void {
    const out = place(k, bus, 0.8, (Math.random() - 0.5) * 0.3, t, 0.4);
    noise(k, k.white, t, 0.15).connect(filter(k, 'bandpass', 1500, 0.9)).connect(gainEnv(k, t, level, 0.008, 0.07)).connect(out);
}

/**
 * A zaghrouta (زغرودة): a woman's high voice held a moment, then the tongue's fast trill between "l" and "i", ending on
 * a lift. From a balcony across the street, with the city's echo.
 */
export function ululation(k: Kit, bus: Bus, t: number, level: number, dur: number, pan: number): void {
    const { ctx } = k;
    const f0 = 820 + Math.random() * 260;
    const rate = 7.5 + Math.random() * 2.5;
    const out = place(k, bus, 0.72 + Math.random() * 0.2, pan, t, dur + 0.3);
    const src = osc(k, 'sawtooth', f0, t, dur + 0.05);
    src.frequency.setValueAtTime(f0, t);
    src.frequency.linearRampToValueAtTime(f0 * 0.97, t + dur - 0.25);
    src.frequency.exponentialRampToValueAtTime(f0 * 1.14, t + dur - 0.04);
    // A little vibrato.
    const vib = osc(k, 'sine', 5.5, t, dur + 0.05);
    const vg = ctx.createGain();
    vg.gain.value = f0 * 0.012;
    vib.connect(vg).connect(src.frequency);
    // The trill: a rounded square wave, starting after the held note.
    const trill = osc(k, 'square', rate, t, dur + 0.05);
    const smooth = filter(k, 'lowpass', 28, 0.5);
    trill.connect(smooth);
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.setValueAtTime(0, t + 0.22);
    depth.gain.linearRampToValueAtTime(1, t + 0.32);
    depth.gain.setValueAtTime(1, t + dur - 0.3);
    depth.gain.linearRampToValueAtTime(0, t + dur - 0.2);
    smooth.connect(depth);
    const am = ctx.createGain();
    am.gain.value = 0.52;
    const amDepth = ctx.createGain();
    amDepth.gain.value = 0.48;
    depth.connect(amDepth).connect(am.gain);
    // The voice's pitch dips a little with each "l".
    const pitchDepth = ctx.createGain();
    pitchDepth.gain.value = f0 * 0.035;
    depth.connect(pitchDepth).connect(src.frequency);
    const f2 = filter(k, 'bandpass', 2300, 6);
    const f2Depth = ctx.createGain();
    f2Depth.gain.value = 650;
    depth.connect(f2Depth).connect(f2.frequency);
    for (const [f, share] of [
        [filter(k, 'bandpass', f0 * 1.05, 3), 1],
        [f2, 0.7],
        [filter(k, 'bandpass', 3300, 7), 0.3],
    ] as const) {
        const g = ctx.createGain();
        g.gain.value = share;
        src.connect(f).connect(g).connect(am);
    }
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(level, t + 0.08);
    env.gain.setValueAtTime(level, t + dur - 0.08);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    am.connect(env).connect(out);
}

/** Car horns in a celebration's rhythms: beep-beep-beeep, ta-ta ta-ta-ta, a long hold, a run of short ones. */
const HORN_PATTERNS: [number, number][][] = [
    [
        [0.12, 0.1],
        [0.12, 0.1],
        [0.5, 0],
    ],
    [
        [0.11, 0.09],
        [0.11, 0.24],
        [0.11, 0.09],
        [0.11, 0.09],
        [0.4, 0],
    ],
    [[1.0, 0]],
    [
        [0.14, 0.12],
        [0.14, 0.12],
        [0.14, 0.12],
        [0.14, 0.12],
        [0.14, 0],
    ],
];

export function horn(k: Kit, bus: Bus, t: number, level: number, pan: number, v: number): void {
    const pattern = HORN_PATTERNS[v % HORN_PATTERNS.length];
    const total = pattern.reduce((s, [on, off]) => s + on + off, 0);
    const f = 360 + ((v * 37) % 160);
    const out = place(k, bus, 0.7 + ((v * 13) % 25) / 100, pan, t, total + 0.3);
    const g = k.ctx.createGain();
    g.gain.value = 0;
    const lp = filter(k, 'lowpass', 2400, 0.8);
    const body = filter(k, 'peaking', 1200, 1.5);
    body.gain.value = 6;
    for (const ratio of [1, 1.26]) osc(k, 'square', f * ratio, t, total + 0.05).connect(lp);
    lp.connect(body).connect(g).connect(out);
    let at = t;
    for (const [on, off] of pattern) {
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(level, at + 0.008);
        g.gain.setValueAtTime(level, at + on - 0.012);
        g.gain.linearRampToValueAtTime(0, at + on);
        at += on + off;
    }
}

/** Bursts fired in the air far off, for joy: no impact, a long echo. */
export function festive(k: Kit, bus: Bus, t: number, level: number, pan: number, v: number): void {
    const n = 1 + (v % 3);
    let at = t;
    for (let i = 0; i < n; i++) {
        const rounds = 3 + ((v >> (i + 1)) % 7);
        burst(k, bus, at, { rounds, rate: 9 + (v % 3), pan: pan + (i - 1) * 0.1, far: 0.93 }, GAIN.festive * level * 2);
        at += rounds / 10 + 0.35 + ((v * (i + 3)) % 50) / 100;
    }
}

/**
 * A church bell's strike, rendered once per pitch into a buffer (sums of its partials: hum, prime, minor-third tierce,
 * quint, nominal and the upper ones, each a slowly beating pair, the low ones ringing longest).
 */
const PARTIALS: [number, number, number][] = [
    [0.5, 0.55, 3.6],
    [1, 0.45, 3],
    [1.19, 0.5, 2.6],
    [1.5, 0.22, 2.6],
    [2, 0.65, 2.8],
    [2.51, 0.18, 1.7],
    [2.66, 0.16, 1.5],
    [3.01, 0.2, 1.2],
    [4.07, 0.13, 0.8],
    [5.4, 0.07, 0.5],
];

export function bellBuffer(ctx: BaseAudioContext, prime: number, seconds = 5): AudioBuffer {
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = ctx.createBuffer(1, len, rate);
    const d = buf.getChannelData(0);
    for (const [ratio, amp, decay] of PARTIALS) {
        const f = prime * ratio;
        if (f > rate / 2.2) continue;
        const beat = 0.35 + Math.random() * 0.8;
        const w1 = (2 * Math.PI * f) / rate;
        const w2 = (2 * Math.PI * (f + beat)) / rate;
        const ph = Math.random() * 6.28;
        for (let i = 0; i < len; i++) d[i] += amp * Math.exp(-i / rate / decay) * 0.5 * (Math.sin(w1 * i + ph) + Math.sin(w2 * i));
    }
    // The clapper's knock.
    for (let i = 0; i < rate * 0.01; i++) d[i] += (Math.random() * 2 - 1) * 0.3 * (1 - i / (rate * 0.01));
    let peak = 0;
    for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(d[i]));
    // A soft attack, so the knock never clicks, and a fade to nothing at the buffer's end.
    const tail = rate * 1.5;
    for (let i = 0; i < len; i++) d[i] = (d[i] / peak) * Math.min(1, i / (rate * 0.002), (len - i) / tail);
    return buf;
}

/** Bells by church (v): pitches of the prime, the big bell first. */
export const TOWERS: number[][] = [
    [196, 293.7, 349.2, 392],
    [233.1, 311.1, 370, 466.2],
];

export function strike(k: Kit, bus: Bus, buf: AudioBuffer, t: number, level: number, pan: number, far = 0.6): void {
    const out = place(k, bus, far, pan, t, buf.duration + 0.1);
    const s = k.ctx.createBufferSource();
    s.buffer = buf;
    const g = k.ctx.createGain();
    g.gain.value = level;
    s.connect(g).connect(out);
    s.start(t);
}

/**
 * A festive peal (as Damascus's churches rang on the morning of 8 December): the big bell tolling slowly under the
 * small ones chiming a quick, joyful pattern. Returns the strikes (time from start, bell index, level).
 */
export function pealStrikes(dur: number, v: number): [number, number, number][] {
    const out: [number, number, number][] = [];
    const toll = v === 1 ? 2.2 : 1.9;
    for (let t = 0; t < dur; t += toll) out.push([t, 0, 1]);
    const beat = v === 1 ? 0.27 : 0.31;
    const pattern = v === 1 ? [3, 2, 1, 2, 3, 2, 1, 1] : [2, 3, 1, 3, 2, 3, 1, 3];
    let i = 0;
    // Rung by hand: never quite even, in time or in weight.
    for (let t = 1.1; t < dur - 1; t += beat * (0.9 + Math.random() * 0.2), i++) out.push([t + (Math.random() - 0.5) * 0.06, pattern[i % pattern.length], 0.4 + 0.35 * Math.random()]);
    return out.sort((a, b) => a[0] - b[0]);
}
