// The name tabs (the cities' on their pins, the bases' under their pads) drawn by our own overlay: one absolutely
// placed DOM layer over the canvas, one element per tab. The scene registers each tab with a world anchor (useTabs);
// <TabLayer> (page DOM, beside the canvas) renders the elements; <TabPlacer> (inside the canvas) projects every anchor
// with the camera the frame is drawn with, right before it is drawn (scene.onBeforeRender, so after every useFrame
// has moved the camera), places the tabs clear of each other and of the models (labels.placeLabels, ranked: city tabs
// win over base tabs, quiet tabs give way first), and writes the positions. Tabs move in step with the camera.
//
// The DOM contract scripts/shot.mjs checks: each `.city-tab` is the only child of its `.city-tab-anchor`, a 0x0 box
// at the anchor point; a tab off screen or behind the camera has its anchor taken out of the page (display: none); a
// tab the declutter hides is `visibility: hidden`; a pushed tab carries its push in data-dx / data-dy.
//
// This replaces drei's <Html>, which attached its element only in its first layout effect and only if its group and
// the canvas's parent existed then: under some start-up orders a tab was lost for good (Damascus, f0fb86a).

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Matrix4, type Camera, type Vector3 } from 'three';
import { placeLabels, screenBox, type Box, type LabelIn, type Obstacle, type Placement } from './labels';
import { pickTab } from '../ui/scenePort';
import { projectAnchor, slideOffset, tabBox, type ScreenPoint } from './tabs';

export interface TabSpec {
    /** Unique among all tabs (e.g. `city:<name>`, `base:<position id>`). */
    id: string;
    text: string;
    className: string;
    /** Declutter rank: lower is placed first and never moved by a later one (cities 1-3, the step's own base 5, bases 10, quiet bases 20). */
    rank: number;
    /** The way it may be pushed: -1 up (a city's, standing on its pin), +1 down (a base's, hanging under its pad). */
    push: 1 | -1;
    /** The position the tab names: its own pad does not push it. */
    owner?: string;
    /** The world point the tab hangs from; its owner may move it in place (the pins grow with distance). */
    anchor: Vector3;
}

/**
 * The positions' models as the declutter keeps names off them (Flags.tsx writes it when the pads move): each a box
 * on the table, as its eight world corners; `host` marks the pad a base's own name tab hangs from.
 */
export const modelFootprints: { current: { owner: string; host?: boolean; corners: [number, number, number][] }[] } = { current: [] };
/** The landmarks' boxes (Landmarks.tsx writes them): the declutter keeps names off them too; each hosts its own name. */
export const landmarkFootprints: typeof modelFootprints = { current: [] };

interface Node {
    anchorEl: HTMLDivElement;
    tabEl: HTMLSpanElement;
    /** Whether the anchor is in the page (on screen), its last written position and the tab's box against it. */
    shown: boolean;
    x: number;
    y: number;
    rel: Box | null;
    last: Placement | undefined;
    /** The push as drawn: it slides to the declutter's (slideOffset), so a push stepping on its grid moves smoothly. */
    sx: number;
    sy: number;
}

/** The tabs on show and their elements; React reads the list (useSyncExternalStore), the placer the elements. */
class TabRegistry {
    private specs = new Map<string, TabSpec>();
    private listeners = new Set<() => void>();
    private snapshot: TabSpec[] = [];
    readonly nodes = new Map<string, Node>();

    set(list: TabSpec[]) {
        for (const s of list) this.specs.set(s.id, s);
        this.changed();
    }
    remove(list: TabSpec[]) {
        let any = false;
        for (const s of list)
            if (this.specs.get(s.id) === s) {
                this.specs.delete(s.id);
                any = true;
            }
        if (any) this.changed();
    }
    spec(id: string) {
        return this.specs.get(id);
    }
    /** Forget every tab's measured box (the fonts or the viewport changed): each is measured again when next shown. */
    remeasure() {
        for (const n of this.nodes.values()) n.rel = null;
    }
    subscribe = (fn: () => void) => {
        this.listeners.add(fn);
        return () => this.listeners.delete(fn);
    };
    getSnapshot = () => this.snapshot;
    private changed() {
        // Higher ranks first in the page, so where two ever touch the city's tab is drawn over the base's.
        this.snapshot = [...this.specs.values()].sort((a, b) => b.rank - a.rank || (a.id < b.id ? -1 : 1));
        for (const fn of this.listeners) fn();
    }
}

