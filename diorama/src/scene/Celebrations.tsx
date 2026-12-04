// The celebrations (celebrate.ts plans them): when a whole city is freed its people come out round its landmark,
// small painted figures, some waving the independence flag on a stick; the city's own flag goes up a tall mast behind
// the landmark; fireworks, mostly warm gold and white with the flag's green and red as accents, burst over it; a warm
// glow lies on the ground round it. After a few seconds the crowd settles into standing, the glow to a low rest, and
// on the steps after only the city's flag stays, the calm lasting sign. On the memorial the same pieces play on the
// finale's clock (story/finale.ts): every flag rises in the order the cities were freed, each landmark city's people
// come out as the camera reaches it, and Damascus has the most fireworks.
//
// Still (reduced motion, or a paused clock): no fireworks and no motion, the crowd standing, the flag up, the glow at
// rest. The low tier draws a third of the people and stars.
//
// Draw calls: the plain figures, the flag bearers, their small flags, the city masts, the city flags, the fireworks
// and the glow, one each. The figures walk, jump and wave in the vertex shader from the clock (no per-frame
// allocation); only the few city flags and glows are written per frame. Nothing casts into the baked shadow map.

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
    AdditiveBlending,
    BufferAttribute,
    BufferGeometry,
    CanvasTexture,
    Color,
    CylinderGeometry,
    DoubleSide,
    DynamicDrawUsage,
    InstancedBufferAttribute,
    InstancedMesh,
    LinearMipmapLinearFilter,
    Matrix4,
    MeshStandardMaterial,
    PlaneGeometry,
    Points,
    ShaderMaterial,
    SphereGeometry,
    SRGBColorSpace,
    type Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toWorld } from '../geo/world';
import { soundBus } from '../sound/bus';
import { FINALE, finaleSchedule, finaleShot, finaleWash, nextFinaleChange, shotKey, type FinalePhase, type FinaleShot } from '../story/finale';
import type { CloseUp } from './CameraRig';
import { cityParties, crowdCount, crowdSpots, DONE, fireworkShells, flagSpot, hoistLevel, LONG_AGO, WAITING, PARTY, partyGlow, SHELL_SPREAD, soundSize, type Avoid, type Celebration, type FinaleTour } from './celebrate';
import { atlasLayout, drawFlags, FLAG_IDS, flagScale } from './flags';
import { groundHeight, type Ground } from './ground';
import type { LandmarkSite } from './landmarks';
import { PALETTE } from './palette';
import type { TownLeftover } from './plans';
import type { PositionSlot } from './Positions';
import { share } from '../fx/gpu';

/** The clock the celebrations read: the step's on a step, the finale's on the memorial. */
export interface PartyClock {
    now(): number;
}

export interface CelebrationsProps {
    list: Celebration[];
    index: number;
    memorial: boolean;
    /** The step's switch cue at a city (plans.switchAt). */
    switchAt: (c: Celebration) => number;
    tour?: FinaleTour;
    sites: LandmarkSite[];
    slots: PositionSlot[];
    leftovers: TownLeftover[];
    ground: Ground;
    clock: PartyClock;
    still: boolean;
    low: boolean;
    focus?: Vector3;
}

const lin = (hex: string) => new Color(hex);
/** The people's clothes: the board's own muted paints, a few lighter. */
const CLOTHES = ['#e9dfc4', '#b3a275', '#4f5a2c', '#2b3236', '#7a3b22', '#46586a', '#f2eee4', '#5a4a36', '#8d8a84', '#c2ad84'].map(lin);
const SKIN = lin('#9a6b4c');
const STICK = lin('#3b2415');

/** The figure (scene units, at walker.glb's height): a tapered body and a head; the bearer also holds a stick. */
const FIG = { bodyR: [0.021, 0.03] as const, bodyH: 0.13, headR: 0.021, headY: 0.152 };
const HAND: [number, number] = [0.03, 0.1];
const STICK_TOP = 0.34;
const HAND_FLAG = { w: 0.11, h: 0.072 };
/** The city's mast and flag at scale 1, and the most they grow at the whole-table view. */
const CITY_MAST = 1.15;
const CITY_CLOTH = { w: 0.46, h: 0.3 };
const CITY_MAX_SCALE = 3.4;
/** Glow radius round a celebrating city (world units). */
const GLOW_R = { capital: 3.0, major: 2.3, minor: 1.5 };
/** Stars per shell, and their life after the burst (ms); the rocket's climb. */
const STARS = 54;
const RISE_MS = 750;
const LIFE_MS = 1900;

