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
    it('drops to low after 3 s in a row under 40 fps', () => {
        const watch = downgradeWatch();
        let t = 0;
        let low = false;
        for (; t <= 2900; t += 100) low = watch(30, t);
        expect(low).toBe(false);
        for (; t <= 3200; t += 100) low = watch(30, t);
        expect(low).toBe(true);
    });
    it('a good spell resets the count', () => {
        const watch = downgradeWatch();
        for (let t = 0; t <= 2500; t += 100) watch(30, t);
        watch(60, 2600);
        let low = false;
        for (let t = 2700; t <= 5000; t += 100) low = watch(30, t);
        expect(low).toBe(false);
    });
    it('once low, it stays low', () => {
        const watch = downgradeWatch();
        for (let t = 0; t <= 3100; t += 100) watch(20, t);
        expect(watch(60, 3200)).toBe(true);
    });
});
