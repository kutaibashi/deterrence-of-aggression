// The light on show, shared per frame without React state: Daylight.tsx writes it, the bases' lamps (Positions),
// the room's baked texture (OpsRoom) and the wall clock read it.

import type { RGB } from './daylight';

export const sky: { night: number; room: RGB; hour: number } = { night: 0, room: [1, 1, 1], hour: 12 };
