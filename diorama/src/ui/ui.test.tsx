// @vitest-environment jsdom
// The Arabic UI over the table: plate, card, playback keys and timer, presentation mode, the text record, the
// no-WebGL and lost-context fallback, the memorial and the credits. The 3D scene is mocked (no WebGL in jsdom).

import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import daysJson from '../../public/data/days.json';
import sourcesJson from '../../public/data/sources.json';
import type { GeoDay, Source } from '../data/types';
import type { Playback } from '../scene/TableScene';

const DAYS = daysJson as unknown as GeoDay[];
const SOURCES = sourcesJson as unknown as Source[];
const STEPS = DAYS.flatMap((d) => d.steps);

/** Every playback the (mocked) table was given, in order. */
const seen: Playback[] = [];
/** The table's first-frame callback, and the prewarms it was asked for (resolved by the test). */
const table: { onReady?: () => void; onShown?: () => void; onOpened?: () => void; warms: { key: string; resolve: () => void }[]; throwOnRender?: boolean } = { warms: [] };
/** The height field of every scene data the table was given, in order. */
const sceneFields: unknown[] = [];
/** The tiers of every render of the table: the live one and the asset one, and the frame-rate callback. */
const sceneTiers: { tier?: string; assetTier?: string }[] = [];
const fps: { onLowFps?: () => void } = {};
/** The tiers the page asked the scene module to preload the table's wood for. */

/** The mocked table module; the asset-failure tests swap it out and put it back. */
function mockTableSceneModule() {
    return {
    TableScene: ({ playback, onReady, onShown, onOpened, data, tier, assetTier, onLowFps }: { playback: Playback; onReady?: () => void; onShown?: () => void; onOpened?: () => void; data: { terrain: { field: unknown } }; tier?: string; assetTier?: string; onLowFps?: () => void }) => {
        seen.push(playback);
        sceneTiers.push({ tier, assetTier });
        fps.onLowFps = onLowFps;
        sceneFields.push(data.terrain.field);
        table.onReady = onReady;
        table.onShown = onShown;
        table.onOpened = onOpened;
        if (playback.warmer)
            playback.warmer.prewarm = (key: string) =>
                new Promise<void>((resolve) => {
                    table.warms.push({ key, resolve });
                });
        // A scene asset that failed to download (a GLB, a texture) throws while rendering.
        if (table.throwOnRender) throw new Error('asset failed to load');
        return <canvas data-testid="scene" />;
    },
    };
}
vi.mock('../scene/TableScene', () => mockTableSceneModule());

/** Scene data loads: the heightmap file each loadAll / loadField was asked for (the field carries its file name). */
const loads = vi.hoisted(() => ({
    text: null as null | Promise<unknown>,
    all: [] as string[],
    fields: [] as string[],
}));

vi.mock('../data/load', () => ({
    loadText: () => loads.text ?? Promise.resolve({ days: DAYS, sources: SOURCES }),
}));
vi.mock('../data/loadScene', () => ({
    loadAll: (heightFile: string) => {
        loads.all.push(heightFile);
        return Promise.resolve({ days: DAYS, control: {}, basemap: {}, terrain: { meta: {}, field: { file: heightFile } } });
    },
    loadField: (heightFile: string) => {
        loads.fields.push(heightFile);
        return Promise.resolve({ file: heightFile });
    },
}));

/** The sound engine (its own chunk): how often it was fetched, started and stopped. */
const sound = vi.hoisted(() => ({ loaded: 0, starts: 0, stops: 0 }));
vi.mock('../sound/engine', () => {
    sound.loaded++;
    return {
        soundEngine: () => ({
            start: async () => {
                sound.starts++;
            },
            stop: () => {
                sound.stops++;
            },
        }),
    };
});

const { App } = await import('../App');
const { BrassPlate } = await import('./BrassPlate');
const { PaperCard } = await import('./PaperCard');
const { TextRecord } = await import('./TextRecord');
const { Memorial } = await import('./Memorial');
const { About } = await import('./About');
const { clock } = await import('./anniversary');
const { scenePort } = await import('./scenePort');
const { normalizeAr } = await import('./places');
/** Outside the anniversary (27 Nov to 8 Dec), so an address without a day opens on day 1. */
const OFF_SEASON = () => new Date(2026, 5, 15, 12, 0);

const ARABIC_INDIC = /[٠-٩۰-۹]/;
const realGetContext = HTMLCanvasElement.prototype.getContext;

function withWebGL() {
    (globalThis as Record<string, unknown>).WebGLRenderingContext = function WebGLRenderingContext() {};
    HTMLCanvasElement.prototype.getContext = (() => ({ getExtension: () => null, getParameter: () => 'test' })) as never;
}
function withoutWebGL() {
    delete (globalThis as Record<string, unknown>).WebGLRenderingContext;
    HTMLCanvasElement.prototype.getContext = (() => null) as never;
}
const go = (query: string) => window.history.replaceState(null, '', `/${query}`);
const step = () => new URLSearchParams(window.location.search).get('step');
const day = () => new URLSearchParams(window.location.search).get('day');

/** Lets promises (data loads, the scene's code chunk) settle. */
async function settle() {
    await act(async () => {
        for (let i = 0; i < 20; i++) await Promise.resolve();
    });
}

async function mount(query = '', tier: 'low' | 'high' = 'low') {
    go(query);
    const r = render(<App tier={tier} />);
    // Text data, then the scene's code and data.
    await settle();
    return r;
}

/** The Canvas has drawn its first frames (and, with no opening shot to play, is shown and has landed). */
function sceneDrawn() {
    act(() => table.onReady?.());
    act(() => table.onShown?.());
    act(() => table.onOpened?.());
}

function setHidden(hidden: boolean) {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') });
    act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
    });
}