function partOf(g: BufferGeometry, part: number): BufferGeometry {
    const n = g.attributes.position.count;
    g.setAttribute('aPart', new BufferAttribute(new Float32Array(n).fill(part), 1));
    g.deleteAttribute('uv');
    return g;
}

function figureGeometry(bearer: boolean): BufferGeometry {
    const body = new CylinderGeometry(FIG.bodyR[0], FIG.bodyR[1], FIG.bodyH, 7, 1);
    body.translate(0, FIG.bodyH / 2, 0);
    const head = new SphereGeometry(FIG.headR, 8, 6);
    head.translate(0, FIG.headY, 0);
    const parts = [partOf(body.toNonIndexed(), 0), partOf(head.toNonIndexed(), 1)];
    if (bearer) {
        const stick = new CylinderGeometry(0.0045, 0.0045, STICK_TOP - HAND[1] + 0.02, 4, 1);
        stick.translate(HAND[0], (STICK_TOP + HAND[1] - 0.02) / 2, 0);
        parts.push(partOf(stick.toNonIndexed(), 2));
    }
    return mergeGeometries(parts)!;
}

const glslPart = (name: string, v: number) => `const float ${name} = ${v.toFixed(1)};`;

/** The figures' motion, shared by the figures and the flags they hold: come out, walk to the place, cheer, stand. */
const MOTION_GLSL = /* glsl */ `
uniform float uNow;
uniform float uStill;
uniform float uFig;
uniform float uWall;
attribute vec4 aSpot;   // x, z, yaw, seed
attribute vec2 aFrom;   // where the person comes out
attribute vec2 aY;      // ground height there, and at the place
attribute float aStart; // the party's start on the clock
${glslPart('APPEAR', PARTY.appear)}
${glslPart('WALK_MIN', PARTY.walk.min)}
${glslPart('WALK_SPAN', PARTY.walk.max - PARTY.walk.min)}
${glslPart('CHEER_FROM', PARTY.cheer.from)}
${glslPart('CHEER_TO', PARTY.cheer.to)}
${glslPart('SETTLE', PARTY.cheer.settle)}
float cheerAt(float l) {
    if (l < 0.0) return 0.0;
    if (l < CHEER_FROM) return smoothstep(CHEER_FROM - 400.0, CHEER_FROM, l);
    if (l < CHEER_TO) return 1.0;
    return 1.0 - smoothstep(CHEER_TO, CHEER_TO + SETTLE, l);
}
struct Pose { float scale; vec2 xz; float y; float hop; float swing; };
Pose poseOf() {
    Pose p;
    float local = uNow - aStart;
    float seed = aSpot.w;
    float t0 = local - seed * APPEAR;
    float walk = WALK_MIN + WALK_SPAN * fract(seed * 7.31);
    if (uStill > 0.5) {
        p.scale = step(0.0, local) * uFig;
        p.xz = aSpot.xy;
        p.y = aY.y;
        p.hop = 0.0;
        p.swing = 0.0;
        return p;
    }
    float k = smoothstep(0.0, 1.0, clamp(t0 / walk, 0.0, 1.0));
    p.scale = step(0.0, t0) * clamp(t0 / 220.0, 0.0, 1.0) * uFig;
    p.xz = mix(aFrom, aSpot.xy, k);
    p.y = mix(aY.x, aY.y, k);
    float ch = cheerAt(local) * step(1.0, k + 0.001);
    // Jumps on the spot, each to their own beat; the flags swing from the hand.
    p.hop = ch * 0.032 * abs(sin(local * 0.0105 + seed * 41.0)) * uFig;
    p.swing = ch * 0.5 * sin(local * 0.0085 + seed * 13.0);
    return p;
}
vec3 swingAboutHand(vec3 v, float a) {
    vec2 d = v.xy - vec2(${HAND[0].toFixed(3)}, ${HAND[1].toFixed(3)});
    float c = cos(a), s = sin(a);
    return vec3(vec2(${HAND[0].toFixed(3)}, ${HAND[1].toFixed(3)}) + vec2(c * d.x - s * d.y, s * d.x + c * d.y), v.z);
}
vec3 placed(vec3 v, Pose p) {
    v *= p.scale;
    float c = cos(aSpot.z), s = sin(aSpot.z);
    v = vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z);
    return v + vec3(p.xz.x, p.y + p.hop, p.xz.y);
}
vec3 turned(vec3 n) {
    float c = cos(aSpot.z), s = sin(aSpot.z);
    return vec3(c * n.x + s * n.z, n.y, -s * n.x + c * n.z);
}
`;

interface Motion {
    uNow: { value: number };
    uStill: { value: number };
    uFig: { value: number };
    uWall: { value: number };
}

