// «ابحث عن بلدة»: an icon button that opens a small field listing the places of the story whose names match
// (places.searchPlaces: Arabic-normalised, prefix and substring, 8 at most, each with its day). Choosing one is the
// page's: it goes to the step where the place changed hands, flies the camera to it and opens its slip.
// The ARIA 1.2 combobox pattern: the field is the combobox, the list its listbox; arrows move through the options
// (aria-activedescendant), Enter chooses, Escape closes and gives focus back to the button.
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type Ref } from 'react';
import { searchPlaces, type PlaceEntry } from './places';

export function PlaceSearch({ entries, open, onOpen, onClose, onChoose, buttonRef }: {
    entries: PlaceEntry[];
    open: boolean;
    onOpen: () => void;
    onClose: () => void;
    onChoose: (e: PlaceEntry) => void;
    buttonRef?: Ref<HTMLButtonElement>;
}) {
    const id = useId();
    const listId = `${id}-list`;
    const field = useRef<HTMLInputElement>(null);
    const [query, setQuery] = useState('');
    const [active, setActive] = useState(-1);
    const results = useMemo(() => searchPlaces(entries, query), [entries, query]);
    useEffect(() => {
        if (!open) return;
        setQuery('');
        setActive(-1);
        field.current?.focus();
    }, [open]);
    useEffect(() => setActive(results.length ? 0 : -1), [results]);
    // A tap outside the field and its button closes it.
    const wrap = useRef<HTMLDivElement>(null);
    const close = useRef(onClose);
    close.current = onClose;
    useEffect(() => {
        if (!open) return;
        const onDown = (e: PointerEvent) => {
            if (!wrap.current?.contains(e.target as Node)) close.current();
        };
        document.addEventListener('pointerdown', onDown, true);
        return () => document.removeEventListener('pointerdown', onDown, true);
    }, [open]);

    const choose = (e: PlaceEntry | undefined) => {
        if (e) onChoose(e);
    };
    const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            if (!results.length) return;
            const d = e.key === 'ArrowDown' ? 1 : -1;
            setActive((a) => (a + d + results.length) % results.length);
        } else if (e.key === 'Enter') {
            choose(results[active] ?? results[0]);
        } else if (e.key === 'Escape') {
            onClose();
        } else return;
        e.preventDefault();
        // The page's keys (steps, Escape for the other panels) stay out of the field.
        e.stopPropagation();
    };
    const expanded = open && results.length > 0;
    const n = results.length;
    const status = !query.trim() ? '' : n === 0 ? 'لا توجد بلدة بهذا الاسم في المعركة.' : n === 1 ? 'نتيجة واحدة.' : n === 2 ? 'نتيجتان.' : `${n} نتائج.`;

    return (
        <div className="search-wrap" ref={wrap}>
            <button ref={buttonRef} type="button" className="btn btn--dark btn--search" aria-expanded={open} aria-label="ابحث عن بلدة" title="ابحث عن بلدة" onClick={open ? onClose : onOpen}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                    <circle cx="10.5" cy="10.5" r="6" />
                    <path d="M15 15l5.5 5.5" />
                </svg>
                <span className="btn--search__text">ابحث عن بلدة</span>
            </button>
            {open && (
                <div className="search" data-testid="search">
                    <input
                        ref={field}
                        className="search__field"
                        type="search"
                        role="combobox"
                        aria-label="اسم البلدة"
                        aria-expanded={expanded}
                        aria-controls={listId}
                        aria-autocomplete="list"
                        aria-activedescendant={expanded && active >= 0 ? `${id}-opt-${active}` : undefined}
                        placeholder="اكتب اسم بلدة أو مدينة"
                        autoComplete="off"
                        spellCheck={false}
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        onKeyDown={onKeyDown}
                    />
                    <ul id={listId} className="search__list" role="listbox" aria-label="البلدات المطابقة" hidden={!expanded}>
                        {results.map((r, i) => (
                            <li
                                key={r.key}
                                id={`${id}-opt-${i}`}
                                role="option"
                                aria-selected={i === active}
                                className={i === active ? 'is-active' : undefined}
                                onPointerMove={() => setActive(i)}
                                // The field keeps focus while an option is pressed.
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => choose(r)}
                            >
                                <span className="search__name">{r.nameAr}</span>
                                <span className="search__day">
                                    اليوم <bdi className="num">{r.day}</bdi>
                                </span>
                            </li>
                        ))}
                    </ul>
                    <p className="search__status" role="status">
                        {status}
                    </p>
                </div>
            )}
        </div>
    );
}