export const tabRegistry = new TabRegistry();

/** Registers the tabs while mounted (pass a memoised list: a new list re-registers). */
export function useTabs(list: TabSpec[]) {
    useEffect(() => {
        tabRegistry.set(list);
        return () => tabRegistry.remove(list);
    }, [list]);
}

/**
 * The ref of a tab's anchor element: keeps its element pair in the registry while it is in the page. One callback per
 * element key, so a re-render of the layer does not unbind and rebind (and forget the placement of) every tab. The
 * cache only grows by the tabs' distinct names and styles (a few hundred at most).
 */
const refs = new Map<string, (el: HTMLDivElement | null) => (() => void) | undefined>();
function refFor(key: string, id: string) {
    let ref = refs.get(key);
    if (!ref) {
        ref = (anchorEl) => {
            if (!anchorEl) return;
            const tabEl = anchorEl.firstElementChild as HTMLSpanElement;
            tabRegistry.nodes.set(id, { anchorEl, tabEl, shown: false, x: NaN, y: NaN, rel: null, last: undefined, sx: 0, sy: 0 });
            return () => {
                if (tabRegistry.nodes.get(id)?.anchorEl === anchorEl) tabRegistry.nodes.delete(id);
            };
        };
        refs.set(key, ref);
    }
    return ref;
}

/** The overlay itself, in the page beside the canvas (same box: fixed, full window). */
export function TabLayer() {
    const specs = useSyncExternalStore(tabRegistry.subscribe, tabRegistry.getSnapshot);
    useEffect(() => {
        const fonts = document.fonts;
        if (!fonts) return;
        const again = () => tabRegistry.remeasure();
        fonts.addEventListener('loadingdone', again);
        fonts.ready.then(again, () => undefined);
        return () => fonts.removeEventListener('loadingdone', again);
    }, []);
    return (
        <div className="tab-layer" aria-hidden="true">
            {specs.map((s) => {
                // Keyed by what it shows too: a renamed or restyled tab is a new element, measured afresh.
                const key = `${s.id}|${s.className}|${s.text}`;
                return (
                    <div key={key} className="city-tab-anchor" style={{ display: 'none' }} ref={refFor(key, s.id)}>
                        {/* A tap on a name opens its place's slip (the slip is reached from the keyboard through the search). */}
                        <span
                            className={s.className}
                            lang="ar"
                            dir="rtl"
                            data-dx="0"
                            data-dy="0"
                            onClick={() => {
                                const n = tabRegistry.nodes.get(s.id);
                                pickTab(s.text, n?.x ?? NaN, n?.y ?? NaN);
                            }}
                        >
                            {s.text}
                        </span>
                    </div>
                );
            })}
        </div>
    );
}

/** How far past the view's edge (px) an anchor may land and keep its tab: a tab whose anchor just left still shows. */
const EDGE = 40;
const _vp = new Matrix4();
const _pt: ScreenPoint = { x: 0, y: 0, on: false };

const FOOTPRINTS = [modelFootprints, landmarkFootprints];

