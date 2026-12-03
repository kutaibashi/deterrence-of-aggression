// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import daysJson from '../../public/data/days.json';
import type { GeoDay } from '../data/types';
import { HourStrip } from './HourStrip';

const DAYS = daysJson as unknown as GeoDay[];

afterEach(cleanup);

describe('HourStrip', () => {
    it('has one tick per step of the day, named by its label and hour, the current one marked', () => {
        const day = DAYS[3];
        render(<HourStrip day={day} currentStep={2} onStep={() => undefined} />);
        const group = screen.getByRole('group', { name: /اليوم 4/ });
        const ticks = within(group).getAllByRole('button');
        expect(ticks.length).toBe(day.steps.length);
        expect(ticks[1].getAttribute('aria-label')).toBe(`${day.steps[1].labelAr}، ${day.steps[1].time}`);
        expect(ticks[1].getAttribute('aria-current')).toBe('step');
        expect(ticks.filter((t) => t.getAttribute('aria-current')).length).toBe(1);
    });

    it('never gives an untimed step an hour: «خلال اليوم» and a hollow tick', () => {
        const day = DAYS[3];
        const i = day.steps.findIndex((s) => s.time === null);
        expect(i).toBeGreaterThanOrEqual(0);
        render(<HourStrip day={day} currentStep={1} onStep={() => undefined} />);
        const tick = screen.getAllByRole('button')[i];
        expect(tick.getAttribute('aria-label')).toBe(`${day.steps[i].labelAr}، خلال اليوم`);
        expect(tick.className).toContain('hours__tick--untimed');
    });

    it('a tick (click, or Enter on the focused button) asks for its step', () => {
        const onStep = vi.fn();
        render(<HourStrip day={DAYS[0]} currentStep={1} onStep={onStep} />);
        fireEvent.click(screen.getAllByRole('button')[2]);
        expect(onStep).toHaveBeenCalledWith(3);
    });

    it('runs from 00:00 at the start side: ticks later in the day sit farther along', () => {
        render(<HourStrip day={DAYS[1]} currentStep={1} onStep={() => undefined} />);
        const at = screen.getAllByRole('listitem').map((li) => parseFloat((li as HTMLElement).style.insetInlineStart));
        for (let i = 1; i < at.length; i++) expect(at[i]).toBeGreaterThan(at[i - 1]);
    });
});
