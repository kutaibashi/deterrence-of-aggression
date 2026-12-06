import React from 'react';
import { Composition, delayRender, continueRender } from 'remotion';
import { fontsReady } from './fonts';
import { Styleframes } from './Styleframes';
import { FontSheet } from './trailer/FontSheet';
import { Teaser, TEASER_FRAMES } from './trailer/Teaser';
import { Trailer } from './trailer/Trailer';
import { DURATION, FPS } from './trailer/timeline';

// Block the first frame until every font is loaded (no fallback-font frames).
const fontHandle = delayRender('Loading fonts');
fontsReady.then(() => continueRender(fontHandle));

export const Root: React.FC = () => (
  <>
    {/* The master (9:16) and its two siblings: one edit, cropped from square plates. */}
    <Composition id="Trailer" component={Trailer} fps={FPS} width={1080} height={1920} durationInFrames={DURATION} defaultProps={{ qa: false, plates: false }} />
    <Composition id="Trailer16x9" component={Trailer} fps={FPS} width={1920} height={1080} durationInFrames={DURATION} defaultProps={{ qa: false, plates: false }} />
    <Composition id="Trailer1x1" component={Trailer} fps={FPS} width={1080} height={1080} durationInFrames={DURATION} defaultProps={{ qa: false, plates: false }} />
    {/* The teaser (sound and effects only), 9:16 and 16:9. */}
    <Composition id="Teaser" component={Teaser} fps={FPS} width={1080} height={1920} durationInFrames={TEASER_FRAMES} defaultProps={{ qa: false }} />
    <Composition id="Teaser16x9" component={Teaser} fps={FPS} width={1920} height={1080} durationInFrames={TEASER_FRAMES} defaultProps={{ qa: false }} />
    <Composition id="FontSheet" component={FontSheet} fps={FPS} width={1800} height={2000} durationInFrames={1} />
    {/* Concept boards (kept: the chosen direction, qa/concept/). */}
    <Composition id="Styleframes" component={Styleframes} fps={FPS} width={1080} height={1920} durationInFrames={900} defaultProps={{ qa: false, concept: 1, frame: 1 }} />
  </>
);
