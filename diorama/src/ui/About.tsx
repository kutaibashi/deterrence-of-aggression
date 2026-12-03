// "About the data" (spec 5.5, 5.8): the miniatures are illustrative, where the events, map, terrain, wood and type
// come from, with their licences. Publishers of the event sources are read from the data, so the list never drifts.
import { useEffect, useMemo, useRef, type KeyboardEvent } from 'react';
import type { Source } from '../data/types';
import { publisherName } from './format';

/** Publishers this panel credits in their own lines (the army series first, the map data under «الخريطة»), so they
 * are left out of the list of other event sources. */
const NOT_EVENTS = new Set(['الجيش العربي السوري', 'Wikipedia contributors', 'Natural Earth']);
const isMapData = (p: string) => p.startsWith('geoBoundaries') || NOT_EVENTS.has(p);
/** One name per publisher in the list: the Latin spelling where the data also has the Arabic one. */
const ALIAS: Record<string, string> = { Wikipedia: 'ويكيبيديا', 'Al Jazeera': 'الجزيرة نت' };
const FOCUSABLE = 'a[href], button:not([disabled])';

/** Tab and Shift+Tab wrap inside the dialog (it is modal: aria-modal). */
function trapTab(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== 'Tab') return;
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)];
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const at = document.activeElement;
    if (e.shiftKey && (at === first || at === e.currentTarget)) {
        e.preventDefault();
        last.focus();
    } else if (!e.shiftKey && at === last) {
        e.preventDefault();
        first.focus();
    }
}

const TERRAIN_ATTRIBUTION = [
    'Mapzen',
    'ArcticDEM terrain data DEM(s) were created from DigitalGlobe, Inc., imagery and funded under National Science Foundation awards 1043681, 1559691, and 1542736;',
    'Australia terrain data © Commonwealth of Australia (Geoscience Australia) 2017;',
    'Austria terrain data © offene Daten Österreichs – Digitales Geländemodell (DGM) Österreich;',
    'Canada terrain data contains information licensed under the Open Government Licence – Canada;',
    'Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers;',
    'Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration',
    'Mexico terrain data source: INEGI, Continental relief, 2016;',
    'New Zealand terrain data Copyright 2011 Crown copyright (c) Land Information New Zealand and the New Zealand Government (All rights reserved);',
    'Norway terrain data © Kartverket;',
    'United Kingdom terrain data © Environment Agency copyright and/or database right 2015. All rights reserved;',
    'United States 3DEP (formerly NED) and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey.',
];

const ext = { target: '_blank', rel: 'noopener noreferrer' } as const;

export function About({ sources, open, onClose }: { sources: Source[]; open: boolean; onClose: () => void }) {
    const panel = useRef<HTMLDivElement>(null);
    const publishers = useMemo(() => [...new Set(sources.map((s) => ALIAS[s.publisher] ?? s.publisher))].filter((p) => !isMapData(p)).map(publisherName), [sources]);
    useEffect(() => {
        if (open) panel.current?.focus();
    }, [open]);
    if (!open) return null;
    return (
        <div className="about" role="dialog" aria-modal="true" aria-labelledby="about-title" data-testid="about" ref={panel} tabIndex={-1} onKeyDown={trapTab}>
            <div className="about__head">
                <h2 id="about-title">عن البيانات والمصادر</h2>
                <button type="button" className="btn btn--paper btn--small" onClick={onClose}>
                    إغلاق
                </button>
            </div>
            <p className="about__lead">المجسّمات توضيحية: تمثّل أنواع القوات والمعدّات التي شاركت في المعركة، لا كلَّ وحدة بعينها.</p>
            <h3>الأحداث</h3>
            <p>
                المصدر الأول للأحداث وتوقيتها سلسلة{' '}
                <a href="https://t.me/SyrArArmy" {...ext}>
                    #هكذا_تحررت_سوريا
                </a>{' '}
                للجيش العربي السوري، ومعها: {publishers.map((p, i) => (
                    <span key={p}>
                        {i > 0 && '، '}
                        <bdi>{p}</bdi>
                    </span>
                ))}
                . التواريخ المختلف عليها مُشار إليها في بطاقة الخطوة.
            </p>
            <h3>الخريطة</h3>
            <p>
                بيانات السيطرة مأخوذة عن{' '}
                <a href="https://en.wikipedia.org/wiki/Module:Syrian_Civil_War_overview_map" {...ext}>
                    خريطة الحرب السورية في ويكيبيديا
                </a>{' '}
                (
                <a href="https://creativecommons.org/licenses/by-sa/4.0/" {...ext}>
                    <bdi>CC BY-SA 4.0</bdi>
                </a>
                ) مع تعديلات يومية من المصادر المذكورة، وتُتاح بيانات السيطرة المشتقّة منها بالرخصة نفسها. أما الحدود فمن{' '}
                <a href="https://www.geoboundaries.org/" {...ext}>
                    <bdi>geoBoundaries</bdi>
                </a>{' '}
                (<bdi>ODbL</bdi> و<bdi>CC BY 3.0 IGO</bdi>)، والأنهار من{' '}
                <a href="https://www.naturalearthdata.com/" {...ext}>
                    <bdi>Natural Earth</bdi>
                </a>{' '}
                (ملكية عامة). خطوط الجبهة تقريبية، والتوقيت من سلسلة الجيش العربي السوري حيثما توفّر.
            </p>
            <h3>التضاريس</h3>
            <p>
                التضاريس من بيانات الارتفاع التي نشرتها <bdi>Mapzen</bdi> على{' '}
                <a href="https://registry.opendata.aws/terrain-tiles/" {...ext}>
                    <bdi>AWS Open Data</bdi>
                </a>
                ، والارتفاعات فيها مكبَّرة <bdi className="num">7</bdi> أضعاف لتبدو واضحة. نصّ الإسناد المطلوب:
            </p>
            <ul className="about__attribution" lang="en" dir="ltr">
                {TERRAIN_ATTRIBUTION.map((line) => (
                    <li key={line}>{line}</li>
                ))}
            </ul>
            <h3>المجسّمات والطاولة وأنواع الخطّ</h3>
            <p>
                صُنعت المجسّمات كلّها لهذه الصفحة في برنامج <bdi>Blender</bdi>، وكذلك غرفة العمليات حول الطاولة وإضاءتها. خشب
                الطاولة وأسطح الغرفة (البلاط والجدران والمعدن وأكياس الرمل) من{' '}
                <a href="https://polyhaven.com" {...ext}>
                    <bdi>Poly Haven</bdi>
                </a>{' '}
                (<bdi>CC0</bdi>). الخطوط: <bdi>Noto Kufi Arabic</bdi> و<bdi>Almarai</bdi>، كلاهما برخصة <bdi>SIL OFL 1.1</bdi>.
            </p>
        </div>
    );
}
