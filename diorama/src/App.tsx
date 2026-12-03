import { useCallback, useEffect, useMemo, useState } from 'react';
import { loadAll, type Loaded } from './data/load';
import { positionOf } from './playback/playback';
import { useUrlStep } from './playback/useUrlStep';
import type { Tier } from './scene/Room';
import { TableScene } from './scene/TableScene';
import { detectTier } from './scene/tier';

/** Test-only queries for shots: ?t=<ms> freezes the step clock (and the camera flight) there; ?motion=reduce forces
 * reduced motion. (The camera rig frames every step, so the earlier ?frame=step is gone.) */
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

function Board({ data, initialTier }: { data: Loaded; initialTier: Tier }) {
    const [tier, setTier] = useState(initialTier);
    const toLow = useCallback(() => setTier('low'), []);
    const { state } = useUrlStep(data.days);
    const p = positionOf(state.index, data.days);
    const day = data.days.find((d) => d.day === p.day);
    const step = day?.steps[p.step - 1];
    const playback = useMemo(() => ({ index: state.index, ...testPlayback() }), [state.index]);
    return (
        <>
            <TableScene data={data} tier={tier} playback={playback} onLowFps={watchFps() ? toLow : undefined} />
            {step && <p className="step-label">{step.labelAr}</p>}
        </>
    );
}

export function App({ tier: forced }: { tier?: Tier }) {
    // Probed once; the heightmap loads at this tier even if the frame rate later drops the scene to low.
    const [tier] = useState<Tier>(() => forced ?? detectTier());
    const [data, setData] = useState<Loaded | null>(null);
    const [error, setError] = useState<string | null>(null);
    useEffect(() => {
        loadAll(tier === 'high' ? 'height-2k.png' : 'height-1k.png').then(setData, (e: Error) => setError(e.message));
    }, [tier]);
    if (error) return <p>{error}</p>;
    if (!data) return <p className="loading">…</p>;
    return <Board data={data} initialTier={tier} />;
}
