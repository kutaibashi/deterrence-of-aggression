import { describe, expect, it } from 'vitest';
import { OPENING_MS, openingPlays, openingPose, rigFlight, ROOM } from './rigPlan';

describe('rigFlight', () => {
    it('a new step always flies (it brings the camera back, even after the visitor moved it)', () => {
        expect(rigFlight({ stepChanged: true, hasAction: true, visitorMoved: true })).toBe('fly');
        expect(rigFlight({ stepChanged: true, hasAction: false, visitorMoved: false })).toBe('fly');
    });
    it('a resize on a step with its own camera action does nothing', () => {
        expect(rigFlight({ stepChanged: false, hasAction: true, visitorMoved: false })).toBe('none');
        expect(rigFlight({ stepChanged: false, hasAction: true, visitorMoved: true })).toBe('none');
    });
    it('a resize re-frames the whole-table view only while the visitor has not moved the camera', () => {
        expect(rigFlight({ stepChanged: false, hasAction: false, visitorMoved: false })).toBe('reframe');
        expect(rigFlight({ stepChanged: false, hasAction: false, visitorMoved: true })).toBe('none');
    });
});

describe('the opening shot', () => {
    it('plays on a first load only when nothing freezes the clock or forbids motion', () => {
        expect(openingPlays({ reduced: false, freezeAt: null })).toBe(true);
        expect(openingPlays({ reduced: true, freezeAt: null })).toBe(false);
        expect(openingPlays({ reduced: false, freezeAt: 4400 })).toBe(false);
        expect(openingPlays({ reduced: false, freezeAt: 0 })).toBe(false);
    });

    it('glides for three to four seconds', () => {
        expect(OPENING_MS).toBeGreaterThanOrEqual(3000);
        expect(OPENING_MS).toBeLessThanOrEqual(4000);
    });

    for (const wide of [true, false]) {
        const name = wide ? 'desktop' : 'phone';
        const pose = openingPose(wide);
        const [px, py, pz] = pose.position;
        const [tx, ty, tz] = pose.target;
        const deg = (r: number) => (r * 180) / Math.PI;
        // Down from level, degrees.
        const pitch = deg(Math.atan2(py - ty, Math.hypot(tx - px, tz - pz)));

        it(`${name}: stands inside the room, clear of the walls, above the table top`, () => {
            expect(Math.abs(px)).toBeLessThan(ROOM.halfX - 20);
            expect(Math.abs(pz)).toBeLessThan(ROOM.halfZ - 20);
            expect(py).toBeGreaterThan(ROOM.tableTop + 30);
            expect(py).toBeLessThan(ROOM.pendantY - 40);
        });

        it(`${name}: low (under the visitor's lowest orbit) but looking down, never up`, () => {
            expect(pitch).toBeGreaterThan(0);
            // The visitor's lowest orbit is 65 degrees from straight down: 25 degrees down from level.
            expect(pitch).toBeLessThan(22);
        });

        it(`${name}: the top of the frame stays under the ceiling and pendants, which are baked only (not modelled)`, () => {
            const top = pose.fov / 2 - pitch;
            for (const [x, y, z] of ROOM.pendants) expect(top).toBeLessThan(deg(Math.atan2(y - py, Math.hypot(x - px, z - pz))) - 2);
            // The far wall, the longest look, is seen below its top.
            expect(py + Math.tan((top * Math.PI) / 180) * (ROOM.halfZ + pz)).toBeLessThan(ROOM.wallTop - 40);
        });

        it(`${name}: looks at the table`, () => {
            expect(Math.abs(tx)).toBeLessThan(30);
            expect(Math.abs(tz)).toBeLessThan(60);
            expect(Math.abs(ty - ROOM.tableTop)).toBeLessThan(15);
        });
    }
});
