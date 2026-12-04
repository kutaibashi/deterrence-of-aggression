import { describe, expect, it } from 'vitest';
import { createCore } from './core';
import { BURST_CLIPS, FAR_CLIPS, GUNBED_CLIPS, SINGLE_CLIPS, type ClipName } from './samples';

// A stand-in for an AudioContext that builds nothing audible but notes every buffer a source starts, so the desk's
// choices (a recording or the synthesised voice) can be read back.
type Started = { buffer: unknown; at: number; rate: number };

function fakeCtx() {
    const started: Started[] = [];
    const param = () => {
        const p = {
            value: 0,
            setValueAtTime: () => p,
            linearRampToValueAtTime: () => p,
            exponentialRampToValueAtTime: () => p,
            setTargetAtTime: () => p,
            cancelScheduledValues: () => p,
        };
        return p;
    };
    const node = (): AudioNode => {
        const target: Record<string | symbol, unknown> = {
            buffer: null,
            connect: (n: unknown) => n,
            disconnect: () => undefined,
            stop: () => undefined,
        };
        const proxy: Record<string | symbol, unknown> = new Proxy(target, {
            get(t, key) {
                if (key === 'start') return (at = 0) => started.push({ buffer: t.buffer, at, rate: (proxy.playbackRate as { value: number }).value });
                if (!(key in t)) t[key] = param();
                return t[key];
            },
        });
        return proxy as unknown as AudioNode;
    };
    const buffer = (channels: number, length: number, sampleRate: number) => ({
        length,
        sampleRate,
        numberOfChannels: channels,
        duration: length / sampleRate,
        getChannelData: () => new Float32Array(length),
    });
    const ctx = new Proxy({ sampleRate: 8000, currentTime: 0, createBuffer: buffer } as Record<string, unknown>, {
        get(t, key: string) {
            if (key in t) return t[key];
            if (key.startsWith('create')) return () => node();
            return undefined;
        },
    });
    return { ctx: ctx as unknown as BaseAudioContext, started, out: node() };
}

/** Fake decoded clips: an object naming its clip, a few seconds long. */
const clipBuffers = (names: readonly ClipName[]) => new Map(names.map((n) => [n, { name: n, duration: 3 } as unknown as AudioBuffer]));
const GUNS = [...BURST_CLIPS, ...SINGLE_CLIPS];
const gunsOf = (s: Started[]) => s.map((x) => (x.buffer as { name?: ClipName } | null)?.name).filter((n): n is ClipName => !!n);

describe('the desk plays recorded gunfire', () => {
    it('before the clips decode, a celebration and a firefight fire the synthesised guns (no recording started)', () => {
        const { ctx, started, out } = fakeCtx();
        const core = createCore(ctx, out);
        core.handle({ type: 'celebrate', city: 'حماة', size: 'city' }, 0);
        core.handle({ type: 'firefight', count: 8 }, 0);
        core.tick(20);
        expect(gunsOf(started)).toEqual([]);
        // The synthesised rounds are noise bursts: many sources started.
        expect(started.length).toBeGreaterThan(40);
    });
    it('once decoded, a celebration plays real bursts and single shots, near and far, never the same clip twice in a row', () => {
        const { ctx, started, out } = fakeCtx();
        const lib = clipBuffers(GUNS);
        const core = createCore(ctx, out, { get: (n) => lib.get(n) ?? null });
        core.handle({ type: 'celebrate', city: 'دمشق', size: 'capital' }, 0);
        core.tick(30);
        const heard = gunsOf(started);
        expect(heard.length).toBeGreaterThanOrEqual(15);
        for (let i = 1; i < heard.length; i++) expect(heard[i]).not.toBe(heard[i - 1]);
        expect(heard.some((n) => FAR_CLIPS.has(n))).toBe(true);
        expect(heard.some((n) => BURST_CLIPS.includes(n) && !FAR_CLIPS.has(n))).toBe(true);
        expect(heard.some((n) => SINGLE_CLIPS.includes(n) && !FAR_CLIPS.has(n))).toBe(true);
        expect(new Set(heard).size).toBeGreaterThan(8);
        // Pitched a touch either way.
        const rates = started.filter((s) => GUNS.includes((s.buffer as { name?: ClipName } | null)?.name as ClipName)).map((s) => s.rate);
        for (const r of rates) {
            expect(r).toBeGreaterThanOrEqual(0.96);
            expect(r).toBeLessThanOrEqual(1.04);
        }
    });
    it('once decoded, the fighting plays the same bursts with the gun beds low under it', () => {
        const { ctx, started, out } = fakeCtx();
        const lib = clipBuffers([...GUNS, ...GUNBED_CLIPS]);
        const core = createCore(ctx, out, { get: (n) => lib.get(n) ?? null });
        core.handle({ type: 'firefight', count: 10 }, 0);
        for (let t = 0.5; t <= 20; t += 0.5) core.tick(t);
        const heard = gunsOf(started);
        const shots = heard.filter((n) => GUNS.includes(n));
        expect(shots.length).toBeGreaterThan(20);
        for (let i = 1; i < shots.length; i++) expect(shots[i]).not.toBe(shots[i - 1]);
        // Each bed started once, looping.
        for (const b of GUNBED_CLIPS) expect(heard.filter((n) => n === b)).toHaveLength(1);
    });
});
