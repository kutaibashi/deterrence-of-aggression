// Source names on the cards: every publisher a card can show is named in Arabic, and no outlet the owner removed
// comes back through the data.
import { describe, expect, it } from 'vitest';
import daysJson from '../../public/data/days.json';
import sourcesJson from '../../public/data/sources.json';
import type { GeoDay, Source } from '../data/types';
import { citation, indexSources, publisherName } from './format';

const DAYS = daysJson as unknown as GeoDay[];
const SOURCES = sourcesJson as unknown as Source[];
const INDEX = indexSources(SOURCES);
const LATIN = /[A-Za-z]/;

/** Every source id a card, the text record or a scene event can cite. */
const cited = new Set(
    DAYS.flatMap((d) =>
        d.steps.flatMap((s) => [...s.sources, ...(s.events ?? []).flatMap((e) => e.sources), ...s.places.flatMap((p) => p.sources ?? [])]),
    ),
);

describe('source names on the cards', () => {
    it('cites only sources that exist', () => {
        expect([...cited].filter((id) => !INDEX[id])).toEqual([]);
    });
    it('never shows a publisher in Latin script', () => {
        const latin = [...cited].map((id) => [id, citation(id, INDEX)]).filter(([, text]) => LATIN.test(text));
        expect(latin).toEqual([]);
    });
    it('names the Latin publishers by their usual Arabic names', () => {
        expect(publisherName('Wikipedia')).toBe('ويكيبيديا');
        expect(publisherName('Anadolu')).toBe('الأناضول');
        expect(publisherName('CNN')).toBe('سي إن إن');
        expect(publisherName('Enab Baladi')).toBe('عنب بلدي');
        expect(publisherName('Syria TV')).toBe('تلفزيون سوريا');
    });
    it('keeps an Arabic publisher as it is', () => {
        expect(publisherName('الجزيرة نت')).toBe('الجزيرة نت');
    });
    it('carries none of the outlets the owner removed', () => {
        const banned = /reuters|france ?24|apnews|associated press|new ?arab|\bvoa|voanews|رويترز|فرانس 24|العربي الجديد|صوت أمريكا/i;
        expect(SOURCES.filter((s) => banned.test(`${s.publisher} ${s.url} ${s.title}`)).map((s) => s.id)).toEqual([]);
    });
});
