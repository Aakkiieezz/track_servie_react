import React, { useState, useEffect } from 'react';
import WatchedDateOptions from './WatchedDateOptions/WatchedDateOptions';
import type { WatchedDateSelection } from '@/components/common/QuickWatchedDateModal/WatchedDate';
import { defaultWatchedSelection, isSelectionComplete } from '@/components/common/QuickWatchedDateModal/WatchedDate';
import styles from './QuickWatchedDateModal.module.css';

interface QuickWatchedDateModalProps {
    isOpen: boolean;
    title: string;
    releaseDate?: string | null;
    /** "When did you watch this?" for a new interaction, "Edit watched date" for the entity-page edit control, etc. */
    heading?: string;
    initialSelection?: WatchedDateSelection;
    onConfirm: (selection: WatchedDateSelection) => void | Promise<void>;
    onCancel: () => void;
}

// Same header/body/footer structure and CSS tokens as ReviewModal, just a
// smaller card — this is the same 4-option choice, triggered from a
// like/rating/watch tap (or the edit-date control) instead of the review flow.
const QuickWatchedDateModal: React.FC<QuickWatchedDateModalProps> = ({
    isOpen,
    title,
    releaseDate,
    heading = 'When did you watch this?',
    initialSelection,
    onConfirm,
    onCancel,
}) => {
    const [selection, setSelection] = useState<WatchedDateSelection>(initialSelection ?? defaultWatchedSelection());
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (isOpen)
            setSelection(initialSelection ?? defaultWatchedSelection());
    }, [isOpen, initialSelection]);

    if (!isOpen)
        return null;

    const requestCancel = () => {
        if (!saving)
            onCancel();
    };

    const handleOverlayClick = (e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget)
            requestCancel();
    };

    const handleConfirm = async () => {
        if (saving)
            return;
        setSaving(true);
        try {
            await onConfirm(selection);
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className={styles.backdrop} onClick={handleOverlayClick}>
            <div
                className={styles.modal}
                onClick={(e) => e.stopPropagation()}
            >
                <div className={styles.header}>
                    <h5 className={styles.title}>{title}</h5>
                    <button className={styles.closeBtn} onClick={requestCancel}>×</button>
                </div>

                <div className={styles.body}>
                    <p className={styles.fieldLabel}>{heading}</p>

                    <WatchedDateOptions
                        value={selection}
                        onChange={setSelection}
                        releaseDate={releaseDate}
                        compact
                    />
                </div>

                <div className={styles.footer}>
                    <button className={styles.cancelBtn} onClick={requestCancel} disabled={saving}>
                        Cancel
                    </button>
                    <button
                        className={styles.confirmBtn}
                        onClick={handleConfirm}
                        disabled={saving || !isSelectionComplete(selection)}
                    >
                        {saving ? 'Saving…' : 'Confirm'}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default QuickWatchedDateModal;