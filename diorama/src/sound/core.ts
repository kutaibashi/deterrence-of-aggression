// The sound's mixing desk, on any BaseAudioContext: the live page's (engine.ts) or an OfflineAudioContext (renders
// for listening). It owns the beds (room tone, the columns' rumble, the drones' buzz), the shared reverb, the
// small-arms scheduler and the celebration scenes, and turns bus events into voices. Things that run on (bursts,
// a scene's voices) are scheduled a little ahead by tick(), so a long scene never builds all its nodes at once.

import type { SoundEvent } from './bus';
import { GAIN, rumbleGain } from './cues';
import { burstsBetween, celebrationPlan, DIVE_S, droneGain, finalePlan, limiter, seeded, type PlanItem } from './plan';
import { APPROACH_MS } from '../scene/plans';
import {
    bellBuffer,
    burst,
    buzz,
    clap,
    crowd,
    dive,
    envelope,
    festive,
    horn,
    impact,
    jet,
    launch,
    makeKit,
    pealStrikes,
    shout,
    strike,
    TOWERS,
    ululation,
    valleyVerb,
    whistle,
    type Bus,
} from './synth';

export interface Core {
    /** Plays an event at context time t (now, for the live page). */
    handle(e: SoundEvent, t: number): void;
    /** Schedules what runs on, up to context time `until`. */
    tick(until: number): void;
    /** Silences the live beds and scenes (sound turned off). */
    hush(t: number): void;
}

type Job = { at: number; run: (at: number) => void };

const hashText = (s: string) => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
};

