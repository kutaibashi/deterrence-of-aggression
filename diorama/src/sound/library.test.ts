import { describe, expect, it } from 'vitest';
import { createLibrary } from './library';
import { CLIPS } from './samples';

const fakeCtx = (bad: (bytes: string) => boolean) =>
    ({
        decodeAudioData: async (b: ArrayBuffer) => {
            const s = new TextDecoder().decode(b);
            if (bad(s)) throw new Error('cannot decode');
            return { duration: 1, from: s } as unknown as AudioBuffer;
        },
    }) as unknown as BaseAudioContext;

const fakeFetch = (log: string[], missing: (url: string) => boolean = () => false) => async (url: string) => {
    log.push(url);
    return { ok: !missing(url), arrayBuffer: async () => new TextEncoder().encode(url).buffer as ArrayBuffer };
};

describe('the clip library', () => {
    it('fetches nothing until load(), then every clip once, however often load() is called', async () => {
        const log: string[] = [];
        const lib = createLibrary(fakeCtx(() => false), { fetch: fakeFetch(log), opus: true });
        expect(log).toEqual([]);
        expect(lib.get('bell')).toBeNull();
        await Promise.all([lib.load(), lib.load()]);
        await lib.load();
        expect(log).toHaveLength(Object.keys(CLIPS).length);
        expect(log.every((u) => u.endsWith('.webm'))).toBe(true);
        expect(lib.get('bell')).not.toBeNull();
        expect(lib.status()).toEqual({ ready: Object.keys(CLIPS).length, failed: [], total: Object.keys(CLIPS).length });
    });
    it('falls back to M4A when WebM will not decode or is missing, and to nothing (the synth) when neither works', async () => {
        const log: string[] = [];
        const lib = createLibrary(
            fakeCtx((s) => s.endsWith('.webm') || s.includes('door')),
            { fetch: fakeFetch(log, (u) => u.includes('jet.webm')), opus: true },
        );
        await lib.load();
        expect((lib.get('bell') as unknown as { from: string }).from).toBe('./sound/bell.m4a');
        expect((lib.get('jet') as unknown as { from: string }).from).toBe('./sound/jet.m4a');
        expect(lib.get('door')).toBeNull();
        expect(lib.status().failed).toEqual(['door']);
    });
    it('a browser without Opus asks for M4A only', async () => {
        const log: string[] = [];
        await createLibrary(fakeCtx(() => false), { fetch: fakeFetch(log), opus: false }).load();
        expect(log.every((u) => u.endsWith('.m4a'))).toBe(true);
    });
});
