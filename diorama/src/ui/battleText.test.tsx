// @vitest-environment jsdom
// The battle as text (?text=1): every day and step as plain, semantic, linkable HTML.

import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import daysJson from '../../public/data/days.json';
import sourcesJson from '../../public/data/sources.json';
import type { GeoDay, Source } from '../data/types';
import { BattleText, howText } from './BattleText';
import { citation, indexSources } from './format';

const DAYS = daysJson as unknown as GeoDay[];
const SOURCES = sourcesJson as unknown as Source[];
const STEPS = DAYS.flatMap((d) => d.steps);

afterEach(cleanup);

describe('BattleText', () => {
    it('is Arabic, right to left, with one h1, a h2 per day and a h3 per step', () => {
        const { container } = render(<BattleText days={DAYS} sources={SOURCES} />);
        const root = container.querySelector('.tx')!;
        expect(root.getAttribute('lang')).toBe('ar');
        expect(root.getAttribute('dir')).toBe('rtl');
        expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
        // The twelve days and the closing memorial.
        expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(DAYS.length + 1);
        expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(STEPS.length);
    });

    it('gives every day and every step an anchor the card can link to', () => {
        const { container } = render(<BattleText days={DAYS} sources={SOURCES} />);
        for (const d of DAYS) expect(container.querySelector(`#d${d.day}`)).not.toBeNull();
        for (const s of STEPS) {
            const li = container.querySelector(`#${s.id}`)!;
            expect(li.tagName).toBe('LI');
            expect(li.closest('ol')).not.toBeNull();
            expect(li.textContent).toContain(s.labelAr);
        }
    });

    it('dates each day and times each step with machine-readable <time> elements', () => {
        const { container } = render(<BattleText days={DAYS} sources={SOURCES} />);
        const d1 = container.querySelector('#d1')!;
        expect(d1.querySelector(`time[datetime="${DAYS[0].date}"]`)).not.toBeNull();
        expect(d1.textContent).toContain(DAYS[0].weekdayAr);
        expect(d1.textContent).toContain(DAYS[0].headlineAr);
        expect(d1.textContent).toContain(DAYS[0].narrativeAr);
        const timed = container.querySelector('#d1s1 time')!;
        expect(timed.getAttribute('datetime')).toBe(`${DAYS[0].date}T${DAYS[0].steps[0].time}`);
        expect(timed.textContent).toBe(DAYS[0].steps[0].time);
        const untimed = STEPS.find((s) => s.time === null)!;
        const day = DAYS.find((d) => d.steps.includes(untimed))!;
        const t = container.querySelector(`#${untimed.id} time`)!;
        expect(t.getAttribute('datetime')).toBe(day.date);
        expect(t.textContent).toBe('خلال اليوم');
    });

    it('quotes the day where a quote is kept, with its source', () => {
        const { container } = render(<BattleText days={DAYS} sources={SOURCES} />);
        const quoted = DAYS.find((d) => d.quote)!;
        const bq = container.querySelector(`#d${quoted.day} blockquote`)!;
        expect(bq.textContent).toContain(quoted.quote!.textAr);
        const unquoted = DAYS.find((d) => !d.quote);
        if (unquoted) expect(container.querySelector(`#d${unquoted.day} blockquote`)).toBeNull();
    });

    it('names each place with how it was taken, and the disputed note where one is kept', () => {
        const { container } = render(<BattleText days={DAYS} sources={SOURCES} />);
        const s = STEPS.find((x) => x.places.some((p) => p.how === 'fought'))!;
        const place = s.places.find((p) => p.how === 'fought')!;
        const li = container.querySelector(`#${s.id}`)!;
        expect(li.textContent).toContain(place.nameAr);
        expect(li.textContent).toContain('بعد قتال');
        // No step keeps a disputed note today; a copy of the data with one shows it, and only there.
        expect(container.querySelectorAll('.tx-step__disputed')).toHaveLength(0);
        cleanup();
        const note = 'ملاحظة خلاف للاختبار.';
        const withNote = DAYS.map((d, i) => (i === 6 ? { ...d, steps: d.steps.map((x, j) => (j === 0 ? { ...x, disputed: note } : x)) } : d));
        const again = render(<BattleText days={withNote} sources={SOURCES} />).container;
        expect(again.querySelector(`#${withNote[6].steps[0].id}`)!.textContent).toContain(note);
        expect(again.querySelectorAll('.tx-step__disputed')).toHaveLength(1);
    });

    it('lists each step’s sources by their Arabic publisher name, links unchanged', () => {
        const { container } = render(<BattleText days={DAYS} sources={SOURCES} />);
        const index = indexSources(SOURCES);
        for (const s of STEPS) {
            const list = container.querySelector(`#${s.id} .tx-step__sources`)!;
            const links = within(list as HTMLElement).getAllByRole('link');
            expect(links.map((a) => a.getAttribute('href'))).toEqual(s.sources.map((id) => index[id].url));
            links.forEach((a, i) => expect(a.textContent).toContain(citation(s.sources[i], index)));
        }
    });

    it('links back to the table, and each step to its own place on it', () => {
        const { container } = render(<BattleText days={DAYS} sources={SOURCES} />);
        const back = screen.getAllByRole('link', { name: 'العودة إلى المجسّم' });
        expect(back.length).toBeGreaterThan(0);
        back.forEach((a) => expect(a.getAttribute('href')).toBe('./'));
        expect(container.querySelector('#d7s1 a.tx-step__board')!.getAttribute('href')).toBe('?day=7&step=1');
    });
});

describe('howText', () => {
    it('says how a place changed hands, and who took it when not the liberating forces', () => {
        expect(howText({ actor: 'liberated', how: 'fought' })).toBe('بعد قتال');
        expect(howText({ actor: 'liberated', how: 'entered' })).toBe('دون قتال');
        expect(howText({ actor: 'liberated', how: 'withdrawal' })).toBe('بعد انسحاب الطرف الآخر');
        expect(howText({ actor: 'sdf', how: 'withdrawal' })).toBe('قسد، بعد انسحاب الطرف الآخر');
        expect(howText({ actor: 'sfa', how: 'entered' })).toBe('جيش سوريا الحرة، دون قتال');
        expect(howText({ actor: 'idf', how: 'entered' })).toBe('توغّل إسرائيلي');
        expect(howText({ actor: 'liberated' })).toBe('');
        expect(howText({ actor: 'regime', capture: false })).toBe('للنظام السابق، دون تغيّر في السيطرة');
        expect(howText({ actor: 'liberated', capture: false })).toBe('دون تغيّر في السيطرة');
    });
});
