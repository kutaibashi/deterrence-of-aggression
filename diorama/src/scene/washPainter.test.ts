import { readFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import type { Texture } from 'three';
import { describe, expect, it } from 'vitest';
import type { TerrainMeta } from '../data/types';
import { unpackControl, type PackedControl } from '../data/controlPack';
import type { CreateCanvas } from './basePaint';
import { createWashPainter, WARM_MAX, type Schedule } from './washPainter';

const meta = JSON.parse(readFileSync('public/terrain/terrain.json', 'utf8')) as TerrainMeta;
const control = unpackControl(JSON.parse(readFileSync('public/data/control.json', 'utf8')) as PackedControl);
const factory = createCanvas as unknown as CreateCanvas;

function setup() {
    const queue: (() => void)[] = [];
    const schedule: Schedule = (fn) => queue.push(fn);
    const disposed: string[] = [];
    const uploaded: Texture[] = [];
    let n = 0;
    const makeTexture = () => {
        const id = `t${n++}`;
        return { id, dispose: () => disposed.push(id) } as unknown as Texture;
    };
    const painter = createWashPainter({ control, meta, size: 256, createCanvas: factory, makeTexture, schedule, upload: (t) => uploaded.push(t) });
    return { painter, queue, disposed, uploaded };
}

describe('createWashPainter', () => {
    it('paints a key once and serves it from the cache after', () => {
        const { painter } = setup();
        const a = painter.get('d1s1');
        expect(painter.paints).toBe(1);
        expect(painter.get('d1s1')).toBe(a);
        expect(painter.paints).toBe(1);
    });

    it('prewarm paints when idle, then get() does not repaint', () => {
        const { painter, queue, uploaded } = setup();
        painter.prewarm('d1s2');
        expect(painter.paints).toBe(0); // nothing until the idle callback runs
        expect(queue).toHaveLength(1);
        queue.shift()!();
        expect(painter.paints).toBe(1);
        expect(uploaded.length).toBe(2); // wash and the gain glow, uploaded ahead
        const e = painter.get('d1s2');
        expect(e?.glow).not.toBeNull();
        expect(painter.paints).toBe(1);
    });

    it('ignores repeat, cached, unknown and empty keys', () => {
        const { painter, queue } = setup();
        painter.get('d1s1');
        painter.prewarm('d1s1');
        painter.prewarm('nope');
        painter.prewarm(null);
        painter.prewarm('d1s3');
        painter.prewarm('d1s3');
        expect(queue).toHaveLength(1);
    });

    it('does nothing after dispose, and disposes what it painted', () => {
        const { painter, queue, disposed } = setup();
        painter.get('d1s1'); // wash only, d1s1 has no gain
        painter.prewarm('d1s2');
        painter.dispose();
        queue.shift()!();
        expect(painter.paints).toBe(1);
        expect(disposed).toEqual(['t0']);
    });
    it('keeps warm targets, the next and previous steps and both washes on show all at once (no eviction)', async () => {
        const { painter, queue } = setup();
        const keys = Object.keys(control).slice(0, WARM_MAX + 4); // warm targets + next + previous + from + to
        expect(keys.length).toBe(WARM_MAX + 4);
        const [from, to, ...ahead] = keys;
        painter.get(from);
        painter.get(to);
        for (const k of ahead) painter.prewarm(k);
        while (queue.length) queue.shift()!();
        const painted = painter.paints;
        for (const k of keys) painter.get(k);
        expect(painter.paints).toBe(painted);
    });

    it('prewarm resolves once the key is painted, and at once when it is cached or unknown', async () => {
        const { painter, queue } = setup();
        let done = false;
        const p = painter.prewarm('d1s2').then(() => {
            done = true;
        });
        await Promise.resolve();
        expect(done).toBe(false);
        queue.shift()!();
        await p;
        expect(done).toBe(true);
        await painter.prewarm('d1s2');
        await painter.prewarm('nope');
        await painter.prewarm(null);
    });
});
