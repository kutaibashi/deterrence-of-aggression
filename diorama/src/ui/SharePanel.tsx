// «مشاركة»: a picture of the day for social media (two sizes) and an <iframe> snippet to embed the board.
// A modal panel like «عن البيانات والمصادر»: focus moves in, Tab wraps, Escape closes; page keys wait meanwhile.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { GeoDay } from '../data/types';
import { BOARD_TITLE, embedSnippet, siteLine } from './embed';
import { formatDateAr } from './format';
import { SHARE_SIZES, type ShareSize, type ShareText } from './shareLayout';
import './features.css';

const FOCUSABLE = 'a[href], button:not([disabled]), textarea';

function trapTab(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== 'Tab') return;
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)];
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const at = document.activeElement;
    if (e.shiftKey && (at === first || at === e.currentTarget)) {
        e.preventDefault();
        last.focus();
    } else if (!e.shiftKey && at === last) {
        e.preventDefault();
        first.focus();
    }
}

/** The words on the picture for a day (the memorial frame shares the last day under «دمشق حرّة»). */
export function shareText(day: GeoDay, total: number, memorial: boolean, href: string): ShareText {
    return {
        kicker: `اليوم ${day.day} من ${total}`,
        date: `${day.weekdayAr} ${formatDateAr(day.date)}`,
        headline: memorial ? 'دمشق حرّة' : day.headlineAr,
        narrative: memorial ? 'إلى من قاتلوا واستشهدوا في هذه الأيام الاثني عشر، وإلى كل سوري انتظر هذا الصباح نحو أربعة عشر عاماً.' : day.narrativeAr,
        title: BOARD_TITLE,
        site: siteLine(href),
    };
}

const PICTURES: { size: ShareSize; label: string }[] = [
    { size: 'portrait', label: 'صورة طولية للهاتف' },
    { size: 'landscape', label: 'صورة عريضة للشاشة' },
];

export function SharePanel({ day, total, memorial, open, onClose }: { day: GeoDay; total: number; memorial: boolean; open: boolean; onClose: () => void }) {
    const panel = useRef<HTMLDivElement>(null);
    const code = useRef<HTMLTextAreaElement>(null);
    const [status, setStatus] = useState('');
    const [busy, setBusy] = useState(false);
    const [copied, setCopied] = useState('');
    useEffect(() => {
        if (!open) return;
        setStatus('');
        setCopied('');
        panel.current?.focus();
    }, [open]);
    if (!open) return null;
    const snippet = embedSnippet(window.location.href);

    const picture = async (size: ShareSize) => {
        setBusy(true);
        setStatus('جارٍ تجهيز الصورة…');
        try {
            // The drawing code (canvas work only) is fetched on first use.
            const { makeSharePng, deliver } = await import('./shareImage');
            const png = await makeSharePng(size, shareText(day, total, memorial, window.location.href));
            const { width, height } = SHARE_SIZES[size];
            const done = await deliver(png, `deterrence-of-aggression-day${day.day}-${width}x${height}.png`, `${BOARD_TITLE}: اليوم ${day.day}`);
            setStatus(done === 'downloaded' ? 'نُزّلت الصورة.' : done === 'shared' ? 'شُوركت الصورة.' : '');
        } catch {
            setStatus('تعذّر تجهيز الصورة. حاول مرة أخرى.');
        } finally {
            setBusy(false);
        }
    };

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(snippet);
            setCopied('نُسخ الرمز.');
        } catch {
            code.current?.select();
            setCopied('حدِّد الرمز وانسخه.');
        }
    };

    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
        } else trapTab(e);
        // The page's keys (steps, play) wait while the panel is open.
        e.stopPropagation();
    };

    return (
        <div className="about share" role="dialog" aria-modal="true" aria-labelledby="share-title" data-testid="share" ref={panel} tabIndex={-1} onKeyDown={onKeyDown}>
            <div className="about__head">
                <h2 id="share-title">
                    مشاركة اليوم <bdi className="num">{day.day}</bdi>
                </h2>
                <button type="button" className="btn btn--paper btn--small" onClick={onClose}>
                    إغلاق
                </button>
            </div>
            <h3>صورة لليوم</h3>
            <p>صورة من الطاولة كما تظهر الآن، مع رقم اليوم وتاريخه وعنوانه.</p>
            <div className="share__pictures">
                {PICTURES.map((p) => (
                    <button key={p.size} type="button" className="btn btn--paper" aria-disabled={busy || undefined} onClick={() => !busy && picture(p.size)}>
                        {p.label}
                    </button>
                ))}
            </div>
            <p className="share__status" role="status">
                {status}
            </p>
            <h3>تضمين</h3>
            <p>انسخ هذا الرمز لتعرض المجسّم في صفحتك، مفتوحاً على الخطوة الحالية.</p>
            <textarea ref={code} className="share__code" readOnly dir="ltr" rows={4} value={snippet} aria-label="رمز التضمين" onFocus={(e) => e.currentTarget.select()} />
            <div className="share__copy">
                <button type="button" className="btn btn--paper btn--small" onClick={copy}>
                    نسخ الرمز
                </button>
                <span role="status">{copied}</span>
            </div>
        </div>
    );
}
