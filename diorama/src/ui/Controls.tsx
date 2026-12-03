// Previous / play-pause / next. In right-to-left "next" points left. At either end the step button is
// aria-disabled, not disabled: a disabled button would drop keyboard focus to the page.
import type { Ref } from 'react';

export function Controls({ playing, atStart, atEnd, onPlay, onPause, onPrev, onNext, playRef }: {
    playing: boolean;
    atStart: boolean;
    atEnd: boolean;
    onPlay: () => void;
    onPause: () => void;
    onPrev: () => void;
    onNext: () => void;
    playRef?: Ref<HTMLButtonElement>;
}) {
    return (
        <div className="controls" role="group" aria-label="التحكم بالعرض">
            <button type="button" className="btn btn--icon" onClick={atStart ? undefined : onPrev} aria-disabled={atStart || undefined} aria-label="السابق">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
            </button>
            {/* Named by its visible text (WCAG 2.5.3), «من البداية» included. */}
            <button ref={playRef} type="button" className="btn btn--play" onClick={playing ? onPause : onPlay}>
                {playing ? (
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14" /></svg>
                ) : (
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 12L7 5v14z" className="fill" /></svg>
                )}
                <span>{playing ? 'إيقاف مؤقت' : atEnd ? 'من البداية' : 'تشغيل'}</span>
            </button>
            <button type="button" className="btn btn--icon" onClick={atEnd ? undefined : onNext} aria-disabled={atEnd || undefined} aria-label="التالي">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
            </button>
        </div>
    );
}
