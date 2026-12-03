import { useEffect, useState } from 'react';
import { loadAll, type Loaded } from './data/load';
import { positionOf } from './playback/playback';
import { useUrlStep } from './playback/useUrlStep';
import type { Tier } from './scene/Room';
import { TableScene } from './scene/TableScene';

/** Until runtime tier detection (Task 10), `?tier=low` forces the low tier; the default is high. */
function initialTier(): Tier {
    return new URLSearchParams(window.location.search).get('tier') === 'low' ? 'low' : 'high';
}

function Board({ data, tier }: { data: Loaded; tier: Tier }) {
    const { state } = useUrlStep(data.days);
    const p = positionOf(state.index, data.days);
    const day = data.days.find((d) => d.day === p.day);
    const step = day?.steps[p.step - 1];
    const n = positionOf(state.index + 1, data.days);
    const next = n.memorial ? null : data.days.find((d) => d.day === n.day)?.steps[n.step - 1]?.control ?? null;
    return (
        <>
            <TableScene data={data} tier={tier} control={step?.control ?? null} next={next} />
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
