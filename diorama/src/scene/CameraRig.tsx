// The camera (spec 5.3 step 1, 5.5, 5.6): each step's `camera` action eases the camera to the step's front over its
// duration (2000 ms), from wherever it is. The visitor may orbit and zoom within limits (polar 25-65 degrees,
// distance 25-120; no panning); the next step brings the camera back to the story. Reduced motion: the choreographer
// gives dur 0, so the camera cuts. The memorial (no action) returns to the whole table. No shake, ever.
// The point the camera looks at is written into `focus` every frame, for depth of field and the city pins.

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Basemap, HeightField, TerrainMeta } from '../data/types';
import { heightAt, toWorld } from '../geo/world';
import { fitView, fitViewClear, hudBoxes, type Vec3 } from './framing';
import { rigFlight } from './rigPlan';

export interface CameraAction {
    /** lon, lat the camera looks at. */
    target: [number, number];
    /** Distance from the target, world units. */
    distance: number;
    /** Flight time, ms (0 = cut). */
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
}

const _q = new Quaternion();
const _qi = new Quaternion();
const _a = new Vector3();
const _b = new Vector3();
const _t = new Vector3();
const _o = new Vector3();

export function CameraRig({ action, stepKey, orbitLimits = ORBIT_LIMITS, meta, basemap, field, reduced, focus, freezeAt = null }: CameraRigProps) {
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

    const goal = useMemo<Pose>(() => {
        if (!action) return home;
        const [x, z] = toWorld(action.target[0], action.target[1], meta);
        return { target: new Vector3(x, heightAt(x, z, field, meta), z), offset: view.dir.clone().multiplyScalar(action.distance) };
    }, [action, home, meta, field, view]);
    // Latest values for the effects below, which must not re-run when only their identity changes.
    const latest = useRef({ goal, home, action, reduced });
    latest.current = { goal, home, action, reduced };

    /** The point the camera looks at: the rig's own copy, so it survives the controls being recreated. */
    const lookAt = useRef<Vector3 | null>(null);
    const controls = useRef<OrbitControls | null>(null);
    const flight = useRef<Flight | null>(null);
    const visitorMoved = useRef(false);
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
        camera.fov = view.fov;
        camera.near = 0.5;
        camera.far = 900;
        camera.updateProjectionMatrix();
    }, [camera, view]);

    /** Starts a flight from where the camera is now (the opening pose the first time) to `to`. */
    const startFlight = (to: Pose, dur: number) => {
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
        flight.current = { from, to: { target: to.target.clone(), offset: to.offset.clone() }, start: performance.now(), dur };
    };

    // A new step flies to its framing (it brings the camera back after the visitor orbited).
    useLayoutEffect(() => {
        const { goal: g, action: a, reduced: r } = latest.current;
        visitorMoved.current = false;
        if (rigFlight({ stepChanged: true, hasAction: !!a, visitorMoved: false }) === 'fly') startFlight(g, a ? a.dur : r ? 0 : HOME_MS);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [stepKey]);

    // A new framing (a resize) re-frames only the whole-table view, and only if the visitor has not moved the camera.
    const framed = useRef(false);
    useLayoutEffect(() => {
        if (!framed.current) {
            framed.current = true;
            return;
        }
        const { goal: g, action: a } = latest.current;
        if (rigFlight({ stepChanged: false, hasAction: !!a, visitorMoved: visitorMoved.current }) === 'reframe') startFlight(g, 0);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [home, view]);

    useFrame(() => {
        const c = controls.current;
        const f = flight.current;
        if (f) {
            const raw = f.dur <= 0 ? 1 : (freezeAt != null ? freezeAt : performance.now() - f.start) / f.dur;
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
            (lookAt.current ??= new Vector3()).copy(_t);
            c?.target.copy(_t);
            if (k >= 1) {
                flight.current = null;
                if (c) {
                    applyLimits(c, lb);
                    c.update();
                }
            }
        } else if (c) {
            c.update();
            (lookAt.current ??= new Vector3()).copy(c.target);
        }
        if (lookAt.current) focus.copy(lookAt.current);
    });
    return null;
}
