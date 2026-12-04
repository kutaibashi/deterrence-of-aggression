// Inside the canvas: finds the place under a tap on the table and keeps the open place slip beside its place.
// Cheap by design: no raycast and no pick meshes. A tap (pointer down and up within a few px and a moment, so an orbit
// drag never counts) projects every place of the story with the camera of the last frame and takes the nearest within
// PICK_PX (places.nearestOnScreen). The slip's place is projected once per frame, as the frame is drawn
// (scene.onBeforeRender, like the name tabs), and written into the slip's element (places.slipPosition).

import { useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { Matrix4, type Camera } from 'three';
import type { HeightField, TerrainMeta } from '../data/types';
import { heightAt, toWorld } from '../geo/world';
import { nearestOnScreen, normalizeAr, slipPosition, type PlaceEntry } from '../ui/places';
import { scenePort } from '../ui/scenePort';
import { projectAnchor, type ScreenPoint } from './tabs';

/** A tap's reach (px) round a place, and how far a pointer may move or how long it may stay down and still tap. */
const PICK_PX = 24;
const TAP_PX = 6;
const TAP_MS = 600;
/** Below this width the slip is a bottom sheet (board.css): nothing to place. */
const SHEET_MAX_WIDTH = 640;
/** The places' marks stand a little above the ground. */
const LIFT = 0.3;

const _m = new Matrix4();
const _pt: ScreenPoint = { x: 0, y: 0, on: false };

export function PlacePicker({ entries, meta, field }: { entries: PlaceEntry[]; meta: TerrainMeta; field: HeightField }) {
    const scene = useThree((s) => s.scene);
    const camera = useThree((s) => s.camera);
    const gl = useThree((s) => s.gl);
    const size = useThree((s) => s.size);
    const world = useMemo(
        () =>
            entries.map((e) => {
                const [x, z] = toWorld(e.lon, e.lat, meta);
                return { key: e.key, x, y: heightAt(x, z, field, meta) + LIFT, z };
            }),
        [entries, meta, field],
    );

    useEffect(() => {
        const project = (cam: Camera) => _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements;
        scenePort.pickAt = (x, y, radius) => {
            const m = project(camera);
            const pts: { key: string; x: number; y: number }[] = [];
            for (const p of world) {
                projectAnchor(m, p.x, p.y, p.z, size.width, size.height, 0, _pt);
                if (_pt.on) pts.push({ key: p.key, x: _pt.x, y: _pt.y });
            }
            return nearestOnScreen(pts, x, y, radius);
        };
        const keys = new Set(entries.map((e) => e.key));
        scenePort.keyOf = (name) => {
            const k = normalizeAr(name);
            return keys.has(k) ? k : null;
        };
        return () => {
            scenePort.pickAt = null;
            scenePort.keyOf = null;
        };
    }, [camera, world, entries, size.width, size.height]);

    // Taps on the canvas (the orbit controls listen on the same element; a drag is theirs).
    useEffect(() => {
        const el = gl.domElement;
        let down: { x: number; y: number; t: number; id: number } | null = null;
        const onDown = (e: PointerEvent) => {
            down = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId } : null;
        };
        const onUp = (e: PointerEvent) => {
            const d = down;
            down = null;
            if (!d || d.id !== e.pointerId) return;
            if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP_PX || performance.now() - d.t > TAP_MS) return;
            const r = el.getBoundingClientRect();
            const key = scenePort.pickAt?.(e.clientX - r.left, e.clientY - r.top, PICK_PX);
            if (key) scenePort.onPick?.(key);
        };
        el.addEventListener('pointerdown', onDown);
        el.addEventListener('pointerup', onUp);
        return () => {
            el.removeEventListener('pointerdown', onDown);
            el.removeEventListener('pointerup', onUp);
        };
    }, [gl]);

    // The slip beside its place, as each frame is drawn.
    useEffect(() => {
        const before = scene.onBeforeRender;
        const project = (cam: Camera) => _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements;
        let last = '';
        scene.onBeforeRender = function (...args) {
            before.apply(this, args);
            const cam = args[2];
            const { lonlat, el } = scenePort.slip;
            if (cam !== camera || !lonlat || !el) {
                last = '';
                return;
            }
            if (size.width <= SHEET_MAX_WIDTH) return;
            const [x, z] = toWorld(lonlat[0], lonlat[1], meta);
            projectAnchor(project(cam), x, heightAt(x, z, field, meta) + LIFT, z, size.width, size.height, 0, _pt);
            let next: string;
            if (!_pt.on) next = 'off';
            else {
                const p = slipPosition(_pt.x, _pt.y, el.offsetWidth, el.offsetHeight, size.width, size.height);
                next = `${Math.round(p.left)},${Math.round(p.top)},${p.below ? 1 : 0}`;
            }
            if (next === last) return;
            last = next;
            if (next === 'off') {
                el.dataset.off = '1';
                return;
            }
            const [l, t, b] = next.split(',');
            delete el.dataset.off;
            el.dataset.placed = '1';
            el.dataset.below = b;
            el.style.setProperty('--slip-x', `${l}px`);
            el.style.setProperty('--slip-y', `${t}px`);
        };
        return () => {
            scene.onBeforeRender = before;
        };
    }, [scene, camera, meta, field, size.width, size.height]);
    return null;
}
