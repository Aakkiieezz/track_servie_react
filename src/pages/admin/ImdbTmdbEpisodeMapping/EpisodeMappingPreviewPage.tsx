import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import {
    applyApprovedMappings,
    fetchEpisodeMappingPreview,
    verifyEpisodeFromTmdb,
    verifyEpisodesManually,
    verifyAllPendingManually,
    type MappingProposal,
    type ReconciliationPreview,
} from '@/services/episodeMappingService';


import styles from './EpisodeMappingPreviewPage.module.css';

type DisplayMapping = MappingProposal & {
    displayStatus:
    | 'UNMAPPED'
    | 'PENDING'
    | 'VERIFIED_TMDB'
    | 'VERIFIED_MANUAL';
};

const EpisodeMappingPreviewPage: React.FC = () => {
    const [searchParams] = useSearchParams();
    const [tmdbId, setTmdbId] = useState(searchParams.get('tmdbId') ?? '');
    const [preview, setPreview] = useState<ReconciliationPreview | null>(null);
    // const [hideVerified, setHideVerified] = useState(true);
    const [selectedEpisodeIds, setSelectedEpisodeIds] = useState<Set<string>>(new Set());
    const [loading, setLoading] = useState(false);
    const [applying, setApplying] = useState(false);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const [verifyingEpisodeId, setVerifyingEpisodeId] = useState<string | null>(null);

    const [statusFilter, setStatusFilter] = useState('ALL');
    const [seasonFilter, setSeasonFilter] = useState('ALL');
    const [confidenceFilter, setConfidenceFilter] = useState('ALL');
    const [evidenceFilter, setEvidenceFilter] = useState('ALL');

    const [verifyingManually, setVerifyingManually] = useState(false);
    const [verifyingAllPending, setVerifyingAllPending] = useState(false);

    const allMappings: DisplayMapping[] = preview
        ? [
            ...preview.proposals.map((mapping) => ({
                ...mapping,
                displayStatus: 'UNMAPPED' as const,
            })),
            ...(preview.pendingMappings ?? []).map((mapping) => ({
                ...mapping,
                displayStatus: 'PENDING' as const,
            })),
            ...(preview.verifiedMappings ?? []).map((mapping) => ({
                ...mapping,
                displayStatus:
                    mapping.matchStatus === 'VERIFIED_MANUAL'
                        ? 'VERIFIED_MANUAL' as const
                        : 'VERIFIED_TMDB' as const,
            })),
        ]
        : [];

    const availableSeasons = [
        ...new Set(
            allMappings.map((mapping) => mapping.tmdbSeasonNo)
        ),
    ].sort((a, b) => a - b);

    const visibleMappings = allMappings.filter((mapping) => {
        if (statusFilter !== 'ALL'
            && mapping.displayStatus !== statusFilter)
            return false;

        if (seasonFilter !== 'ALL'
            && mapping.tmdbSeasonNo !== Number(seasonFilter))
            return false;

        if (confidenceFilter !== 'ALL'
            && (mapping.confidence ?? 'LOW') !== confidenceFilter)
            return false;

        if (evidenceFilter !== 'ALL') {
            const tags = (mapping.matchTags ?? []).map((tag) => tag.trim().toUpperCase());

            if (evidenceFilter === 'TITLE' &&
                !tags.some((tag) => tag.includes('TITLE')))
                return false;

            if (evidenceFilter === 'FREQUENCY_MATCH' &&
                !tags.includes('FREQUENCY_MATCH'))
                return false;

            if (evidenceFilter === 'POSITIONAL' &&
                !tags.some((tag) => tag.includes('POSITIONAL')))
                return false;

            if (evidenceFilter === 'POSITIONAL_ONLY' &&
                !tags.includes('POSITIONAL_ONLY'))
                return false;

            if (evidenceFilter === 'POSITIONAL_TITLE_PATTERN' &&
                !tags.includes('POSITIONAL_TITLE_PATTERN'))
                return false;
        }

        return true;
    });

    const isSelectable = (proposal: DisplayMapping): boolean => {
        if (proposal.displayStatus === 'VERIFIED_TMDB' ||
            proposal.displayStatus === 'VERIFIED_MANUAL')
            return false;

        if (proposal.displayStatus === 'PENDING')
            return true;

        return proposal.displayStatus === 'UNMAPPED' &&
            Boolean(proposal.imdbId);
    };

    const selectableVisibleMappings = visibleMappings.filter(isSelectable);

    const allVisibleSelected =
        selectableVisibleMappings.length > 0 &&
        selectableVisibleMappings.every((mapping) => selectedEpisodeIds.has(mapping.episodeId));

    function toggleSelectAllVisible(checked: boolean) {
        setSelectedEpisodeIds((current) => {
            const next = new Set(current);

            selectableVisibleMappings.forEach((mapping) => {
                if (checked)
                    next.add(mapping.episodeId);
                else
                    next.delete(mapping.episodeId);
            });

            return next;
        });
    }

    async function loadPreview() {
        const id = Number(tmdbId.trim());

        if (!tmdbId.trim() || !Number.isSafeInteger(id) || id <= 0) {
            setError('Please enter a valid TMDB series ID.');
            setPreview(null);
            return;
        }

        setLoading(true);
        setError('');
        setMessage('');
        setSelectedEpisodeIds(new Set());

        try {
            const result = await fetchEpisodeMappingPreview(id);
            setPreview(result);
        } catch (err) {
            console.error('Failed to fetch episode mapping preview:', err);
            setError('Failed to load preview. Please check the TMDB ID and try again.');
            setPreview(null);
        } finally {
            setLoading(false);
        }
    }

    async function handleVerifyAllPendingManually() {
        if (!preview) return;

        const pendingCount = (preview.pendingMappings ?? []).length;

        if (pendingCount === 0) {
            setMessage('There are no pending episodes to verify.');
            return;
        }

        const confirmed = window.confirm(
            `Manually verify all ${pendingCount} pending episode(s) in this series? ` +
            `This will change only their verification status. IMDb IDs and matching ` +
            `evidence will remain unchanged.`
        );

        if (!confirmed) return;

        setVerifyingAllPending(true);
        setError('');
        setMessage('');

        try {
            const result = await verifyAllPendingManually(preview.tmdbId);

            const refreshedPreview = await fetchEpisodeMappingPreview(preview.tmdbId);
            setPreview(refreshedPreview);
            setSelectedEpisodeIds(new Set());

            setMessage(
                `Series-level manual verification completed: ` +
                `${result.verifiedCount} episode(s) verified, ` +
                `${result.skippedCount} skipped.`
            );
        } catch (err) {
            console.error('Failed to verify all pending episodes:', err);
            setError('Series-level manual verification failed. Please try again.');
        } finally {
            setVerifyingAllPending(false);
        }
    }

    async function verifySelectedManually() {
        if (!preview || selectedEpisodeIds.size === 0) {
            setError('Select at least one pending episode.');
            return;
        }

        const pendingEpisodeIds = allMappings
            .filter(
                (mapping) =>
                    selectedEpisodeIds.has(mapping.episodeId) &&
                    mapping.displayStatus === 'PENDING'
            )
            .map((mapping) => mapping.episodeId);

        if (pendingEpisodeIds.length === 0) {
            setError('No pending episodes are selected.');
            return;
        }

        const confirmed = window.confirm(
            `Manually verify ${pendingEpisodeIds.length} selected pending episode(s)? ` +
            `Their IMDb IDs and matching evidence will remain unchanged.`
        );

        if (!confirmed) return;

        setVerifyingManually(true);
        setError('');
        setMessage('');

        try {
            const result = await verifyEpisodesManually(pendingEpisodeIds);

            const refreshedPreview = await fetchEpisodeMappingPreview(preview.tmdbId);
            setPreview(refreshedPreview);
            setSelectedEpisodeIds(new Set());

            setMessage(
                `Manually verified ${result.verifiedCount} episode(s). ` +
                `${result.skippedCount} skipped because they were no longer pending.`
            );
        } catch (err) {
            console.error('Failed to manually verify selected episodes:', err);
            setError('Manual verification failed. Please reload the preview and try again.');
        } finally {
            setVerifyingManually(false);
        }
    }

    async function handleVerifyEpisode(episodeId: string) {
        if (!preview || verifyingEpisodeId) return;

        setVerifyingEpisodeId(episodeId);
        setError('');
        setMessage('');

        try {
            const result = await verifyEpisodeFromTmdb(episodeId);

            // Refresh preview to get the latest verification status.
            const refreshedPreview = await fetchEpisodeMappingPreview(preview.tmdbId);
            setPreview(refreshedPreview);

            if (result.status === 'VERIFIED_TMDB') {
                setMessage(result.message);

                setSelectedEpisodeIds((current) => {
                    const next = new Set(current);
                    next.delete(episodeId);
                    return next;
                });
            } else if (result.message?.toLowerCase().includes('does not have an imdb id'))
                setError(`Cannot verify this episode because TMDB does not have an IMDb ID. Existing IMDb ID: ${result.previousImdbId ?? 'None'}. The existing mapping was not changed.`);
            else if (result.previousImdbId?.trim() !== result.currentImdbId?.trim())
                setError(`IMDb ID mismatch. Existing IMDb ID: ${result.previousImdbId ?? 'None'}. TMDB IMDb ID: ${result.currentImdbId ?? 'None'}. The existing mapping was not changed.`);
            else
                setMessage(result.message);

        } catch (err) {
            console.error('Failed to verify episode against TMDB:', err);
            setError('Episode verification failed. Please check the episode and try again.');
        } finally {
            setVerifyingEpisodeId(null);
        }
    }

    const handlePreview = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        await loadPreview();
    };

    function toggleProposal(episodeId: string, checked: boolean) {
        setSelectedEpisodeIds((current) => {
            const next = new Set(current);
            if (checked)
                next.add(episodeId);
            else
                next.delete(episodeId);
            return next;
        });
    }

    async function approveSelectedMappings() {
        if (!preview || selectedEpisodeIds.size === 0) {
            setError('Select at least one proposal to approve.');
            return;
        }

        const approved = preview.proposals.filter(
            (proposal) =>
                selectedEpisodeIds.has(proposal.episodeId) &&
                Boolean(proposal.imdbId) &&
                !proposal.verified
        );

        if (approved.length === 0) {
            setError('No eligible proposals are selected.');
            return;
        }

        const confirmed = window.confirm(`Apply ${approved.length} selected episode mapping(s)?`);

        if (!confirmed) return;

        setApplying(true);
        setError('');
        setMessage('');

        try {
            const result = await applyApprovedMappings(preview.tmdbId, approved);

            setMessage(`Applied ${result.appliedCount} mapping(s).`);

            await loadPreview();
        } catch (err) {
            console.error('Failed to apply episode mappings:', err);
            setError(
                'Applying mappings failed. Reload the preview and check whether ' +
                'the selected mappings have changed or become verified.'
            );
        } finally {
            setApplying(false);
        }
    }

    const selectedMappings = allMappings.filter((mapping) =>
        selectedEpisodeIds.has(mapping.episodeId)
    );

    const selectedProposalCount = selectedMappings.filter(
        (mapping) => mapping.displayStatus === 'UNMAPPED' && Boolean(mapping.imdbId)
    ).length;

    const selectedPendingCount = selectedMappings.filter(
        (mapping) => mapping.displayStatus === 'PENDING'
    ).length;

    const getMatchTagLabel = (tag: string): string => {
    switch (tag) {
        case 'POSITIONAL':
            return 'Position Match';

        case 'POSITIONAL_ONLY':
            return 'Position Only';

        case 'POSITIONAL_TITLE_PATTERN':
            return 'Title Number Confirmed';

        case 'EXACT_TITLE':
            return 'Exact Title';

        case 'DUPLICATE_TITLE_FOUND':
            return 'Duplicate Title';

        case 'TITLE_ALMOST_MATCHED':
            return 'Almost Matched';

        default:
            return tag;
    }
};

    return (
        <main className={styles.page}>
            <header className={styles.header}>
                <h1>Episode Mapping Preview</h1>
                <p>Preview and approve proposed TMDB-to-IMDb episode mappings.</p>
            </header>

            <form className={styles.searchForm} onSubmit={handlePreview}>
                <div className={styles.field}>
                    <label htmlFor="tmdbId">TMDB series ID</label>
                    <input
                        id="tmdbId"
                        type="number"
                        min="1"
                        step="1"
                        value={tmdbId}
                        onChange={(event) => setTmdbId(event.target.value)}
                        placeholder="Enter TMDB series ID"
                        required
                    />
                </div>

                <button type="submit" disabled={loading || applying}>
                    {loading ? 'Loading...' : 'Preview Mappings'}
                </button>
            </form>

            {error && (
                <div className={styles.error} role="alert">
                    {error}
                </div>
            )}

            {message && (
                <p className={styles.status} role="status">
                    {message}
                </p>
            )}

            {loading && (
                <p className={styles.status}>
                    Fetching reconciliation preview...
                </p>
            )}

            {preview && !loading && (
                <>
                    {/* Summary section */}
                    <section className={styles.summary}>
                        <div className={styles.summaryItem}>
                            <span>TMDB ID</span>
                            <strong>{preview.tmdbId}</strong>
                        </div>
                        <div className={styles.summaryItem}>
                            <span>TMDB Episodes</span>
                            <strong>{preview.tmdbEpisodeCount}</strong>
                        </div>
                        <div className={styles.summaryItem}>
                            <span>IMDb Episodes</span>
                            <strong>{preview.imdbEpisodeCount}</strong>
                        </div>
                        <div className={styles.summaryItem}>
                            <span>Proposals</span>
                            <strong>{preview.proposals.length}</strong>
                        </div>
                        <div className={styles.summaryItem}>
                            <span>Pending Mappings</span>
                            <strong>{(preview.pendingMappings ?? []).length}</strong>
                        </div>
                        <div className={styles.summaryItem}>
                            <span>Verified Mappings</span>
                            <strong>{(preview.verifiedMappings ?? []).length}</strong>
                        </div>
                        <div className={styles.summaryItem}>
                            <span>Diagnostics</span>
                            <strong>{preview.diagnostics.length}</strong>
                        </div>
                    </section>

                    <section className={styles.section}>
                        <h2>Episode Mappings ({visibleMappings.length})</h2>

                        {/* Filters section */}
                        <div className={styles.filters}>
                            <div className={styles.filterField}>
                                <label htmlFor="statusFilter">Status</label>
                                <select
                                    id="statusFilter"
                                    value={statusFilter}
                                    onChange={(event) => setStatusFilter(event.target.value)}
                                >
                                    <option value="ALL">All statuses</option>
                                    <option value="UNMAPPED">Unmapped proposals</option>
                                    <option value="PENDING">Pending</option>
                                    <option value="VERIFIED_TMDB">Verified by TMDB</option>
                                    <option value="VERIFIED_MANUAL">Verified manually</option>
                                </select>
                            </div>

                            <div className={styles.filterField}>
                                <label htmlFor="seasonFilter">Season</label>
                                <select
                                    id="seasonFilter"
                                    value={seasonFilter}
                                    onChange={(event) => setSeasonFilter(event.target.value)}
                                >
                                    <option value="ALL">All seasons</option>
                                    {availableSeasons.map((season) => (
                                        <option key={season} value={String(season)}>
                                            Season {season}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className={styles.filterField}>
                                <label htmlFor="confidenceFilter">Confidence</label>
                                <select
                                    id="confidenceFilter"
                                    value={confidenceFilter}
                                    onChange={(event) => setConfidenceFilter(event.target.value)}
                                >
                                    <option value="ALL">All confidence levels</option>
                                    <option value="HIGH">High</option>
                                    <option value="MEDIUM">Medium</option>
                                    <option value="LOW">Low</option>
                                </select>
                            </div>

                            <div className={styles.filterField}>
                                <label htmlFor="evidenceFilter">Match evidence</label>
                                <select
                                    id="evidenceFilter"
                                    value={evidenceFilter}
                                    onChange={(event) => setEvidenceFilter(event.target.value)}
                                >
                                    <option value="ALL">All evidence</option>
                                    <option value="TITLE">Title match</option>
                                    <option value="FREQUENCY_MATCH">Frequency Match</option>
                                    <option value="POSITIONAL">Positional match</option>
                                    <option value="POSITIONAL_ONLY">Positional only</option>
                                    <option value="POSITIONAL_TITLE_PATTERN">Positional title pattern</option>
                                </select>
                            </div>
                        </div>

                        {/* Series-level action */}
                        <div className={styles.seriesActions}>
                            <div>
                                <strong>Series-level action</strong>
                                <p>
                                    {(preview.pendingMappings ?? []).length} pending episode(s)
                                    in this series.
                                </p>
                            </div>

                            <button
                                type="button"
                                onClick={handleVerifyAllPendingManually}
                                disabled={
                                    verifyingAllPending ||
                                    verifyingManually ||
                                    applying ||
                                    loading ||
                                    (preview.pendingMappings ?? []).length === 0
                                }
                            >
                                {verifyingAllPending
                                    ? 'Verifying all pending...'
                                    : 'Verify All Pending Manually'}
                            </button>
                        </div>

                        {visibleMappings.length === 0 ? (
                            <p className={styles.empty}>
                                {allMappings.length === 0
                                    ? 'No mapping proposals or persisted mappings found.'
                                    : 'No mappings match the current filter.'}
                            </p>
                        ) : (
                            <div className={styles.tableWrapper}>
                                <table className={styles.table}>
                                    <thead>
                                        <tr>
                                            <th>
                                                <label className={styles.selectAllLabel}>
                                                    <input
                                                        type="checkbox"
                                                        checked={allVisibleSelected}
                                                        disabled={
                                                            selectableVisibleMappings.length === 0 ||
                                                            applying ||
                                                            verifyingManually
                                                        }
                                                        onChange={(event) =>
                                                            toggleSelectAllVisible(event.target.checked)
                                                        }
                                                    />
                                                    <span>Select all filtered</span>
                                                </label>
                                            </th>
                                            <th>Status</th>
                                            <th>Episode ID</th>
                                            <th>TMDB Title</th>
                                            <th>TMDB S/E</th>
                                            <th>Previous IMDb ID</th>
                                            <th>IMDb ID</th>
                                            <th>IMDb Title</th>
                                            <th>IMDb S/E</th>
                                            <th>Match Type</th>
                                            <th>Similarity</th>
                                            <th>Confidence</th>
                                            <th>Actions</th>
                                        </tr>
                                    </thead>

                                    <tbody>
                                        {visibleMappings.map((proposal) => {
                                            const sameSeasonEpisode =
                                                proposal.tmdbSeasonNo === proposal.imdbSeasonNo &&
                                                proposal.tmdbEpisodeNo === proposal.imdbEpisodeNo;

                                            const sameTitle =
                                                proposal.tmdbTitle?.trim().toLowerCase() ===
                                                proposal.imdbTitle?.trim().toLowerCase();

                                            const tmdbSE =
                                                `S${String(proposal.tmdbSeasonNo).padStart(2, '0')}` +
                                                `E${String(proposal.tmdbEpisodeNo).padStart(2, '0')}`;

                                            const imdbSE =
                                                `S${String(proposal.imdbSeasonNo).padStart(2, '0')}` +
                                                `E${String(proposal.imdbEpisodeNo).padStart(2, '0')}`;

                                            const matchTypes = proposal.matchTags?.length
                                                ? proposal.matchTags
                                                : [
                                                    ...(sameSeasonEpisode ? ['POSITIONAL'] : []),
                                                    ...(sameTitle ? ['TITLE'] : []),
                                                ];

                                            const selectable = isSelectable(proposal);

                                            return (
                                                <tr
                                                    key={`${proposal.episodeId}-${proposal.imdbId}-${proposal.displayStatus}`}
                                                >
                                                    <td>
                                                        {selectable ? (
                                                            <input
                                                                type="checkbox"
                                                                aria-label={`Select ${proposal.tmdbTitle}`}
                                                                checked={selectedEpisodeIds.has(proposal.episodeId)}
                                                                disabled={applying || verifyingManually || verifyingAllPending}
                                                                onChange={(event) =>
                                                                    toggleProposal(proposal.episodeId, event.target.checked)
                                                                }
                                                            />
                                                        ) : (
                                                            '—'
                                                        )}
                                                    </td>

                                                    <td>
                                                        {proposal.displayStatus === 'UNMAPPED' && 'Unmapped'}
                                                        {proposal.displayStatus === 'PENDING' && 'Pending'}
                                                        {proposal.displayStatus === 'VERIFIED_TMDB' && 'Verified (TMDB)'}
                                                        {proposal.displayStatus === 'VERIFIED_MANUAL' && 'Verified (Manual)'}
                                                    </td>

                                                    <td>{proposal.episodeId}</td>
                                                    <td>{proposal.tmdbTitle || '—'}</td>
                                                    <td>{tmdbSE}</td>
                                                    <td>{proposal.previousImdbId || '—'}</td>
                                                    <td>{proposal.imdbId || '—'}</td>

                                                    <td>
                                                        {sameTitle ? (
                                                            <span
                                                                className={`${styles.tag} ${styles.sameTag}`}
                                                            >
                                                                Same
                                                            </span>
                                                        ) : (
                                                            proposal.imdbTitle || '—'
                                                        )}
                                                    </td>

                                                    <td>
                                                        {sameSeasonEpisode ? (
                                                            <span className={styles.muted}>
                                                                Same
                                                            </span>
                                                        ) : (
                                                            imdbSE
                                                        )}
                                                    </td>

                                                    <td>
                                                        <div className={styles.matchTags}>
                                                            {matchTypes.length > 0 ? (
                                                                matchTypes.map((type) => (
                                                                    <span
                                                                        key={type}
                                                                        className={`${styles.tag} ${type.includes('POSITIONAL')
                                                                            ? styles.positionalTag
                                                                            : styles.titleTag}`}
                                                                    >
                                                                        {getMatchTagLabel(type)}
                                                                    </span>
                                                                ))
                                                            ) : (
                                                                <span className={styles.muted}>
                                                                    —
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>

                                                    <td>{proposal.similarityPercent}%</td>

                                                    <td>
                                                        {proposal.displayStatus === 'UNMAPPED' ? (
                                                            <div className={styles.matchTags}>
                                                                <span className={`${styles.tag} ${styles[`${proposal.confidence?.toLowerCase() ?? 'low'}Tag`]}`}>
                                                                    {proposal.confidence ?? 'LOW'}
                                                                </span>

                                                                {proposal.requiresReview && (
                                                                    <span className={styles.tag}>
                                                                        Review required
                                                                    </span>
                                                                )}
                                                            </div>
                                                        ) : (
                                                            <span className={styles.muted}>—</span>
                                                        )}
                                                    </td>

                                                    <td>
                                                        {proposal.displayStatus === 'PENDING' ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => handleVerifyEpisode(proposal.episodeId)}
                                                                disabled={
                                                                    Boolean(verifyingEpisodeId) ||
                                                                    verifyingManually ||
                                                                    verifyingAllPending ||
                                                                    applying ||
                                                                    loading
                                                                }
                                                            >
                                                                {verifyingEpisodeId === proposal.episodeId
                                                                    ? 'Verifying...'
                                                                    : 'Verify from TMDB'}
                                                            </button>
                                                        ) : proposal.displayStatus === 'VERIFIED_TMDB' ? (
                                                            <span className={styles.verifiedTag}>
                                                                Verified from TMDB
                                                            </span>
                                                        ) : proposal.displayStatus === 'VERIFIED_MANUAL' ? (
                                                            <span className={styles.verifiedTag}>
                                                                Manually verified
                                                            </span>
                                                        ) : (
                                                            <span className={styles.muted}>—</span>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}

                        <div className={styles.controls}>
                            <div className={styles.selectionInfo}>
                                <strong>{selectedEpisodeIds.size}</strong>
                                <span>episode(s) selected</span>
                                <span>
                                    ({selectedProposalCount} proposals, {selectedPendingCount} pending)
                                </span>
                            </div>

                            <div className={styles.actionButtons}>
                                <button
                                    type="button"
                                    onClick={approveSelectedMappings}
                                    disabled={
                                        applying ||
                                        loading ||
                                        verifyingManually ||
                                        selectedProposalCount === 0
                                    }
                                >
                                    {applying ? 'Applying...' : `Approve Selected (${selectedProposalCount})`}
                                </button>

                                <button
                                    type="button"
                                    onClick={verifySelectedManually}
                                    disabled={
                                        verifyingManually ||
                                        verifyingAllPending ||
                                        loading ||
                                        selectedPendingCount === 0
                                    }
                                >
                                    {verifyingManually
                                        ? 'Verifying...'
                                        : `Verify Manually (${selectedPendingCount})`}
                                </button>

                                <button
                                    type="button"
                                    className={styles.secondaryButton}
                                    onClick={() => setSelectedEpisodeIds(new Set())}
                                    disabled={selectedEpisodeIds.size === 0}
                                >
                                    Clear Selection
                                </button>
                            </div>
                        </div>

                    </section>

                    <section className={styles.section}>
                        <h2>Diagnostics ({preview.diagnostics.length})</h2>

                        {preview.diagnostics.length === 0 ? (
                            <p className={styles.empty}>
                                No diagnostics reported.
                            </p>
                        ) : (
                            <div className={styles.tableWrapper}>
                                <table className={styles.table}>
                                    <thead>
                                        <tr>
                                            <th>Title</th>
                                            <th>Type</th>
                                            <th>TMDB Occurrences</th>
                                            <th>IMDb Occurrences</th>
                                            <th>Message</th>
                                        </tr>
                                    </thead>

                                    <tbody>
                                        {preview.diagnostics.map((diagnostic, index) => (
                                            <tr
                                                key={`${diagnostic.type}-${diagnostic.title}-${index}`}
                                            >
                                                <td>{diagnostic.title || '—'}</td>
                                                <td>{diagnostic.type || '—'}</td>
                                                <td>{diagnostic.tmdbOccurrences}</td>
                                                <td>{diagnostic.imdbOccurrences}</td>
                                                <td className={styles.message}>
                                                    {diagnostic.message || '—'}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </section>
                </>
            )}
        </main>
    );
};

export default EpisodeMappingPreviewPage;