beforeEach(() => {
    seen.length = 0;
    sceneFields.length = 0;
    sceneTiers.length = 0;
    fps.onLowFps = undefined;
    loads.text = null;
    loads.all.length = 0;
    loads.fields.length = 0;
    table.onReady = undefined;
    table.onShown = undefined;
    table.onOpened = undefined;
    table.warms.length = 0;
    table.throwOnRender = false;
    clock.now = OFF_SEASON;
    withWebGL();
});
afterEach(() => {
    cleanup();
    vi.useRealTimers();
    setHidden(false);
    HTMLCanvasElement.prototype.getContext = realGetContext;
});

describe('the data', () => {
    it('has 65 steps: the episode series adds the 06:00 strike and the Kafr Jum assault on day 2, 19:00 on day 3 and 17:00 on day 7, drops 21:56 on day 6, day 8 runs 06:00, 09:00, 15:00, 16:00 and 18:00, day 9 runs 11:14, 15:00, 16:00 and 19:00, day 10 adds Salamiyah at 14:30 and Mhardeh at 20:00, and day 11 adds al-Sanamayn at 13:00 and Sa\'sa\' at 15:00', () => {
        expect(STEPS.length).toBe(65);
    });
});

describe('BrassPlate', () => {
    it('shows the weekday, the date and the hour of the step in Western digits', () => {
        render(<BrassPlate day={DAYS[0]} step={DAYS[0].steps[0]} total={DAYS.length} />);
        const plate = screen.getByTestId('plate');
        expect(plate.textContent).toContain('الأربعاء');
        expect(plate.textContent).toContain('27 تشرين الثاني 2024');
        expect(plate.textContent).toContain('06:35');
        expect(plate.textContent).not.toMatch(ARABIC_INDIC);
    });
    it('says «خلال اليوم» when only the date is known', () => {
        const day = DAYS.find((d) => d.steps.some((s) => s.time === null))!;
        const step = day.steps.find((s) => s.time === null)!;
        render(<BrassPlate day={day} step={step} total={DAYS.length} />);
        expect(screen.getByTestId('plate').textContent).toContain('خلال اليوم');
    });
});

describe('PaperCard', () => {
    it('shows the label and the sources by publisher, and the disputed note only where one is kept', () => {
        const s = STEPS.find((x) => x.id === 'd7s1')!;
        render(<PaperCard step={s} sources={SOURCES} />);
        const card = screen.getByTestId('card');
        expect(card.textContent).toContain(s.labelAr);
        expect(card.textContent).toContain('ويكيبيديا');
        expect(card.textContent).toContain('معهد دراسة الحرب');
        expect(card.textContent).not.toContain('مختلف عليه');
        cleanup();
        const d = { ...s, disputed: 'ملاحظة خلاف للاختبار.' };
        render(<PaperCard step={d} sources={SOURCES} />);
        expect(screen.getByTestId('card').textContent).toContain('مختلف عليه');
        expect(screen.getByTestId('card').textContent).toContain(d.disputed!);
    });
    it('names every source on every card in Arabic, with the link unchanged', () => {
        const byId = Object.fromEntries(SOURCES.map((x) => [x.id, x]));
        for (const s of STEPS) {
            render(<PaperCard step={s} sources={SOURCES} />);
            const links = within(screen.getByTestId('card')).getAllByRole('link');
            links.forEach((a, i) => {
                const shown = [...a.childNodes].filter((n) => !(n instanceof HTMLElement && n.classList.contains('sr-only'))).map((n) => n.textContent).join('');
                expect(shown, `${s.id}: ${shown}`).not.toMatch(/[A-Za-z]/);
                expect(a.getAttribute('href')).toBe(byId[s.sources[i]].url);
            });
            cleanup();
        }
    });
    it('names the army series by its citation and leaves out the note when there is none', () => {
        render(<PaperCard step={STEPS[0]} sources={SOURCES} />);
        const card = screen.getByTestId('card');
        expect(card.textContent).toContain('الجيش العربي السوري');
        expect(card.textContent).not.toContain('مختلف عليه');
        const links = within(card).getAllByRole('link');
        expect(links.length).toBe(STEPS[0].sources.length);
    });
});

describe('TextRecord', () => {
    it('lists every one of the 65 steps', () => {
        render(<TextRecord days={DAYS} sources={SOURCES} visible />);
        expect(screen.getByTestId('text-record').querySelectorAll('[data-step-id]').length).toBe(65);
    });
});

describe('Memorial', () => {
    it('shows «سوريا حرّة», the dedication and the shares 6% → 63% from the data', () => {
        render(<Memorial shareStart={DAYS[0].shareStart} shareEnd={STEPS[STEPS.length - 1].share} onReplay={() => {}} />);
        const m = screen.getByTestId('memorial');
        expect(m.textContent).toContain('سوريا حرّة');
        expect(m.textContent).toContain('8 كانون الأول 2024');
        expect(m.textContent).toContain('النظام السابق');
        expect(m.textContent).not.toContain('—');
        expect(m.textContent).toContain('إلى من قاتلوا واستشهدوا في هذه الأيام الاثني عشر');
        expect(m.textContent).toContain('6%');
        expect(m.textContent).toContain('63%');
    });

    it('offers sharing and the finale again only when given them', () => {
        const share = vi.fn();
        const again = vi.fn();
        const { unmount } = render(<Memorial shareStart={0.06} shareEnd={0.63} onReplay={() => {}} onShare={share} onReplayFinale={again} />);
        fireEvent.click(screen.getByRole('button', { name: 'شارك هذه الصفحة' }));
        fireEvent.click(screen.getByRole('button', { name: 'شاهد المشهد الختامي مرة أخرى' }));
        expect(share).toHaveBeenCalledTimes(1);
        expect(again).toHaveBeenCalledTimes(1);
        unmount();
        render(<Memorial shareStart={0.06} shareEnd={0.63} onReplay={() => {}} />);
        expect(screen.queryByRole('button', { name: 'شارك هذه الصفحة' })).toBeNull();
        expect(screen.queryByRole('button', { name: 'شاهد المشهد الختامي مرة أخرى' })).toBeNull();
        expect(screen.getByRole('button', { name: 'أعد المشاهدة من اليوم الأول' })).toBeTruthy();
    });
});

