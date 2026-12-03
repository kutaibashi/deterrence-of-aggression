// Dates and citations, copied from the first board (logic only; no runtime import of it).
import type { Source } from '../data/types';

const DATE = new Intl.DateTimeFormat('ar-SY-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const DAY_MONTH = new Intl.DateTimeFormat('ar-SY-u-nu-latn', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const MONTH = new Intl.DateTimeFormat('ar-SY-u-nu-latn', { month: 'long', timeZone: 'UTC' });

const at = (iso: string) => new Date(`${iso}T00:00:00Z`);

/** "2024-11-27" → «27 تشرين الثاني 2024» (Levantine month names, Western digits). */
export const formatDateAr = (iso: string) => DATE.format(at(iso));
/** "2024-11-27" → «27 تشرين الثاني». */
export const formatDayMonthAr = (iso: string) => DAY_MONTH.format(at(iso));
/** "2024-11-27" → «تشرين الثاني». */
export const formatMonthAr = (iso: string) => MONTH.format(at(iso));

/** The hour of a step, or «خلال اليوم» when only the date is known. */
export const hourOf = (time: string | null) => time ?? 'خلال اليوم';

export type SourceIndex = Record<string, Source>;
export const indexSources = (sources: Source[]): SourceIndex => Object.fromEntries(sources.map((s) => [s.id, s]));

/** The one mapping from a publisher as the data spells it to the Arabic name the page shows (cards, text record,
 * About). Links keep their URL. A new Latin publisher in the data fails format.test.ts until it is added here. */
const PUBLISHER_AR: Record<string, string> = {
    Wikipedia: 'ويكيبيديا',
    'ISW / CTP': 'معهد دراسة الحرب ومشروع التهديدات الحرجة',
    // The English channel's site (aljazeera.com), told apart from الجزيرة نت (aljazeera.net).
    'Al Jazeera': 'الجزيرة الإنجليزية',
    CNN: 'سي إن إن',
    Anadolu: 'الأناضول',
    'Enab Baladi': 'عنب بلدي',
    'Syria TV': 'تلفزيون سوريا',
    'Shafaq News': 'شفق نيوز',
    'Shafaq News (citing SOHR)': 'شفق نيوز (نقلاً عن المرصد السوري لحقوق الإنسان)',
    Rudaw: 'روداو',
    'Asharq Al-Awsat': 'الشرق الأوسط',
    SOHR: 'المرصد السوري لحقوق الإنسان',
};
export const publisherName = (publisher: string) => PUBLISHER_AR[publisher] ?? publisher;

/** Link text for a source: the army series in the first board's citation format; others by their publisher. */
export function citation(id: string, index: SourceIndex): string {
    const m = /^series-d(\d+)$/.exec(id);
    if (m) return `سلسلة #هكذا_تحررت_سوريا — الجيش العربي السوري، اليوم ${m[1]}`;
    const s = index[id];
    return s ? publisherName(s.publisher) : id;
}

/** A share of Syria, rounded, as «63%». */
export const percent = (share: number) => `${Math.round(share)}%`;
