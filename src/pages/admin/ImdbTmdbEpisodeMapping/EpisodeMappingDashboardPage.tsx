import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import {
    fetchMappingDashboard,
    processEpisodeMappings,
    type DashboardItem,
    type DashboardResponse
} from '@/services/episodeMappingService';

import styles from './EpisodeMappingDashboardPage.module.css';

const PAGE_SIZE = 20;

export default function EpisodeMappingDashboardPage() {
    const navigate = useNavigate();

    const [data, setData] = useState<DashboardResponse | null>(null);
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(0);
    const [sort, setSort] = useState('unresolved');
    const [direction, setDirection] = useState<'asc' | 'desc'>('desc');
    // const [strategy, setStrategy] = useState<MappingStrategy>('TITLE_BASED');

    const [loading, setLoading] = useState(false);
    const [processingId, setProcessingId] = useState<number | null>(null);
    const [error, setError] = useState('');

    const loadDashboard = useCallback(async () => {
        setLoading(true);
        setError('');

        try {
            const response = await fetchMappingDashboard({
                search,
                page,
                size: PAGE_SIZE,
                sort,
                direction,
            });

            setData(response);
        } catch {
            setError('Could not load the episode mapping dashboard.');
        } finally {
            setLoading(false);
        }
    }, [search, page, sort, direction]);

    useEffect(() => {
        void loadDashboard();
    }, [loadDashboard]);

    function toggleSort(column: string) {
        if (sort === column) {
            setDirection((current) =>
                current === 'asc' ? 'desc' : 'asc'
            );
        } else {
            setSort(column);
            setDirection('desc');
        }

        setPage(0);
    }

    function openPreview(item: DashboardItem) {
        navigate(
            `/admin/episode-mapping-preview?tmdbId=${item.tmdbId}`
        );
    }

    async function processSeries(item: DashboardItem) {
        const confirmed = window.confirm(
            `Run automatic reconciliation for "${item.title}"? ` +
            'This combines title-based and positional matching, generates proposals, ' +
            'and does not apply them automatically.'
        );

        if (!confirmed) return;

        setProcessingId(item.tmdbId);
        setError('');

        try {
            const result = await processEpisodeMappings(item.tmdbId);

            if (result.status === 'FAILED') {
                setError(`Processing failed for ${item.title}: ` + (result.errorMessage ?? 'Unknown error'));
                await loadDashboard();
                return;
            }

            await loadDashboard();

            navigate(`/admin/episode-mapping-preview?tmdbId=${item.tmdbId}`);
        } catch {
            setError(`Could not process "${item.title}".`);
        } finally {
            setProcessingId(null);
        }
    }

    const summary = data?.summary;

    return (
        <main className={styles.page}>
            <header className={styles.header}>
                <div>
                    <h1>Episode IMDb Mapping</h1>
                    <p>
                        Review series coverage, run reconciliation, and
                        approve proposed episode mappings.
                    </p>
                </div>
            </header>

            {error && (
                <div className={styles.error} role="alert">
                    {error}
                </div>
            )}

            <section className={styles.kpis}>
                <Kpi label="Series" value={summary?.seriesCount} />
                <Kpi label="Episodes" value={summary?.totalEpisodes} />
                <Kpi label="Mapped" value={summary?.mapped} />
                <Kpi label="Unresolved" value={summary?.unresolved} />
                <Kpi label="Verified" value={summary?.verified} />
                <Kpi
                    label="Pending verification"
                    value={summary?.pendingVerification}
                />
            </section>

            <section className={styles.toolbar}>
                <input
                    className={styles.search}
                    value={search}
                    onChange={(event) => {
                        setSearch(event.target.value);
                        setPage(0);
                    }}
                    placeholder="Search title, TMDB ID, or IMDb ID..."
                    aria-label="Search series"
                />

                <button
                    type="button"
                    onClick={() => void loadDashboard()}
                    disabled={loading}
                >
                    Refresh
                </button>
            </section>

            <div className={styles.tableWrap}>
                <table className={styles.table}>
                    <thead>
                        <tr>
                            <th>
                                <SortButton
                                    label="Series"
                                    onClick={() => toggleSort('title')}
                                />
                            </th>
                            <th>
                                <SortButton
                                    label="Episodes"
                                    onClick={() => toggleSort('totalEpisodes')}
                                />
                            </th>
                            <th>
                                <SortButton
                                    label="Mapped"
                                    onClick={() => toggleSort('mapped')}
                                />
                            </th>
                            <th>
                                <SortButton
                                    label="Unresolved"
                                    onClick={() => toggleSort('unresolved')}
                                />
                            </th>
                            <th>
                                <SortButton
                                    label="Verified"
                                    onClick={() => toggleSort('verified')}
                                />
                            </th>
                            <th>Pending</th>
                            <th>Processing</th>
                            <th>Actions</th>
                        </tr>
                    </thead>

                    <tbody>
                        {loading && (
                            <tr>
                                <td colSpan={8}>Loading series...</td>
                            </tr>
                        )}

                        {!loading && data?.items.length === 0 && (
                            <tr>
                                <td colSpan={8}>No matching series found.</td>
                            </tr>
                        )}

                        {!loading && data?.items.map((item) => (
                            <tr key={item.tmdbId}>
                                <td>
                                    <strong>{item.title}</strong>
                                    <small className={styles.subtext}>
                                        TMDB {item.tmdbId}
                                        {item.imdbId
                                            ? ` · ${item.imdbId}`
                                            : ''}
                                    </small>
                                </td>

                                <td>{item.totalEpisodes}</td>
                                <td>{item.mapped}</td>
                                <td>{item.unresolved}</td>
                                <td>{item.verified}</td>
                                <td>{item.pendingVerification}</td>

                                <td>
                                    <Status status={item.processingStatus} />
                                    {item.lastProcessedAt && (
                                        <small className={styles.subtext}>
                                            {new Date(
                                                item.lastProcessedAt
                                            ).toLocaleString()}
                                        </small>
                                    )}
                                </td>

                                <td>
                                    <div className={styles.actions}>
                                        <button
                                            type="button"
                                            onClick={() => openPreview(item)}
                                        >
                                            Review
                                        </button>

                                        <button
                                            type="button"
                                            disabled={
                                                processingId !== null ||
                                                item.processingStatus ===
                                                'RUNNING'
                                            }
                                            onClick={() =>
                                                void processSeries(item)
                                            }
                                        >
                                            {processingId === item.tmdbId
                                                ? 'Processing...'
                                                : item.processingStatus ===
                                                    'NEVER_PROCESSED'
                                                    ? 'Process'
                                                    : 'Reprocess'}
                                        </button>
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <footer className={styles.pagination}>
                <span>
                    {data
                        ? `${data.totalItems} series · Page ${data.totalPages === 0 ? 0 : page + 1
                        } of ${data.totalPages}`
                        : ''}
                </span>

                <div>
                    <button
                        type="button"
                        disabled={page <= 0 || loading}
                        onClick={() => setPage((value) => value - 1)}
                    >
                        Previous
                    </button>

                    <button
                        type="button"
                        disabled={
                            !data ||
                            page + 1 >= data.totalPages ||
                            loading
                        }
                        onClick={() => setPage((value) => value + 1)}
                    >
                        Next
                    </button>
                </div>
            </footer>
        </main>
    );
}

function Kpi({
    label,
    value,
}: {
    label: string;
    value: number | undefined;
}) {
    return (
        <div className={styles.kpi}>
            <span>{label}</span>
            <strong>
                {value === undefined ? '—' : value.toLocaleString()}
            </strong>
        </div>
    );
}

function SortButton({
    label,
    onClick,
}: {
    label: string;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            className={styles.sortButton}
            onClick={onClick}
        >
            {label}
        </button>
    );
}

function Status({ status }: { status?: string | null }) {
    const label = (status ?? 'UNKNOWN')
        .replace(/_/g, ' ')
        .toLowerCase();

    return (
        <span className={styles.status} data-status={status ?? 'UNKNOWN'}>
            {label}
        </span>
    );
}