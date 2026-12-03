import { describe, expect, it } from 'vitest';
import { downgradeWatch, pickTier } from './tier';

const RTX = 'ANGLE (NVIDIA, Vulkan 1.4.312 (NVIDIA NVIDIA GeForce RTX 4080 SUPER (0x00002702)), NVIDIA)';

describe('pickTier', () => {
    it('is high for an RTX on a desktop', () => {
        expect(pickTier({ gpuRenderer: RTX, mobile: false })).toBe('high');
        expect(pickTier({ gpuRenderer: RTX, deviceMemory: 8, mobile: false })).toBe('high');
    });
    it('is low on any phone, even with a strong GPU', () => {
        expect(pickTier({ gpuRenderer: RTX, deviceMemory: 8, mobile: true })).toBe('low');
        expect(pickTier({ gpuRenderer: 'Apple GPU', mobile: true })).toBe('low');
    });
    it('is low for software and weak mobile GPUs', () => {
        for (const r of [
            'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
            'llvmpipe (LLVM 19.1.7, 256 bits)',
            'Mali-400 MP',
            'Mali-450 MP',
            'Adreno (TM) 306',
            'Adreno (TM) 418',
            'Adreno (TM) 540',
        ]) {
            expect(pickTier({ gpuRenderer: r, mobile: false }), r).toBe('low');
        }
    });
    it('keeps high for strong GPUs whose names only look alike', () => {
        expect(pickTier({ gpuRenderer: 'Adreno (TM) 740', mobile: false })).toBe('high');
        expect(pickTier({ gpuRenderer: 'Mali-G710', mobile: false })).toBe('high');
    });
    it('is low with 4 GB of memory or less', () => {
        expect(pickTier({ gpuRenderer: RTX, deviceMemory: 4, mobile: false })).toBe('low');
        expect(pickTier({ gpuRenderer: RTX, deviceMemory: 2, mobile: false })).toBe('low');
        expect(pickTier({ gpuRenderer: RTX, deviceMemory: 8, mobile: false })).toBe('high');
    });
});

describe('downgradeWatch', () => {
    // Readings are half-second windows: (fps, window ms).
    const feed = (w: ReturnType<typeof downgradeWatch>, fps: number, windows: number) => {
        let low = false;
        for (let i = 0; i < windows; i++) low = w.sample(fps, 500);
        return low;
    };
    it('drops to low after 3 s of consecutive windows under 40 fps', () => {
        const w = downgradeWatch();
        expect(feed(w, 30, 5)).toBe(false); // 2.5 s
        expect(feed(w, 30, 1)).toBe(true); // 3.0 s
    });
    it('a window at or above 40 fps resets the count', () => {
        const w = downgradeWatch();
        feed(w, 30, 5);
        w.sample(60, 500);
        expect(feed(w, 30, 5)).toBe(false);
    });
    it('a hidden tab or a stall resets the count: slow, 10 s hidden, slow does not drop', () => {
        const w = downgradeWatch();
        feed(w, 30, 1);
        w.reset(); // frames skipped while hidden (wall clock moves 10 s, but that time is not counted)
        expect(feed(w, 30, 1)).toBe(false);
        expect(feed(w, 30, 4)).toBe(false); // 2.5 s since the reset
    });
    it('once low, it stays low', () => {
        const w = downgradeWatch();
        feed(w, 20, 6);
        expect(w.sample(60, 500)).toBe(true);
        w.reset();
        expect(w.sample(60, 500)).toBe(true);
    });
});
