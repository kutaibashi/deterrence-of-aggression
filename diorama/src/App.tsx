import { Canvas } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import { loadAll, type Loaded } from './data/load';
import { positionOf } from './playback/playback';
import { useUrlStep } from './playback/useUrlStep';

function Board({ data }: { data: Loaded }) {
    const { state } = useUrlStep(data.days);
    const p = positionOf(state.index, data.days);
    const day = data.days.find((d) => d.day === p.day)!;
    const step = day.steps[p.step - 1];
    return (
        <>
            <Canvas camera={{ position: [0, 80, 80], fov: 40 }} />
            <p style={{ position: 'fixed', top: 12, insetInlineStart: 16, margin: 0 }}>{step.labelAr}</p>
        </>
    );
}

export function App() {
    const [data, setData] = useState<Loaded | null>(null);
    const [error, setError] = useState<string | null>(null);
    useEffect(() => {
        loadAll().then(setData, (e: Error) => setError(e.message));
    }, []);
    if (error) return <p>{error}</p>;
    if (!data) return <p>…</p>;
    return <Board data={data} />;
}
