// The camera (spec 5.3 step 1, 5.5, 5.6): each step's `camera` action eases the camera to the step's front over its
// duration (2000 ms), from wherever it is. The visitor may orbit and zoom within limits (polar 25-65 degrees,
// distance 25-120; no panning); the next step brings the camera back to the story. Zooming in leans the pitch a few
// degrees toward the horizon (tilt.ts; not with reduced motion). Reduced motion: the choreographer
// gives dur 0, so the camera cuts. The memorial (no action) returns to the whole table. No shake, ever.
// The point the camera looks at is written into `focus` every frame, for depth of field and the city pins.
// On the page's first load (rigPlan.openingPlays) the camera starts standing in the operations room, wide and low
// (rigPlan.openingPose), holds there until the scene says go (the room is in and the loading picture has faded), then
// glides down onto the step's framing over OPENING_MS, eased, and reports `onOpened`; the step's own clock waits for it.

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Basemap, HeightField, TerrainMeta } from '../data/types';
import { heightAt, toWorld } from '../geo/world';
import { fitView, fitViewClear, hudBoxes, type Vec3 } from './framing';
import { closePolarDeg } from '../story/stops';
import { OPENING_MS, openingPose, rigFlight } from './rigPlan';
import { easeToward, tiltedPolar, zoomTilt } from './tilt';

export interface CameraAction {
    /** lon, lat the camera looks at. */
    target: [number, number];
    /** Distance from the target, world units. */
    distance: number;
    /** Flight time, ms (0 = cut). */
    dur: number;
}

/**
 * A close framing that takes over from the step's: a camera stop on a big moment, or a place found by the search.
 * A new `key` flies to it over `dur` ms; going back to null flies back to the step's framing.
 */
export interface CloseUp {
    /** lon, lat of the place. */
    target: [number, number];
    /** Distance from it, world units. */
    distance: number;
    key: string;
    dur: number;
}

export interface OrbitLimits {
    minPolarDeg: number;
    maxPolarDeg: number;
    minDistance: number;
    maxDistance: number;
}

export const ORBIT_LIMITS: OrbitLimits = { minPolarDeg: 25, maxPolarDeg: 65, minDistance: 25, maxDistance: 120 };
/** The memorial's flight back to the whole table. */
const HOME_MS = 2000;
/** The flight from a close framing back to the step's. */
const CLOSE_BACK_MS = 1600;
/** How much farther than the tightest clear framing the desktop whole-country view stands: the table shows round it. */
const WIDE_ROOM = 1.25;

/** Smooth start and stop. */
export const easeInOutCubic = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

interface Pose {
    target: Vector3;
    /** Camera position minus target. */
    offset: Vector3;
}
interface Flight {
    from: Pose;
    to: Pose;
    start: number;
    dur: number;
    /** Field of view at the start (the opening's wide lens); it eases to the view's own. */
    fov: number;
    /** The opening glide (ignores the test clock; reports onOpened when it lands). */
    opening?: boolean;
}

export interface CameraRigProps {
    /** This step's camera action, null on the memorial. */
    action: CameraAction | null;
    /** Changes with every step, so stepping to a step with the same framing still brings the camera back. */
    stepKey: number;
    orbitLimits?: OrbitLimits;
    meta: TerrainMeta;
    basemap: Basemap;
    field: HeightField;
    reduced: boolean;
    /** Written every frame: the point the camera looks at. */
    focus: Vector3;
    /** Test-only (?t=): the flight's progress follows this step-clock time instead of the wall clock. */
    freezeAt?: number | null;
    /**
     * The opening shot, fixed at mount: 'off' (none: the first step's framing at once), 'hold' (stand at the opening
     * pose) and then 'go' (glide down to the step's framing). Only the change from 'hold' to 'go' is read later.
     */
    opening?: 'off' | 'hold' | 'go';
    /** Called once the opening is over (at once, on the first frame, when there is none). */
    onOpened?: () => void;
    /** A close framing over the step's (a camera stop, a searched place), or null. */
    closeUp?: CloseUp | null;
}

const _q = new Quaternion();
const _qi = new Quaternion();
const _a = new Vector3();
const _b = new Vector3();
const _t = new Vector3();
const _o = new Vector3();

