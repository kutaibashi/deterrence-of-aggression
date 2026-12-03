import { useEffect, useMemo, useState } from 'react';
import { loadAll, type Loaded } from './data/load';
import { positionOf } from './playback/playback';
import { useUrlStep } from './playback/useUrlStep';
import type { Tier } from './scene/Room';
import { TableScene } from './scene/TableScene';

/** Until runtime tier detection (Task 10), `?tier=low` forces the low tier; the default is high. */
function initialTier(): Tier {
    return new URLSearchParams(window.location.search).get('tier') === 'low' ? 'low' : 'high';
}

/** Test-only queries for shots: ?t=<ms> freezes the step clock there; ?motion=reduce forces reduced motion;
 * ?frame=step holds the camera on the step's front. */
function testPlayback(): { freezeAt: number | null; reduced?: boolean; frameStep: boolean } {
    const q = new URLSearchParams(window.location.search);
    const t = q.get('t');
    const freezeAt = t !== null && /^\d+$/.test(t) ? Number(t) : null;
    const frameStep = q.get('frame') === 'step';
    return q.get('motion') === 'reduce' ? { freezeAt, frameStep, reduced: true } : { freezeAt, frameStep };
}

function Board({ data, tier }: { data: Loaded; tier: Tier }) {
    const { state } = useUrlStep(data.days);
    const p = positionOf(state.index, data.days);
    const day = data.days.find((d) => d.day === p.day);
    const step = day?.steps[p.step - 1];
    const playback = useMemo(() => ({ index: state.index, ...testPlayback() }), [state.index]);
    return (
        <>
            <TableScene data={data} tier={tier} playback={playback} />
            {step && <p className="step-label">{step.labelAr}</p>}
        </>
    );
}

export function App({ tier = initialTier() }: { tier?: Tier }) {
    const [data, setData] = useState<Loaded | null>(null);
    const [error, setError] = useState<string | null>(null);
    useEffect(() => {
        loadAll(tier === 'high' ? 'height-2k.png' : 'height-1k.png').then(setData, (e: Error) => setError(e.message));
    }, [tier]);
    if (error) return <p>{error}</p>;
    if (!data) return <p className="loading">…</p>;
    return <Board data={data} tier={tier} />;
}
