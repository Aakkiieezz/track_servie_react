import { Fragment, useEffect, useMemo, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import styles from './RatingsHeatmapModal.module.css';
import {
    LOW_VOTES,
    MAX_EPISODE_CELLS,
    RATING_RAMP,
    RATING_TOP,
    SOURCE_LABEL,
    binEpisodes,
    canShowFullGrid,
    coverage,
    episodeStats,
    episodesPassGate,
    isRated,
    passesGate,
    ratingColor,
    resolveSource,
    seasonStats,
    useEpisodeRatings,
    useSeasonRatings,
} from './UseRatings';
import type { EpisodeRating, SeasonRating, Source } from './UseRatings';

/* =========================================================================
   Props
   -------------------------------------------------------------------------
   Series page: <RatingsHeatmapModal isOpen onClose tmdbId title />
       - normal series  -> seasons x episodes grid
       - huge series    -> one square per season, tap a season for its episodes
   Season page: pass seasonNo -> episodes of that season only (binned if huge)

   Rating source: a TMDB | IMDb toggle. The modal shell owns the choice and works out
   which sources have enough data, so the views, the toggle and the legend always agree.
   ========================================================================= */

interface Props {
    isOpen: boolean;
    onClose: () => void;
    tmdbId: number;
    title: string;
    seasonNo?: number;
}

interface Info {
    heading: string;
    detail: string;
}

type Enabled = Record<Source, boolean>;

const HINT: Info = { heading: 'Ratings', detail: 'Hover or tap a square for details.' };

const fmt = (n: number) => n.toLocaleString();

const otherSource = (s: Source): Source => (s === 'imdb' ? 'tmdb' : 'imdb');

/** Both sources, the selected one first, so a hover doubles as a comparison. */
function episodeDetail(e: EpisodeRating, source: Source): string {
    const part = (src: Source) => {
        const { rating, votes } = episodeStats(e, src);
        return isRated(rating)
            ? `${SOURCE_LABEL[src]} ${rating} / 10 · ${fmt(votes ?? 0)} votes`
            : `${SOURCE_LABEL[src]} not rated`;
    };
    return `${part(source)} | ${part(otherSource(source))}`;
}

function seasonDetail(s: SeasonRating, source: Source, tail = ''): string {
    const part = (src: Source) => {
        const st = seasonStats(s, src);
        return isRated(st.average)
            ? `${SOURCE_LABEL[src]} avg ${st.average} · ${st.ratedCount} of ${s.episodeCount} rated · ${fmt(st.votes)} votes`
            : `${SOURCE_LABEL[src]} no ratings`;
    };
    return `${part(source)} | ${part(otherSource(source))}${tail}`;
}

/* =========================================================================
   Small building blocks
   ========================================================================= */

function Cell({
    value,
    faded,
    onActivate,
    label,
    children,
}: {
    value: number | null;
    faded?: boolean;
    onActivate: () => void;
    label: string;
    children?: ReactNode;
}) {
    const rated = isRated(value);
    const style = rated ? ({ '--c': ratingColor(value as number) } as CSSProperties) : undefined;
    return (
        <button
            type="button"
            className={`${styles.cell} ${rated ? '' : styles.unrated} ${faded ? styles.faded : ''}`}
            style={style}
            onMouseEnter={onActivate}
            onFocus={onActivate}
            onClick={onActivate}
            aria-label={label}
        >
            {children}
        </button>
    );
}

function InfoStrip({ info }: { info: Info }) {
    return (
        <div className={styles.info} aria-live="polite">
            <span className={styles.infoHeading}>{info.heading}</span>
            <span className={styles.infoDetail}>{info.detail}</span>
        </div>
    );
}

function Legend({ source }: { source: Source }) {
    return (
        <div className={styles.legend}>
            <span className={styles.legendItem}>
                5
                <span className={styles.ramp} style={{ background: RATING_RAMP }} />
                {RATING_TOP}+
            </span>
            <span className={styles.legendItem}>
                <span className={`${styles.swatch} ${styles.swatchUnrated}`} /> not rated
            </span>
            <span className={styles.legendItem}>
                <span className={`${styles.swatch} ${styles.swatchFaded}`} /> under {LOW_VOTES[source]} votes
            </span>
        </div>
    );
}

/** TMDB | IMDb switch. A source without enough data stays visible but disabled, with the reason on hover. */
function SourceToggle({
    value,
    enabled,
    onChange,
}: {
    value: Source;
    enabled: Enabled;
    onChange: (s: Source) => void;
}) {
    const options: Source[] = ['tmdb', 'imdb'];
    return (
        <div className={styles.segmented} role="radiogroup" aria-label="Rating source">
            {options.map((src) => {
                const on = enabled[src];
                return (
                    <button
                        key={src}
                        type="button"
                        role="radio"
                        aria-checked={value === src}
                        aria-disabled={!on}
                        title={on ? undefined : `Not enough ${SOURCE_LABEL[src]} ratings yet`}
                        className={`${styles.segBtn} ${value === src ? styles.segBtnActive : ''}`}
                        onClick={() => on && onChange(src)}
                    >
                        {SOURCE_LABEL[src]}
                    </button>
                );
            })}
        </div>
    );
}

function Skeleton() {
    return (
        <div className={styles.skeleton} aria-busy="true" aria-label="Loading ratings">
            {Array.from({ length: 48 }, (_, i) => (
                <span key={i} className={styles.skelCell} style={{ animationDelay: `${(i % 12) * 60}ms` }} />
            ))}
        </div>
    );
}

function Message({ text, onRetry }: { text: string; onRetry?: () => void }) {
    return (
        <div className={styles.message}>
            <p>{text}</p>
            {onRetry && (
                <button type="button" className="btnTranslucent" onClick={onRetry}>
                    <i className="bi bi-arrow-clockwise" /> Retry
                </button>
            )}
        </div>
    );
}

/* =========================================================================
   Views
   ========================================================================= */

/** One square per season (huge series, and the overview before drilling in). */
function SeasonRow({
    seasons,
    source,
    onOpen,
}: {
    seasons: SeasonRating[];
    source: Source;
    onOpen: (n: number) => void;
}) {
    const [info, setInfo] = useState<Info>(HINT);
    return (
        <>
            <div className={styles.wrap} style={{ '--cell': '46px' } as CSSProperties}>
                {seasons.map((s) => {
                    const st = seasonStats(s, source);
                    const rated = isRated(st.average);
                    const describe = () =>
                        setInfo({
                            heading: `Season ${s.seasonNo}`,
                            detail: seasonDetail(s, source, rated ? ' · tap to open' : ''),
                        });
                    return (
                        <button
                            key={s.seasonNo}
                            type="button"
                            className={`${styles.cell} ${rated ? '' : styles.unrated}`}
                            style={rated ? ({ '--c': ratingColor(st.average as number) } as CSSProperties) : undefined}
                            onMouseEnter={describe}
                            onFocus={describe}
                            onClick={() => {
                                describe();
                                onOpen(s.seasonNo);
                            }}
                            aria-label={`Season ${s.seasonNo}, ${rated ? `${SOURCE_LABEL[source]} average ${st.average}` : 'not rated'}`}
                        >
                            {s.seasonNo}
                        </button>
                    );
                })}
            </div>
            {source === 'imdb' && (
                <p className={styles.binNote}>
                    IMDb doesn&apos;t rate seasons. Each square is the average of that season&apos;s rated episodes.
                </p>
            )}
            <InfoStrip info={info} />
        </>
    );
}

/** Seasons (rows) x episodes (columns). Normal-sized series only. */
function FullGrid({
    seasons,
    episodesBySeason,
    source,
    onOpen,
}: {
    seasons: SeasonRating[];
    episodesBySeason: Record<number, EpisodeRating[]>;
    source: Source;
    onOpen: (n: number) => void;
}) {
    const [info, setInfo] = useState<Info>(HINT);

    const maxEp = useMemo(
        () =>
            Math.max(
                1,
                ...seasons.map((s) => {
                    const eps = episodesBySeason[s.seasonNo] ?? [];
                    return eps.length ? eps[eps.length - 1].episodeNo : s.episodeCount;
                })
            ),
        [seasons, episodesBySeason]
    );
    const cols = Array.from({ length: maxEp }, (_, i) => i + 1);
    const cell = maxEp <= 24 ? 30 : maxEp <= 40 ? 24 : 18;

    return (
        <>
            <div className={styles.gridScroll}>
                <div
                    className={styles.fullGrid}
                    style={{ '--cols': maxEp, '--cell': `${cell}px` } as CSSProperties}
                >
                    <span />
                    {cols.map((n) => (
                        <span key={n} className={styles.colHead}>
                            {n === 1 || n % 5 === 0 ? n : ''}
                        </span>
                    ))}

                    {seasons.map((s) => {
                        const byNo = new Map((episodesBySeason[s.seasonNo] ?? []).map((e) => [e.episodeNo, e]));
                        return (
                            <Fragment key={s.seasonNo}>
                                <button
                                    type="button"
                                    className={styles.rowHead}
                                    onClick={() => onOpen(s.seasonNo)}
                                    onMouseEnter={() =>
                                        setInfo({
                                            heading: `Season ${s.seasonNo}`,
                                            detail: seasonDetail(
                                                s,
                                                source,
                                                isRated(seasonStats(s, source).average) ? ' · tap to open' : ''
                                            ),
                                        })
                                    }
                                    aria-label={`Open season ${s.seasonNo}`}
                                >
                                    S{s.seasonNo}
                                </button>
                                {cols.map((n) => {
                                    const e = byNo.get(n);
                                    if (!e) return <span key={n} />;
                                    const { rating, votes } = episodeStats(e, source);
                                    const describe = () =>
                                        setInfo({
                                            heading: `S${s.seasonNo} · E${e.episodeNo}${e.name ? ` · ${e.name}` : ''}`,
                                            detail: episodeDetail(e, source),
                                        });
                                    return (
                                        <Cell
                                            key={n}
                                            value={rating}
                                            faded={isRated(rating) && (votes ?? 0) < LOW_VOTES[source]}
                                            onActivate={describe}
                                            label={`Season ${s.seasonNo} episode ${e.episodeNo}, ${isRated(rating) ? rating : 'not rated'
                                                }`}
                                        />
                                    );
                                })}
                            </Fragment>
                        );
                    })}
                </div>
            </div>
            <InfoStrip info={info} />
        </>
    );
}

/** Episodes of a single season; groups them into bins when there are too many squares. */
function EpisodeGrid({ episodes, source }: { episodes: EpisodeRating[]; source: Source }) {
    const [info, setInfo] = useState<Info>(HINT);
    const bins = useMemo(() => binEpisodes(episodes, MAX_EPISODE_CELLS, source), [episodes, source]);
    const single = bins.length > 0 && bins[0].count === 1;

    return (
        <>
            <div className={styles.wrap} style={{ '--cell': single ? '36px' : '30px' } as CSSProperties}>
                {bins.map((b) => {
                    const describe = () =>
                        setInfo(
                            single && b.episode
                                ? {
                                    heading: `E${b.from}${b.name ? ` · ${b.name}` : ''}`,
                                    detail: episodeDetail(b.episode, source),
                                }
                                : {
                                    heading: `E${b.from}–E${b.to}`,
                                    detail: b.average
                                        ? `${SOURCE_LABEL[source]} avg ${b.average} · ${b.rated} of ${b.count} rated`
                                        : `no ${SOURCE_LABEL[source]} ratings yet · ${b.count} episodes`,
                                }
                        );
                    return (
                        <Cell
                            key={b.from}
                            value={b.average}
                            faded={single && isRated(b.average) && (b.firstVotes ?? 0) < LOW_VOTES[source]}
                            onActivate={describe}
                            label={`${single ? 'Episode' : 'Episodes'} ${b.from}${single ? '' : `–${b.to}`}, ${b.average ?? 'not rated'
                                }`}
                        >
                            {single ? b.from : null}
                        </Cell>
                    );
                })}
            </div>
            {!single && bins.length > 0 && (
                <p className={styles.binNote}>
                    {fmt(episodes.length)} episodes grouped into squares of {bins[0].count}. Colour is the average of
                    the rated episodes in each group.
                </p>
            )}
            <InfoStrip info={info} />
        </>
    );
}

/* =========================================================================
   Bodies
   ========================================================================= */

interface BodyProps {
    source: Source;
    enabled: Enabled;
    onSourceChange: (s: Source) => void;
}

function SeasonDetail({
    tmdbId,
    seasonNo,
    source,
    enabled,
    onSourceChange,
}: BodyProps & { tmdbId: number; seasonNo: number }) {
    const [attempt, setAttempt] = useState(0);
    const { data, loading, error } = useEpisodeRatings(tmdbId, [seasonNo], true, attempt);
    const episodes = data?.[seasonNo];

    if (error) return <Message text="Couldn't load episode ratings." onRetry={() => setAttempt((a) => a + 1)} />;
    if (loading || !episodes) return <Skeleton />;
    if (episodes.length === 0) return <Message text="No episodes found for this season." />;

    const rated = episodes.filter((e) => isRated(episodeStats(e, source).rating)).length;
    return (
        <>
            <div className={styles.topRow}>
                <p className={styles.summary}>
                    {fmt(rated)} of {fmt(episodes.length)} episodes rated
                </p>
                <SourceToggle value={source} enabled={enabled} onChange={onSourceChange} />
            </div>
            <EpisodeGrid episodes={episodes} source={source} />
        </>
    );
}

function SeriesOverview({
    tmdbId,
    source,
    enabled,
    onSourceChange,
    onOpenSeason,
}: BodyProps & {
    tmdbId: number;
    onOpenSeason: (n: number) => void;
}) {
    const [attempt, setAttempt] = useState(0);
    const sr = useSeasonRatings(tmdbId, true, attempt);
    const seasons = sr.data;
    const fullGrid = !!seasons && canShowFullGrid(seasons);

    const er = useEpisodeRatings(
        tmdbId,
        seasons?.map((s) => s.seasonNo) ?? [],
        fullGrid,
        attempt
    );

    const retry = () => setAttempt((a) => a + 1);

    if (sr.error || er.error) return <Message text="Couldn't load ratings." onRetry={retry} />;
    if (sr.loading || !seasons) return <Skeleton />;
    if (!passesGate(seasons, 'tmdb') && !passesGate(seasons, 'imdb')) {
        return <Message text="Not enough ratings yet to draw a heat map." />;
    }
    if (fullGrid && !er.data) return <Skeleton />;

    const { rated, total } = coverage(seasons, source);
    return (
        <>
            <div className={styles.topRow}>
                <p className={styles.summary}>
                    {fmt(rated)} of {fmt(total)} episodes rated
                    {!fullGrid && ' · tap a season to see its episodes'}
                </p>
                <SourceToggle value={source} enabled={enabled} onChange={onSourceChange} />
            </div>
            {fullGrid && er.data ? (
                <FullGrid seasons={seasons} episodesBySeason={er.data} source={source} onOpen={onOpenSeason} />
            ) : (
                <SeasonRow seasons={seasons} source={source} onOpen={onOpenSeason} />
            )}
        </>
    );
}

/* =========================================================================
   Modal shell
   ========================================================================= */

export default function RatingsHeatmapModal({ isOpen, onClose, tmdbId, title, seasonNo }: Props) {
    const seasonMode = seasonNo !== undefined;
    const [activeSeason, setActiveSeason] = useState<number | null>(seasonNo ?? null);
    // null = the user hasn't picked: show IMDb when it has enough data, otherwise TMDB
    const [chosen, setChosen] = useState<Source | null>(null);

    // Both calls hit the same promise cache as the views below, so nothing is fetched twice.
    const sr = useSeasonRatings(tmdbId, isOpen && !seasonMode);
    const er = useEpisodeRatings(tmdbId, activeSeason !== null ? [activeSeason] : [], isOpen);

    // Which sources have enough data for what is currently on screen
    const enabled = useMemo<Enabled>(() => {
        if (activeSeason !== null) {
            const eps = er.data?.[activeSeason];
            return { tmdb: true, imdb: !!eps && episodesPassGate(eps, 'imdb') };
        }
        const seasons = sr.data;
        return {
            tmdb: !!seasons && passesGate(seasons, 'tmdb'),
            imdb: !!seasons && passesGate(seasons, 'imdb'),
        };
    }, [activeSeason, er.data, sr.data]);

    const source = resolveSource(chosen, enabled);

    // Fresh view every time it opens
    useEffect(() => {
        if (isOpen) {
            setActiveSeason(seasonNo ?? null);
            setChosen(null);
        }
    }, [isOpen, seasonNo]);

    // Esc to close + lock page scroll while open
    useEffect(() => {
        if (!isOpen) return;
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
        document.addEventListener('keydown', onKey);
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = prev;
        };
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    const canGoBack = !seasonMode && activeSeason !== null;
    const subtitle = activeSeason !== null ? `${title} · Season ${activeSeason}` : title;

    return createPortal(
        <div
            className={styles.overlay}
            onMouseDown={(e) => e.target === e.currentTarget && onClose()}
        >
            <div className={styles.panel} role="dialog" aria-modal="true" aria-labelledby="ratings-heatmap-title">
                <header className={styles.header}>
                    {canGoBack && (
                        <button
                            type="button"
                            className={styles.iconBtn}
                            onClick={() => setActiveSeason(null)}
                            aria-label="Back to all seasons"
                        >
                            <i className="bi bi-arrow-left" />
                        </button>
                    )}
                    <div className={styles.headerText}>
                        <h3 id="ratings-heatmap-title" className={styles.heading}>
                            Ratings heat map
                        </h3>
                        <span className={styles.subtitle}>{subtitle}</span>
                    </div>
                    <button type="button" className={styles.iconBtn} onClick={onClose} aria-label="Close" autoFocus>
                        <i className="bi bi-x-lg" />
                    </button>
                </header>

                <div className={styles.body}>
                    {/* Overview stays mounted (just hidden) while drilled into a season,
                        so "back" is instant and keeps its scroll position. */}
                    {!seasonMode && (
                        <div hidden={activeSeason !== null}>
                            <SeriesOverview
                                tmdbId={tmdbId}
                                source={source}
                                enabled={enabled}
                                onSourceChange={setChosen}
                                onOpenSeason={setActiveSeason}
                            />
                        </div>
                    )}
                    {activeSeason !== null && (
                        <SeasonDetail
                            key={activeSeason}
                            tmdbId={tmdbId}
                            seasonNo={activeSeason}
                            source={source}
                            enabled={enabled}
                            onSourceChange={setChosen}
                        />
                    )}
                </div>

                <footer className={styles.footer}>
                    <Legend source={source} />
                </footer>
            </div>
        </div>,
        document.body
    );
}