export function createCore(ctx: BaseAudioContext, out: AudioNode): Core {
    const k = makeKit(ctx);
    const verb = valleyVerb(ctx);
    const verbIn = ctx.createGain();
    verbIn.gain.value = 0.7;
    verbIn.connect(verb).connect(out);
    const bus: Bus = { dry: out, wet: verbIn };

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
    const room = loop(k.brown);
    room.connect(roomFilter).connect(roomGain).connect(out);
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
    const rumble = loop(k.brown);
    rumble.playbackRate.value = 0.8;
    rumble.connect(rumbleFilter).connect(rumbleGainNode).connect(out);
    lfo(0.35, 18, rumbleFilter.frequency);
    rumble.start();

    const drones = buzz(k, bus);
    let ear = { near: 0.5, pan: 0 };

    // A soft paper-and-brass tick: a breath of filtered noise and a small high ring.
    const click = (t: number) => {
        const n = ctx.createBufferSource();
        n.buffer = k.white;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1700;
        bp.Q.value = 0.9;
        const ng = ctx.createGain();
        envelope(ng.gain, t, GAIN.click, 0.004, 0.07);
        n.connect(bp).connect(ng).connect(out);
        n.start(t, Math.random(), 0.12);
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = 2350;
        const og = ctx.createGain();
        // Silent until its envelope starts (a gain is 1 by default: the ring would click for its first 6 ms).
        og.gain.value = 0;
        envelope(og.gain, t + 0.006, GAIN.click * 0.18, 0.003, 0.16);
        o.connect(og).connect(out);
        o.start(t);
        o.stop(t + 0.25);
    };

    // A short warm chime: a soft fundamental with a fifth and an octave, slow to fade.
    const chime = (t: number) => {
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
            o.connect(g).connect(out);
            o.start(t);
            o.stop(t + 2.8);
        }
    };

    // Strikes that land in the same instant (several drones at once) are let through a few at a time.
    const impactRoom = { drone: limiter(3, 0.15), airstrike: limiter(2, 0.15), shelling: limiter(3, 0.15) };
    const diveRoom = limiter(2, 0.2);
    const jetRoom = limiter(1, 1);

    // ---------- small arms ----------
    let lanes = 0;
    const fire = { next: 0, until: 0 };
    const fireRand = seeded(12345);

    // ---------- scenes ----------
    const bells = new Map<number, AudioBuffer>();
    const bell = (hz: number) => {
        let b = bells.get(hz);
        if (!b) bells.set(hz, (b = bellBuffer(ctx, hz)));
        return b;
    };
    interface Scene {
        start: number;
        jobs: Job[];
        group: GainNode;
        wet: GainNode;
        stops: ((t: number) => void)[];
    }
    const scenes: Scene[] = [];
    const playItem = (sc: Scene, sbus: Bus, i: PlanItem, at: number) => {
        const r = seeded(i.v ?? 1);
        switch (i.voice) {
            case 'crowd': {
                const dur = i.dur ?? 10;
                sc.stops.push(crowd(k, sbus, at, i.level, dur, i.pan, !!i.hold));
                // Voices rising out of it: shouts, whistles; claps in the finale's main crowd at its height.
                const span = i.hold ? 600 : dur - 2.5;
                let s = 0.4;
                while (s < span) {
                    const u = s / Math.max(dur, 1);
                    const swell = i.hold ? 0.25 : Math.sin(Math.min(1, u) * Math.PI) * 0.8 + 0.2;
                    // Many voices at the swell's height, a few at its ends (a held bed: now and then).
                    s += Math.max(0.05, -Math.log(1 - r()) / (1 + 9 * swell * i.level));
                    const pan = (r() * 2 - 1) * 0.9;
                    const lvl = GAIN.crowd * i.level * 0.42 * (0.4 + 0.6 * swell) * (0.45 + r() * 0.55);
                    if (r() < 0.08) sc.jobs.push({ at: at + s, run: (t) => whistle(k, sbus, t, lvl * 0.5, pan) });
                    else sc.jobs.push({ at: at + s, run: (t) => shout(k, sbus, t, lvl, pan) });
                }
                if (i.v === 4) for (let s = 14; s < 30; s += 0.46) sc.jobs.push({ at: at + s, run: (t) => clap(k, sbus, t, GAIN.crowd * 0.5 * Math.sin(((s - 14) / 16) * Math.PI)) });
                break;
            }
            case 'ulul':
                ululation(k, sbus, at, GAIN.ulul * i.level, i.dur ?? 2.4, i.pan);
                break;
            case 'horn':
                horn(k, sbus, at, GAIN.horn * i.level, i.pan, i.v ?? 0);
                break;
            case 'shots':
                festive(k, sbus, at, i.level, i.pan, i.v ?? 0);
                break;
            case 'bell':
                strike(k, sbus, bell(TOWERS[0][0]), at, GAIN.bell * i.level, i.pan, 0.75);
                break;
            case 'peal': {
                const tower = TOWERS[((i.v ?? 1) - 1) % TOWERS.length];
                for (const [s, b, l] of pealStrikes(i.dur ?? 12, i.v ?? 1)) {
                    const lvl = GAIN.bell * i.level * l;
                    sc.jobs.push({ at: at + s, run: (t) => strike(k, sbus, bell(tower[b]), t, lvl, i.pan + (b - 1.5) * 0.06, 0.62) });
                }
                break;
            }
        }
    };
    const startScene = (plan: PlanItem[], t: number) => {
        const group = ctx.createGain();
        const wet = ctx.createGain();
        group.connect(out);
        wet.connect(verbIn);
        const sc: Scene = { start: t, jobs: [], group, wet, stops: [] };
        const sbus: Bus = { dry: group, wet };
        for (const i of plan) sc.jobs.push({ at: t + i.at, run: (at) => playItem(sc, sbus, i, at) });
        scenes.push(sc);
    };
    const endScenes = (t: number) => {
        for (const sc of scenes.splice(0)) {
            // A step event in the same moment as the scene's own start (the page opening) does not end it.
            if (t - sc.start < 0.3) {
                scenes.push(sc);
                continue;
            }
            for (const g of [sc.group, sc.wet]) g.gain.setTargetAtTime(0, t, 0.5);
            for (const s of sc.stops) s(t);
            sc.jobs.length = 0;
        }
    };

    return {
        handle(e, t) {
            switch (e.type) {
                case 'step':
                    click(t + 0.01);
                    endScenes(t);
                    break;
                case 'thud':
                    impact(k, bus, t + 0.02 + Math.random() * 0.12, 'shelling', e.weight);
                    break;
                case 'impact':
                    if (impactRoom[e.kind](t)) impact(k, bus, t + 0.01 + Math.random() * 0.1, e.kind, e.weight);
                    break;
                case 'launch':
                    launch(k, bus, t + 0.02, e.rocket);
                    break;
                case 'jet':
                    if (jetRoom(t)) jet(k, bus, t + 0.02, APPROACH_MS / 1000);
                    break;
                case 'chime':
                    chime(t + 0.03);
                    break;
                case 'moving':
                    rumbleGainNode.gain.setTargetAtTime(rumbleGain(e.count), t, 0.5);
                    break;
                case 'drones':
                    drones.set(droneGain(e.count), e.count, t);
                    break;
                case 'droneEar':
                    ear = { near: e.near, pan: e.pan };
                    drones.ear(e.near, e.pan, t);
                    break;
                case 'dive':
                    if (diveRoom(t)) dive(k, bus, t + 0.01, DIVE_S, ear.near, ear.pan);
                    break;
                case 'firefight':
                    lanes = e.count;
                    if (lanes <= 0) fire.next = 0;
                    if (fire.until < t) fire.until = t;
                    break;
                case 'celebrate':
                    startScene(celebrationPlan(e.size, hashText(e.city)), t + 0.6);
                    break;
                case 'finale':
                    startScene(finalePlan(1), t + 0.2);
                    break;
            }
        },
        tick(until) {
            if (lanes > 0 && until > fire.until) {
                for (const b of burstsBetween(lanes, fire.until, until, fireRand, fire)) burst(k, bus, b.at, b);
                fire.until = until;
            }
            for (const sc of scenes) {
                const due = sc.jobs.filter((j) => j.at < until).sort((a, b) => a.at - b.at);
                if (!due.length) continue;
                sc.jobs = sc.jobs.filter((j) => j.at >= until);
                for (const j of due) j.run(j.at);
            }
        },
        hush(t) {
            rumbleGainNode.gain.setTargetAtTime(0, t, 0.1);
            drones.set(0, 0, t);
            lanes = 0;
            fire.next = 0;
            for (const sc of scenes.splice(0)) {
                for (const g of [sc.group, sc.wet]) g.gain.setTargetAtTime(0, t, 0.1);
                for (const s of sc.stops) s(t);
            }
        },
    };
}
