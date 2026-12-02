import { useCallback, useRef, useState } from 'react';
import type { WatchedDateSelection } from '@/components/common/QuickWatchedDateModal/WatchedDate';

export interface PendingWatchedDateAction {
    /** Overrides the modal's default "When did you watch this?" heading. */
    heading?: string;
    /** Pre-fills the modal, e.g. with an entity's existing watchedAt when editing. */
    initialSelection?: WatchedDateSelection;
    /** Runs once the user confirms a date. Should perform the actual save (API call + state commit). */
    apply: (selection: WatchedDateSelection) => void | Promise<void>;
    /** Runs if the user cancels/dismisses without picking a date. Should undo any optimistic UI change. */
    revert?: () => void;
}

/**
 * Centralizes the "optimistic update -> quick date popup -> commit or rollback" pattern
 * shared by the like button, rating stars, and watch toggle for Movie/Episode (and,
 * later, Series/Season). One instance of this hook per entity page; one QuickWatchedDateModal
 * driven by it.
 */
export function useWatchedDateGate() {
    const [isOpen, setIsOpen] = useState(false);
    const [heading, setHeading] = useState<string | undefined>(undefined);
    const [initialSelection, setInitialSelection] = useState<WatchedDateSelection | undefined>(undefined);
    const pendingRef = useRef<PendingWatchedDateAction | null>(null);

    const requestDate = useCallback((action: PendingWatchedDateAction) => {
        pendingRef.current = action;
        setHeading(action.heading);
        setInitialSelection(action.initialSelection);
        setIsOpen(true);
    }, []);

    const confirm = useCallback(async (selection: WatchedDateSelection) => {
        const action = pendingRef.current;
        pendingRef.current = null;
        setIsOpen(false);
        if (action) await action.apply(selection);
    }, []);

    const cancel = useCallback(() => {
        const action = pendingRef.current;
        pendingRef.current = null;
        setIsOpen(false);
        action?.revert?.();
    }, []);

    return { isOpen, heading, initialSelection, requestDate, confirm, cancel };
}