describe('About', () => {
    it('says the miniatures are illustrative and carries every credit', () => {
        render(<About sources={SOURCES} open onClose={() => {}} />);
        const t = screen.getByTestId('about').textContent ?? '';
        expect(t).toContain('المجسّمات توضيحية');
        expect(t).toContain('#هكذا_تحررت_سوريا');
        expect(t).toContain('ويكيبيديا');
        expect(t).toContain('CC BY-SA 4.0');
        expect(t).toContain('geoBoundaries');
        expect(t).toContain('Natural Earth');
        expect(t).toContain('Mapzen');
        expect(t).toContain('SRTM');
        expect(t).toContain('Blender');
        expect(t).toContain('Poly Haven');
        expect(t).toContain('SIL OFL 1.1');
        expect(t).toContain('بالرخصة نفسها');
        expect(t).toContain('الأناضول');
        for (const gone of ['شفق نيوز', 'روداو', 'الشرق الأوسط', 'سكاي نيوز']) expect(t).not.toContain(gone);
        const licence = within(screen.getByTestId('about')).getByRole('link', { name: /CC BY-SA 4\.0/ });
        expect(licence.getAttribute('href')).toBe('https://creativecommons.org/licenses/by-sa/4.0/');
        for (const banned of ['Reuters', 'رويترز', 'France 24', 'فرانس 24', 'AP ', 'The New Arab', 'العربي الجديد', 'VOA']) expect(t).not.toContain(banned);
    });
});