function figureMaterial(motion: Motion) {
    const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0, name: 'crowd' });
    m.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, motion, { uSkin: { value: SKIN }, uStick: { value: STICK } });
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', `#include <common>\n${MOTION_GLSL}\nattribute float aPart;\nattribute vec3 aCloth;\nuniform vec3 uSkin;\nuniform vec3 uStick;\nvarying vec3 vTint;`)
            .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = turned(normal);')
            .replace(
                '#include <begin_vertex>',
                'Pose pose = poseOf();\nvec3 local3 = aPart > 1.5 ? swingAboutHand(position, pose.swing) : position;\nvec3 transformed = placed(local3, pose);\nvTint = aPart < 0.5 ? aCloth : (aPart < 1.5 ? uSkin : uStick);',
            );
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vTint;')
            .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vTint;');
    };
    m.customProgramCacheKey = () => 'crowd-figure';
    return m;
}

function handFlagMaterial(motion: Motion, map: CanvasTexture) {
    const m = new MeshStandardMaterial({ map, roughness: 0.85, metalness: 0, side: DoubleSide, name: 'crowd-flag' });
    m.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, motion);
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', `#include <common>\n${MOTION_GLSL}`)
            .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = turned(vec3(0.0, 0.0, 1.0));')
            .replace(
                '#include <begin_vertex>',
                `Pose pose = poseOf();
float fx = (position.x - ${HAND[0].toFixed(3)}) / ${HAND_FLAG.w.toFixed(3)};
vec3 cloth = position;
cloth.z += sin(fx * 5.0 - uWall * 6.0 + aSpot.w * 20.0) * 0.007 * fx * (1.0 - uStill);
cloth.y -= 0.01 * fx * fx;
vec3 transformed = placed(swingAboutHand(cloth, pose.swing), pose);`,
            );
    };
    m.customProgramCacheKey = () => 'crowd-hand-flag';
    return m;
}

/** The independence flag alone, drawn once into a canvas (flags.ts draws all three; this keeps its cell). */
function flagTexture() {
    const layout = atlasLayout(FLAG_IDS.length, 192, 128, 4);
    const c = document.createElement('canvas');
    c.width = layout.width;
    c.height = layout.height;
    drawFlags(c.getContext('2d')!, layout);
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    t.minFilter = LinearMipmapLinearFilter;
    return { texture: t, cell: layout.cells[FLAG_IDS.indexOf('independence')] };
}

/** A plane whose UVs cover the flag's cell; hoist edge at x = 0, top edge at y = 0. */
function clothGeometry(w: number, h: number, cell: { u0: number; v0: number; u1: number; v1: number }, segs = 8) {
    const g = new PlaneGeometry(w, h, segs, 2);
    g.translate(w / 2, -h / 2, 0);
    const uv = g.attributes.uv as BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, cell.u0 + (cell.u1 - cell.u0) * uv.getX(i), cell.v0 + (cell.v1 - cell.v0) * uv.getY(i));
    return g;
}

/** The city flag's cloth waves like the bases' (Flags.tsx) but slower, being larger. */
function cityClothMaterial(map: CanvasTexture) {
    const m = new MeshStandardMaterial({ map, roughness: 0.85, metalness: 0, side: DoubleSide, name: 'city-flag' });
    const uniforms = { uTime: { value: 0 } };
    m.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', `#include <common>\nuniform float uTime;\nfloat cwPhase(float x) { return x * 13.0 - uTime * 3.2 + instanceMatrix[3].x * 2.1; }`)
            .replace('#include <beginnormal_vertex>', `vec3 objectNormal = normalize(vec3(-cos(cwPhase(position.x)) * 13.0 * 0.018 * position.x / ${CITY_CLOTH.w.toFixed(3)}, 0.0, 1.0));`)
            .replace(
                '#include <begin_vertex>',
                `vec3 transformed = position;\ntransformed.z += sin(cwPhase(position.x)) * 0.018 * (position.x / ${CITY_CLOTH.w.toFixed(3)});\ntransformed.y -= 0.05 * position.x * position.x / ${CITY_CLOTH.w.toFixed(3)};`,
            );
    };
    m.customProgramCacheKey = () => 'city-flag-cloth';
    return { material: m, uniforms };
}

// ---------- fireworks ----------

