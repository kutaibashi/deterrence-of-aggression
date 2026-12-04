// The current day's hours under the day buttons: a thin strip from 00:00 to 24:00 (right to left, like the page),
// one tick per step at its real hour (hours.ts). A step with no hour gets a hollow tick spread between its neighbours
// and is never shown with an hour. The current step's tick is lit; a tick jumps to its step.
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { GeoDay } from '../data/types';
import { dayTicks } from './hours';

/** Ticks keep at least this many px apart (their hit areas). */
const TICK_GAP_PX = 22;
/** Before the strip is measured (and in tests). */
const FALLBACK_GAP = 0.05;
const MARKS = [0, 6, 12, 18, 24];

export function HourStrip({ day, currentStep, onStep }: { day: GeoDay; /** 1-based; 0 when none is current (memorial). */ currentStep: number; onStep: (step: number) => void }) {
    const box = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(0);
    useLayoutEffect(() => {
        const measure = () => setWidth(box.current?.clientWidth ?? 0);
        measure();
        window.addEventListener('resize', measure);
        return () => window.removeEventListener('resize', measure);
    }, []);
    const gap = width > 0 ? TICK_GAP_PX / width : FALLBACK_GAP;
    const ticks = useMemo(() => dayTicks(day.steps, gap), [day, gap]);
    return (
        <div ref={box} className="hours" role="group" aria-label={`خطوات اليوم ${day.day} على ساعات اليوم`}>
            <span aria-hidden="true" className="hours__line" />
            {MARKS.map((h) => (
                <span key={h} aria-hidden="true" className="hours__mark num" style={{ insetInlineStart: `${(h / 24) * 100}%` }}>
                    {String(h).padStart(2, '0')}
                </span>
            ))}
            <ol className="hours__ticks">
                {ticks.map((t, i) => {
                    const step = day.steps[i];
                    const current = i + 1 === currentStep;
                    return (
                        <li key={t.id} style={{ insetInlineStart: `${t.x * 100}%` }}>
                            <button
                                type="button"
                                className={`hours__tick${t.timed ? '' : ' hours__tick--untimed'}${current ? ' is-current' : ''}`}
                                aria-label={`${step.labelAr}، ${step.time ?? 'خلال اليوم'}`}
                                aria-current={current ? 'step' : undefined}
                                onClick={() => onStep(i + 1)}
                            />
                        </li>
                    );
                })}
            </ol>
        </div>
    );
}
