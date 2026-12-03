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