describe('App', () => {
    it('on the anniversary an address without a day opens on the matching day of the battle', async () => {
        clock.now = () => new Date(2026, 11, 4, 9, 0);
        await mount('');
        expect(day()).toBe('8');
        expect(step()).toBe('1');
        expect(screen.getByTestId('card').textContent).toContain(DAYS[7].steps[0].labelAr);
    });

    it('on the anniversary a named day, ?present=1 and ?t= keep their own start', async () => {
        clock.now = () => new Date(2026, 11, 4, 9, 0);
        await mount('?day=2&step=3');
        expect(day()).toBe('2');
        expect(step()).toBe('3');
        cleanup();
        await mount('?present=1');
        expect(day()).toBe('1');
        cleanup();
        await mount('?t=4400');
        expect(day()).toBe('1');
    });

    it('?text=1 shows the battle as text and never loads the table', async () => {
        await mount('?text=1');
        expect(screen.getByRole('heading', { level: 1, name: 'معركة ردع العدوان' })).toBeTruthy();
        expect(document.getElementById('d7s1')).not.toBeNull();
        expect(screen.queryByTestId('scene')).toBeNull();
        expect(screen.queryByTestId('card')).toBeNull();
        expect(loads.all).toEqual([]);
    });

    it('the card links to its step in the text, and «النص الكامل» to the day', async () => {
        await mount('?day=7&step=1');
        const card = screen.getByTestId('card');
        expect(within(card).getByRole('link', { name: 'اقرأ الخطوة في النص الكامل' }).getAttribute('href')).toBe('?text=1#d7s1');
        expect(screen.getByRole('link', { name: 'النص الكامل' }).getAttribute('href')).toBe('?text=1#d7');
    });

    it('«مشاركة» opens a modal panel: two picture sizes and an embed snippet for the current step', async () => {
        await mount('?day=7&step=2');
        const button = screen.getByRole('button', { name: 'مشاركة' });
        fireEvent.click(button);
        const panel = screen.getByRole('dialog', { name: /مشاركة اليوم 7/ });
        expect(panel.getAttribute('aria-modal')).toBe('true');
        expect(within(panel).getByRole('button', { name: 'صورة طولية للهاتف' })).toBeTruthy();
        expect(within(panel).getByRole('button', { name: 'صورة عريضة للشاشة' })).toBeTruthy();
        const code = within(panel).getByRole('textbox', { name: 'رمز التضمين' }) as HTMLTextAreaElement;
        expect(code.value).toMatch(/^<iframe src="[^"]*\?day=7&amp;step=2&amp;embed=1" title="ردع العدوان: مجسّم المعركة" loading="lazy"/);
        // Page keys wait while it is open; Escape closes it.
        fireEvent.keyDown(panel, { key: 'ArrowLeft' });
        expect(day()).toBe('7');
        fireEvent.keyDown(panel, { key: 'Escape' });
        expect(screen.queryByTestId('share')).toBeNull();
        fireEvent.keyDown(window, { key: 'ArrowLeft' });
        expect(day()).toBe('8');
    });

    it('About and the share panel never stand open together', async () => {
        await mount('?day=1&step=1');
        fireEvent.click(screen.getByRole('button', { name: 'مشاركة' }));
        fireEvent.click(screen.getByRole('button', { name: 'عن البيانات والمصادر' }));
        expect(screen.queryByTestId('share')).toBeNull();
        expect(screen.getByTestId('about')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'مشاركة' }));
        expect(screen.queryByTestId('about')).toBeNull();
        expect(screen.getByTestId('share')).toBeTruthy();
    });

    it('?embed=1 keeps the card and the controls, drops the panels and links to the full page', async () => {
        await mount('?embed=1&day=7&step=2');
        expect(document.querySelector('.page--embed')).not.toBeNull();
        expect(screen.getByTestId('card')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'تشغيل' })).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'عن البيانات والمصادر' })).toBeNull();
        expect(screen.queryByRole('button', { name: 'مشاركة' })).toBeNull();
        expect(screen.queryByRole('link', { name: 'النص الكامل' })).toBeNull();
        const full = screen.getByRole('link', { name: 'افتح الصفحة كاملة' });
        expect(full.getAttribute('href')).toBe('./?day=7&step=2');
        expect(full.getAttribute('target')).toBe('_blank');
        fireEvent.keyDown(window, { key: 'ArrowLeft' });
        expect(screen.getByRole('link', { name: 'افتح الصفحة كاملة' }).getAttribute('href')).toBe('./?day=8&step=1');
        expect(within(screen.getByTestId('card')).getByRole('link', { name: 'اقرأ الخطوة في النص الكامل' }).getAttribute('target')).toBe('_blank');
    });

    it('off the anniversary an address without a day opens on day 1', async () => {
        await mount('');
        expect(day()).toBe('1');
        expect(step()).toBe('1');
    });

    it('shows the plate and card of the step in the address', async () => {
        await mount('?day=1&step=3');
        expect(screen.getByTestId('card').textContent).toContain(DAYS[0].steps[2].labelAr);
        expect(screen.getByTestId('plate').textContent).toContain('18:24');
        expect(screen.getByTestId('scene')).toBeTruthy();
    });

    it('space toggles play; ArrowLeft is next and ArrowRight previous (right to left)', async () => {
        await mount('?day=1&step=1');
        expect(screen.getByRole('button', { name: 'تشغيل' })).toBeTruthy();
        fireEvent.keyDown(window, { key: ' ' });
        expect(screen.getByRole('button', { name: 'إيقاف مؤقت' })).toBeTruthy();
        fireEvent.keyDown(window, { key: ' ' });
        expect(screen.getByRole('button', { name: 'تشغيل' })).toBeTruthy();
        fireEvent.keyDown(window, { key: 'ArrowLeft' });
        expect(step()).toBe('2');
        fireEvent.keyDown(window, { key: 'ArrowLeft' });
        expect(step()).toBe('3');
        fireEvent.keyDown(window, { key: 'ArrowRight' });
        expect(step()).toBe('2');
    });

    it('?present=1 hides the controls and the timeline and plays on its own', async () => {
        vi.useFakeTimers();
        await mount('?present=1&day=1&step=1');
        sceneDrawn();
        expect(screen.queryByRole('button', { name: /تشغيل|إيقاف مؤقت/ })).toBeNull();
        expect(screen.queryByRole('navigation', { name: 'أيام المعركة' })).toBeNull();
        expect(screen.getByTestId('card')).toBeTruthy();
        act(() => {
            vi.advanceTimersByTime(6100);
        });
        expect(step()).toBe('2');
    });

    it('a hidden tab stops the timer; coming back continues from the same step', async () => {
        vi.useFakeTimers();
        await mount('?present=1&day=1&step=1');
        sceneDrawn();
        act(() => {
            vi.advanceTimersByTime(4000);
        });
        setHidden(true);
        act(() => {
            vi.advanceTimersByTime(60000);
        });
        expect(step()).toBe('1');
        expect(seen[seen.length - 1].paused).toBe(true);
        setHidden(false);
        expect(seen[seen.length - 1].paused).toBe(false);
        act(() => {
            vi.advanceTimersByTime(1500);
        });
        expect(step()).toBe('1');
        act(() => {
            vi.advanceTimersByTime(700);
        });
        expect(step()).toBe('2');
    });

    it('lists all steps as text, visually hidden while the table runs', async () => {
        await mount('?day=1&step=1');
        const record = screen.getByTestId('text-record');
        expect(record.querySelectorAll('[data-step-id]').length).toBe(65);
        expect(record.classList.contains('sr-only')).toBe(true);
    });

    it('without WebGL: the still and the text record show and the canvas is not mounted', async () => {
        withoutWebGL();
        await mount('?day=1&step=1');
        expect(screen.queryByTestId('scene')).toBeNull();
        expect(screen.getByTestId('still').getAttribute('src')).toMatch(/still\.webp$/);
        expect(screen.getByTestId('text-record').classList.contains('sr-only')).toBe(false);
        // Playback still works in text.
        fireEvent.keyDown(window, { key: 'ArrowLeft' });
        expect(step()).toBe('2');
        expect(screen.getByTestId('card').textContent).toContain(DAYS[0].steps[1].labelAr);
    });

    it('a lost WebGL context switches to the same fallback', async () => {
        await mount('?day=1&step=1');
        const canvas = screen.getByTestId('scene');
        act(() => {
            canvas.dispatchEvent(new Event('webglcontextlost'));
        });
        expect(screen.queryByTestId('scene')).toBeNull();
        expect(screen.getByTestId('still')).toBeTruthy();
        expect(screen.getByTestId('text-record').classList.contains('sr-only')).toBe(false);
    });

    it('the memorial after the last step shows «سوريا حرّة» and the shares, after the finale', async () => {
        await mount(`?day=${DAYS.length + 1}&step=1`);
        // While the table lands and the finale plays, the closing card waits; Escape skips to it.
        expect(screen.queryByTestId('memorial')).toBeNull();
        sceneDrawn();
        expect(screen.queryByTestId('memorial')).toBeNull();
        expect(screen.getByTestId('finale-skip')).toBeTruthy();
        fireEvent.keyDown(window, { key: 'Escape' });
        const m = screen.getByTestId('memorial');
        expect(screen.getByRole('button', { name: 'شارك هذه الصفحة' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'شاهد المشهد الختامي مرة أخرى' })).toBeTruthy();
        expect(m.textContent).toContain('سوريا حرّة');
        expect(m.textContent).toContain('6%');
        expect(m.textContent).toContain('63%');
        expect(screen.queryByTestId('card')).toBeNull();
    });

    it('with reduced motion the memorial gives the closing card as soon as the table is down, with no finale', async () => {
        await mount(`?day=${DAYS.length + 1}&step=1&motion=reduce`);
        sceneDrawn();
        expect(screen.getByTestId('memorial')).toBeTruthy();
        expect(screen.queryByTestId('finale-skip')).toBeNull();
        expect(screen.queryByRole('button', { name: 'شاهد المشهد الختامي مرة أخرى' })).toBeNull();
    });

    it('a timeline jump paints the target wash ahead: warm holds it before the index switches', async () => {
        vi.useFakeTimers();
        await mount('?day=1&step=1');
        const nav = screen.getByRole('navigation', { name: 'أيام المعركة' });
        const target = DAYS[4].steps[0].control;
        const targetIndex = DAYS.slice(0, 4).reduce((n, d) => n + d.steps.length, 0);
        fireEvent.click(within(nav).getByRole('button', { name: /^1 كانون الأول، اليوم 5:/ }));
        act(() => {
            vi.advanceTimersByTime(50);
        });
        // Not before the target's wash is painted.
        expect(day()).toBe('1');
        const w = table.warms.find((x) => x.key === target);
        expect(w).toBeTruthy();
        await act(async () => {
            w!.resolve();
            await Promise.resolve();
            await Promise.resolve();
        });
        expect(day()).toBe('5');
        const firstAtTarget = seen.findIndex((p) => p.index === targetIndex);
        expect(firstAtTarget).toBeGreaterThan(0);
        const before = seen.slice(0, firstAtTarget);
        expect(before.some((p) => p.index !== targetIndex && (p.warm ?? []).includes(target))).toBe(true);
    });

    it('About opens from its button and closes with Escape', async () => {
        await mount('?day=1&step=1');
        fireEvent.click(screen.getByRole('button', { name: 'عن البيانات والمصادر' }));
        expect(screen.getByTestId('about').textContent).toContain('المجسّمات توضيحية');
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('a timeline jump never feels dead: it switches after 300 ms even if the paint is slow', async () => {
        vi.useFakeTimers();
        await mount('?day=1&step=1');
        const nav = screen.getByRole('navigation', { name: 'أيام المعركة' });
        fireEvent.click(within(nav).getByRole('button', { name: /^1 كانون الأول، اليوم 5:/ }));
        act(() => {
            vi.advanceTimersByTime(250);
        });
        expect(day()).toBe('1');
        await act(async () => {
            vi.advanceTimersByTime(100);
            await Promise.resolve();
            await Promise.resolve();
        });
        expect(day()).toBe('5');
    });

    it('the hour strip jumps to a step of the day like the timeline does (paint first, 300 ms at most)', async () => {
        vi.useFakeTimers();
        await mount('?day=2&step=1');
        const strip = screen.getByRole('group', { name: /اليوم 2/ });
        fireEvent.click(within(strip).getAllByRole('button')[4]);
        await act(async () => {
            vi.advanceTimersByTime(350);
            await Promise.resolve();
            await Promise.resolve();
        });
        expect(day()).toBe('2');
        expect(step()).toBe('5');
        expect(within(screen.getByRole('group', { name: /اليوم 2/ })).getAllByRole('button')[4].getAttribute('aria-current')).toBe('step');
    });

    it('?present=1 waits for the table: no step moves until the canvas has drawn', async () => {
        vi.useFakeTimers();
        await mount('?present=1&day=1&step=1');
        act(() => {
            vi.advanceTimersByTime(20000);
        });
        expect(step()).toBe('1');
        sceneDrawn();
        act(() => {
            vi.advanceTimersByTime(6100);
        });
        expect(step()).toBe('2');
    });

    it('playback waits for the opening shot to land, not only for the first frame', async () => {
        vi.useFakeTimers();
        await mount('?present=1&day=1&step=1');
        act(() => table.onReady?.());
        act(() => table.onShown?.());
        act(() => {
            vi.advanceTimersByTime(20000);
        });
        expect(step()).toBe('1');
        act(() => table.onOpened?.());
        act(() => {
            vi.advanceTimersByTime(6100);
        });
        expect(step()).toBe('2');
    });

    it('a loading picture covers the window until the table is shown, then fades out and leaves', async () => {
        vi.useFakeTimers();
        await mount('?day=1&step=1');
        const still = screen.getByTestId('loading-still');
        expect(still.closest('picture')?.className).not.toContain('loading-still--out');
        act(() => table.onReady?.());
        expect(screen.getByTestId('loading-still').closest('picture')?.className).not.toContain('loading-still--out');
        act(() => table.onShown?.());
        expect(screen.getByTestId('loading-still').closest('picture')?.className).toContain('loading-still--out');
        act(() => {
            vi.advanceTimersByTime(1000);
        });
        expect(screen.queryByTestId('loading-still')).toBeNull();
    });

    it('no loading picture without WebGL (the fallback has its own still)', async () => {
        withoutWebGL();
        await mount('?day=1&step=1');
        expect(screen.queryByTestId('loading-still')).toBeNull();
    });

    it('?opening=hold reaches the table (the loading pictures are shot so)', async () => {
        await mount('?opening=hold&day=1&step=1');
        expect(seen.at(-1)?.openingHold).toBe(true);
    });

    it('?present=1 without WebGL starts at once', async () => {
        vi.useFakeTimers();
        withoutWebGL();
        await mount('?present=1&day=1&step=1');
        act(() => {
            vi.advanceTimersByTime(6100);
        });
        expect(step()).toBe('2');
    });

    it('the hidden text record keeps its links out of the tab order; the fallback puts them back', async () => {
        await mount('?day=1&step=1');
        const links = within(screen.getByTestId('text-record')).getAllByRole('link');
        expect(links.length).toBeGreaterThan(50);
        expect(links.every((a) => a.getAttribute('tabindex') === '-1')).toBe(true);
        cleanup();
        withoutWebGL();
        await mount('?day=1&step=1');
        const shown = within(screen.getByTestId('text-record')).getAllByRole('link');
        expect(shown.every((a) => a.getAttribute('tabindex') !== '-1')).toBe(true);
    });

    it('About is modal: Tab and Shift+Tab wrap inside it, and only Escape reaches the page keys', async () => {
        await mount('?day=1&step=1');
        fireEvent.click(screen.getByRole('button', { name: 'عن البيانات والمصادر' }));
        const dialog = screen.getByRole('dialog', { name: 'عن البيانات والمصادر' });
        expect(dialog.getAttribute('aria-modal')).toBe('true');
        const focusable = [...dialog.querySelectorAll<HTMLElement>('a[href], button')];
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        last.focus();
        fireEvent.keyDown(last, { key: 'Tab' });
        expect(document.activeElement).toBe(first);
        fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
        expect(document.activeElement).toBe(last);
        fireEvent.keyDown(window, { key: 'ArrowLeft' });
        fireEvent.keyDown(window, { key: ' ' });
        expect(step()).toBe('1');
        expect(screen.queryByRole('button', { name: 'إيقاف مؤقت' })).toBeNull();
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('names the play button by its visible text, «من البداية» on the memorial', async () => {
        await mount(`?day=${DAYS.length + 1}&step=1`);
        expect(screen.getByRole('button', { name: /من البداية/ })).toBeTruthy();
    });

    it('the scene data starts beside the text (the line is never idle), and the card shows as soon as the text is in', async () => {
        let release!: (v: unknown) => void;
        loads.text = new Promise((r) => {
            release = r;
        });
        go('?day=1&step=1');
        render(<App tier="low" />);
        await settle();
        expect(loads.all).toEqual(['height-256.png']);
        expect(screen.queryByTestId('card')).toBeNull();
        release({ days: DAYS, sources: SOURCES });
        await settle();
        expect(screen.getByTestId('card')).toBeTruthy();
        expect(loads.all).toEqual(['height-256.png']);
    });

    it('the high tier starts from the 256 heightmap too and swaps in the 2k one after the first frame', async () => {
        await mount('?day=1&step=1', 'high');
        expect(loads.all).toEqual(['height-256.png']);
        expect(loads.fields).toEqual([]);
        sceneDrawn();
        await settle();
        expect(loads.fields).toEqual(['height-2k.png']);
        expect(sceneFields.at(-1)).toEqual({ file: 'height-2k.png' });
    });

    it('the low tier starts from the 256 heightmap (its mesh is 256 quads a side), swaps in the 1k one after the first frame and never loads the 2k', async () => {
        await mount('?day=1&step=1', 'low');
        expect(loads.fields).toEqual([]);
        sceneDrawn();
        await settle();
        expect(loads.all).toEqual(['height-256.png']);
        expect(loads.fields).toEqual(['height-1k.png']);
        expect(sceneFields.at(-1)).toEqual({ file: 'height-1k.png' });
    });

    it('a frame-rate drop to low keeps the probed asset tier, so the terrain and the washes are not rebuilt', async () => {
        await mount('?day=1&step=1', 'high');
        expect(sceneTiers.at(-1)).toEqual({ tier: 'high', assetTier: 'high' });
        act(() => fps.onLowFps?.());
        expect(sceneTiers.at(-1)).toEqual({ tier: 'low', assetTier: 'high' });
    });

    it('a held step gets its full hold after stepping away and back: pause at k, next, prev, play', async () => {
        vi.useFakeTimers();
        await mount('?day=1&step=2');
        // Playback waits for the table to land (TableScene onOpened).
        sceneDrawn();
        fireEvent.click(screen.getByRole('button', { name: 'تشغيل' }));
        act(() => {
            vi.advanceTimersByTime(4000);
        });
        fireEvent.click(screen.getByRole('button', { name: 'إيقاف مؤقت' }));
        fireEvent.keyDown(window, { key: 'ArrowLeft' });
        fireEvent.keyDown(window, { key: 'ArrowRight' });
        expect(step()).toBe('2');
        fireEvent.click(screen.getByRole('button', { name: 'تشغيل' }));
        act(() => {
            vi.advanceTimersByTime(2100);
        });
        expect(step()).toBe('2');
        act(() => {
            vi.advanceTimersByTime(4000);
        });
        expect(step()).toBe('3');
    });

    it('Replay from the memorial after a pause at the first step gives that step its full hold', async () => {
        vi.useFakeTimers();
        await mount('?day=1&step=1');
        // Playback waits for the table to land (TableScene onOpened).
        sceneDrawn();
        fireEvent.click(screen.getByRole('button', { name: 'تشغيل' }));
        act(() => {
            vi.advanceTimersByTime(4000);
        });
        fireEvent.click(screen.getByRole('button', { name: 'إيقاف مؤقت' }));
        for (let i = 0; i < STEPS.length; i++) fireEvent.keyDown(window, { key: 'ArrowLeft' });
        // The finale plays on arriving; Escape skips it to the closing card.
        expect(screen.queryByTestId('memorial')).toBeNull();
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(screen.getByTestId('memorial')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'أعد المشاهدة من اليوم الأول' }));
        expect(day()).toBe('1');
        expect(step()).toBe('1');
        act(() => {
            vi.advanceTimersByTime(2100);
        });
        expect(step()).toBe('1');
        act(() => {
            vi.advanceTimersByTime(4000);
        });
        expect(step()).toBe('2');
    });
});

