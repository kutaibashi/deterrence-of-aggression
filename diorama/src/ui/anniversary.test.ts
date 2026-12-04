import { describe, expect, it } from 'vitest';
import { anniversaryDay, anniversarySearch } from './anniversary';

// Local dates: new Date(y, monthIndex, d, h, m) is in the visitor's own time zone, as the page reads it.
const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min);

describe('anniversaryDay', () => {
    it('27 November is day 1 and 8 December day 12, in any year', () => {
        expect(anniversaryDay(at(2025, 11, 27))).toBe(1);
        expect(anniversaryDay(at(2030, 11, 30))).toBe(4);
        expect(anniversaryDay(at(2026, 12, 1))).toBe(5);
        expect(anniversaryDay(at(2026, 12, 4))).toBe(8);
        expect(anniversaryDay(at(2027, 12, 8))).toBe(12);
    });

    it('reads the local calendar day, from just after midnight to just before the next', () => {
        expect(anniversaryDay(at(2025, 11, 27, 0, 1))).toBe(1);
        expect(anniversaryDay(at(2025, 12, 8, 23, 59))).toBe(12);
        expect(anniversaryDay(at(2025, 11, 26, 23, 59))).toBeNull();
        expect(anniversaryDay(at(2025, 12, 9, 0, 0))).toBeNull();
    });

    it('is null the rest of the year', () => {
        for (const d of [at(2026, 1, 1), at(2026, 6, 15), at(2026, 11, 1), at(2026, 11, 26), at(2026, 12, 9), at(2026, 12, 31), at(2026, 10, 27)]) {
            expect(anniversaryDay(d)).toBeNull();
        }
    });
});

describe('anniversarySearch', () => {
    const dec4 = at(2026, 12, 4);

    it('opens on the matching day when the address names no day', () => {
        expect(anniversarySearch('', dec4)).toBe('?day=8&step=1');
        expect(anniversarySearch('?tier=low', dec4)).toBe('?tier=low&day=8&step=1');
        expect(anniversarySearch('?embed=1', at(2025, 11, 27))).toBe('?embed=1&day=1&step=1');
    });

    it('keeps an address that names a day, and leaves the rest of the year alone', () => {
        expect(anniversarySearch('?day=3&step=2', dec4)).toBeNull();
        expect(anniversarySearch('?day=13', dec4)).toBeNull();
        expect(anniversarySearch('', at(2026, 7, 1))).toBeNull();
    });

    it('never moves presentation mode or a frozen test frame off their own start', () => {
        expect(anniversarySearch('?present=1', dec4)).toBeNull();
        expect(anniversarySearch('?t=4400', dec4)).toBeNull();
    });

    it('stays within the days the data has', () => {
        expect(anniversarySearch('', at(2026, 12, 8), 10)).toBeNull();
        expect(anniversarySearch('', at(2026, 12, 6), 10)).toBe('?day=10&step=1');
    });
});
