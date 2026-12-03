// Every day and step as text: for screen readers and search, and the page itself when the table cannot be drawn.
// Visually hidden while the table runs; shown under the still otherwise. While hidden its links leave the tab order
// (a focus nobody can see, WCAG 2.4.7) but stay in the accessibility tree, so screen readers still read the record.
import type { GeoDay, Source } from '../data/types';
import { formatDateAr, hourOf } from './format';
import { SourceList } from './PaperCard';

export function TextRecord({ days, sources, visible }: { days: GeoDay[]; sources: Source[]; visible: boolean }) {
    return (
        <section className={visible ? 'record' : 'record sr-only'} data-testid="text-record" aria-labelledby="record-title">
            <h2 id="record-title">الأحداث كنص</h2>
            <ol className="record__days">
                {days.map((d) => (
                    <li key={d.day}>
                        <h3>
                            اليوم <bdi className="num">{d.day}</bdi> · {d.weekdayAr} <bdi>{formatDateAr(d.date)}</bdi>: {d.headlineAr}
                        </h3>
                        <p>{d.narrativeAr}</p>
                        <ul className="record__steps">
                            {d.steps.map((s) => (
                                <li key={s.id} data-step-id={s.id}>
                                    <bdi className="record__time num">{hourOf(s.time)}</bdi>
                                    {' · '}
                                    {s.labelAr}
                                    {s.disputed && <span className="record__disputed">مختلف عليه: {s.disputed}</span>}
                                    <SourceList ids={s.sources} sources={sources} tabbable={visible} />
                                </li>
                            ))}
                        </ul>
                    </li>
                ))}
            </ol>
        </section>
    );
}
