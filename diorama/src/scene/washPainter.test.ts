import { readFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import type { Texture } from 'three';
import { describe, expect, it } from 'vitest';
import type { ControlFile, TerrainMeta } from '../data/types';
import type { CreateCanvas } from './basePaint';
import { createWashPainter, type Schedule } from './washPainter';

const meta = JSON.parse(readFileSync('public/terrain/terrain.json', 'utf8')) as TerrainMeta;
const control = JSON.parse(readFileSync('public/data/control.json', 'utf8')) as ControlFile;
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
});
