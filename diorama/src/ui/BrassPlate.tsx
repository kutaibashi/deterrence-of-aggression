// The brass plate: day, weekday, date and hour of the step on show, with the share liberated so far.
// Numbers and Arabic are set in the display face (its own digits). Screen readers hear the same in the live line.
import type { GeoDay, GeoStep } from '../data/types';
import { formatDateAr, hourOf, percent } from './format';

export function BrassPlate({ day, step, total }: { day: GeoDay; step: GeoStep; total: number }) {
    return (
        <div className="plate" data-testid="plate">
            <p className="plate__day">
                اليوم <bdi className="num">{day.day}</bdi> <span className="plate__of">من {total} يوماً</span>
            </p>
            <p className="plate__date">
                {day.weekdayAr} <bdi className="num">{formatDateAr(day.date)}</bdi>
            </p>
            <p className={step.time ? 'plate__hour num' : 'plate__hour plate__hour--text'}>
                <bdi>{hourOf(step.time)}</bdi>
            </p>
            <p className="plate__share">
                المحرَّر نحو <bdi className="num">{percent(step.share)}</bdi> من سوريا
            </p>
        </div>
    );
}
