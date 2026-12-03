import { describe, expect, it } from 'vitest';
import { rigFlight } from './rigPlan';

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