export function CameraRig({ action, stepKey, orbitLimits = ORBIT_LIMITS, meta, basemap, field, reduced, focus, freezeAt = null, opening = 'off', onOpened, closeUp = null }: CameraRigProps) {
    const camera = useThree((s) => s.camera) as PerspectiveCamera;
    const gl = useThree((s) => s.gl);
    const size = useThree((s) => s.size);
    const aspect = size.width / size.height;
    const wide = aspect >= 1;

    // Desktop: from the south, a little east, about 46 degrees down. Phone: from the south-west so the country's long
    // SW-NE axis runs up the screen.
    const view = useMemo(() => (wide ? { fov: 30, dir: new Vector3(0.1, 0.72, 0.69).normalize() } : { fov: 40, dir: new Vector3(-0.36, 0.84, 0.4).normalize() }), [wide]);

    // Syria's own outline (every 4th vertex) frames the phone's whole-table view, so the coast is never cropped.
    const syria = useMemo(
        () =>
            basemap.outline
                .flat(2)
                .filter((_, i) => i % 4 === 0)
                .map(([lon, lat]) => {
                    const [x, z] = toWorld(lon, lat, meta);
                    return [x, 0.5, z] as Vec3;
                }),
        [basemap, meta],
    );

    /**
     * The whole country: the memorial's view and the opening pose. Desktop (the owner's 3 Dec review, spec 6.1.4: the
     * whole table left the flags and models too small): as close as lets all of Syria's land stand clear of the HUD,
     * above the bottom bar and off the paper card, which may then cover only sea, desert and the table. Phone: the
     * whole country inside a plain margin, as before.
     */
    const home = useMemo<Pose>(() => {
        const points = syria;
        const lo = points.reduce((a, p) => a.map((v, i) => Math.min(v, p[i])) as Vec3);
        const hi = points.reduce((a, p) => a.map((v, i) => Math.max(v, p[i])) as Vec3);
        const centre: Vec3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
        const dir: Vec3 = [view.dir.x, view.dir.y, view.dir.z];
        const { frame, avoid } = hudBoxes(size.width, size.height);
        const { target, distance } = wide ? fitViewClear(points, centre, dir, view.fov, aspect, frame, avoid, WIDE_ROOM) : fitView(points, centre, dir, view.fov, aspect, 0.9);
        return { target: new Vector3(target[0], centre[1], target[2]), offset: view.dir.clone().multiplyScalar(distance) };
    }, [wide, syria, view, aspect, size.width, size.height]);

    const closeKey = closeUp?.key ?? null;
    const goal = useMemo<Pose>(() => {
        if (closeUp) {
            // Closer and a little lower than the step views, from the same side; inside the orbit's polar limit.
            const [x, z] = toWorld(closeUp.target[0], closeUp.target[1], meta);
            const polar = (closePolarDeg((Math.acos(view.dir.y) * 180) / Math.PI, orbitLimits.maxPolarDeg) * Math.PI) / 180;
            const az = Math.atan2(view.dir.x, view.dir.z);
            const dir = new Vector3(Math.sin(polar) * Math.sin(az), Math.cos(polar), Math.sin(polar) * Math.cos(az));
            return { target: new Vector3(x, heightAt(x, z, field, meta), z), offset: dir.multiplyScalar(closeUp.distance) };
        }
        if (!action) return home;
        const [x, z] = toWorld(action.target[0], action.target[1], meta);
        return { target: new Vector3(x, heightAt(x, z, field, meta), z), offset: view.dir.clone().multiplyScalar(action.distance) };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [action, home, meta, field, view, closeKey, orbitLimits.maxPolarDeg]);
    // Latest values for the effects below, which must not re-run when only their identity changes.
    const latest = useRef({ goal, home, action, reduced, onOpened, view, closeUp });
    latest.current = { goal, home, action, reduced, onOpened, view, closeUp };
    /** 'hold' / 'glide' while the opening shot runs, 'done' after (or from the start when there is none). */
    const phase = useRef<'hold' | 'glide' | 'done'>(opening === 'off' ? 'done' : 'hold');
    const reported = useRef(false);
    const finishOpening = () => {
        phase.current = 'done';
        document.body.dataset.opening = 'done';
        if (controls.current) controls.current.enabled = true;
        if (reported.current) return;
        reported.current = true;
        latest.current.onOpened?.();
    };

    /** The point the camera looks at: the rig's own copy, so it survives the controls being recreated. */
    const lookAt = useRef<Vector3 | null>(null);
    const controls = useRef<OrbitControls | null>(null);
    const flight = useRef<Flight | null>(null);
    const visitorMoved = useRef(false);
    /** The zoom lean (tilt.ts): the farthest the visitor has been since the story framed the camera, and the lean drawn. */
    const lean = useRef({ from: 0, drawn: 0 });
    const limits = useRef(orbitLimits);
    limits.current = orbitLimits;

    /** Orbit limits; the distance range widens to include where the story put the camera (the whole-table view). */
    const applyLimits = (c: OrbitControls, distance: number) => {
        const l = limits.current;
        c.minPolarAngle = (l.minPolarDeg * Math.PI) / 180;
        c.maxPolarAngle = (l.maxPolarDeg * Math.PI) / 180;
        c.minDistance = Math.min(l.minDistance, distance);
        c.maxDistance = Math.max(l.maxDistance, distance);
    };

    // The controls are created, connected and disposed in one effect, so StrictMode's double run leaves none behind.
    useEffect(() => {
        const c = new OrbitControls(camera, gl.domElement);
        c.enablePan = false;
        c.enableDamping = true;
        c.dampingFactor = 0.08;
        c.rotateSpeed = 0.5;
        c.zoomSpeed = 0.7;
        if (lookAt.current) c.target.copy(lookAt.current);
        applyLimits(c, camera.position.distanceTo(c.target));
        // The visitor takes the camera only once the opening shot has landed.
        c.enabled = phase.current === 'done';
        // The visitor takes over: a flight stops where it is, and a resize no longer re-frames.
        const take = () => {
            visitorMoved.current = true;
            if (!flight.current) return;
            flight.current = null;
            applyLimits(c, camera.position.distanceTo(c.target));
        };
        c.addEventListener('start', take);
        controls.current = c;
        return () => {
            c.removeEventListener('start', take);
            c.dispose();
            if (controls.current === c) controls.current = null;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [camera, gl]);

    useLayoutEffect(() => {
        camera.fov = phase.current === 'done' ? view.fov : openingPose(wide).fov;
        camera.near = 0.5;
        camera.far = 900;
        camera.updateProjectionMatrix();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [camera, view]);

    /** Starts a flight from where the camera is now (the opening pose the first time) to `to`. */
    const startFlight = (to: Pose, dur: number, opening = false) => {
        const { home: h } = latest.current;
        const from: Pose = lookAt.current
            ? { target: lookAt.current.clone(), offset: camera.position.clone().sub(lookAt.current) }
            : { target: h.target.clone(), offset: h.offset.clone() };
        lookAt.current ??= from.target.clone();
        // Leftover damping from the visitor's last drag would make the camera drift once it arrives.
        const c = controls.current as unknown as { _sphericalDelta?: { set(a: number, b: number, c: number): void }; _panOffset?: Vector3; _scale?: number } | null;
        c?._sphericalDelta?.set(0, 0, 0);
        c?._panOffset?.set(0, 0, 0);
        if (c && c._scale !== undefined) c._scale = 1;
        flight.current = { from, to: { target: to.target.clone(), offset: to.offset.clone() }, start: performance.now(), dur, fov: camera.fov, opening };
        lean.current = { from: 0, drawn: 0 };
    };

    // A new step flies to its framing (it brings the camera back after the visitor orbited). On the first load with an
    // opening shot, the camera instead stands at the opening pose until told to go; a step change ends the opening.
    const mounted = useRef(false);
    useLayoutEffect(() => {
        const { goal: g, action: a, reduced: r } = latest.current;
        visitorMoved.current = false;
        const first = !mounted.current;
        mounted.current = true;
        if (first && phase.current === 'hold') {
            const pose = openingPose(wide);
            lookAt.current = new Vector3(...pose.target);
            camera.position.set(...pose.position);
            camera.lookAt(lookAt.current);
            camera.fov = pose.fov;
            camera.updateProjectionMatrix();
            controls.current?.target.copy(lookAt.current);
            document.body.dataset.opening = 'hold';
            return;
        }
        if (phase.current !== 'done') finishOpening();
        if (rigFlight({ stepChanged: true, hasAction: !!a, visitorMoved: false }) === 'fly') startFlight(g, a ? a.dur : r ? 0 : HOME_MS);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [stepKey]);

    // A close framing comes or goes: fly to it, or back to the step's framing (after the step's own flight when both
    // change at once, a search's jump: the same goal).
    const closeMounted = useRef(false);
    useLayoutEffect(() => {
        if (!closeMounted.current) {
            closeMounted.current = true;
            return;
        }
        if (phase.current !== 'done') return;
        const { goal: g, reduced: r, closeUp: cu } = latest.current;
        visitorMoved.current = false;
        startFlight(g, r ? 0 : cu ? cu.dur : CLOSE_BACK_MS);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [closeKey]);

    // The scene says go: the opening glides from its pose down onto the step's framing.
    useEffect(() => {
        if (opening !== 'go' || phase.current !== 'hold') return;
        phase.current = 'glide';
        document.body.dataset.opening = 'glide';
        startFlight(latest.current.goal, OPENING_MS, true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [opening]);

    // A new framing (a resize) re-frames only the whole-table view, and only if the visitor has not moved the camera.
    const framed = useRef(false);
    useLayoutEffect(() => {
        if (!framed.current) {
            framed.current = true;
            return;
        }
        const { goal: g, action: a } = latest.current;
        if (phase.current !== 'done') return;
        if (rigFlight({ stepChanged: false, hasAction: !!a || !!latest.current.closeUp, visitorMoved: visitorMoved.current }) === 'reframe') startFlight(g, 0);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [home, view]);

    /**
     * The gentle tilt while zooming: the farther in from where the visitor started zooming, the flatter the pitch, a
     * few degrees at most, eased; zooming out takes it back. Applied as a change of the polar angle about the target,
     * inside the orbit's polar limits (the controls clamp it again in update()).
     */
    const leanWithZoom = (c: OrbitControls, dt: number) => {
        const L = lean.current;
        _o.copy(camera.position).sub(c.target);
        const d = _o.length();
        if (d < 1e-6) return;
        L.from = Math.max(L.from, d);
        const want = zoomTilt(d, L.from, c.minDistance);
        const next = easeToward(L.drawn, want, dt);
        const step = ((next - L.drawn) * Math.PI) / 180;
        if (Math.abs(step) < 1e-6) return;
        const polar = Math.acos(Math.min(Math.max(_o.y / d, -1), 1));
        const to = tiltedPolar(polar, step, c.minPolarAngle, c.maxPolarAngle);
        // Only what was applied counts, so zooming out returns exactly what zooming in leaned.
        L.drawn += ((to - polar) * 180) / Math.PI;
        const az = Math.atan2(_o.x, _o.z);
        camera.position.set(c.target.x + d * Math.sin(to) * Math.sin(az), c.target.y + d * Math.cos(to), c.target.z + d * Math.sin(to) * Math.cos(az));
    };

    useFrame((_, delta) => {
        const c = controls.current;
        const f = flight.current;
        if (phase.current === 'done' && !reported.current) finishOpening();
        if (f) {
            const raw = f.dur <= 0 ? 1 : (freezeAt != null && !f.opening ? freezeAt : performance.now() - f.start) / f.dur;
            const k = Math.min(Math.max(raw, 0), 1);
            const e = easeInOutCubic(k);
            _t.lerpVectors(f.from.target, f.to.target, e);
            // Swing the view direction (no straight cut through the table) and scale the distance evenly in log.
            const la = f.from.offset.length();
            const lb = f.to.offset.length();
            _a.copy(f.from.offset).normalize();
            _b.copy(f.to.offset).normalize();
            _q.setFromUnitVectors(_a, _b);
            _qi.identity().slerp(_q, e);
            _o.copy(_a).applyQuaternion(_qi).multiplyScalar(Math.exp(Math.log(la) + (Math.log(lb) - Math.log(la)) * e));
            camera.position.copy(_t).add(_o);
            camera.lookAt(_t);
            const fov = f.fov + (latest.current.view.fov - f.fov) * e;
            if (camera.fov !== fov) {
                camera.fov = fov;
                camera.updateProjectionMatrix();
            }
            (lookAt.current ??= new Vector3()).copy(_t);
            c?.target.copy(_t);
            if (k >= 1) {
                flight.current = null;
                lean.current = { from: lb, drawn: 0 };
                if (f.opening) finishOpening();
                if (c) {
                    applyLimits(c, lb);
                    c.update();
                }
            }
        } else if (c && phase.current === 'done') {
            if (!latest.current.reduced) leanWithZoom(c, Math.min(delta, 0.1));
            c.update();
            (lookAt.current ??= new Vector3()).copy(c.target);
        }
        if (lookAt.current) focus.copy(lookAt.current);
    });
    return null;
}