const FW_VERT = /* glsl */ `
uniform float uNow;
uniform float uScale;
attribute vec4 aShell;  // burst x, ground y, burst z, launch time
attribute vec4 aBurst;  // height, radius, hue, kind (0 rocket, 1 star, 2 flash)
attribute vec3 aDir;
varying float vAlpha;
varying vec3 vColor;
const float RISE = ${RISE_MS.toFixed(1)};
const float LIFE = ${LIFE_MS.toFixed(1)};
vec3 hueOf(float h) {
    if (h < 0.5) return vec3(1.0, 0.68, 0.28);
    if (h < 1.5) return vec3(1.0, 0.93, 0.8);
    if (h < 2.5) return vec3(0.25, 1.0, 0.45);
    return vec3(1.0, 0.22, 0.16);
}
void main() {
    float local = uNow - aShell.w;
    vec3 top = vec3(aShell.x, aShell.y + aBurst.x, aShell.z);
    vec3 p = top;
    float size = 0.0;
    float alpha = 0.0;
    vColor = hueOf(aBurst.z);
    if (aBurst.w < 0.5) {
        // The rocket: a small spark climbing, slowing toward the top.
        float k = local / RISE;
        float e = 1.0 - (1.0 - k) * (1.0 - k);
        p = vec3(aShell.x + aDir.x * 0.08 * (1.0 - k), aShell.y + 0.15 + (aBurst.x - 0.15) * e, aShell.z + aDir.z * 0.08 * (1.0 - k));
        size = 0.07;
        alpha = step(0.0, local) * step(k, 1.0) * 0.9;
        vColor = vec3(1.0, 0.8, 0.5);
    } else {
        float tb = local - RISE;
        float k = tb / LIFE;
        if (aBurst.w < 1.5) {
            // A star: thrown out fast, slowing, falling, fading with a little twinkle.
            float out_ = (1.0 - exp(-tb / 260.0)) * aBurst.y * (0.75 + 0.25 * aDir.y);
            p = top + normalize(aDir) * out_;
            p.y -= 0.42 * (tb / 1000.0) * (tb / 1000.0);
            float tw = 0.75 + 0.25 * sin(tb * 0.05 + aDir.x * 40.0);
            size = mix(0.11, 0.05, clamp(k, 0.0, 1.0));
            alpha = step(0.0, tb) * step(k, 1.0) * pow(max(1.0 - k, 0.0), 1.4) * tw;
        } else {
            // The burst's flash.
            float kf = tb / 260.0;
            size = mix(0.5, 1.1, clamp(kf, 0.0, 1.0)) * aBurst.y;
            alpha = step(0.0, tb) * pow(max(1.0 - kf, 0.0), 2.0) * 0.55;
        }
    }
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = alpha > 0.004 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = size * uScale / -mv.z;
    vAlpha = alpha;
}`;

const FW_FRAG = /* glsl */ `
varying float vAlpha;
varying vec3 vColor;
void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float core = pow(max(1.0 - r, 0.0), 2.2);
    float a = core * vAlpha;
    if (a < 0.004) discard;
    // Additive (SrcAlpha, One): the colour already carries its strength, so alpha is 1.
    gl_FragColor = vec4(mix(vColor, vec3(1.0), core * 0.5) * 2.2 * a, 1.0);
}`;

// ---------- glow ----------

