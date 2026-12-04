import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { loadText } from './data/load';
import { HomeLink } from './ui/HomeLink';
import type { Loaded } from './data/loadScene';
import type { GeoDay, Source } from './data/types';
import { indexOf, positionOf } from './playback/playback';
import { useUrlStep } from './playback/useUrlStep';
import type { Tier } from './scene/Room';
import type { CloseUp } from './scene/CameraRig';
import type { Playback, Warmer } from './scene/TableScene';
import { cameraStops, STOP, stopPlays } from './story/stops';
import { finalePlays, finaleSchedule, finaleShot, idlibBellAt, nextFinaleChange, type FinalePhase } from './story/finale';
import { STILL_FADE_MS } from './scene/rigPlan';
import { WARM_MAX } from './scene/washPainter';
import { detectTier } from './scene/tier';
import { About } from './ui/About';
import { anniversarySearch, clock } from './ui/anniversary';
import { TextPage } from './ui/BattleText';
import { BrassPlate } from './ui/BrassPlate';
import { Controls } from './ui/Controls';
import { formatDayMonthAr, hourOf, indexSources } from './ui/format';
import { HourStrip } from './ui/HourStrip';
import { Legend } from './ui/Legend';
import { Memorial } from './ui/Memorial';
import { PaperCard } from './ui/PaperCard';
import { PlaceSlip } from './ui/PlaceSlip';
import { placeIndex, slipData, type PlaceEntry } from './ui/places';
import { PlaceSearch } from './ui/PlaceSearch';
import { scenePort } from './ui/scenePort';
import { SharePanel } from './ui/SharePanel';
import { SoundToggle } from './ui/SoundToggle';
import { soundBus } from './sound/bus';
import { TextRecord } from './ui/TextRecord';
import { Timeline } from './ui/Timeline';
import { hasWebGL } from './ui/webgl';
import { useCaptureClock } from './playback/captureClock';
import './ui/ui.css';
import './ui/board.css';

/** Test-only queries for shots: ?t=<ms> freezes the step clock (and the camera flight) there; ?motion=reduce forces
 * reduced motion; ?hud=0 hides the interface (the no-WebGL still is shot that way). */
function testPlayback(): { freezeAt: number | null; reduced?: boolean; openingHold?: boolean } {
    const q = new URLSearchParams(window.location.search);
    const t = q.get('t');
    const freezeAt = t !== null && /^\d+$/.test(t) ? Number(t) : null;
    return { freezeAt, ...(q.get('motion') === 'reduce' ? { reduced: true } : {}), ...(q.get('opening') === 'hold' ? { openingHold: true } : {}) };
}

/** The frame-rate downgrade watches only a probed tier: not when ?tier= forces one, nor on frozen test frames. */
const watchFps = () => {
    const q = new URLSearchParams(window.location.search);
    return !q.has('tier') && !q.has('t');
};

const query = () => new URLSearchParams(window.location.search);

/** three, R3F and the scene are a separate chunk, fetched after the text so the card shows first on a slow line. */
const loadSceneCode = () => import('./scene/TableScene');
const TableScene = lazy(() => loadSceneCode().then((m) => ({ default: m.TableScene })));
/** The scene's data loaders (with the heightmaps' PNG decoder): out of the page shell, fetched beside the scene code. */
const loadSceneData = () => import('./data/loadScene');

/**
 * Catches a scene that cannot be built: its code chunk, a miniature (useGLTF) or a texture (useTexture) failing to
 * download throws while rendering. Instead of blanking the page it hands over to the no-WebGL fallback (the still,
 * the text record, playback in text), the same path a lost WebGL context takes.
 */
class SceneBoundary extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
    state = { failed: false };
    static getDerivedStateFromError() {
        return { failed: true };
    }
    componentDidCatch() {
        this.props.onFail();
    }
    render() {
        return this.state.failed ? null : this.props.children;
    }
}

/** Every tier draws its first frame from the 256 heightmap (55 KB, a quarter of the 512 one; on slow 4G three seconds
 * sooner), then swaps in its own field once that frame is up: 2k on the high tier, 1k on the low tier. The low tier's
 * terrain mesh is 256 quads a side, so its first frame loses nothing to it. */