describe('camera stops on the big moments', () => {
    const latest = () => seen[seen.length - 1];
    async function playTo(query: string) {
        vi.useFakeTimers();
        await mount(query);
        sceneDrawn();
        fireEvent.click(screen.getByRole('button', { name: 'تشغيل' }));
    }
    const advance = (ms: number) =>
        act(() => {
            vi.advanceTimersByTime(ms);
        });

    it('playback reaching the fall of Hama flies close, holds with the caption, flies back, then goes on', async () => {
        await playTo('?day=9&step=1');
        advance(6000);
        expect(step()).toBe('2');
        expect(latest().closeUp ?? null).toBeNull();
        advance(6000);
        expect(step()).toBe('3');
        expect(latest().closeUp?.key).toBe(`stop:${DAYS.slice(0, 8).reduce((n, d) => n + d.steps.length, 0) + 2}`);
        expect(screen.getByTestId('stop-caption').textContent).toContain('حماة');
        // Playback waits for the hold (through the city's celebration): no step moves while the camera is close.
        advance(7700);
        expect(step()).toBe('3');
        advance(200);
        expect(latest().closeUp ?? null).toBeNull();
        expect(screen.getByTestId('stop-caption').className).toContain('stop-caption--out');
        advance(1700);
        expect(screen.queryByTestId('stop-caption')).toBeNull();
        expect(day()).toBe('9');
        // Then the step's own full hold (Salamiyah follows the same day, episode 9: 6 s).
        advance(5800);
        expect(step()).toBe('3');
        advance(400);
        expect(day()).toBe('9');
        expect(step()).toBe('4');
    });

    it('no stop when the visitor steps onto the moment by hand', async () => {
        vi.useFakeTimers();
        await mount('?day=9&step=2');
        sceneDrawn();
        fireEvent.keyDown(window, { key: 'ArrowLeft' });
        expect(step()).toBe('3');
        expect(latest().closeUp ?? null).toBeNull();
        expect(screen.queryByTestId('stop-caption')).toBeNull();
    });

    it('no stop with reduced motion', async () => {
        await playTo('?day=9&step=2&motion=reduce');
        advance(6000);
        expect(step()).toBe('3');
        expect(latest().closeUp ?? null).toBeNull();
    });

    it('a pause during the hold ends the stop', async () => {
        await playTo('?day=9&step=2');
        advance(6000);
        expect(latest().closeUp).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'إيقاف مؤقت' }));
        expect(latest().closeUp ?? null).toBeNull();
    });
});

