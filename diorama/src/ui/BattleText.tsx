// The battle as text (?text=1): the whole twelve days as one plain, printable page, rendered without the 3D table.
// Every day has an anchor (#d7) and every step one (#d7s1): the step's card on the table links here.
import { useEffect, useMemo, useState } from 'react';
import { loadText } from '../data/load';
import type { Actor, GeoDay, GeoPlace, Source } from '../data/types';
import { citation, formatDateAr, hourOf, indexSources, percent, type SourceIndex } from './format';
import './features.css';

const HOW: Record<string, string> = {
    fought: 'بعد قتال',
    entered: 'دون قتال',
    withdrawal: 'بعد انسحاب الطرف الآخر',
};
/** Who took a place, named only when it was not the liberating forces. */
const TAKER: Partial<Record<Actor, string>> = { sdf: 'قسد', sfa: 'جيش سوريا الحرة', isis: 'تنظيم الدولة' };

/** How a place changed hands, as the text shows it after the name; empty when no source says how. */
export function howText(p: Pick<GeoPlace, 'actor' | 'how' | 'capture'>): string {
    if (p.capture === false) return p.actor === 'regime' ? 'للنظام السابق، دون تغيّر في السيطرة' : 'دون تغيّر في السيطرة';
    if (p.actor === 'idf') return 'توغّل إسرائيلي';
    const how = p.how ? HOW[p.how] : '';
    const taker = TAKER[p.actor];
    return [taker, how].filter(Boolean).join('، ');
}

function Links({ ids, index }: { ids: string[]; index: SourceIndex }) {
    return (
        <>
            {ids
                .filter((id) => index[id])
                .map((id, i) => (
                    <span key={id}>
                        {i > 0 && '، '}
                        <a href={index[id].url} target="_blank" rel="noopener noreferrer">
                            {citation(id, index)}
                        </a>
                    </span>
                ))}
        </>
    );
}

