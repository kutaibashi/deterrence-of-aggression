// The paper card: the step's label, the disputed note when the sources disagree, and the sources as links.
import type { GeoStep, Source } from '../data/types';
import { citation, indexSources } from './format';
import { useMemo } from 'react';

export function SourceList({ ids, sources }: { ids: string[]; sources: Source[] }) {
    const index = useMemo(() => indexSources(sources), [sources]);
    return (
        <ul className="sources">
            {ids.map((id) => {
                const s = index[id];
                if (!s) return null;
                return (
                    <li key={id}>
                        <a href={s.url} target="_blank" rel="noopener noreferrer">
                            {citation(id, index)}
                            {!id.startsWith('series-') && <span className="sr-only">: {s.title}</span>}
                        </a>
                    </li>
                );
            })}
        </ul>
    );
}

export function PaperCard({ step, sources }: { step: GeoStep; sources: Source[] }) {
    return (
        <article className="card" data-testid="card">
            <h2 className="card__label">{step.labelAr}</h2>
            {step.disputed && (
                <p className="card__disputed">
                    <strong>مختلف عليه: </strong>
                    {step.disputed}
                </p>
            )}
            <h3 className="sr-only">المصادر</h3>
            <SourceList ids={step.sources} sources={sources} />
        </article>
    );
}
