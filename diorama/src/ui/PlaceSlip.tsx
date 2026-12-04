// The place slip: a small paper slip beside a place on the table (a bottom sheet on phones) with the day and hour it
// changed hands, the step, how and to whom, the disputed note and the sources. Opened by a tap on the place or its
// name tab, or from the search. Not modal: focus moves in when it opens and back where it was when it closes; Escape
// (the page's keys), its close button or a tap outside close it.
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { SlipData } from './places';
import { scenePort } from './scenePort';

/** A pointer that moves farther than this between down and up is a drag (the table's orbit), not a tap outside. */
const TAP_PX = 6;

export function PlaceSlip({ data, lonlat, onClose, linkTarget, returnTo }: {
    data: SlipData;
    lonlat: [number, number] | null;
    onClose: () => void;
    linkTarget?: string;
    /** Where focus goes on close when the element that had it is gone (the search's field closes as the slip opens). */
    returnTo?: { current: HTMLElement | null };
}) {
    const el = useRef<HTMLElement>(null);
    const close = useRef(onClose);
    close.current = onClose;
    // Where focus was when the slip opened (the search, a button, or the page after a tap on the table).
    const opener = useRef<Element | null>(null);

    // The table keeps the slip beside its place (PlacePicker): it reads the place and the element from the port.
    useLayoutEffect(() => {
        const node = el.current;
        if (!node) return;
        delete node.dataset.placed;
        scenePort.slip = { lonlat, el: node };
        return () => {
            if (scenePort.slip.el === node) scenePort.slip = { lonlat: null, el: null };
        };
    }, [lonlat]);

    const fallback = useRef(returnTo);
    fallback.current = returnTo;
    useEffect(() => {
        opener.current = document.activeElement;
        el.current?.focus({ preventScroll: true });
        return () => {
            const back = opener.current;
            if (back instanceof HTMLElement && back.isConnected && back !== document.body) back.focus({ preventScroll: true });
            else fallback.current?.current?.focus({ preventScroll: true });
        };
        // The slip's name changes when another place is picked while it is open: focus it again, keep the opener.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    useEffect(() => {
        el.current?.focus({ preventScroll: true });
    }, [data.name]);

    // A tap outside closes it (capture phase: before the table's own tap may open another place's slip).
    useEffect(() => {
        let down: { x: number; y: number; inside: boolean } | null = null;
        const onDown = (e: PointerEvent) => {
            down = { x: e.clientX, y: e.clientY, inside: !!el.current?.contains(e.target as Node) };
        };
        const onUp = (e: PointerEvent) => {
            const d = down;
            down = null;
            if (!d || d.inside || el.current?.contains(e.target as Node)) return;
            if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP_PX) return;
            // Taps on the interface (buttons, the search) belong to it; it closes the slip itself if it must.
            if ((e.target as Element | null)?.closest?.('.hud button, .hud a, .hud input, .search')) return;
            close.current();
        };
        document.addEventListener('pointerdown', onDown, true);
        document.addEventListener('pointerup', onUp, true);
        return () => {
            document.removeEventListener('pointerdown', onDown, true);
            document.removeEventListener('pointerup', onUp, true);
        };
    }, []);

    const rel = linkTarget ? 'noopener noreferrer' : undefined;
    return (
        <section ref={el} className="slip" role="dialog" aria-labelledby="slip-title" tabIndex={-1} data-testid="slip">
            <div className="slip__head">
                <h2 id="slip-title" className="slip__name">
                    {data.name}
                </h2>
                <button type="button" className="slip__close" aria-label="إغلاق" onClick={onClose}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                </button>
            </div>
            <p className="slip__label">{data.label}</p>
            <dl className="slip__facts">
                <div>
                    <dt>التاريخ</dt>
                    <dd>
                        {data.date} (اليوم <bdi className="num">{data.day}</bdi>)
                    </dd>
                </div>
                <div>
                    <dt>الساعة</dt>
                    <dd>
                        <bdi className="num">{data.hour}</bdi>
                    </dd>
                </div>
                {data.how && (
                    <div>
                        <dt>كيف</dt>
                        <dd>{data.how}</dd>
                    </div>
                )}
                {/* Most places end with the liberating forces; the row names only another holder (قسد, جيش سوريا الحرة). */}
                {data.holder !== 'محرّر' && (
                    <div>
                        <dt>السيطرة بعدها</dt>
                        <dd>{data.holder}</dd>
                    </div>
                )}
            </dl>
            {data.disputed && (
                <p className="slip__disputed">
                    <strong>مختلف عليه: </strong>
                    {data.disputed}
                </p>
            )}
            <h3 className="sr-only">المصادر</h3>
            <ul className="sources">
                {data.sources.map((s) => (
                    <li key={s.id}>
                        <a href={s.url} target="_blank" rel="noopener noreferrer">
                            {s.text}
                            {!s.id.startsWith('series-') && <span className="sr-only">: {s.title}</span>}
                        </a>
                    </li>
                ))}
            </ul>
            <p className="slip__text">
                <a href={data.textHref} target={linkTarget} rel={rel}>
                    في النص الكامل
                </a>
            </p>
        </section>
    );
}
