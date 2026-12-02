import React, { useState } from 'react';
import styles from './MiniCalendar.module.css';

interface MiniCalendarProps {
    value: string | null; // yyyy-mm-dd
    onChange: (date: string) => void;
    maxDate?: string; // yyyy-mm-dd — dates after this are disabled (e.g. today)
    minDate?: string;
}

const WEEKDAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

const toIso = (date: Date): string => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
};

const parseIso = (iso: string): Date => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
};

const isSameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

const MiniCalendar: React.FC<MiniCalendarProps> = ({ value, onChange, maxDate, minDate }) => {
    const selectedDate = value ? parseIso(value) : null;
    const [viewDate, setViewDate] = useState<Date>(selectedDate ?? new Date());

    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();

    const firstOfMonth = new Date(year, month, 1);
    const startWeekday = firstOfMonth.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const maxD = maxDate ? parseIso(maxDate) : null;
    const minD = minDate ? parseIso(minDate) : null;

    const cells: (Date | null)[] = [];
    for (let i = 0; i < startWeekday; i++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day++) cells.push(new Date(year, month, day));

    const isDisabled = (d: Date) => (!!maxD && d > maxD) || (!!minD && d < minD);

    const goToPrevMonth = () => setViewDate(new Date(year, month - 1, 1));
    const goToNextMonth = () => setViewDate(new Date(year, month + 1, 1));

    const nextMonthDisabled = !!maxD && year === maxD.getFullYear() && month >= maxD.getMonth();
    const monthLabel = viewDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

    return (
        <div className={styles.calendar}>
            <div className={styles.calendarHeader}>
                <button type="button" className={styles.navBtn} onClick={goToPrevMonth} aria-label="Previous month">
                    ‹
                </button>
                <span className={styles.monthLabel}>{monthLabel}</span>
                <button
                    type="button"
                    className={styles.navBtn}
                    onClick={goToNextMonth}
                    disabled={nextMonthDisabled}
                    aria-label="Next month"
                >
                    ›
                </button>
            </div>

            <div className={styles.weekdayRow}>
                {WEEKDAY_LABELS.map((w, i) => (
                    <span key={i} className={styles.weekdayLabel}>{w}</span>
                ))}
            </div>

            <div className={styles.daysGrid}>
                {cells.map((d, i) => {
                    if (!d) return <span key={i} className={styles.dayCellEmpty} />;
                    const disabled = isDisabled(d);
                    const selected = !!selectedDate && isSameDay(d, selectedDate);
                    const isToday = isSameDay(d, new Date());
                    return (
                        <button
                            key={i}
                            type="button"
                            disabled={disabled}
                            className={`${styles.dayCell} ${selected ? styles.daySelected : ''} ${isToday && !selected ? styles.dayToday : ''}`}
                            onClick={() => onChange(toIso(d))}
                        >
                            {d.getDate()}
                        </button>
                    );
                })}
            </div>
        </div>
    );
};

export default MiniCalendar;