const GLOW_VERT = /* glsl */ `
attribute float aLevel;
varying float vLevel;
varying vec2 vUv;
void main() {
    vLevel = aLevel;
    vUv = uv;
    gl_Position = aLevel > 0.001 ? projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;
const GLOW_FRAG = /* glsl */ `
varying float vLevel;
varying vec2 vUv;
void main() {
    float r = length(vUv - 0.5) * 2.0;
    float a = pow(max(1.0 - r, 0.0), 1.8) * vLevel;
    gl_FragColor = vec4(vec3(1.0, 0.66, 0.3) * a * 0.75, 1.0);
}`;

interface Person {
    x: number;
    z: number;
    fromX: number;
    fromZ: number;
    yaw: number;
    seed: number;
    yFrom: number;
    yTo: number;
    start: number;
    cloth: Color;
}

function crowdMesh(geometry: BufferGeometry, material: MeshStandardMaterial, people: Person[], withCloth: boolean): InstancedMesh | null {
    if (!people.length) return null;
    const n = people.length;
    const spot = new Float32Array(n * 4);
    const from = new Float32Array(n * 2);
    const y = new Float32Array(n * 2);
    const start = new Float32Array(n);
    const cloth = new Float32Array(n * 3);
    people.forEach((p, i) => {
        spot.set([p.x, p.z, p.yaw, p.seed], i * 4);
        from.set([p.fromX, p.fromZ], i * 2);
        y.set([p.yFrom, p.yTo], i * 2);
        start[i] = p.start;
        cloth.set([p.cloth.r, p.cloth.g, p.cloth.b], i * 3);
    });
    geometry.setAttribute('aSpot', new InstancedBufferAttribute(spot, 4));
    geometry.setAttribute('aFrom', new InstancedBufferAttribute(from, 2));
    geometry.setAttribute('aY', new InstancedBufferAttribute(y, 2));
    geometry.setAttribute('aStart', new InstancedBufferAttribute(start, 1));
    if (withCloth) geometry.setAttribute('aCloth', new InstancedBufferAttribute(cloth, 3));
    const im = new InstancedMesh(geometry, material, n);
    // The shader places each person; the instance matrices stay identity.
    im.frustumCulled = false;
    im.castShadow = false;
    im.receiveShadow = true;
    return im;
}

export function Celebrations({ list, index, memorial, switchAt, tour, sites, slots, leftovers, ground, clock, still, low, focus }: CelebrationsProps) {
    const camera = useThree((s) => s.camera);
    const gl = useThree((s) => s.gl);
    const parties = useMemo(() => cityParties({ list, index, memorial, switchAt, tour }), [list, index, memorial, switchAt, tour]);
    // Where each city stands on the table: its landmark, else its pin.
    const centres = useMemo(
        () =>
            list.map((c) => {
                const site = sites.find((s) => s.def.place === c.city);
                const [x, z] = site ? [site.x, site.z] : toWorld(c.lon, c.lat, ground.meta);
                return { x, z, site };
            }),
        [list, sites, ground.meta],
    );
    // What the crowds and the flags keep off: the pads, the equipment left in a city, a city's own pin.
    const avoid = useMemo<Avoid[]>(() => {
        const a: Avoid[] = slots.map((s) => {
            if (s.retire === 'gone') return { x: s.x, z: s.z, r: 0.2 };
            const half = s.kind === 'base' ? 1.0 : 1.75;
            return { x: s.x, z: s.z, r: (half + (s.guard ? 0.25 : 0)) * s.scale };
        });
        for (const t of leftovers) a.push({ x: t.x, z: t.z, r: 0.85 });
        centres.forEach((c) => {
            if (!c.site) a.push({ x: c.x, z: c.z, r: 0.2 });
        });
        return a;
    }, [slots, leftovers, centres]);

    const texture = useMemo(flagTexture, []);
    const motion = useMemo<Motion>(() => ({ uNow: { value: 0 }, uStill: { value: 0 }, uFig: { value: 1 }, uWall: { value: 0 } }), []);

    // ---------- the crowds ----------
    const crowd = useMemo(() => {
        const plain: Person[] = [];
        const bearers: Person[] = [];
        parties.forEach((p, i) => {
            if (p.partyAt === null) return;
            const c = list[i];
            const { x, z } = centres[i];
            const spots = crowdSpots({ x, z, n: crowdCount(c.size, low), sites, avoid, seed: c.index * 3 + i });
            spots.forEach((s, k) => {
                const person: Person = {
                    ...s,
                    yFrom: groundHeight(ground, s.fromX, s.fromZ),
                    yTo: groundHeight(ground, s.x, s.z),
                    start: p.partyAt!,
                    cloth: CLOTHES[Math.floor(s.seed * 997 + k) % CLOTHES.length],
                };
                // About two in five wave a flag.
                (s.seed < 0.4 ? bearers : plain).push(person);
            });
        });
        const figPlain = figureMaterial(motion);
        const figBearer = figureMaterial(motion);
        const flagMat = handFlagMaterial(motion, texture.texture);
        const handFlag = clothGeometry(HAND_FLAG.w, HAND_FLAG.h, texture.cell, 4);
        handFlag.translate(HAND[0], STICK_TOP, 0);
        return {
            plain: crowdMesh(figureGeometry(false), figPlain, plain, true),
            bearers: crowdMesh(figureGeometry(true), figBearer, bearers, true),
            flags: crowdMesh(handFlag, flagMat, bearers, false),
            mats: [figPlain, figBearer, flagMat],
            count: plain.length + bearers.length,
        };
    }, [parties, list, centres, sites, avoid, low, ground, motion, texture]);
    useEffect(
        () => () => {
            for (const im of [crowd.plain, crowd.bearers, crowd.flags]) {
                im?.geometry.dispose();
                im?.dispose();
            }
            for (const m of crowd.mats) m.dispose();
        },
        [crowd],
    );

    // ---------- the city flags ----------
    const cityFlags = useMemo(() => {
        const items = parties.flatMap((p, i) => {
            if (p.flagAt === null) return [];
            const { x, z } = centres[i];
            const [fx, fz] = flagSpot(x, z, sites, avoid);
            return [{ x: fx, z: fz, y: groundHeight(ground, fx, fz), at: p.flagAt, big: list[i].size === 'capital' ? 1.3 : list[i].size === 'minor' ? 0.85 : 1 }];
        });
        const n = Math.max(items.length, 1);
        const mastGeo = new CylinderGeometry(0.014, 0.019, 1, 6, 1);
        mastGeo.translate(0, 0.5, 0);
        const masts = new InstancedMesh(mastGeo, new MeshStandardMaterial({ color: PALETTE.gunmetal, metalness: 0.85, roughness: 0.35, name: 'city-mast' }), n);
        const cloth = cityClothMaterial(texture.texture);
        const cloths = new InstancedMesh(clothGeometry(CITY_CLOTH.w, CITY_CLOTH.h, texture.cell, 12), cloth.material, n);
        for (const im of [masts, cloths]) {
            im.instanceMatrix.setUsage(DynamicDrawUsage);
            im.count = items.length;
            im.frustumCulled = false;
            im.castShadow = false;
            im.receiveShadow = true;
        }
        masts.name = 'celebrate:masts';
        cloths.name = 'celebrate:flags';
        return { items, masts, cloths, uniforms: cloth.uniforms, last: { scale: -1, hoist: new Float32Array(n).fill(-1) } };
    }, [parties, centres, sites, avoid, ground, list, texture]);
    useEffect(
        () => () => {
            for (const im of [cityFlags.masts, cityFlags.cloths]) {
                im.geometry.dispose();
                (im.material as MeshStandardMaterial).dispose();
                im.dispose();
            }
        },
        [cityFlags],
    );
    useEffect(() => () => texture.texture.dispose(), [texture]);

    // ---------- fireworks ----------
    const fireworks = useMemo(() => {
        if (still) return null;
        const per = share(STARS, low);
        const rows: number[][] = [];
        parties.forEach((p, i) => {
            if (p.partyAt === null || p.partyAt === LONG_AGO || !p.shells) return;
            const c = list[i];
            const { x, z } = centres[i];
            const span = memorial ? PARTY.shells.live - 600 : PARTY.shells.live;
            const shells = fireworkShells({ x, z, count: share(p.shells, low), from: PARTY.shells.from, to: span, seed: c.index * 7 + i, spread: SHELL_SPREAD[c.size] });
            shells.forEach((s, si) => {
                const gy = groundHeight(ground, s.x, s.z);
                const at = p.partyAt! + s.at;
                const kinds = [0, 2, ...Array<number>(per).fill(1)];
                kinds.forEach((kind, k) => {
                    // An even spread of directions over the sphere (Fibonacci), a little jittered, a little flattened.
                    const u = (k + 0.5) / kinds.length;
                    const phi = Math.acos(1 - 2 * u);
                    const th = k * 2.39996 + si;
                    const dir = [Math.sin(phi) * Math.cos(th), Math.cos(phi) * 0.85, Math.sin(phi) * Math.sin(th)];
                    rows.push([s.x, gy, s.z, at, s.h, s.r, s.hue, kind, dir[0], dir[1], dir[2]]);
                });
            });
        });
        if (!rows.length) return null;
        const n = rows.length;
        const pos = new Float32Array(n * 3);
        const shell = new Float32Array(n * 4);
        const burst = new Float32Array(n * 4);
        const dir = new Float32Array(n * 3);
        rows.forEach((r, i) => {
            pos.set([r[0], r[1], r[2]], i * 3);
            shell.set(r.slice(0, 4), i * 4);
            burst.set(r.slice(4, 8), i * 4);
            dir.set(r.slice(8, 11), i * 3);
        });
        const geo = new BufferGeometry();
        geo.setAttribute('position', new BufferAttribute(pos, 3));
        geo.setAttribute('aShell', new BufferAttribute(shell, 4));
        geo.setAttribute('aBurst', new BufferAttribute(burst, 4));
        geo.setAttribute('aDir', new BufferAttribute(dir, 3));
        const mat = new ShaderMaterial({
            vertexShader: FW_VERT,
            fragmentShader: FW_FRAG,
            uniforms: { uNow: { value: 0 }, uScale: { value: 1 } },
            transparent: true,
            depthWrite: false,
            blending: AdditiveBlending,
        });
        const pts = new Points(geo, mat);
        pts.frustumCulled = false;
        pts.renderOrder = 3;
        pts.name = 'celebrate:fireworks';
        return { pts, count: n };
    }, [still, low, parties, list, centres, ground, memorial]);
    useEffect(
        () => () => {
            if (!fireworks) return;
            fireworks.pts.geometry.dispose();
            (fireworks.pts.material as ShaderMaterial).dispose();
        },
        [fireworks],
    );

    // ---------- the glow ----------
    const glow = useMemo(() => {
        const items = parties.flatMap((p, i) => (p.partyAt === null ? [] : [{ i, at: p.partyAt, r: GLOW_R[list[i].size] }]));
        const n = Math.max(items.length, 1);
        const geo = new PlaneGeometry(1, 1);
        geo.rotateX(-Math.PI / 2);
        const level = new InstancedBufferAttribute(new Float32Array(n), 1);
        level.setUsage(DynamicDrawUsage);
        geo.setAttribute('aLevel', level);
        const im = new InstancedMesh(geo, new ShaderMaterial({ vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG, transparent: true, depthWrite: false, blending: AdditiveBlending }), n);
        im.count = items.length;
        im.frustumCulled = false;
        im.renderOrder = 2;
        im.name = 'celebrate:glow';
        const m = new Matrix4();
        items.forEach((it, k) => {
            const { x, z } = centres[it.i];
            let y = groundHeight(ground, x, z);
            for (let a = 0; a < 8; a++) y = Math.max(y, groundHeight(ground, x + Math.cos(a * 0.785) * it.r * 0.6, z + Math.sin(a * 0.785) * it.r * 0.6));
            m.makeScale(it.r * 2, 1, it.r * 2).setPosition(x, y + 0.06, z);
            im.setMatrixAt(k, m);
        });
        im.instanceMatrix.needsUpdate = true;
        return { im, level, items };
    }, [parties, list, centres, ground]);
    useEffect(
        () => () => {
            glow.im.geometry.dispose();
            (glow.im.material as ShaderMaterial).dispose();
            glow.im.dispose();
        },
        [glow],
    );

    // ---------- the sound: a party starts on its step ----------
    const heard = useRef({ index, last: Number.NaN });
    const m4 = useMemo(() => new Matrix4(), []);

    useFrame((state) => {
        const now = clock.now();
        const dist = focus ? camera.position.distanceTo(focus) : 150;
        const fs = flagScale(dist);
        motion.uNow.value = now;
        motion.uStill.value = still ? 1 : 0;
        motion.uFig.value = Math.min(1 + (fs - 1) * 0.4, 1.8);
        motion.uWall.value = still ? 0 : state.clock.elapsedTime;
        cityFlags.uniforms.uTime.value = still ? 0 : state.clock.elapsedTime;
        if (fireworks) {
            const u = (fireworks.pts.material as ShaderMaterial).uniforms;
            u.uNow.value = now;
            u.uScale.value = gl.domElement.height / (2 * Math.tan(((camera as unknown as { fov: number }).fov * Math.PI) / 360));
        }
        // The city flags: their scale with the camera's distance, and their hoist.
        const s = Math.min(fs, CITY_MAX_SCALE);
        const rescale = s !== cityFlags.last.scale;
        cityFlags.last.scale = s;
        let moved = false;
        cityFlags.items.forEach((f, i) => {
            const local = now - f.at;
            const hoist = hoistLevel(local, still);
            if (!rescale && Math.abs(cityFlags.last.hoist[i] - hoist) < 1e-4) return;
            cityFlags.last.hoist[i] = hoist;
            moved = true;
            const k = s * f.big;
            const up = local >= 0 ? 1 : 0;
            m4.makeScale(k * up, CITY_MAST * k * up, k * up).setPosition(f.x, f.y, f.z);
            cityFlags.masts.setMatrixAt(i, m4);
            const lowest = 0.06 + CITY_CLOTH.h;
            const top = lowest + hoist * (CITY_MAST - 0.02 - lowest);
            const shown = up && hoist > 0 ? k : 0;
            m4.makeScale(shown, shown, shown).setPosition(f.x + 0.018 * k, f.y + top * k, f.z);
            cityFlags.cloths.setMatrixAt(i, m4);
        });
        if (moved) {
            cityFlags.masts.instanceMatrix.needsUpdate = true;
            cityFlags.cloths.instanceMatrix.needsUpdate = true;
        }
        // The glow.
        let any = false;
        glow.items.forEach((it, k) => {
            const v = partyGlow(now - it.at, still);
            if (v > 0.001) any = true;
            if (glow.level.array[k] !== v) {
                (glow.level.array as Float32Array)[k] = v;
                glow.level.needsUpdate = true;
            }
        });
        glow.im.visible = any;
        // A party starting on its step tells the sound bus (not on the memorial: the finale has its own cue).
        const h = heard.current;
        if (h.index !== index) {
            h.index = index;
            h.last = now;
        }
        if (!memorial && soundBus.on && Number.isFinite(h.last))
            parties.forEach((p, i) => {
                if (p.partyAt !== null && p.partyAt !== LONG_AGO && h.last < p.partyAt && now >= p.partyAt) soundBus.emit({ type: 'celebrate', city: list[i].city, size: soundSize(list[i].size) });
            });
        h.last = now;
    });

    useEffect(() => {
        document.body.dataset.celebrate = JSON.stringify({
            parties: parties.filter((p) => p.partyAt !== null).length,
            flags: cityFlags.items.length,
            people: crowd.count,
            stars: fireworks?.count ?? 0,
        });
    }, [parties, cityFlags, crowd, fireworks]);

    return (
        <group name="celebrations">
            {crowd.plain && <primitive object={crowd.plain} />}
            {crowd.bearers && <primitive object={crowd.bearers} />}
            {crowd.flags && <primitive object={crowd.flags} />}
            {cityFlags.items.length > 0 && (
                <>
                    <primitive object={cityFlags.masts} />
                    <primitive object={cityFlags.cloths} />
                </>
            )}
            {fireworks && <primitive object={fireworks.pts} />}
            {glow.items.length > 0 && <primitive object={glow.im} />}
        </group>
    );
}

// ---------- the finale's wiring (TableScene and the Director use these) ----------

/** The finale as the page passes it to the scene: its phase and, while playing, when it started (performance.now). */
export interface FinaleState {
    phase: FinalePhase;
    startedAt: number;
}

/** The finale's clock for the scene: WAITING before it starts, DONE once over, else ms since its start (or ?t=). */
export function finaleClock(state: FinaleState | null | undefined, freezeAt: number | null): PartyClock {
    if (!state || state.phase === 'done') return { now: () => DONE };
    if (state.phase === 'waiting') return { now: () => WAITING };
    if (freezeAt != null) return { now: () => freezeAt };
    const start = state.startedAt;
    return { now: () => performance.now() - start };
}

/**
 * The camera's close framing while the finale plays (CameraRig flies on each new key): each landmark stop, then
 * Damascus; null on the whole country (the memorial's own framing), before and after. Re-rendered only at the shot
 * changes, by a timer.
 */
export function useFinaleCamera(state: FinaleState | null | undefined, tour: FinaleTour, freezeAt: number | null): CloseUp | null {
    const [shot, setShot] = useState<FinaleShot>({ kind: 'wide' });
    const n = tour.stops.length;
    useEffect(() => {
        if (!state || state.phase !== 'playing') {
            setShot({ kind: 'home' });
            return;
        }
        if (freezeAt != null) {
            setShot(finaleShot(freezeAt, n));
            return;
        }
        let id = 0;
        const tick = () => {
            const t = performance.now() - state.startedAt;
            setShot(finaleShot(t, n));
            const next = nextFinaleChange(t, n);
            if (Number.isFinite(next)) id = window.setTimeout(tick, Math.max(next - t, 0) + 5);
        };
        tick();
        return () => window.clearTimeout(id);
    }, [state, n, freezeAt]);
    return useMemo<CloseUp | null>(() => {
        const s = finaleSchedule(n);
        if (shot.kind === 'stop') {
            const st = tour.stops[shot.i];
            return st ? { target: [st.lon, st.lat], distance: FINALE.stopDistance, key: shotKey(shot), dur: s.stops[shot.i].arriveAt - s.stops[shot.i].flyAt } : null;
        }
        if (shot.kind === 'capital' && tour.capital) return { target: [tour.capital.lon, tour.capital.lat], distance: FINALE.capitalDistance, key: shotKey(shot), dur: FINALE.capital.fly };
        return null;
    }, [shot, tour, n]);
}

/**
 * The wash during the finale (story/finale.ts finaleWash): back to the morning of 27 November and up to 8 December,
 * as keys of the first and last steps' control; null outside the finale (the Director's own wash then shows).
 */
export function useFinaleWash(active: boolean, clock: PartyClock, firstKey: string | null, lastKey: string | null, painter: { prewarm(k: string | null): unknown }) {
    const [keys, setKeys] = useState<{ from: string | null; to: string | null } | null>(null);
    const progress = useRef(1);
    useEffect(() => {
        if (active) painter.prewarm(firstKey);
    }, [active, firstKey, painter]);
    useFrame(() => {
        if (!active) {
            if (keys) setKeys(null);
            return;
        }
        const w = finaleWash(clock.now());
        progress.current = w.progress;
        const key = (k: 'first' | 'last' | null) => (k === 'first' ? firstKey : k === 'last' ? lastKey : null);
        const from = key(w.from);
        const to = key(w.to);
        if (!keys || keys.from !== from || keys.to !== to) setKeys({ from, to });
    });
    return active && keys ? { ...keys, progress } : null;
}

