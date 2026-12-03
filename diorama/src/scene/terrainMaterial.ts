// The relief model's paint (spec 5.1, 5.4). A MeshStandardMaterial whose colour and gloss come from the base paint
// canvas, with the diorama paint added in the shader where the region texture says Syria:
// pale sand on the eastern flats, olive scrub where the west and the Jazira are wetter, rock on steep and high
// ground, and a fine painterly breakup so no large area is one flat colour. Neighbours stay raw plaster (a faint
// trowel grain only); the sea and rivers are glossy resin (gloss from the base canvas alpha).

import { Color, MeshStandardMaterial, ObjectSpaceNormalMap, type Texture } from 'three';
import type { TerrainMeta } from '../data/types';
import { metresPerUnit, VERTICAL_EXAGGERATION } from '../geo/world';
import { GLOSS_ALPHA } from './basePaint';
import { PALETTE } from './palette';

export interface TerrainMaterialOptions {
    meta: TerrainMeta;
    baseTexture: Texture;
    /** R = Syria, G = sea (see paintRegions). */
    regionTexture: Texture;
    /** Object-space normals from the full-resolution heightmap. */
    normalTexture: Texture;
    /** Control wash (Task 7); rgb tint, a = strength. */
    washTexture?: Texture | null;
}

export function createTerrainMaterial({ meta, baseTexture, regionTexture, normalTexture, washTexture }: TerrainMaterialOptions) {
    const material = new MeshStandardMaterial({
        map: baseTexture,
        normalMap: normalTexture,
        normalMapType: ObjectSpaceNormalMap,
        roughness: 0.9,
        metalness: 0,
        envMapIntensity: 2.5,
    });
    const [west, south, east, north] = meta.bbox;
    const uniforms = {
        uRegion: { value: regionTexture },
        uWash: { value: washTexture ?? null },
        uHasWash: { value: washTexture ? 1 : 0 },
        // world y -> metres of true elevation
        uMetresPerY: { value: metresPerUnit(meta) / VERTICAL_EXAGGERATION },
        uBBox: { value: [west, south, east, north] },
        uSandLight: { value: new Color(PALETTE.sandLight) },
        uSand: { value: new Color(PALETTE.sand) },
        uScrub: { value: new Color(PALETTE.scrub) },
        uOlive: { value: new Color(PALETTE.oliveDrab) },
        uRock: { value: new Color(PALETTE.rock) },
        uKhaki: { value: new Color(PALETTE.khaki) },
        uGlossAlpha: { value: GLOSS_ALPHA / 255 },
    };

    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace(
                '#include <common>',
                `#include <common>
varying vec3 vWorldPos;
varying vec3 vWorldNormal;`,
            )
            .replace(
                '#include <worldpos_vertex>',
                `#include <worldpos_vertex>
vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
            );

        shader.fragmentShader = shader.fragmentShader
            .replace(
                '#include <common>',
                `#include <common>
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
uniform sampler2D uRegion;
uniform sampler2D uWash;
uniform float uHasWash;
uniform float uMetresPerY;
uniform float uBBox[4];
uniform vec3 uSandLight, uSand, uScrub, uOlive, uRock, uKhaki;
uniform float uGlossAlpha;
float tGloss;

float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
    float a = 0.5, s = 0.0;
    for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; }
    return s;
}`,
            )
            .replace(
                '#include <map_fragment>',
                `#include <map_fragment>
{
    vec4 base = texture2D(map, vMapUv);
    tGloss = clamp((1.0 - base.a) / (1.0 - uGlossAlpha), 0.0, 1.0);
    vec4 region = texture2D(uRegion, vMapUv);
    float syria = smoothstep(0.35, 0.65, region.r);
    float sea = region.g;
    float lon = mix(uBBox[0], uBBox[2], vMapUv.x);
    float lat = mix(uBBox[1], uBBox[3], vMapUv.y);
    float h = vWorldPos.y * uMetresPerY;
    float slope = 1.0 - clamp(vWorldNormal.y, 0.0, 1.0);
    vec2 np = vWorldPos.xz;
    float n1 = fbm(np * 0.9);
    float n2 = fbm(np * 4.0 + 3.0);

    // Wetness: the coast and the western highlands, and the Jazira wheat belt in the north-east.
    float west = smoothstep(37.4, 35.9, lon + (n1 - 0.5) * 0.6);
    float jazira = smoothstep(36.15, 36.9, lat + (n1 - 0.5) * 0.4) * smoothstep(38.6, 40.0, lon);
    float wet = clamp(max(west, jazira * 0.75), 0.0, 1.0);

    // The paint follows the land, not a noise field: noise only roughens the edges between coats.
    // Flat open desert takes the pale sand coat; gentle slopes and low ground stay the sand mid-tone.
    float flatness = 1.0 - smoothstep(0.02, 0.12, slope);
    float lowland = 1.0 - smoothstep(250.0, 700.0, h);
    float desert = (1.0 - wet) * flatness * smoothstep(300.0, 600.0, h + (n2 - 0.5) * 120.0) * (1.0 - smoothstep(900.0, 1300.0, h));
    vec3 ground = mix(uSand, uSandLight, desert * 0.4);
    // Scrub on wet, gentle ground; thinning with height.
    float scrub = wet * (1.0 - smoothstep(0.25, 0.45, slope + (n2 - 0.5) * 0.1)) * (1.0 - smoothstep(900.0, 1600.0, h)) * smoothstep(0.35, 0.6, wet + (n2 - 0.5) * 0.25);
    ground = mix(ground, mix(uScrub, uOlive, smoothstep(0.0, 600.0, h)), scrub * 0.8);
    // Rock on steep and high ground.
    float rock = max(smoothstep(0.2, 0.45, slope + (n2 - 0.5) * 0.06), smoothstep(1400.0, 2300.0, h));
    ground = mix(ground, uRock, rock * 0.75);
    // Dry-brushed lighter coat on ridges and high ground, as a model painter would; fine brush grain.
    ground = mix(ground, uSandLight, smoothstep(600.0, 1500.0, h) * (1.0 - rock) * 0.3);
    ground *= 1.0 + (vnoise(np * 14.0) - 0.5) * 0.04;
    // Valleys and the river plains hold slightly darker, wetter paint.
    ground *= 0.94 + 0.06 * (1.0 - lowland);
    ground = mix(ground, uKhaki, lowland * wet * 0.15);

    // The painted furniture (borders, roads, river) is darker or more saturated than the ground coat: keep it.
    float furniture = clamp(distance(base.rgb, uSand) * 3.0, 0.0, 1.0);
    vec3 painted = mix(ground, base.rgb, furniture);

    vec3 plaster = base.rgb * (0.97 + 0.04 * n2);
    vec3 col = mix(plaster, painted, syria * (1.0 - sea));
    col = mix(col, base.rgb, max(sea, tGloss));
    if (uHasWash > 0.5) {
        vec4 wash = texture2D(uWash, vMapUv);
        col = mix(col, col * wash.rgb * 1.6, wash.a * syria);
    }
    diffuseColor.rgb = col;
}`,
            )
            .replace(
                '#include <roughnessmap_fragment>',
                `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.07, tGloss);`,
            );
    };
    material.customProgramCacheKey = () => 'terrain-v1';
    return material;
}