export function BattleText({ days, sources }: { days: GeoDay[]; sources: Source[] }) {
    const index = useMemo(() => indexSources(sources), [sources]);
    const first = days[0];
    const last = days[days.length - 1];
    const finalShare = last.steps[last.steps.length - 1].share;
    return (
        <div className="tx" lang="ar" dir="rtl">
            <header className="tx-head">
                <a className="tx-back" href="./">
                    العودة إلى المجسّم
                </a>
                <h1>معركة ردع العدوان</h1>
                <p className="tx-head__dates">
                    <time dateTime={first.date}>{formatDateAr(first.date)}</time> إلى <time dateTime={last.date}>{formatDateAr(last.date)}</time>
                </p>
                <p className="tx-head__lead">
                    النص الكامل لما يعرضه المجسّم: الأيام الاثنا عشر وخطواتها، والأماكن وكيف تغيّرت السيطرة عليها، ومصادر كل خطوة.
                </p>
                <nav className="tx-nav" aria-label="أيام المعركة">
                    <ol>
                        {days.map((d) => (
                            <li key={d.day}>
                                <a href={`#d${d.day}`}>
                                    اليوم <bdi>{d.day}</bdi>
                                </a>
                            </li>
                        ))}
                    </ol>
                </nav>
            </header>
            <main>
                {days.map((d) => (
                    <section key={d.day} id={`d${d.day}`} className="tx-day" aria-labelledby={`d${d.day}-title`}>
                        <h2 id={`d${d.day}-title`}>
                            <span className="tx-day__num">
                                اليوم <bdi>{d.day}</bdi>
                            </span>
                            <span className="tx-day__headline">{d.headlineAr}</span>
                        </h2>
                        <p className="tx-day__date">
                            <time dateTime={d.date}>
                                {d.weekdayAr} <bdi>{formatDateAr(d.date)}</bdi>
                            </time>
                        </p>
                        <p className="tx-day__narrative">{d.narrativeAr}</p>
                        {d.quote && (
                            <figure className="tx-quote">
                                <blockquote>
                                    <p>«{d.quote.textAr}»</p>
                                </blockquote>
                                <figcaption>
                                    <Links ids={[d.quote.source]} index={index} />
                                </figcaption>
                            </figure>
                        )}
                        <ol className="tx-steps">
                            {d.steps.map((s, i) => (
                                <li key={s.id} id={s.id} className="tx-step" tabIndex={-1}>
                                    <p className="tx-step__time">
                                        <time dateTime={s.time ? `${d.date}T${s.time}` : d.date}>{hourOf(s.time)}</time>
                                    </p>
                                    <h3 className="tx-step__label">{s.labelAr}</h3>
                                    {s.places.length > 0 && (
                                        <ul className="tx-step__places" aria-label="الأماكن">
                                            {s.places.map((p) => {
                                                const how = howText(p);
                                                const extra = (p.sources ?? []).filter((id) => !s.sources.includes(id));
                                                return (
                                                    <li key={p.nameAr}>
                                                        <bdi className="tx-place">{p.nameAr}</bdi>
                                                        {(how || extra.length > 0) && (
                                                            <span className="tx-place__how">
                                                                {' ('}
                                                                {how}
                                                                {how && extra.length > 0 && ': '}
                                                                {extra.length > 0 && <Links ids={extra} index={index} />}
                                                                {')'}
                                                            </span>
                                                        )}
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    )}
                                    {s.disputed && (
                                        <p className="tx-step__disputed">
                                            <strong>مختلف عليه: </strong>
                                            {s.disputed}
                                        </p>
                                    )}
                                    <p className="tx-step__sources">
                                        <span className="tx-step__sources-label">المصادر: </span>
                                        <Links ids={s.sources} index={index} />
                                    </p>
                                    <a className="tx-step__board" href={`?day=${d.day}&step=${i + 1}`}>
                                        عرضها على المجسّم
                                    </a>
                                </li>
                            ))}
                        </ol>
                    </section>
                ))}
                <section id="end" className="tx-day tx-end" aria-labelledby="tx-end-title">
                    <h2 id="tx-end-title">
                        <span className="tx-day__num">
                            <time dateTime={last.date}>{formatDateAr(last.date)}</time>
                        </span>
                        <span className="tx-day__headline">دمشق حرّة</span>
                    </h2>
                    <p className="tx-day__narrative">إلى من قاتلوا واستشهدوا في هذه الأيام الاثني عشر، وإلى كل سوري انتظر هذا الصباح نحو أربعة عشر عاماً.</p>
                    <p className="tx-day__narrative">
                        نسبة الأرض السورية بيد القوات المحرّرة: نحو <bdi>{percent(first.shareStart)}</bdi> صباح{' '}
                        <bdi>{formatDateAr(first.date)}</bdi>، ونحو <bdi>{percent(finalShare)}</bdi> في <bdi>{formatDateAr(last.date)}</bdi>،
                        تقريبية كخطوط الخريطة.
                    </p>
                </section>
            </main>
            <footer className="tx-foot">
                <p>
                    المصدر الأول للأحداث وتوقيتها سلسلة #هكذا_تحررت_سوريا للجيش العربي السوري، ومعها المصادر المذكورة تحت كل خطوة. التواريخ
                    المختلف عليها مُشار إليها في موضعها.
                </p>
                <a className="tx-back" href="./">
                    العودة إلى المجسّم
                </a>
            </footer>
        </div>
    );
}

/** The ?text=1 page: loads only the text data (days and sources), never the scene. Scrolls to #d7s1 once drawn. */
export function TextPage() {
    const [text, setText] = useState<{ days: GeoDay[]; sources: Source[] } | null>(null);
    const [error, setError] = useState(false);
    useEffect(() => {
        document.title = 'معركة ردع العدوان: النص الكامل';
        loadText().then(setText, () => setError(true));
    }, []);
    useEffect(() => {
        if (!text) return;
        const id = decodeURIComponent(window.location.hash.slice(1));
        const target = id ? document.getElementById(id) : null;
        if (!target) return;
        target.scrollIntoView?.();
        if (target.tabIndex === -1) target.focus({ preventScroll: true });
    }, [text]);
    if (error) return <p className="page-error">تعذّر تحميل البيانات. يُرجى إعادة تحميل الصفحة.</p>;
    if (!text) return <p className="page-loading">جارٍ تحميل النص…</p>;
    return <BattleText days={text.days} sources={text.sources} />;
}
