import { format } from 'date-fns';

// Shared across WatchedDateOptions, QuickWatchedDateModal, and ReviewModal.
//
// IMPORTANT: `WatchedDateSelection.date` is always a plain yyyy-MM-dd string —
// that's what the UI operates on (the calendar picks a day, never a time).
// The backend stores a zone-less datetime (LocalDateTime / MySQL datetime(6)),
// so the wire format is local wall-clock time with NO "Z" and no UTC conversion:
// "2026-10-04T18:30:00". The two conversion helpers below
// (`resolveWatchedAtTimestamp` / `toUiDate`) are the only places that string
// should appear on the frontend: right at the API boundary, in both directions.

export type WatchedDateOption = 'today' | 'release' | 'other' | 'unknown';

export interface WatchedDateSelection {
    option: WatchedDateOption;
    /** Plain UI date (yyyy-MM-dd), or null when option === 'unknown'. Never a timestamp. */
    date: string | null;
}

// Local calendar day. toISOString() is UTC, which is "yesterday" for part of every
// local day east of UTC (e.g. 00:00-05:30 in IST). Never use it for wall-clock values.
export const todayIso = (): string => format(new Date(), 'yyyy-MM-dd');

/** Default selection to open a "when did you watch this?" prompt with. */
export const defaultWatchedSelection = (): WatchedDateSelection => ({
    option: 'today',
    date: todayIso(),
});

const WALL_CLOCK_FORMAT = "yyyy-MM-dd'T'HH:mm:ss";

/**
 * Turn a UI selection into the zone-less local datetime the backend stores
 * (LocalDateTime, no "Z"). Call this right when building a request body/param —
 * never store its result back into a WatchedDateSelection.
 *
 * - 'today': current local time to the second (matches "Just now").
 * - 'release' / 'other': only a day is known, so it's anchored to 00:00:00 of
 *   that date — there's no time-of-day input in the UI.
 * - 'unknown' (date === null): stays null.
 */
export const resolveWatchedAtTimestamp = (selection: WatchedDateSelection): string | null => {
    if (selection.date === null) return null;
    if (selection.option === 'today') return format(new Date(), WALL_CLOCK_FORMAT);
    return `${selection.date}T00:00:00`;
};

/**
 * The inverse: pull the UI-facing date back out of a stored wall-clock timestamp.
 * The value has no zone, so the day is simply the part before the "T" — no Date parsing involved.
 */
export const toUiDate = (timestamp: string): string => timestamp.split('T')[0];

/**
 * "Other date" with no day picked yet has date === null, which resolveWatchedAtTimestamp
 * would silently turn into "unknown date". Callers must block confirm/save until this is true.
 */
export const isSelectionComplete = (selection: WatchedDateSelection): boolean =>
    selection.option !== 'other' || selection.date !== null;

/** Build the selection that matches an entity's current watched state, for pre-filling an edit. */
export const selectionFromWatchedAt = (
    isWatched: boolean,
    watchedAt: string | null
): WatchedDateSelection => {
    if (watchedAt) return { option: 'other', date: toUiDate(watchedAt) };
    if (isWatched) return { option: 'unknown', date: null };
    return defaultWatchedSelection();
};