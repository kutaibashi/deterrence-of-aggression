// Words shared by the battle as text (BattleText), the place slip and the legend: how a place changed hands and the
// name of each side as the legend shows it.
import type { Actor, GeoPlace } from '../data/types';

export const HOW_AR: Record<string, string> = {
    fought: 'بعد قتال',
    entered: 'دون قتال',
    withdrawal: 'بعد انسحاب الطرف الآخر',
};
/** Who took a place, named only when it was not the liberating forces. */
const TAKER: Partial<Record<Actor, string>> = { sdf: 'قسد', sfa: 'جيش سوريا الحرة', isis: 'تنظيم الدولة' };

/** Each side's name in the map's legend (and on the place slip). */
export const HOLDER_AR: Record<Actor, string> = {
    liberated: 'محرّر',
    regime: 'النظام السابق',
    sdf: 'قسد',
    sfa: 'جيش سوريا الحرة',
    idf: 'توغّل إسرائيلي',
    isis: 'تنظيم الدولة',
};

/** How a place changed hands, as the text shows it after the name; empty when no source says how. */
export function howText(p: Pick<GeoPlace, 'actor' | 'how' | 'capture'>): string {
    if (p.capture === false) return p.actor === 'regime' ? 'للنظام السابق، دون تغيّر في السيطرة' : 'دون تغيّر في السيطرة';
    if (p.actor === 'idf') return 'توغّل إسرائيلي';
    const how = p.how ? HOW_AR[p.how] : '';
    const taker = TAKER[p.actor];
    return [taker, how].filter(Boolean).join('، ');
}

/** Only the way it changed hands (the slip names the holder on its own line); empty when no source says how. */
export function howWords(p: Pick<GeoPlace, 'how' | 'capture'>): string {
    if (p.capture === false) return 'دون تغيّر في السيطرة';
    return p.how ? HOW_AR[p.how] : '';
}