export const FIRST_HEIGHTMAP: Record<Tier, string> = { high: 'height-256.png', low: 'height-256.png' };
export const SHARP_HEIGHTMAP: Record<Tier, string> = { high: 'height-2k.png', low: 'height-1k.png' };
/** How close the camera comes to a place found by the search (world units; the step views stand 25 to 120 away). */
const FOUND_DISTANCE = 20;
/** Longest a timeline jump waits for its target's wash to be painted. */
const JUMP_WAIT_MS = 300;

interface PageProps {
    days: GeoDay[];
    sources: Source[];
    scene: Loaded | null;
    webgl: boolean;
    initialTier: Tier;
    /** The table has drawn its first frame (the page then fetches the tier's sharper heightmap). */
    onDrawn?: () => void;
    /** The scene could not be built (an asset failed to load): switch to the no-WebGL fallback. */
    onSceneFail?: () => void;
}

const noop = () => undefined;

function Page({ days, sources, scene, webgl, initialTier, onDrawn, onSceneFail = noop }: PageProps) {
    const [present] = useState(() => query().get('present') === '1');
    const [hud] = useState(() => query().get('hud') !== '0');
    // ?embed=1: the board inside someone else's page (the card and the controls, a link to the full page).
    const [embed] = useState(() => query().get('embed') === '1');
    const [tier, setTier] = useState(initialTier);
    const toLow = useCallback(() => setTier('low'), []);
    const onReady = useCallback(() => onDrawn?.(), [onDrawn]);
    // Playback (presentation mode's, or the visitor's play) starts its clock only once the table has drawn and the
    // opening shot has landed (at once without WebGL).
    const [opened, setOpened] = useState(false);
    const onOpened = useCallback(() => setOpened(true), []);
    // On the anniversary an address without a day opens on today's day of the battle (before useUrlStep reads it).
    useState(() => {
        const s = anniversarySearch(window.location.search, clock.now(), days.length);
        if (s) window.history.replaceState(null, '', s + window.location.hash);
    });
    // A camera stop on a big moment holds playback while the camera flies in, holds and flies back (story/stops.ts).
    const [stop, setStop] = useState<{ index: number; phase: 'in' | 'back' } | null>(null);
    const { state, dispatch, hidden } = useUrlStep(days, { autoplay: present, hold: (webgl && !opened) || stop !== null });
    // The loading picture (a still of the table as the opening shot first frames it) covers the empty window while the
    // table loads, and fades into the live canvas once the scene is ready to be seen; then it leaves the page.
    const [shown, setShown] = useState(false);
    const onShown = useCallback(() => setShown(true), []);
    const [stillGone, setStillGone] = useState(false);
    useEffect(() => {
        if (!shown) return;
        const id = window.setTimeout(() => setStillGone(true), STILL_FADE_MS + 100);
        return () => window.clearTimeout(id);
    }, [shown]);
    const [aboutOpen, setAboutOpen] = useState(false);
    const aboutButton = useRef<HTMLButtonElement>(null);
    const [shareOpen, setShareOpen] = useState(false);
    const shareButton = useRef<HTMLButtonElement>(null);
    const playRef = useRef<HTMLButtonElement>(null);
    // The place slip: a place picked on the table (PlacePicker, a name tab) or from the search.
    const places = useMemo(() => placeIndex(days), [days]);
    const sourceIndex = useMemo(() => indexSources(sources), [sources]);
    const [slipKey, setSlipKey] = useState<string | null>(null);
    const closeSlip = useCallback(() => setSlipKey(null), []);
    useEffect(() => {
        scenePort.onPick = (key) => {
            setSlipKey(key);
            setSlipFromSearch(false);
        };
        return () => {
            scenePort.onPick = null;
        };
    }, []);
    const slipEntry = slipKey ? places.find((e) => e.key === slipKey) : undefined;
    // The search: a chosen place goes to the step where it changed hands, the camera flies to it and its slip opens.
    const [searchOpen, setSearchOpen] = useState(false);
    const searchButton = useRef<HTMLButtonElement>(null);
    const [slipFromSearch, setSlipFromSearch] = useState(false);
    const closeSearch = useCallback(() => {
        setSearchOpen(false);
        requestAnimationFrame(() => searchButton.current?.focus());
    }, []);
    const [found, setFound] = useState<{ key: string; index: number; lon: number; lat: number; landed: boolean } | null>(null);
    const slip = useMemo(() => (slipEntry ? slipData(slipEntry, sourceIndex) : null), [slipEntry, sourceIndex]);

    const p = positionOf(state.index, days);
    const day = days.find((d) => d.day === p.day)!;
    const step = day.steps[p.step - 1];
    const lastStep = days[days.length - 1].steps[days[days.length - 1].steps.length - 1];

    // Jump targets painted ahead (Director prewarms them): a day button warms its first step's wash when pointed at
    // or focused; a click switches once that wash is painted (the scene's painter, through `warmer`), or after
    // JUMP_WAIT_MS at the latest so a click never feels dead.
    const [warm, setWarm] = useState<string[]>([]);
    const warmer = useMemo<Warmer>(() => ({ prewarm: null }), []);
    const warmRef = useRef(warm);
    warmRef.current = warm;
    const warmDay = useCallback(
        (d: number) => {
            const key = days[d - 1]?.steps[0]?.control;
            if (!key || warmRef.current.includes(key)) return;
            // A few at most: each is a painted texture.
            const next = [...warmRef.current.slice(-(WARM_MAX - 1)), key];
            warmRef.current = next;
            setWarm(next);
        },
        [days],
    );
    /** Jumps to a flat step index once its wash is painted (or after JUMP_WAIT_MS at the latest). */
    const jumpTo = useCallback(
        (index: number) => {
            const key = days.flatMap((d) => d.steps)[index]?.control;
            let gone = false;
            const go = () => {
                if (gone) return;
                gone = true;
                dispatch({ type: 'goto', index });
            };
            if (!key) return go();
            if (!warmRef.current.includes(key)) {
                const next = [...warmRef.current.slice(-(WARM_MAX - 1)), key];
                warmRef.current = next;
                setWarm(next);
            }
            (warmer.prewarm?.(key) ?? Promise.resolve()).then(go);
            window.setTimeout(go, JUMP_WAIT_MS);
        },
        [days, dispatch, warmer],
    );
    const jumpDay = useCallback((d: number) => jumpTo(indexOf(d, 1, days)), [days, jumpTo]);
    const choosePlace = useCallback(
        (e: PlaceEntry) => {
            setSearchOpen(false);
            setFound({ key: e.key, index: e.index, lon: e.lon, lat: e.lat, landed: false });
            setSlipKey(e.key);
            setSlipFromSearch(true);
            jumpTo(e.index);
        },
        [jumpTo],
    );

    // The optional sound's tick on each new step (nothing when sound is off: nobody listens).
    const soundIndex = useRef(state.index);
    useEffect(() => {
        if (soundIndex.current === state.index) return;
        soundIndex.current = state.index;
        soundBus.emit({ type: 'step' });
    }, [state.index]);

    // ---------- camera stops ----------
    const stops = useMemo(() => cameraStops(days), [days]);
    const [motion] = useState(() => {
        const t = testPlayback();
        return { reduced: t.reduced ?? window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false, frozen: t.freezeAt != null };
    });
    const last = useRef({ index: state.index, playing: state.playing });
    useEffect(() => {
        const was = last.current;
        last.current = { index: state.index, playing: state.playing };
        if (state.index === was.index) {
            // A pause ends a stop where it is.
            if (!state.playing) setStop(null);
            return;
        }
        const advancedByPlayback = state.playing && was.playing && state.index === was.index + 1;
        const plays = stops.has(state.index) && stopPlays({ advancedByPlayback, reduced: motion.reduced, frozen: motion.frozen, table: webgl && opened });
        setStop(plays ? { index: state.index, phase: 'in' } : null);
    }, [state.index, state.playing, stops, motion, webgl, opened]);
    useEffect(() => {
        if (!stop) return;
        const id = window.setTimeout(() => setStop(stop.phase === 'in' ? { ...stop, phase: 'back' } : null), stop.phase === 'in' ? STOP.flyMs + STOP.holdMs : STOP.backMs);
        return () => window.clearTimeout(id);
    }, [stop]);
    const stopAt = stop ? stops.get(stop.index) : undefined;
    // A found place keeps its close framing until the visitor leaves its step.
    useEffect(() => {
        if (!found) return;
        if (state.index === found.index) {
            if (!found.landed) setFound({ ...found, landed: true });
        } else if (found.landed) setFound(null);
    }, [state.index, found]);
    const onFound = found !== null && state.index === found.index;
    const closeUp = useMemo<CloseUp | null>(() => {
        if (stop?.phase === 'in' && stopAt) return { target: [stopAt.lon, stopAt.lat], distance: STOP.distance, key: `stop:${stop.index}`, dur: STOP.flyMs };
        if (onFound && found) return { target: [found.lon, found.lat], distance: FOUND_DISTANCE, key: `find:${found.key}`, dur: STOP.flyMs };
        return null;
    }, [stop, stopAt, onFound, found]);

    // ---------- the finale (story/finale.ts) ----------
    // On arriving at the memorial with the table landed, the climax plays once a visit (not with reduced motion: the
    // calm final view at once); a frozen test clock (?t=) shows its frame at that time. Skipping jumps to the end.
    const [finale, setFinale] = useState<{ phase: FinalePhase; startedAt: number }>({ phase: 'waiting', startedAt: 0 });
    const finaleSeen = useRef(false);
    const tableLive = webgl && !!scene && opened;
    const startFinale = useCallback(
        (again: boolean) => {
            const plays = finalePlays({ live: tableLive, reduced: motion.reduced, seen: finaleSeen.current && !again });
            finaleSeen.current = true;
            // The bell of Idlib's clock tower strikes as the tour's camera reaches it (only when the tour plays).
            const bellAt = plays ? idlibBellAt(scenePort.tour?.stops.map((s) => s.place) ?? []) : null;
            soundBus.emit(bellAt === null ? { type: 'finale' } : { type: 'finale', bellAt });
            setFinaleT(0);
            setFinale(plays ? { phase: 'playing', startedAt: performance.now() } : { phase: 'done', startedAt: 0 });
        },
        [tableLive, motion.reduced],
    );
    useEffect(() => {
        if (!p.memorial) {
            setFinale((f) => (f.phase === 'waiting' ? f : { phase: 'waiting', startedAt: 0 }));
            return;
        }
        if (!tableLive) return;
        if (motion.frozen) setFinale({ phase: 'playing', startedAt: 0 });
        else startFinale(false);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [p.memorial, tableLive]);
    const skipFinale = useCallback(() => setFinale((f) => (f.phase === 'playing' ? { phase: 'done', startedAt: 0 } : f)), []);
    const [finaleT, setFinaleT] = useState(0);
    const tourStops = scenePort.tour?.stops.length ?? 0;
    // A frozen page (?t=) can be stepped frame by frame by a capture script (playback/captureClock.ts).
    const frozenT = useCaptureClock(motion.frozen ? (testPlayback().freezeAt ?? 0) : null);
    useEffect(() => {
        if (finale.phase !== 'playing') return;
        if (motion.frozen) {
            setFinaleT(frozenT ?? 0);
            return;
        }
        let id = 0;
        const tick = () => {
            const t = performance.now() - finale.startedAt;
            if (t >= finaleSchedule(tourStops).doneAt) {
                setFinale({ phase: 'done', startedAt: 0 });
                return;
            }
            setFinaleT(t);
            id = window.setTimeout(tick, Math.max(nextFinaleChange(t, tourStops) - t, 0) + 5);
        };
        tick();
        return () => window.clearTimeout(id);
    }, [finale, motion.frozen, tourStops, frozenT]);
    const finalePlaying = p.memorial && finale.phase === 'playing';
    // A click or drag on the table, or Escape, skips it (CameraRig also hands the camera to the visitor then).
    useEffect(() => {
        if (!finalePlaying || motion.frozen) return;
        const onDown = (e: Event) => {
            if (e.target instanceof HTMLCanvasElement) skipFinale();
        };
        window.addEventListener('pointerdown', onDown, true);
        window.addEventListener('wheel', onDown, { capture: true, passive: true });
        return () => {
            window.removeEventListener('pointerdown', onDown, true);
            window.removeEventListener('wheel', onDown, true);
        };
    }, [finalePlaying, motion.frozen, skipFinale]);
    // The closing card waits for the finale while the table is still landing (no flash of it before the climax);
    // without a table (no WebGL, or it failed) it is there at once.
    const cardShown = !webgl || finale.phase === 'done' || (finale.phase === 'playing' && finaleT >= finaleSchedule(tourStops).cardAt);
    const finaleCaption = useMemo(() => {
        if (!finalePlaying) return null;
        const tour = scenePort.tour;
        const shot = finaleShot(finaleT, tourStops);
        const stop = shot.kind === 'stop' ? tour?.stops[shot.i] : shot.kind === 'capital' ? tour?.capital : null;
        if (!stop) return null;
        const when = stop.date ? formatDayMonthAr(stop.date) : null;
        const prison = stop.place.startsWith('سجن');
        const label = shot.kind === 'capital' ? `فجر ${when ?? '8 كانون الأول'} 2024` : !when ? 'حرّة قبل المعركة' : prison ? `فُتحت أبوابه في ${when}` : `تحرّرت في ${when}`;
        return { key: shot.kind === 'stop' ? `s${shot.i}` : 'capital', city: stop.place, label };
    }, [finalePlaying, finaleT, tourStops]);

    const playback = useMemo<Playback>(
        () => ({ index: state.index, paused: hidden, warm, warmer, closeUp, finale: p.memorial ? finale : null, ...testPlayback(), freezeAt: frozenT }),
        [state.index, hidden, warm, warmer, closeUp, finale, p.memorial, frozenT],
    );

    const closeAbout = useCallback(() => {
        setAboutOpen(false);
        requestAnimationFrame(() => aboutButton.current?.focus());
    }, []);
    const closeShare = useCallback(() => {
        setShareOpen(false);
        requestAnimationFrame(() => shareButton.current?.focus());
    }, []);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.altKey || e.ctrlKey || e.metaKey) return;
            const t = e.target instanceof Element ? e.target : null;
            if (e.key === 'Escape') {
                if (aboutOpen) closeAbout();
                else if (shareOpen) closeShare();
                else if (searchOpen) closeSearch();
                else if (slipKey) closeSlip();
                else if (finalePlaying) skipFinale();
                return;
            }
            // The About and share dialogs are modal: the page keys wait until they are closed.
            if (aboutOpen || shareOpen) return;
            if (t?.closest('input, textarea, select, [contenteditable="true"]')) return;
            if (e.key === 'ArrowLeft') dispatch({ type: 'next' });
            else if (e.key === 'ArrowRight') dispatch({ type: 'prev' });
            else if (e.key === ' ' && !t?.closest('button, a, summary')) dispatch({ type: state.playing ? 'pause' : 'play' });
            else return;
            e.preventDefault();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [dispatch, state.playing, aboutOpen, closeAbout, shareOpen, closeShare, slipKey, closeSlip, searchOpen, closeSearch, finalePlaying, skipFinale]);

    const progress = p.memorial ? 1 : (p.day - 1 + (p.step - 1) / day.steps.length) / Math.max(days.length - 1, 1);
    // Deliberately silent while playing: announcing every step every 6 s would talk over the reader.
    const live = state.playing ? '' : p.memorial ? 'سوريا حرّة' : `اليوم ${day.day}، ${hourOf(step.time)}: ${step.labelAr}`;

    return (
        <div className={`page ${webgl ? 'page--live' : 'page--fallback'}${present ? ' page--present' : ''}${hud ? '' : ' page--bare'}${p.memorial ? ' page--memorial' : ''}${finalePlaying && !cardShown ? ' page--finale' : ''}${embed ? ' page--embed' : ''}`}>
            {webgl && scene && (
                <SceneBoundary onFail={onSceneFail}>
                    <Suspense fallback={null}>
                        <TableScene
                            data={scene}
                            tier={tier}
                            assetTier={initialTier}
                            playback={playback}
                            onLowFps={watchFps() ? toLow : undefined}
                            onReady={onReady}
                            onShown={onShown}
                            onOpened={onOpened}
                        />
                    </Suspense>
                </SceneBoundary>
            )}
            {webgl && !stillGone && (
                <picture className={`loading-still${shown ? ' loading-still--out' : ''}`} aria-hidden="true">
                    <source media="(max-aspect-ratio: 1/1)" srcSet="./still-open-phone.webp" />
                    <img data-testid="loading-still" src="./still-open-desktop.webp" alt="" decoding="async" />
                </picture>
            )}
            {stopAt && (
                // The calm caption of a camera stop (the card says the same to screen readers).
                <div className={`stop-caption${stop?.phase === 'back' ? ' stop-caption--out' : ''}`} aria-hidden="true" data-testid="stop-caption">
                    <p className="stop-caption__city">{stopAt.nameAr}</p>
                    <p className="stop-caption__label">{stopAt.label}</p>
                </div>
            )}
            {finaleCaption && (
                <div key={finaleCaption.key} className="stop-caption stop-caption--finale" aria-hidden="true" data-testid="finale-caption">
                    <p className="stop-caption__city">{finaleCaption.city}</p>
                    <p className="stop-caption__label">{finaleCaption.label}</p>
                </div>
            )}
            {finalePlaying && !cardShown && !motion.frozen && (
                <button type="button" className="btn btn--dark finale-skip" onClick={skipFinale} data-testid="finale-skip">
                    تخطَّ المشهد الختامي
                </button>
            )}
            <h1 className="sr-only">ردع العدوان: مجسّم المعركة</h1>
            {!webgl && (
                <figure className="still">
                    <img data-testid="still" src="./still.webp" width={1600} height={900} alt="طاولة غرفة العمليات: مجسّم بارز لسوريا يُظهر خريطة السيطرة في 8 كانون الأول 2024" />
                    <figcaption>تعذّر عرض المجسّم ثلاثيّ الأبعاد في هذا المتصفح، فهذه صورة ثابتة للطاولة، والأحداث كلّها مكتوبة أدناه.</figcaption>
                </figure>
            )}
            <div className="hud">
                <div className="hud__top">
                    <div className="hud__story">
                        {p.memorial ? (
                            cardShown && <Memorial
                                shareStart={days[0].shareStart}
                                shareEnd={lastStep.share}
                                onReplay={() => {
                                    dispatch({ type: 'goto', index: 0 });
                                    dispatch({ type: 'play' });
                                    requestAnimationFrame(() => playRef.current?.focus());
                                }}
                                onShare={embed || present ? undefined : () => (setAboutOpen(false), setSearchOpen(false), setShareOpen(true))}
                                onReplayFinale={tableLive && !motion.reduced && !motion.frozen ? () => startFinale(true) : undefined}
                            />
                        ) : (
                            <>
                                <BrassPlate day={day} step={step} total={days.length} />
                                <PaperCard step={step} sources={sources} textHref={`?text=1#${step.id}`} linkTarget={embed ? '_blank' : undefined} />
                            </>
                        )}
                    </div>
                    {!present && (
                        <div className="hud__aside">
                            {embed ? (
                                <a className="btn btn--dark btn--link btn--full" href={`./?day=${p.memorial ? days.length + 1 : p.day}&step=${p.step}`} target="_blank" rel="noopener">
                                    افتح الصفحة كاملة
                                </a>
                            ) : (
                            <>
                            <PlaceSearch
                                entries={places}
                                open={searchOpen}
                                onOpen={() => {
                                    setAboutOpen(false);
                                    setShareOpen(false);
                                    setSearchOpen(true);
                                }}
                                onClose={closeSearch}
                                onChoose={choosePlace}
                                buttonRef={searchButton}
                            />
                            <button ref={aboutButton} type="button" className="btn btn--dark" aria-expanded={aboutOpen} onClick={() => (aboutOpen ? closeAbout() : (setShareOpen(false), setSearchOpen(false), setAboutOpen(true)))}>
                                عن البيانات والمصادر
                            </button>
                            <a className="btn btn--dark btn--link" href={`?text=1#${p.memorial ? 'end' : `d${p.day}`}`}>
                                النص الكامل
                            </a>
                            <button ref={shareButton} type="button" className="btn btn--dark" aria-expanded={shareOpen} onClick={() => (shareOpen ? closeShare() : (setAboutOpen(false), setSearchOpen(false), setShareOpen(true)))}>
                                مشاركة
                            </button>
                            <SoundToggle />
                            <HomeLink />
                            </>
                            )}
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
                            <div className="hud__time">
                                <Timeline days={days} currentDay={p.day} memorial={p.memorial} progress={progress} onDay={jumpDay} onWarm={warmDay} />
                                {!p.memorial && <HourStrip day={day} currentStep={p.step} onStep={(n) => jumpTo(indexOf(day.day, n, days))} />}
                            </div>
                        </div>
                    )}
                    <Legend />
                </div>
            </div>
            {slip && slipEntry && <PlaceSlip data={slip} lonlat={webgl ? [slipEntry.lon, slipEntry.lat] : null} onClose={closeSlip} linkTarget={embed ? '_blank' : undefined} returnTo={slipFromSearch ? searchButton : undefined} />}
            <About sources={sources} open={aboutOpen} onClose={closeAbout} />
            <SharePanel day={day} total={days.length} memorial={p.memorial} open={shareOpen} onClose={closeShare} />
            <p className="sr-only">السهم الأيسر للخطوة التالية، والأيمن للسابقة، ومفتاح المسافة للتشغيل أو الإيقاف المؤقت.</p>
            <p aria-live="polite" className="sr-only">
                {live}
            </p>
            <TextRecord days={days} sources={sources} visible={!webgl} />
        </div>
    );
}

