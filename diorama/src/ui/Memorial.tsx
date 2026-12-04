// The closing card after the last step (spec 2), shown when the finale (story/finale.ts) has landed on Damascus:
// «سوريا حرّة», the morning of 8 December, the share of Syria liberated on the first morning and on the last, the
// dedication, and the ways on: share the page, watch the finale again, watch from day one. Its top rule is the
// independence flag printed as a thin band (green, white with three red stars, black; drawn in ui.css).
import { formatDateAr, percent } from './format';

// The independence flag's three red stars sit at a quarter, a half and three quarters of its width (flags.ts).
const STAR = Array.from({ length: 10 }, (_, k) => {
    const r = k % 2 ? 0.4 : 1;
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    return `${(r * Math.cos(a)).toFixed(3)},${(r * Math.sin(a)).toFixed(3)}`;
}).join(' ');

function Stars() {
    return (
        <>
            {[25, 50, 75].map((x) => (
                <svg key={x} className="memorial__star" style={{ insetInlineStart: `${x}%` }} viewBox="-1 -1.05 2 2" focusable="false">
                    <polygon points={STAR} />
                </svg>
            ))}
        </>
    );
}

export function Memorial({
    shareStart,
    shareEnd,
    onReplay,
    onShare,
    onReplayFinale,
}: {
    shareStart: number;
    shareEnd: number;
    onReplay: () => void;
    onShare?: () => void;
    onReplayFinale?: () => void;
}) {
    return (
        <article className="memorial" data-testid="memorial" aria-labelledby="memorial-title">
            <div className="memorial__band" aria-hidden="true">
                <Stars />
            </div>
            <p className="memorial__date">
                اليوم الثاني عشر · الأحد <bdi className="num">{formatDateAr('2024-12-08')}</bdi>
            </p>
            <h2 id="memorial-title" className="memorial__title">
                سوريا حرّة
            </h2>
            <p className="memorial__lead">دخلت القوات المحرّرة دمشق فجر هذا اليوم، وانتهى حكم النظام السابق بعد أربعة وخمسين عاماً.</p>
            <figure className="memorial__shares">
                <dl>
                    <div className="memorial__share memorial__share--start">
                        <dt>صباح 27 تشرين الثاني</dt>
                        <dd className="num">
                            <bdi>{percent(shareStart)}</bdi>
                        </dd>
                    </div>
                    <div className="memorial__arrow" aria-hidden="true">
                        ←
                    </div>
                    <div className="memorial__share memorial__share--end">
                        <dt>8 كانون الأول</dt>
                        <dd className="num">
                            <bdi>{percent(shareEnd)}</bdi>
                        </dd>
                    </div>
                </dl>
                <figcaption>نسبة الأرض السورية بيد القوات المحرّرة، تقريبية كخطوط الخريطة.</figcaption>
            </figure>
            <p className="memorial__dedication">إلى من قاتلوا واستشهدوا في هذه الأيام الاثني عشر، وإلى من خرجوا من السجون، وإلى كل سوري انتظر هذا الصباح نحو أربعة عشر عاماً.</p>
            <div className="memorial__actions">
                {onShare && (
                    <button type="button" className="btn btn--green" onClick={onShare}>
                        شارك هذه الصفحة
                    </button>
                )}
                {onReplayFinale && (
                    <button type="button" className="btn btn--paper" onClick={onReplayFinale}>
                        شاهد المشهد الختامي مرة أخرى
                    </button>
                )}
                <button type="button" className="btn btn--paper" onClick={onReplay}>
                    أعد المشاهدة من اليوم الأول
                </button>
            </div>
        </article>
    );
}