/** One frame of placement: project, measure what is new, declutter, write. */
function placeTabs(camera: Camera, width: number, height: number, dt: number, reduced: boolean) {
    const m = _vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
    const live: { id: string; node: Node; spec: TabSpec; x: number; y: number }[] = [];
    const fresh: Node[] = [];
    // Writes that take a tab in or out of the page first, then the reads (one layout), then the moves.
    for (const [id, node] of tabRegistry.nodes) {
        const spec = tabRegistry.spec(id);
        if (!spec) continue;
        const a = spec.anchor;
        projectAnchor(m, a.x, a.y, a.z, width, height, EDGE, _pt);
        if (!_pt.on) {
            if (node.shown) {
                node.shown = false;
                node.anchorEl.style.display = 'none';
                // It comes back clean: no old push, decided afresh.
                node.last = undefined;
                writePlacement(node, { visible: true, dx: 0, dy: 0 }, 0, true);
            }
            continue;
        }
        if (!node.shown) {
            node.shown = true;
            node.anchorEl.style.display = '';
        }
        if (!node.rel) fresh.push(node);
        live.push({ id, node, spec, x: _pt.x, y: _pt.y });
    }
    for (const node of fresh) {
        const r = node.tabEl.getBoundingClientRect();
        const o = node.anchorEl.getBoundingClientRect();
        node.rel = { left: r.left - o.left - node.sx, right: r.right - o.left - node.sx, top: r.top - o.top - node.sy, bottom: r.bottom - o.top - node.sy };
    }
    const labels: LabelIn[] = live.map(({ node, spec, x, y }) => ({ box: tabBox(x, y, node.rel!), rank: spec.rank, push: spec.push, owner: spec.owner, last: node.last }));
    const obstacles: Obstacle[] = [];
    for (const list of FOOTPRINTS) for (const f of list.current) {
        const pts: [number, number][] = [];
        for (const [x, y, z] of f.corners) {
            projectAnchor(m, x, y, z, width, height, Infinity, _pt);
            if (!_pt.on) break;
            pts.push([_pt.x, _pt.y]);
        }
        // A model partly behind the camera is not on the screen where names are.
        if (pts.length === f.corners.length) obstacles.push({ owner: f.owner, host: f.host, box: screenBox(pts) });
    }
    const places = placeLabels(labels, obstacles);
    live.forEach(({ node, x, y }, i) => {
        // (Never written yet: NaN, which no comparison lets through but this one.)
        if (!(Math.abs(x - node.x) <= 0.01 && Math.abs(y - node.y) <= 0.01)) {
            node.x = x;
            node.y = y;
            node.anchorEl.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
        }
        // A tab coming back (or new) appears where it is placed; one already on show slides to its new push.
        const snap = reduced || !node.last?.visible;
        node.last = places[i];
        writePlacement(node, places[i], dt, snap);
    });
}

/**
 * The declutter's decision on the tab element: shown or hidden (`city-tab--off`, which fades it out; see index.html),
 * and its push, drawn sliding toward the decided one (`snap` jumps). data-dx / data-dy carry the decided push.
 * Written only when something changed.
 */
function writePlacement(node: Node, { visible, dx, dy }: Placement, dt: number, snap: boolean) {
    const el = node.tabEl;
    if (el.classList.contains('city-tab--off') === visible) el.classList.toggle('city-tab--off', !visible);
    if (!visible) return;
    const sx = String(dx);
    const sy = String(dy);
    if (el.dataset.dx !== sx || el.dataset.dy !== sy) {
        el.dataset.dx = sx;
        el.dataset.dy = sy;
    }
    const nx = snap ? dx : slideOffset(node.sx, dx, dt);
    const ny = snap ? dy : slideOffset(node.sy, dy, dt);
    if (nx === node.sx && ny === node.sy) return;
    node.sx = nx;
    node.sy = ny;
    el.style.transform = nx !== 0 || ny !== 0 ? `translate(calc(-50% + ${nx.toFixed(2)}px), ${ny.toFixed(2)}px)` : '';
}

/**
 * Inside the canvas: places the tabs once per frame, as the frame is drawn (scene.onBeforeRender runs inside
 * renderer.render, after the scene's and the camera's matrices are updated for this frame, whether R3F draws it or
 * the post effects' composer, into its own buffer). A frame that draws the scene more than once places only once.
 */
export function TabPlacer({ reduced = false }: { reduced?: boolean }) {
    const scene = useThree((s) => s.scene);
    const camera = useThree((s) => s.camera);
    const size = useThree((s) => s.size);
    const due = useRef(false);
    const dt = useRef(0);
    const still = useRef(reduced);
    still.current = reduced;
    useFrame((_, delta) => {
        due.current = true;
        dt.current = Math.min(delta, 0.1);
    });
    useEffect(() => {
        tabRegistry.remeasure();
    }, [size.width, size.height]);
    useEffect(() => {
        const before = scene.onBeforeRender;
        scene.onBeforeRender = function (...args) {
            before.apply(this, args);
            const cam = args[2];
            if (!due.current || cam !== camera) return;
            due.current = false;
            placeTabs(cam, size.width, size.height, dt.current, still.current);
        };
        return () => {
            scene.onBeforeRender = before;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [scene, camera, size.width, size.height]);
    return null;
}