describe('the search («ابحث عن بلدة»)', () => {
    async function openSearch(query = '?day=1&step=1') {
        await mount(query);
        fireEvent.click(screen.getByRole('button', { name: 'ابحث عن بلدة' }));
        return screen.getByRole('combobox', { name: 'اسم البلدة' });
    }

    it('opens a field with focus; typing lists matching places with their day (combobox and listbox)', async () => {
        const field = await openSearch();
        expect(document.activeElement).toBe(field);
        fireEvent.change(field, { target: { value: 'حماه' } });
        const list = screen.getByRole('listbox');
        const options = within(list).getAllByRole('option');
        expect(options[0].textContent).toContain('حماة');
        expect(options[0].textContent).toContain('اليوم 9');
        expect(field.getAttribute('aria-expanded')).toBe('true');
        expect(field.getAttribute('aria-activedescendant')).toBe(options[0].id);
        expect(options[0].getAttribute('aria-selected')).toBe('true');
    });

    it('arrows move through the options; the page keys stay out of the field', async () => {
        const field = await openSearch();
        fireEvent.change(field, { target: { value: 'حم' } });
        const options = within(screen.getByRole('listbox')).getAllByRole('option');
        fireEvent.keyDown(field, { key: 'ArrowDown' });
        expect(field.getAttribute('aria-activedescendant')).toBe(options[1].id);
        fireEvent.keyDown(field, { key: 'ArrowUp' });
        fireEvent.keyDown(field, { key: 'ArrowUp' });
        expect(field.getAttribute('aria-activedescendant')).toBe(options[options.length - 1].id);
        fireEvent.keyDown(field, { key: 'ArrowLeft' });
        expect(step()).toBe('1');
    });

    it('Enter goes to the step where the place changed hands, flies the camera to it and opens its slip', async () => {
        vi.useFakeTimers();
        const field = await openSearch();
        fireEvent.change(field, { target: { value: 'حماة' } });
        fireEvent.keyDown(field, { key: 'Enter' });
        expect(screen.queryByTestId('search')).toBeNull();
        expect(screen.getByRole('dialog', { name: 'حماة' })).toBeTruthy();
        await act(async () => {
            vi.advanceTimersByTime(350);
            await Promise.resolve();
            await Promise.resolve();
        });
        expect(day()).toBe('9');
        expect(DAYS[8].steps[Number(step()) - 1].id).toBe('d9s2');
        expect(seen[seen.length - 1].closeUp?.key).toBe(`find:${normalizeAr('حماة')}`);
        // Leaving the step gives the camera back to the story.
        fireEvent.keyDown(window, { key: 'ArrowLeft' });
        expect(seen[seen.length - 1].closeUp ?? null).toBeNull();
    });

    it('a click on an option chooses it too', async () => {
        const field = await openSearch();
        fireEvent.change(field, { target: { value: 'سلمية' } });
        fireEvent.click(within(screen.getByRole('listbox')).getAllByRole('option')[0]);
        expect(screen.getByRole('dialog', { name: 'السلمية' })).toBeTruthy();
    });

    it('says so when nothing matches', async () => {
        const field = await openSearch();
        fireEvent.change(field, { target: { value: 'باريس' } });
        expect(screen.getByRole('status').textContent).toContain('لا توجد بلدة');
        expect(field.getAttribute('aria-expanded')).toBe('false');
    });

    it('Escape closes it and gives focus back to its button', async () => {
        vi.useFakeTimers();
        const field = await openSearch();
        fireEvent.keyDown(field, { key: 'Escape' });
        expect(screen.queryByTestId('search')).toBeNull();
        act(() => {
            vi.advanceTimersByTime(50);
        });
        expect(document.activeElement).toBe(screen.getByRole('button', { name: 'ابحث عن بلدة' }));
    });
});

