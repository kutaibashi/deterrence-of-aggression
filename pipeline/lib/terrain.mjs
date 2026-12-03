// Heightmap encoding for diorama/public/terrain/ (build-terrain.mjs): metres to 16-bit grey over [minM, maxM].

/**
 * Grey 0 = minM, 65535 = maxM. Heights are rounded to whole metres first: the relief on the table cannot
 * show less than a metre, and the zeroed fraction lets the PNG compress about 40% smaller.
 */
export function toGrey(heights, minM, maxM) {
    const grey = new Uint16Array(heights.length);
    for (let k = 0; k < grey.length; k++) grey[k] = Math.round(((Math.round(heights[k]) - minM) / (maxM - minM)) * 65535);
    return grey;
}

/**
 * One grey step per metre: grey = whole metres - floor(lo). Spread over 0..65535 (toGrey), the same whole metres
 * land on uneven grey steps that cost the PNG about 18% more; one step per metre keeps the low bits smooth.
 * The page decodes grey g as minM + g (maxM - minM = 65535), so terrain.json records minM half a metre above
 * floor(lo): every height comes out at its whole metre + 0.5, which keeps a 0 m pixel above the sea test (≤ 0),
 * as it was with toGrey. Returns the grey and the minM / maxM to record.
 */
export function toMetreGrey(heights, lo, hi) {
    const base = Math.floor(lo);
    if (Math.ceil(hi) - base > 65535) throw new Error(`heights span ${Math.ceil(hi) - base} m: more than 16 bits`);
    const grey = new Uint16Array(heights.length);
    for (let k = 0; k < grey.length; k++) grey[k] = Math.round(heights[k]) - base;
    return { grey, minM: base + 0.5, maxM: base + 0.5 + 65535 };
}
