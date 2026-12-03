// The paper card: the step's label, the disputed note when the sources disagree, and the sources as links.
import type { GeoStep, Source } from '../data/types';
import { citation, indexSources } from './format';
import { useMemo } from 'react';

/** `tabbable: false` keeps the links out of the tab order (the visually hidden text record). */
export function SourceList({ ids, sources, tabbable = true }: { ids: string[]; sources: Source[]; tabbable?: boolean }) {
    const index = useMemo(() => indexSources(sources), [sources]);
    return (
        <ul className="sources">
            {ids.map((id) => {
                const s = index[id];
                if (!s) return null;
                return (
                    <li key={id}>
                        <a href={s.url} target="_blank" rel="noopener noreferrer" tabIndex={tabbable ? undefined : -1}>
                            {citation(id, index)}
                            {!id.startsWith('series-') && <span className="sr-only">: {s.title}</span>}
                        </a>
                    </li>
                );
            })}
        </ul>
    );
}

/** `textHref` (the page passes `?text=1#<step id>`) adds a link to the same step in the battle as text. */
export function PaperCard({ step, sources, textHref, linkTarget }: { step: GeoStep; sources: Source[]; textHref?: string; linkTarget?: string }) {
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
            {textHref && (
                <p className="card__text">
                    <a href={textHref} target={linkTarget} rel={linkTarget ? 'noopener' : undefined}>
                        اقرأ الخطوة في النص الكامل
                    </a>
                </p>
            )}
        </article>
    );
}
