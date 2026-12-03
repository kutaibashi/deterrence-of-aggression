// The twelve days along the bottom: each month named where it starts, the day of the month on each button, and a
// track filled as far as playback has come. A day button jumps to the day's first step; pointing at it or focusing
// it first paints that step's wash ahead (onWarm), so the jump only swaps textures.
import { useEffect, useRef } from 'react';
import type { GeoDay } from '../data/types';
import { formatDayMonthAr, formatMonthAr } from './format';

export function Timeline({ days, currentDay, memorial, progress, onDay, onWarm }: {
    days: GeoDay[];
    currentDay: number;
    memorial: boolean;
    progress: number;
    onDay: (day: number) => void;
    onWarm: (day: number) => void;
}) {
    const nav = useRef<HTMLElement>(null);
    useEffect(() => {
        const el = nav.current;
        if (!el || el.scrollWidth <= el.clientWidth) return;
        const btn = el.querySelector<HTMLElement>('[aria-current="step"]');
        if (!btn) return;
        // Sideways only: scrollIntoView would also scroll the page.
        const [b, n] = [btn.getBoundingClientRect(), el.getBoundingClientRect()];
        el.scrollBy({ left: b.left + b.width / 2 - (n.left + n.width / 2) });
    }, [currentDay]);
    const fill = Math.round(Math.min(1, Math.max(0, progress)) * 100);
    return (
        <nav ref={nav} className="timeline" aria-label="أيام المعركة">
            <ol>
                <span aria-hidden="true" className="timeline__track" />
                <span aria-hidden="true" className="timeline__fill" style={{ width: `${fill}%` }} />
                {days.map((d, i) => {
                    const current = !memorial && d.day === currentDay;
                    const past = memorial || d.day < currentDay;
                    const date = new Date(`${d.date}T00:00:00Z`);
                    const month = i === 0 || date.getUTCDate() === 1 ? formatMonthAr(d.date) : null;
                    return (
                        <li key={d.day}>
                            {month && <span className="timeline__month">{month}</span>}
                            <button
                                type="button"
                                className={`timeline__day num${current ? ' is-current' : past ? ' is-past' : ''}`}
                                onClick={() => onDay(d.day)}
                                onPointerEnter={() => onWarm(d.day)}
                                onFocus={() => onWarm(d.day)}
                                // Starts with the number on the button (WCAG 2.5.3): «1 كانون الأول، اليوم 5: …».
                                aria-label={`${formatDayMonthAr(d.date)}، اليوم ${d.day}: ${d.headlineAr}`}
                                aria-current={current ? 'step' : undefined}
                            >
                                {date.getUTCDate()}
                            </button>
                        </li>
                    );
                })}
            </ol>
        </nav>
    );
}
