// The memorial after the last step (spec 2): the fighting has stopped; «دمشق حرّة», the dedication and the share of
// Syria liberated on the first morning and on 8 December. Copy reused from the first board's closing frame.
import type { Ref } from 'react';
import { formatDateAr, percent } from './format';

export function Memorial({ shareStart, shareEnd, onReplay, headingRef }: { shareStart: number; shareEnd: number; onReplay: () => void; headingRef?: Ref<HTMLHeadingElement> }) {
    return (
        <article className="memorial" data-testid="memorial" aria-labelledby="memorial-title">
            <p className="memorial__date">
                اليوم الثاني عشر · <bdi className="num">{formatDateAr('2024-12-08')}</bdi>
            </p>
            <h2 id="memorial-title" className="memorial__title" ref={headingRef} tabIndex={-1}>
                دمشق حرّة
            </h2>
            <p className="memorial__dedication">إلى من قاتلوا واستشهدوا في هذه الأيام الاثني عشر، وإلى كل سوري انتظر هذا الصباح نحو أربعة عشر عاماً.</p>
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
            <button type="button" className="btn btn--paper" onClick={onReplay}>
                أعد المشاهدة من اليوم الأول
            </button>
        </article>
    );
}
