// Where text sits on each canvas, inside the safe zones the QA gate measures (scripts/qa/checks.mjs SAFE_ZONES):
// 9:16 bilingual: upper column 192–888 above y 840, lower column 300–780 down to y 1248; 16:9 text 96–1824 × 54–960;
// 1:1 text 108–972 × 108–918.
import type React from 'react';

export type Layout = {
  title: React.CSSProperties;
  /** a city title kept off a tall landmark: the lower column on 9:16, the usual place elsewhere */
  titleLow: React.CSSProperties;
  hero: React.CSSProperties;
  caption: React.CSSProperties;
  turnCaption: React.CSSProperties;
  plate: { top: number; width: number };
  device: { phoneH: number; laptopW: number; phoneX: number; phoneY: number; laptopX: number; laptopY: number };
  titleSize: number;
  dateSize: number;
  heroSize: number;
  endSize: number;
  captionSize: number;
};

export const layoutFor = (width: number, height: number): Layout => {
  if (height > width) {
    // 9:16
    return {
      title: { left: 192, right: 192, top: 320 },
      titleLow: { left: 300, right: 300, top: 980 },
      hero: { left: 192, right: 192, top: 560 },
      // Captions in the upper column, under the city titles: the lower column (300–780) is too narrow for a line.
      caption: { left: 192, right: 192, top: 610 },
      turnCaption: { left: 192, right: 192, top: 300 },
      plate: { top: 990, width: 480 },
      device: { phoneH: 900, laptopW: 720, phoneX: 600, phoneY: 760, laptopX: 140, laptopY: 520 },
      titleSize: 150,
      dateSize: 52,
      heroSize: 130,
      endSize: 112,
      captionSize: 52,
    };
  }
  if (width > height) {
    // 16:9
    return {
      title: { left: 96, right: 96, top: 90 },
      titleLow: { left: 96, right: 96, top: 90 },
      hero: { left: 96, right: 96, top: 360 },
      caption: { left: 360, right: 360, top: 800 },
      turnCaption: { left: 96, right: 96, top: 70 },
      plate: { top: 640, width: 640 },
      device: { phoneH: 740, laptopW: 1000, phoneX: 1340, phoneY: 250, laptopX: 180, laptopY: 300 },
      titleSize: 130,
      dateSize: 48,
      heroSize: 170,
      endSize: 130,
      captionSize: 52,
    };
  }
  // 1:1
  return {
    title: { left: 108, right: 108, top: 120 },
    titleLow: { left: 108, right: 108, top: 120 },
    hero: { left: 108, right: 108, top: 380 },
    caption: { left: 140, right: 140, top: 740 },
    turnCaption: { left: 108, right: 108, top: 110 },
    plate: { top: 640, width: 560 },
    device: { phoneH: 620, laptopW: 600, phoneX: 660, phoneY: 330, laptopX: 80, laptopY: 420 },
    titleSize: 120,
    dateSize: 48,
    heroSize: 140,
    endSize: 110,
    captionSize: 48,
  };
};