describe('the place slip', () => {
    const pick = (name: string) => act(() => scenePort.onPick?.(normalizeAr(name)));

    it('a place picked on the table opens its slip: day, hour, step, how, sources and the text link, the holder only when not the liberating forces', async () => {
        await mount('?day=1&step=1');
        pick('السلمية');
        const slip = screen.getByRole('dialog', { name: 'السلمية' });
        expect(slip.textContent).toContain('السيطرة على السلمية والقرى المحيطة بها');
        expect(slip.textContent).toContain('14:30');
        expect(slip.textContent).toContain('دون قتال');
        // Most places end with the liberating forces: the holder row shows only when someone else took the place.
        expect(slip.textContent).not.toContain('السيطرة بعدها');
        fireEvent.keyDown(window, { key: 'Escape' });
        pick('دير الزور');
        expect(screen.getByRole('dialog', { name: 'دير الزور' }).textContent).toContain('السيطرة بعدهاقسد');
        fireEvent.keyDown(window, { key: 'Escape' });
        pick('السلمية');
        const again = screen.getByRole('dialog', { name: 'السلمية' });
        expect(within(again).getByRole('link', { name: 'في النص الكامل' }).getAttribute('href')).toBe('?text=1#d10s5');
        expect(within(again).getAllByRole('link').length).toBeGreaterThan(1);
        // The slip is about the place: the step on show does not move.
        expect(day()).toBe('1');
    });

    it('moves focus in, and Escape closes it and gives focus back', async () => {
        await mount('?day=1&step=1');
        const about = screen.getByRole('button', { name: 'عن البيانات والمصادر' });
        about.focus();
        pick('حماة');
        const slip = screen.getByRole('dialog', { name: 'حماة' });
        expect(document.activeElement).toBe(slip);
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(document.activeElement).toBe(about);
    });

    it('its close button and a tap outside close it; a drag outside (the orbit) does not', async () => {
        await mount('?day=1&step=1');
        pick('حمص');
        fireEvent.click(screen.getByRole('button', { name: 'إغلاق' }));
        expect(screen.queryByRole('dialog')).toBeNull();
        pick('حمص');
        const canvas = screen.getByTestId('scene');
        fireEvent.pointerDown(canvas, { clientX: 10, clientY: 10 });
        fireEvent.pointerUp(canvas, { clientX: 80, clientY: 10 });
        expect(screen.getByRole('dialog', { name: 'حمص' })).toBeTruthy();
        fireEvent.pointerDown(canvas, { clientX: 10, clientY: 10 });
        fireEvent.pointerUp(canvas, { clientX: 11, clientY: 10 });
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('shows no disputed note where the step keeps none', async () => {
        await mount('?day=1&step=1');
        pick('نبل');
        expect(screen.getByRole('dialog', { name: 'نبل' }).textContent).not.toContain('مختلف عليه');
    });
});

describe('a scene asset that fails to load', () => {
    afterEach(() => {
        vi.doMock('../scene/TableScene', () => mockTableSceneModule());
        vi.resetModules();
    });

    function expectFallback() {
        expect(screen.queryByTestId('scene')).toBeNull();
        expect(screen.getByTestId('still')).toBeTruthy();
        expect(screen.getByTestId('card').textContent).toContain(DAYS[0].steps[0].labelAr);
        expect(screen.getByTestId('text-record').classList.contains('sr-only')).toBe(false);
        // Playback still works in text.
        fireEvent.keyDown(window, { key: 'ArrowLeft' });
        expect(step()).toBe('2');
    }

    it('the scene code chunk failing to download switches to the no-WebGL fallback', async () => {
        vi.resetModules();
        vi.doMock('../scene/TableScene', () => {
            throw new Error('Failed to fetch dynamically imported module');
        });
        const { App: FreshApp } = await import('../App');
        const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        go('?day=1&step=1');
        render(<FreshApp tier="low" />);
        await settle();
        quiet.mockRestore();
        expectFallback();
    });

    it('a child of the scene throwing while rendering (a GLB or texture 404) switches to the same fallback', async () => {
        table.throwOnRender = true;
        const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        await mount('?day=1&step=1');
        quiet.mockRestore();
        expectFallback();
    });
});

describe('the sound toggle', () => {
    beforeEach(() => {
        window.localStorage.clear();
        sound.starts = 0;
        sound.stops = 0;
    });

    it('is off by default: «الصوت», not pressed, and no sound is started', async () => {
        await mount('?day=1&step=1');
        const b = screen.getByRole('button', { name: /الصوت/ });
        expect(b.getAttribute('aria-pressed')).toBe('false');
        await settle();
        expect(sound.starts).toBe(0);
    });

    it('turns on with a press, is remembered, and turns off again', async () => {
        await mount('?day=1&step=1');
        const b = screen.getByRole('button', { name: /الصوت/ });
        fireEvent.click(b);
        await settle();
        expect(b.getAttribute('aria-pressed')).toBe('true');
        expect(window.localStorage.getItem('diorama:sound')).toBe('1');
        expect(sound.starts).toBe(1);
        fireEvent.click(b);
        await settle();
        expect(b.getAttribute('aria-pressed')).toBe('false');
        expect(window.localStorage.getItem('diorama:sound')).toBe('0');
        expect(sound.stops).toBe(1);
    });

    it('a choice remembered from an earlier visit shows pressed but plays nothing before the first gesture on the page', async () => {
        window.localStorage.setItem('diorama:sound', '1');
        await mount('?day=1&step=1');
        expect(screen.getByRole('button', { name: /الصوت/ }).getAttribute('aria-pressed')).toBe('true');
        await settle();
        expect(sound.starts).toBe(0);
        fireEvent.pointerDown(document.body);
        await settle();
        expect(sound.starts).toBe(1);
    });
});

describe('the link home (a build for a host site)', () => {
    afterEach(() => vi.unstubAllEnvs());

    it('shows no link home in a plain build', async () => {
        await mount('?day=1&step=1');
        expect(screen.queryByRole('link', { name: /محمد قتيبة شيخاني/ })).toBeNull();
    });

    it('a build with VITE_HOME_URL and VITE_HOME_LABEL links back to the host site', async () => {
        vi.stubEnv('VITE_HOME_URL', 'https://kutaibashikhani.com/');
        vi.stubEnv('VITE_HOME_LABEL', 'محمد قتيبة شيخاني');
        await mount('?day=1&step=1');
        const home = screen.getByRole('link', { name: /محمد قتيبة شيخاني/ });
        expect(home.getAttribute('href')).toBe('https://kutaibashikhani.com/');
    });

    it('the embed keeps only its own link', async () => {
        vi.stubEnv('VITE_HOME_URL', 'https://kutaibashikhani.com/');
        vi.stubEnv('VITE_HOME_LABEL', 'محمد قتيبة شيخاني');
        await mount('?embed=1&day=1&step=1');
        expect(screen.queryByRole('link', { name: /محمد قتيبة شيخاني/ })).toBeNull();
    });
});
