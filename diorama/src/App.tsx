import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadAll, loadText, type Loaded } from './data/load';
import type { GeoDay, Source } from './data/types';
import { indexOf, positionOf } from './playback/playback';
import { useUrlStep } from './playback/useUrlStep';
import type { Tier } from './scene/Room';
import { TableScene, type Playback } from './scene/TableScene';
import { detectTier } from './scene/tier';
import { About } from './ui/About';
import { BrassPlate } from './ui/BrassPlate';
import { Controls } from './ui/Controls';
import { hourOf } from './ui/format';
import { Legend } from './ui/Legend';
import { Memorial } from './ui/Memorial';
import { PaperCard } from './ui/PaperCard';
import { TextRecord } from './ui/TextRecord';
import { Timeline } from './ui/Timeline';
import { hasWebGL } from './ui/webgl';
import './ui/ui.css';

/** Test-only queries for shots: ?t=<ms> freezes the step clock (and the camera flight) there; ?motion=reduce forces
 * reduced motion; ?hud=0 hides the interface (the no-WebGL still is shot that way). */
function testPlayback(): { freezeAt: number | null; reduced?: boolean } {
    const q = new URLSearchParams(window.location.search);
    const t = q.get('t');
    const freezeAt = t !== null && /^\d+$/.test(t) ? Number(t) : null;
    return q.get('motion') === 'reduce' ? { freezeAt, reduced: true } : { freezeAt };
}

/** The frame-rate downgrade watches only a probed tier: not when ?tier= forces one, nor on frozen test frames. */
const watchFps = () => {
    const q = new URLSearchParams(window.location.search);
    return !q.has('tier') && !q.has('t');
};

const query = () => new URLSearchParams(window.location.search);

interface PageProps {
    days: GeoDay[];
    sources: Source[];
    scene: Loaded | null;
    webgl: boolean;
    initialTier: Tier;
}

