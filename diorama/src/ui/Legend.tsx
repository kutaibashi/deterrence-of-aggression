// What the colours on the table mean. Labels from the first board; swatches in the table's own faction colours.
import { FACTIONS } from '../scene/palette';
import { FRONT_COLOUR } from '../scene/wash';

const ITEMS = [
    { key: 'liberated', label: 'محرّر', colour: FACTIONS.liberated, hatch: false },
    { key: 'regime', label: 'النظام السابق', colour: FACTIONS.regime, hatch: false },
    { key: 'sdf', label: 'قسد', colour: FACTIONS.sdf, hatch: true },
    { key: 'sfa', label: 'جيش سوريا الحرة', colour: FACTIONS.sfa, hatch: false },
    { key: 'idf', label: 'توغّل إسرائيلي', colour: FACTIONS.idf, hatch: true },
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
