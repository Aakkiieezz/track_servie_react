import React, { useState, useEffect } from 'react';
import type { WatchedDateSelection, WatchedDateOption } from '@/components/common/QuickWatchedDateModal/WatchedDate';
import { todayIso } from '@/components/common/QuickWatchedDateModal/WatchedDate';
import styles from './WatchedDateOptions.module.css';
import MiniCalendar from '../../MiniCalendar/MiniCalendar';

interface WatchedDateOptionsProps {
    value: WatchedDateSelection;
    onChange: (selection: WatchedDateSelection) => void;
    /** ISO release date for the entity. "Release date" is hidden when this is missing. */
    releaseDate?: string | null;
    /** Smaller footprint for the quick popup modal. */
    compact?: boolean;
    /**
     * 'stack' (default): vertical options column, calendar opens sideways —
     *   used by the quick popup, where the modal can grow to fit it.
     * 'row': horizontal pills, calendar opens as a small dropdown under
     *   "Other date" — used by ReviewModal, which has no room to grow.
     */
    layout?: 'stack' | 'row';
}

// Kept as a single source of truth so the popup, ReviewModal, and entity-page
// edit control can never drift out of sync with each other.
const WatchedDateOptions: React.FC<WatchedDateOptionsProps> = ({
    value,
    onChange,
    releaseDate,
    compact = false,
    layout = 'stack',
}) => {
    const today = todayIso();
    // Normalise to a plain day, and never offer a release date that is still in the future
    // (the calendar already blocks future days via maxDate).
    const releaseIso = releaseDate ? releaseDate.slice(0, 10) : null;
    const canUseRelease = !!releaseIso && releaseIso <= today;
    const isOtherSelected = value.option === 'other';

    // Calendar visibility is a pure UI concern, separate from the selected option:
    // picking a day auto-closes it; clicking the date pill again reopens it to change it.
    const [showCalendar, setShowCalendar] = useState(isOtherSelected && !value.date);

    // Selecting a different top-level option (Just now / Release / Unknown) always closes it.
    useEffect(() => {
        if (!isOtherSelected) setShowCalendar(false);
    }, [isOtherSelected]);

    const selectOption = (option: WatchedDateOption) => {
        switch (option) {
            case 'today':
                onChange({ option, date: today });
                break;
            case 'release':
                if (!releaseIso || !canUseRelease) return;
                onChange({ option, date: releaseIso });
                break;
            case 'other':
                if (isOtherSelected) {
                    // Already the active option — treat the click as "open/close to change the date"
                    setShowCalendar(prev => !prev);
                } else {
                    onChange({ option, date: null });
                    setShowCalendar(true);
                }
                break;
            case 'unknown':
                onChange({ option, date: null });
                break;
        }
    };

    const handlePickDate = (date: string) => {
        onChange({ option: 'other', date });
        setShowCalendar(false);
    };

    const otherDateLabel = isOtherSelected && value.date
        ? new Date(`${value.date}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
        : 'Other date';

    if (layout === 'row') {
        return (
            <div className={`${styles.rowWrapper} ${compact ? styles.compact : ''}`}>
                <button
                    type="button"
                    className={`${styles.optionBtn} ${value.option === 'today' ? styles.active : ''}`}
                    onClick={() => selectOption('today')}
                >
                    Just now
                </button>

                {canUseRelease && (
                    <button
                        type="button"
                        className={`${styles.optionBtn} ${value.option === 'release' ? styles.active : ''}`}
                        onClick={() => selectOption('release')}
                    >
                        Release date
                    </button>
                )}

                <div className={styles.otherWrapper}>
                    <button
                        type="button"
                        className={`${styles.optionBtn} ${isOtherSelected ? styles.active : ''}`}
                        onClick={() => selectOption('other')}
                    >
                        {otherDateLabel}
                    </button>

                    {showCalendar && (
                        <div className={styles.calendarDropdown}>
                            <MiniCalendar
                                value={isOtherSelected ? value.date : null}
                                onChange={handlePickDate}
                                maxDate={today}
                            />
                        </div>
                    )}
                </div>

                <button
                    type="button"
                    className={`${styles.optionBtn} ${value.option === 'unknown' ? styles.active : ''}`}
                    onClick={() => selectOption('unknown')}
                >
                    Unknown date
                </button>
            </div>
        );
    }

    // 'stack' layout — unchanged visual behavior (used by QuickWatchedDateModal)
    return (
        <div className={`${styles.wrapper} ${compact ? styles.compact : ''}`}>
            <div className={styles.optionsColumn}>
                <button
                    type="button"
                    className={`${styles.optionBtn} ${value.option === 'today' ? styles.active : ''}`}
                    onClick={() => selectOption('today')}
                >
                    Just now
                </button>

                {canUseRelease && (
                    <button
                        type="button"
                        className={`${styles.optionBtn} ${value.option === 'release' ? styles.active : ''}`}
                        onClick={() => selectOption('release')}
                    >
                        Release date
                    </button>
                )}

                <button
                    type="button"
                    className={`${styles.optionBtn} ${isOtherSelected ? styles.active : ''}`}
                    onClick={() => selectOption('other')}
                >
                    {otherDateLabel}
                </button>

                <button
                    type="button"
                    className={`${styles.optionBtn} ${value.option === 'unknown' ? styles.active : ''}`}
                    onClick={() => selectOption('unknown')}
                >
                    Unknown date
                </button>
            </div>

            <div className={`${styles.calendarPanel} ${showCalendar ? styles.calendarOpen : ''}`}>
                <MiniCalendar
                    value={isOtherSelected ? value.date : null}
                    onChange={handlePickDate}
                    maxDate={today}
                />
            </div>
        </div>
    );
};

export default WatchedDateOptions;