function Page({ days, sources, scene, webgl, initialTier }: PageProps) {
    const [present] = useState(() => query().get('present') === '1');
    const [hud] = useState(() => query().get('hud') !== '0');
    const [tier, setTier] = useState(initialTier);
    const toLow = useCallback(() => setTier('low'), []);
    const { state, dispatch, hidden } = useUrlStep(days, { autoplay: present });
    const [aboutOpen, setAboutOpen] = useState(false);
    const aboutButton = useRef<HTMLButtonElement>(null);
    const playRef = useRef<HTMLButtonElement>(null);

    const p = positionOf(state.index, days);
    const day = days.find((d) => d.day === p.day)!;
    const step = day.steps[p.step - 1];
    const lastStep = days[days.length - 1].steps[days[days.length - 1].steps.length - 1];

    // Jump targets painted ahead (Director prewarms them): a day button warms its first step's wash when pointed at
    // or focused; a click on one not yet warm warms it first and switches on the next task.
    const [warm, setWarm] = useState<string[]>([]);
    const warmRef = useRef(warm);
    warmRef.current = warm;
    const warmDay = useCallback(
        (d: number) => {
            const key = days[d - 1]?.steps[0]?.control;
            if (!key || warmRef.current.includes(key)) return;
            // A few at most: each is a painted texture.
            const next = [...warmRef.current.slice(-3), key];
            warmRef.current = next;
            setWarm(next);
        },
        [days],
    );
    const jumpDay = useCallback(
        (d: number) => {
            const key = days[d - 1]?.steps[0]?.control;
            const go = () => dispatch({ type: 'goto', index: indexOf(d, 1, days) });
            if (!key || warmRef.current.includes(key)) return go();
            warmDay(d);
            window.setTimeout(go, 0);
        },
        [days, dispatch, warmDay],
    );

    const playback = useMemo<Playback>(() => ({ index: state.index, paused: hidden, warm, ...testPlayback() }), [state.index, hidden, warm]);

    const closeAbout = useCallback(() => {
        setAboutOpen(false);
        requestAnimationFrame(() => aboutButton.current?.focus());
    }, []);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.altKey || e.ctrlKey || e.metaKey) return;
            const t = e.target instanceof Element ? e.target : null;
            if (e.key === 'Escape') {
                if (aboutOpen) closeAbout();
                return;
            }
            if (t?.closest('input, textarea, select, [contenteditable="true"]')) return;
            if (e.key === 'ArrowLeft') dispatch({ type: 'next' });
            else if (e.key === 'ArrowRight') dispatch({ type: 'prev' });
            else if (e.key === ' ' && !t?.closest('button, a, summary')) dispatch({ type: state.playing ? 'pause' : 'play' });
            else return;
            e.preventDefault();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [dispatch, state.playing, aboutOpen, closeAbout]);

    const progress = p.memorial ? 1 : (p.day - 1 + (p.step - 1) / day.steps.length) / Math.max(days.length - 1, 1);
    const live = state.playing ? '' : p.memorial ? 'دمشق حرّة' : `اليوم ${day.day}، ${hourOf(step.time)}: ${step.labelAr}`;

    return (
        <div className={`page ${webgl ? 'page--live' : 'page--fallback'}${present ? ' page--present' : ''}${hud ? '' : ' page--bare'}${p.memorial ? ' page--memorial' : ''}`}>
            {webgl && scene && <TableScene data={scene} tier={tier} playback={playback} onLowFps={watchFps() ? toLow : undefined} />}
            <h1 className="sr-only">ردع العدوان: مجسّم المعركة من 27 تشرين الثاني إلى 8 كانون الأول 2024</h1>
            {!webgl && (
                <figure className="still">
                    <img data-testid="still" src="./still.webp" width={1600} height={900} alt="طاولة غرفة العمليات: مجسّم بارز لسوريا يُظهر خريطة السيطرة في 8 كانون الأول 2024" />
                    <figcaption>تعذّر عرض المجسّم ثلاثيّ الأبعاد في هذا المتصفح، فهذه صورة ثابتة للطاولة، والأحداث كلّها مكتوبة أدناه كنص.</figcaption>
                </figure>
            )}
            <div className="hud">
                <div className="hud__top">
                    <div className="hud__story">
                        {p.memorial ? (
                            <Memorial
                                shareStart={days[0].shareStart}
                                shareEnd={lastStep.share}
                                onReplay={() => {
                                    dispatch({ type: 'goto', index: 0 });
                                    dispatch({ type: 'play' });
                                    requestAnimationFrame(() => playRef.current?.focus());
                                }}
                            />
                        ) : (
                            <>
                                <BrassPlate day={day} step={step} total={days.length} />
                                <PaperCard step={step} sources={sources} />
                            </>
                        )}
                    </div>
                    {!present && (
                        <div className="hud__aside">
                            <button ref={aboutButton} type="button" className="btn btn--dark" aria-expanded={aboutOpen} onClick={() => (aboutOpen ? closeAbout() : setAboutOpen(true))}>
                                عن البيانات
                            </button>
                            {webgl && !scene && <p className="hud__loading">جارٍ تحميل الطاولة…</p>}
                        </div>
                    )}
                </div>
                <div className="hud__bottom">
                    {!present && (
                        <div className="hud__bar">
                            <Controls
                                playRef={playRef}
                                playing={state.playing}
                                atStart={state.index === 0}
                                atEnd={p.memorial}
                                onPlay={() => dispatch({ type: 'play' })}
                                onPause={() => dispatch({ type: 'pause' })}
                                onPrev={() => dispatch({ type: 'prev' })}
                                onNext={() => dispatch({ type: 'next' })}
                            />
                            <Timeline days={days} currentDay={p.day} memorial={p.memorial} progress={progress} onDay={jumpDay} onWarm={warmDay} />
                        </div>
                    )}
                    <Legend />
                </div>
            </div>
            <About sources={sources} open={aboutOpen} onClose={closeAbout} />
            <p className="sr-only">السهم الأيسر للخطوة التالية، والأيمن للسابقة، والمسافة للتشغيل أو الإيقاف.</p>
            <p aria-live="polite" className="sr-only">
                {live}
            </p>
            <TextRecord days={days} sources={sources} visible={!webgl} />
        </div>
    );
}

export function App({ tier: forced }: { tier?: Tier }) {
    const [webgl, setWebgl] = useState(() => hasWebGL());
    // Probed once; the heightmap loads at this tier even if the frame rate later drops the scene to low.
    const [tier] = useState<Tier>(() => forced ?? (webgl ? detectTier() : 'low'));
    const [text, setText] = useState<{ days: GeoDay[]; sources: Source[] } | null>(null);
    const [scene, setScene] = useState<Loaded | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        loadText().then(setText, (e: Error) => setError(e.message));
    }, []);
    useEffect(() => {
        if (!webgl) return;
        let live = true;
        loadAll(tier === 'high' ? 'height-2k.png' : 'height-1k.png').then(
            (d) => live && setScene(d),
            // The table could not be built: the text page still works.
            () => live && setWebgl(false),
        );
        return () => {
            live = false;
        };
    }, [webgl, tier]);
    // A lost GL context (driver reset, GPU memory pressure) falls back to the still and the text. The event does not
    // bubble, so it is caught on its way down; a canvas already taken out of the page (unmount) does not count.
    useEffect(() => {
        const onLost = (e: Event) => {
            if (e.target instanceof HTMLCanvasElement && e.target.isConnected) setWebgl(false);
        };
        document.addEventListener('webglcontextlost', onLost, true);
        return () => document.removeEventListener('webglcontextlost', onLost, true);
    }, []);

    if (error) return <p className="page-error">تعذّر تحميل البيانات. أعد تحميل الصفحة.</p>;
    if (!text) return <p className="page-loading">جارٍ تحميل الطاولة…</p>;
    return <Page days={text.days} sources={text.sources} scene={scene} webgl={webgl} initialTier={tier} />;
}
