// What the colours on the table mean. Labels from the first board; swatches in the table's own faction colours.
import { FACTIONS } from '../scene/palette';
import { FRONT_COLOUR } from '../scene/wash';
import { HOLDER_AR } from './wording';

const ITEMS = [
    { key: 'liberated', label: HOLDER_AR.liberated, colour: FACTIONS.liberated, hatch: false },
    { key: 'regime', label: HOLDER_AR.regime, colour: FACTIONS.regime, hatch: false },
    { key: 'sdf', label: HOLDER_AR.sdf, colour: FACTIONS.sdf, hatch: true },
    { key: 'sfa', label: HOLDER_AR.sfa, colour: FACTIONS.sfa, hatch: false },
    { key: 'idf', label: HOLDER_AR.idf, colour: FACTIONS.idf, hatch: true },
] as const;

export function Legend() {
    return (
        <ul className="legend" aria-label="مفتاح الخريطة">
            {ITEMS.map((i) => (
                <li key={i.key}>
                    <span aria-hidden="true" className={i.hatch ? 'legend__swatch legend__swatch--hatch' : 'legend__swatch'} style={{ backgroundColor: i.colour }} />
                    {i.label}
                </li>
            ))}
            <li>
                <span aria-hidden="true" className="legend__line" style={{ backgroundColor: FRONT_COLOUR }} />
                خط الجبهة
            </li>
        </ul>
    );
}