/** ?text=1 is the battle as text: its own light page, rendered without the table, its code or its data. */
export function App(props: { tier?: Tier }) {
    return query().get('text') === '1' ? <TextPage /> : <Board {...props} />;
}

function Board({ tier: forced }: { tier?: Tier }) {
    const [webgl, setWebgl] = useState(() => hasWebGL());
    // Probed once; the heightmap size follows this tier even if the frame rate later drops the scene to low.
    const [tier] = useState<Tier>(() => forced ?? (webgl ? detectTier() : 'low'));
    const [text, setText] = useState<{ days: GeoDay[]; sources: Source[] } | null>(null);
    const [scene, setScene] = useState<Loaded | null>(null);
    const [error, setError] = useState<string | null>(null);

    // Asked for once; the scene shares its days (no second download of days.json on the way to the first frame).
    const [textLoad] = useState(() => loadText());
    useEffect(() => {
        textLoad.then(setText, (e: Error) => setError(e.message));
    }, [textLoad]);
    // The scene's code and data start at once, beside the text: the text is small and asked for first, so the card
    // still comes first, and the slow line is never left idle between the two.
    useEffect(() => {
        // Fallback: drop the scene data (the heightmap and control snapshots are large).
        if (!webgl) {
            setScene(null);
            return;
        }
        let live = true;
        // The scene's code downloads beside its data (the table's wood waits for the first frame: Room's Table).
        loadSceneCode().catch(() => undefined);
        loadSceneData()
            .then((m) => m.loadAll(FIRST_HEIGHTMAP[tier], textLoad.then((t) => t.days)))
            .then(
            (d) => live && setScene(d),
            // The table could not be built: the text page still works.
            () => live && setWebgl(false),
        );
        return () => {
            live = false;
        };
    }, [webgl, textLoad, tier]);
    // The tier's own heightmap, fetched after the first frame. Its size is fixed by the first probe: a later drop to
    // low keeps whatever field is loaded (no second rebuild of the terrain).
    const [drawn, setDrawn] = useState(false);
    const onDrawn = useCallback(() => setDrawn(true), []);
    const sharpen = webgl && drawn;
    useEffect(() => {
        if (!sharpen) return;
        let live = true;
        loadSceneData()
            .then((m) => m.loadField(SHARP_HEIGHTMAP[tier]))
            .then(
            (field) => {
                if (!live) return;
                setScene((s) => (s ? { ...s, terrain: { ...s.terrain, field } } : s));
                // For scripts/shot.mjs: the settled terrain is in.
                document.body.dataset.fieldSharp = '1';
            },
            // The first field stays: the table is already drawn.
            () => undefined,
        );
        return () => {
            live = false;
        };
    }, [sharpen, tier]);
    // A lost GL context (driver reset, GPU memory pressure) falls back to the still and the text. The event does not
    // bubble, so it is caught on its way down; a canvas already taken out of the page (unmount) does not count.
    useEffect(() => {
        const onLost = (e: Event) => {
            if (e.target instanceof HTMLCanvasElement && e.target.isConnected) setWebgl(false);
        };
        document.addEventListener('webglcontextlost', onLost, true);
        return () => document.removeEventListener('webglcontextlost', onLost, true);
    }, []);

    const onSceneFail = useCallback(() => setWebgl(false), []);

    if (error) return <p className="page-error">تعذّر تحميل البيانات. يُرجى إعادة تحميل الصفحة.</p>;
    if (!text) return <p className="page-loading">جارٍ تحميل الطاولة…</p>;
    return <Page days={text.days} sources={text.sources} scene={scene} webgl={webgl} initialTier={tier} onDrawn={onDrawn} onSceneFail={onSceneFail} />;
}
