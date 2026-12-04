// The sound's mixing desk, on any BaseAudioContext: the live page's (engine.ts) or an OfflineAudioContext (renders
// for listening). It owns the beds (room tone, the columns' rumble, the bikes, the drones' buzz), the shared reverb, the
// small-arms scheduler and the celebration scenes, and turns bus events into voices. Things that run on (bursts,
// a scene's voices) are scheduled a little ahead by tick(), so a long scene never builds all its nodes at once.
// A voice plays its recording (real.ts) once the clip library has it, else its synthesised self (synth.ts); a bed
// crossfades to its recording when the clip arrives (checked on each tick). Gunfire, in the celebrations and the
// fighting alike, plays a random recorded burst or shot (never the one just heard) once they decode, with two loops of a
// far firefight low under the fighting.

import type { SoundEvent } from './bus';
import { bikeGain, GAIN, rumbleGain } from './cues';
import type { Library } from './library';
import * as real from './real';
import { boomVariant, CLIPS, FAR_CLIPS, gunbedMix, rumbleMix, shotVariant, TRIM, type ClipName } from './samples';
import { burstsBetween, celebrationPlan, DIVE_S, droneGain, finalePlan, limiter, seeded, tollTimes, type PlanItem } from './plan';
import { APPROACH_MS } from '../scene/plans';
import {
    burst,
    buzz,
    clap,
    crowd,
    dive,
    envelope,
    horn,
    impact,
    jet,
    launch,
    makeKit,
    shout,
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

const NO_CLIPS: Pick<Library, 'get'> = { get: () => null };

export function createCore(ctx: BaseAudioContext, out: AudioNode, lib: Pick<Library, 'get'> = NO_CLIPS): Core {
    const k = makeKit(ctx);
    const clip = (name: ClipName) => lib.get(name);
    const hitRand = seeded(777);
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
    const roomSynth = ctx.createGain();
    room.connect(roomFilter).connect(roomSynth).connect(roomGain).connect(out);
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
    let movingNow = 0;
    let bikesNow = 0;
    // Tracer lanes firing now.
    let lanes = 0;

    const drones = buzz(k, bus);
    let ear = { near: 0.5, pan: 0 };

    // The recorded beds, each started once its clip has decoded: the columns (an APC and a tank, far off, darkened),
    // the bikes riding ahead of them, the wind as room tone (into the room's breathing level), the drones' buzz.
    const far = (hz: number) => {
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = hz;
        f.Q.value = 0.5;
        const wet = ctx.createGain();
        wet.gain.value = 0.35;
        f.connect(out);
        f.connect(wet).connect(verbIn);
        return f;
    };
    const beds: { apc?: real.Bed; tank?: real.Bed; moto?: real.Bed; wind?: boolean; buzz?: boolean; gunA?: real.Bed; gunB?: real.Bed } = {};
    const setRumble = (t: number) => {
        const m = rumbleMix(movingNow);
        beds.apc?.set(m.apc * TRIM.rumble, t);
        beds.tank?.set(m.tank * TRIM.rumble, t);
        // The synthesised rumble only while the APC loop (which carries a single column) has not arrived.
        rumbleGainNode.gain.setTargetAtTime(beds.apc ? 0 : rumbleGain(movingNow), t, 0.5);
    };
    const setGunbed = (t: number) => {
        const m = gunbedMix(lanes);
        beds.gunA?.set(m.a * GAIN.gunbed * TRIM.gunbedA, t, 1.2);
        beds.gunB?.set(m.b * GAIN.gunbed * TRIM.gunbedB, t, 1.2);
    };
    const adopt = (t: number) => {
        const apc = !beds.apc && clip('rumble-apc');
        if (apc) beds.apc = real.bed(k, apc, far(1400), CLIPS['rumble-apc'].seconds);
        const tank = !beds.tank && clip('rumble-tank');
        if (tank) beds.tank = real.bed(k, tank, far(900), CLIPS['rumble-tank'].seconds);
        if (apc || tank) setRumble(t);
        const moto = !beds.moto && clip('moto');
        if (moto) {
            beds.moto = real.bed(k, moto, far(2600), CLIPS.moto.seconds);
            beds.moto.set(bikeGain(bikesNow) * TRIM.moto, t);
        }
        const wind = !beds.wind && clip('wind');
        if (wind) {
            beds.wind = true;
            const f = ctx.createBiquadFilter();
            f.type = 'lowpass';
            f.frequency.value = 1200;
            f.connect(roomGain);
            real.bed(k, wind, f, CLIPS.wind.seconds).set(TRIM.room, t, 2);
            roomSynth.gain.setTargetAtTime(0, t, 2);
        }
        // The far firefight under the fighting: two loops a hair apart in speed, so they never fall into step.
        const gunA = !beds.gunA && clip('gunbed-a');
        if (gunA) beds.gunA = real.bed(k, gunA, far(1600), CLIPS['gunbed-a'].seconds, 0.98);
        const gunB = !beds.gunB && clip('gunbed-b');
        if (gunB) beds.gunB = real.bed(k, gunB, far(1300), CLIPS['gunbed-b'].seconds, 1.02);
        if (gunA || gunB) setGunbed(t);
        const buzzClip = !beds.buzz && clip('buzz');
        if (buzzClip) {
            beds.buzz = true;
            drones.adopt((into, rate) => {
                const b = real.bed(k, buzzClip, into, CLIPS.buzz.seconds, rate);
                return (level, at) => b.set(level * TRIM.buzz, at, 0.3);
            }, t);
        }
    };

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
    const shotsRoom = limiter(3, 1);
    const jetRoom = limiter(1, 1);

    // ---------- small arms ----------
    const fire = { next: 0, until: 0 };
    const fireRand = seeded(12345);
    const distantRoom = limiter(2, 1);

    // One gun, recorded: a random clip of its kind, never the one heard just before (whatever played it: a celebration
    // or the fighting), varied in pitch and place; false while nothing new has decoded (the caller synthesises it).
    let lastShot: ClipName | null = null;
    const shotRand = seeded(4242);
    const decoded = (name: ClipName) => clip(name) !== null;
    const gun = (b: Bus, at: number, kind: 'burst' | 'single', layer: 'near' | 'distant', pan: number, far: number, level: number) => {
        const shot = shotVariant(kind, layer, pan, shotRand, lastShot, decoded);
        const buf = shot && clip(shot.clip);
        if (!shot || !buf) return false;
        lastShot = shot.clip;
        // A far recording already carries its distance (and the valley's echo): placed nearer, so it is not darkened twice.
        const recordedFar = FAR_CLIPS.has(shot.clip);
        real.gunfire(k, b, buf, at, level, shot.pan, recordedFar ? Math.min(far, 0.6) : far, shot.rate, recordedFar ? TRIM.gunfireFar : TRIM.gunfire);
        return true;
    };

    // ---------- scenes ----------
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
                // A recorded crowd already cheers, whistles and claps: the synthesised voices rising out of it are
                // only for the synthesised crowd.
                const name: ClipName = (i.v ?? 1) % 2 ? 'crowd-a' : 'crowd-b';
                const recorded = clip(name);
                if (recorded) {
                    sc.stops.push(real.crowd(k, sbus, recorded, CLIPS[name].seconds, name === 'crowd-a' ? TRIM.crowdA : TRIM.crowdB, at, i.level, dur, i.pan, !!i.hold));
                    break;
                }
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
            case 'horn': {
                const convoy = clip('convoy');
                if (convoy) real.horns(k, sbus, convoy, at, i.level, i.pan, i.v ?? 0);
                else horn(k, sbus, at, GAIN.horn * i.level, i.pan, i.v ?? 0);
                break;
            }
            case 'fireworks': {
                // The capital's (and the finale's) big spells from the barrage, a city's from the distant fireworks.
                const big = i.level >= 0.9 ? clip('barrage') : null;
                const b = big ?? clip('fireworks');
                if (b) real.fireworks(k, sbus, b, big ? TRIM.barrage : TRIM.fireworks, at, i.level, i.pan, i.dur ?? 5, i.v ?? 0);
                break;
            }
            case 'shots':
            case 'distant': {
                // Gunfire in the air for joy: a recorded burst or single shot once they decode (the near guns from the
                // near recordings, the distant layer from the far ones), else synthesised; never more than a few
                // bursts in a second, whatever scenes overlap.
                if (!(i.voice === 'shots' ? shotsRoom : distantRoom)(at)) break;
                const rounds = i.rounds ?? 4;
                const far = i.far ?? 0.9;
                const level = GAIN.festive * 2 * i.level;
                if (!gun(sbus, at, rounds === 1 ? 'single' : 'burst', i.voice === 'shots' ? 'near' : 'distant', i.pan, far, level)) burst(k, sbus, at, { rounds, rate: i.rate ?? 10, pan: i.pan, far }, level);
                break;
            }
            // The bells: one recording (a single church bell), struck once (the morning's first bell, Idlib's clock
            // tower) or tolling slowly far off; silent until it decodes (no synthesised bells: they sounded like
            // clashing pianos).
            case 'clock': {
                const b = clip('bell');
                if (b) real.single(k, sbus, b, at, GAIN.clock * TRIM.clock * i.level, i.pan, 0.72);
                break;
            }
            case 'bell': {
                const b = clip('bell');
                if (b) real.single(k, sbus, b, at, GAIN.bell * TRIM.clock * i.level, i.pan, 0.8);
                break;
            }
            case 'toll':
                for (const s of tollTimes(i.dur ?? 12, i.v ?? 1)) {
                    const lvl = GAIN.bell * TRIM.clock * i.level * 0.8;
                    sc.jobs.push({
                        at: at + s,
                        run: (t) => {
                            const b = clip('bell');
                            if (b) real.single(k, sbus, b, t, lvl, i.pan, 0.86);
                        },
                    });
                }
                break;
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

    // A strike: a recorded explosion varied per hit once the booms have decoded, else synthesised.
    const strikeLands = (at: number, kind: 'drone' | 'airstrike' | 'shelling', weight: number) => {
        const hit = boomVariant(kind, hitRand);
        const b = clip(hit.clip);
        if (b) real.impact(k, bus, b, at, kind, weight, hit);
        else impact(k, bus, at, kind, weight);
    };

    return {
        handle(e, t) {
            switch (e.type) {
                case 'step':
                    click(t + 0.01);
                    endScenes(t);
                    break;
                case 'thud':
                    strikeLands(t + 0.02 + Math.random() * 0.12, 'shelling', e.weight);
                    break;
                case 'impact':
                    if (impactRoom[e.kind](t)) strikeLands(t + 0.01 + Math.random() * 0.1, e.kind, e.weight);
                    break;
                case 'launch': {
                    const b = e.rocket ? null : clip('boom-b');
                    if (b) real.launch(k, bus, b, t + 0.02);
                    else launch(k, bus, t + 0.02, e.rocket);
                    break;
                }
                case 'jet':
                    if (jetRoom(t)) {
                        const b = clip('jet');
                        if (b) real.jet(k, bus, b, t + 0.02, APPROACH_MS / 1000);
                        else jet(k, bus, t + 0.02, APPROACH_MS / 1000);
                    }
                    break;
                case 'door': {
                    const b = clip('door');
                    if (b) real.single(k, bus, b, t + 0.02, GAIN.door * TRIM.door, -0.1, 0.6);
                    break;
                }
                case 'bikes':
                    bikesNow = e.count;
                    beds.moto?.set(bikeGain(e.count) * TRIM.moto, t);
                    break;
                case 'chime':
                    chime(t + 0.03);
                    break;
                case 'moving':
                    movingNow = e.count;
                    setRumble(t);
                    break;
                case 'drones':
                    drones.set(droneGain(e.count), e.count, t);
                    break;
                case 'droneEar':
                    ear = { near: e.near, pan: e.pan };
                    drones.ear(e.near, e.pan, t);
                    break;
                case 'dive':
                    if (diveRoom(t)) {
                        const b = clip(hitRand() < 0.6 ? 'dive-a' : 'dive-b');
                        if (b) real.dive(k, bus, b, t + 0.01, DIVE_S, ear.near, ear.pan);
                        else dive(k, bus, t + 0.01, DIVE_S, ear.near, ear.pan);
                    }
                    break;
                case 'firefight':
                    lanes = e.count;
                    if (lanes <= 0) fire.next = 0;
                    if (fire.until < t) fire.until = t;
                    setGunbed(t);
                    break;
                case 'celebrate':
                    startScene(celebrationPlan(e.size, hashText(e.city)), t + 0.6);
                    break;
                case 'finale': {
                    const plan = finalePlan(1);
                    // Idlib's clock tower strikes once as the camera reaches it (silent if the bell has not decoded).
                    if (e.bellAt !== undefined) plan.push({ at: Math.max(0, e.bellAt - 0.2), voice: 'clock', level: 1, pan: 0.15 });
                    startScene(plan, t + 0.2);
                    break;
                }
            }
        },
        tick(until) {
            adopt(ctx.currentTime);
            if (lanes > 0 && until > fire.until) {
                // The fighting's bursts: the recorded guns once they decode (a far one now and then from the far
                // recordings), each at the synthesised burst's gain and place; synthesised until then.
                for (const b of burstsBetween(lanes, fire.until, until, fireRand, fire)) {
                    const layer = b.far >= 0.9 && shotRand() < 0.35 ? 'distant' : 'near';
                    if (!gun(bus, b.at, b.rounds >= 3 ? 'burst' : 'single', layer, b.pan, b.far, GAIN.shot)) burst(k, bus, b.at, b);
                }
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
            movingNow = 0;
            bikesNow = 0;
            rumbleGainNode.gain.setTargetAtTime(0, t, 0.1);
            beds.apc?.set(0, t, 0.1);
            beds.tank?.set(0, t, 0.1);
            beds.moto?.set(0, t, 0.1);
            drones.set(0, 0, t);
            lanes = 0;
            fire.next = 0;
            setGunbed(t);
            for (const sc of scenes.splice(0)) {
                for (const g of [sc.group, sc.wet]) g.gain.setTargetAtTime(0, t, 0.1);
                for (const s of sc.stops) s(t);
            }
        },
    };
}
