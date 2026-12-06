// Load every font at module top level (motion-lint requires it) and wait before rendering.
// Fonts live in public/fonts (OFL; licences beside them). Add a family here, never via CSS @import.
import { useEffect, useState } from 'react';
import { loadFont } from '@remotion/fonts';
import { continueRender, delayRender, staticFile } from 'remotion';

export const FONT = {
  readex: 'Readex Pro', // Arabic + Latin, variable wght + HEXP: the default pairing for both scripts
  cairo: 'Cairo',
  noto: 'Noto Sans Arabic',
  kufi: 'Noto Kufi Arabic', // display: the board's own title face
  reem: 'Reem Kufi', // display candidates for the teaser (OFL, Google Fonts)
  kufam: 'Kufam',
  messiri: 'El Messiri',
  ruqaa: 'Aref Ruqaa',
  amiri: 'Amiri',
  alexandria: 'Alexandria', // second round of candidates (OFL, Google Fonts)
  plex: 'IBM Plex Sans Arabic',
  tajawal: 'Tajawal',
  almarai: 'Almarai',
  markazi: 'Markazi Text',
  vazir: 'Vazirmatn',
  archivo: 'Archivo', // Latin display: variable width (fontStretch 62–125 %) + weight; condensed heavy for kinetic type
} as const;

const faces: Array<[string, string]> = [
  [FONT.readex, 'fonts/ReadexPro-VF.ttf'],
  [FONT.cairo, 'fonts/Cairo-VF.ttf'],
  [FONT.noto, 'fonts/NotoSansArabic-VF.ttf'],
  [FONT.kufi, 'fonts/NotoKufiArabic.woff2'],
  [FONT.reem, 'fonts/ReemKufi-VF.ttf'],
  [FONT.kufam, 'fonts/Kufam-VF.ttf'],
  [FONT.messiri, 'fonts/ElMessiri-VF.ttf'],
  [FONT.ruqaa, 'fonts/ArefRuqaa-Bold.ttf'],
  [FONT.amiri, 'fonts/Amiri-Bold.ttf'],
  [FONT.alexandria, 'fonts/Alexandria-VF.ttf'],
  [FONT.plex, 'fonts/IBMPlexSansArabic-Bold.ttf'],
  [FONT.tajawal, 'fonts/Tajawal-Bold.ttf'],
  [FONT.almarai, 'fonts/Almarai-Bold.ttf'],
  [FONT.markazi, 'fonts/MarkaziText-VF.ttf'],
  [FONT.vazir, 'fonts/Vazirmatn-VF.ttf'],
];

// Width axis: loadFont needs the stretch range so `fontStretch: '75%'` selects the condensed cut.
const stretched: Array<[string, string, string]> = [[FONT.archivo, 'fonts/Archivo-VF.ttf', '62% 125%']];

export const fontsReady = Promise.all([
  ...faces.map(([family, file]) => loadFont({ family, url: staticFile(file), weight: '100 900' })),
  ...stretched.map(([family, file, stretch]) => loadFont({ family, url: staticFile(file), weight: '100 900', stretch })),
]);

/**
 * True once every bundled font is loaded. Use it before measuring text (fitText, measureText):
 * render nothing until then, so no frame is ever laid out with a fallback font.
 *   const ready = useFontsReady(); if (!ready) return null;
 */
export const useFontsReady = () => {
  const [ready, setReady] = useState(false);
  const [handle] = useState(() => delayRender('fonts for text measurement'));
  useEffect(() => {
    fontsReady.then(() => setReady(true));
  }, []);
  // Release the capture only after React has committed the ready render (not when the promise
  // resolves): otherwise a fresh tab can capture the frame laid out without the fonts.
  useEffect(() => {
    if (ready) continueRender(handle);
  }, [ready, handle]);
  return ready;
};
