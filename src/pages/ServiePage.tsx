import { useEffect, useState, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import axiosInstance from '../utils/axiosInstance';
import ProgressBar from '../components/common/ProgressBar/ProgressBar';
import CastListSlider from '../components/common/CastListSlider/CastListSlider';
import SeasonsList from '../components/ServiePage/SeasonsList';
import { format } from 'date-fns';
import { useAlert } from "../contexts/AlertContext";
import HalfStarRating from '@/components/common/HalfStarRating';
import VideoPopup from './VideoPopup';
import ReviewModal from '@/components/common/ReviewModal/ReviewModal';
import AppHeader from '@/components/common/AppHeader/AppHeader';
import styles from './ServiePage.module.css';
import type { ReviewData } from "@/types/servie";
import QuickWatchedDateModal from '@/components/common/QuickWatchedDateModal/QuickWatchedDateModal';
import { useWatchedDateGate } from '@/hooks/useWatchedDateGate';
import type { WatchedDateSelection } from '@/components/common/QuickWatchedDateModal/WatchedDate';
import { defaultWatchedSelection, resolveWatchedAtTimestamp, selectionFromWatchedAt } from '@/components/common/QuickWatchedDateModal/WatchedDate';
import ServiePageSkeleton from '@/components/common/Skeleton/ServiePageSkeleton';
import { userInteractionStore } from '@/store/UserInteractionStore';
import { saveServieReview } from '@/api/servieApi';
import { getAxiosErrorMessage } from '@/api/axiosError';
import { passesGate, useSeasonRatings } from '@/components/common/RatingsHeatMapModal/useRatings';
import RatingsHeatmapModal from '@/components/common/RatingsHeatMapModal/RatingsHeatMapModal';

interface GenreDtoServiePage {
    id: number;
    name: string;
}

interface Creator {
    personId: number;
    name: string;
    profilePath: string | null;
    gender: number | null;
}

interface SeasonDtoServiePage {
    id: number;
    seasonNo: number;
    name: string;
    posterPath: string;
    episodeCount: number;
    episodesWatched: number;
    watched: boolean;
    totalRuntime: number;
    totalWatchedRuntime: number;
    liked: boolean;
    rated: number | null;
    review: string | null;
}

interface Cast {
    personId: number;
    name: string;
    character: string;
    profilePath: string;
    gender: number;
    totalEpisodes: number;
}

interface ServieDto {
    tmdbId: number;
    childType: string; // not being used
    title: string;
    status: string;
    tagline: string;
    overview: string;
    posterPath: string;
    backdropPath: string;
    logoPath: string; // no longer used
    lastModified: string;
    genres: GenreDtoServiePage[];
    releaseDate: string;
    runtime: number;
    collectionId: number | null;
    collectionName: string | null;
    collectionPosterPath: string | null;
    totalSeasons: number | null;
    totalEpisodes: number | null;
    totalRuntime: number;
    totalWatchedRuntime: number;
    seasons: SeasonDtoServiePage[];
    firstAirDate?: string;
    lastAirDate?: string;
    episodesWatched: number;
    completed: boolean;
    watchedAt: string | null;
    liked: boolean;
    rated: number | null;
    review: string | null;
    cast: Cast[];
    seriesCastRegulars: Cast[];
    seriesCastGuests: Cast[];
    voteAverage: number;
    voteCount: number;
    keywords: { id: number; name: string }[];
    trailerSite: string | null;
    trailerKey: string;
    creators?: Creator[]
}

const ServiePage = () => {
    const navigate = useNavigate();
    const { setAlert } = useAlert();
    const { update } = userInteractionStore();

    const location = useLocation();
    const {
        childType,
        tmdbId,
        title,
        posterPath,
    } = location.state || {};
    // Movie rules (any interaction implies watched) differ from Series rules; gate on this.
    const isMovie = childType === 'movie';

    const [resolvedTitle, setResolvedTitle] = useState<string | null>(title ?? null);
    const [resolvedPosterPath, setResolvedPosterPath] = useState<string | null>(posterPath ?? null);

    useEffect(() => {
        setResolvedTitle(title ?? null);
    }, [tmdbId, title]);

    useEffect(() => {
        setResolvedPosterPath(posterPath ?? null);
    }, [tmdbId, posterPath]);

    // ref to the seasons section wrapper so we can watch its position
    const seasonsRef = useRef<HTMLDivElement | null>(null);
    const [seasonsStuck, setSeasonsStuck] = useState<boolean>(false);
    const prevSeasonsStuckRef = useRef<boolean>(false);

    useEffect(() => {
        // when transitioning from stuck -> unstuck, transfer the inner scroll
        // into the page scroll so the visible content doesn't jump
        if (prevSeasonsStuckRef.current && !seasonsStuck) {
            const el = seasonsRef.current;
            if (el) {
                const innerScroll = el.scrollTop || 0;
                if (innerScroll > 0) {
                    // move the window down by the scrolled amount and reset inner scroll
                    window.scrollBy({ top: innerScroll, left: 0 });
                    el.scrollTop = 0;
                }
            }
        }
        prevSeasonsStuckRef.current = seasonsStuck;
    }, [seasonsStuck]);

    useEffect(() => {
        // Use hysteresis to avoid rapid toggles between stuck/unstuck which
        // cause visual jumps. We set stuck when section's top <= smallThreshold
        // and only unset stuck when top > largeThreshold.
        // Gap is 2.5rem (40px) below header, so thresholds account for this.
        const smallThreshold = 40; // stick when within 40px of target
        const largeThreshold = 80; // unstick when 80px+ away from target

        const handleScroll = () => {
            if (!seasonsRef.current) return;
            const rect = seasonsRef.current.getBoundingClientRect();
            const headerHeight = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--appHeader-height')) || 0;

            if (rect.top <= headerHeight + smallThreshold) {
                if (!seasonsStuck) setSeasonsStuck(true);
            } else if (rect.top > headerHeight + largeThreshold) {
                if (seasonsStuck) setSeasonsStuck(false);
            }
        };

        window.addEventListener('scroll', handleScroll, { passive: true });
        // also invoke once to initialize
        handleScroll();
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    const [data, setData] = useState<ServieDto | null>(null); // Proper typing
    const [loading, setLoading] = useState<boolean>(true);
    const [error, setError] = useState<string | null>(null);
    const [servieWatchState, setServieWatchState] = useState<boolean>(false);
    const [totalEpWatched, setTotalEpWatched] = useState<number>(0);
    const [servieWatchRuntime, setServieWatchRuntime] = useState<number>(0);
    const [servieRuntime, setServieRuntime] = useState<number>(0);
    const totalEpisodes = data?.totalEpisodes || 1;
    const [isReviewModalOpen, setIsReviewModalOpen] = useState<boolean>(false);
    const watchedDateGate = useWatchedDateGate();

    const [isHeatmapOpen, setIsHeatmapOpen] = useState(false);
    const { data: seasonRatings } = useSeasonRatings(tmdbId, childType === 'tv');
    const showHeatmap = !!seasonRatings && passesGate(seasonRatings);

    useEffect(() => {
        const fetchData = async () => {

            try {
                setLoading(true);
                const response = await axiosInstance.get<ServieDto>(`servies/${tmdbId}`,
                    {
                        params: {
                            type: childType,
                        },
                    });

                setData(response.data);

                if (!title && response.data.title)
                    setResolvedTitle(response.data.title);

                if (response.data.childType == 'movie')
                    setServieRuntime(response.data.runtime);
                else
                    setServieRuntime(response.data.totalRuntime);

                setTotalEpWatched(response.data.episodesWatched);
                setServieWatchRuntime(response.data.totalWatchedRuntime);
                setServieWatchState(response.data.completed);

                // ✅ Only fetch summary after Servie loaded successfully
                await fetchSummary();

            } catch (err) {
                if (err instanceof Error)
                    setError(err.message);
                else
                    setError('An unknown error occurred');

            } finally {
                setLoading(false);
            }
        };

        if (tmdbId && childType)
            fetchData();

    }, [tmdbId, childType]);

    const [summary, setSummary] = useState<string | null>(null);
    const hasOverview = !!data?.overview?.trim();
    const hasSummary = !!summary?.trim();
    const showOverviewTabs = hasOverview && hasSummary;
    const [overviewActiveTab, setOverviewActiveTab] = useState<"overview" | "summary">("overview");
    const [overviewExpanded, setOverviewExpanded] = useState(false);
    const [summaryExpanded, setSummaryExpanded] = useState(false);

    useEffect(() => {
        if (hasOverview) setOverviewActiveTab("overview");
        else if (hasSummary) setOverviewActiveTab("summary");
    }, [hasOverview, hasSummary]);

    // Whenever the user navigates to another Servie page
    useEffect(() => {
        // Summary
        setSummary(null);

        // Overview panel
        setOverviewExpanded(false);
        setSummaryExpanded(false);
        setOverviewActiveTab("overview");

        // Cast
        setSeriesCastActiveTab("regulars");

        // Seasons
        setSeasonsStuck(false);
    }, [tmdbId, childType]);

    const fetchSummary = async () => {
        try {
            const response = await axiosInstance.get<string | null>(`/servies/${childType}/${tmdbId}/summary`);
            setSummary(response.data);
        } catch (err) {
            console.error("Failed to fetch summary", err);
            // Fail silently.
            setSummary(null);
        }
    };

    const movieCast = data?.cast ?? [];
    const hasMovieCast = movieCast.length > 0;
    const [seriesCastActiveTab, setSeriesCastActiveTab] = useState<"regulars" | "guests">("regulars");
    const regulars = data?.seriesCastRegulars ?? [];
    const guests = data?.seriesCastGuests ?? [];
    const hasRegulars = regulars.length > 0;
    const hasGuests = guests.length > 0;
    const hasAnyCast = hasRegulars || hasGuests;

    useEffect(() => {
        if (seriesCastActiveTab === "regulars" && !hasRegulars && hasGuests)
            setSeriesCastActiveTab("guests");
        else if (seriesCastActiveTab === "guests" && !hasGuests && hasRegulars)
            setSeriesCastActiveTab("regulars");
    }, [hasRegulars, hasGuests, seriesCastActiveTab]);

    // logic to check if the seasons are many and to apply fade effect while scrolling or not
    const seasonsScrollRef = useRef<HTMLDivElement | null>(null);
    const [seasonsScrollable, setSeasonsScrollable] = useState(false);

    useEffect(() => {
        const el = seasonsScrollRef.current;
        if (!el) return;

        const check = () => setSeasonsScrollable(el.scrollHeight > el.clientHeight);

        const observer = new ResizeObserver(check);
        observer.observe(el);
        check(); // run once on mount

        return () => observer.disconnect();
    }, [data?.seasons]);

    const lastModified: string | Date = new Date();

    // const formattedDate = format(new Date(lastModified), 'dd-MM-yyyy HH:mm:ss');

    if (loading)
        return (
            <ServiePageSkeleton
                childType={childType}
                title={resolvedTitle ?? undefined}
                posterPath={resolvedPosterPath ?? undefined}
            />
        );
    if (error) return <div>{error}</div>;

    const toggleWatch = async () => {

        const servieWatchStateCurrent = servieWatchState;
        const servieWatchStateNew = !servieWatchStateCurrent;
        const watchedAtCurrent = data?.watchedAt ?? null;

        const servieWatchRuntimeCurrent = servieWatchRuntime;
        const EpWatchCountCurrent = totalEpWatched;

        const commitWatch = async (selection?: WatchedDateSelection) => {
            setServieWatchState(servieWatchStateNew);
            setServieWatchRuntime(servieWatchStateNew ? servieRuntime : 0);
            setTotalEpWatched(servieWatchStateNew ? totalEpisodes : 0);

            // Resolved once (full timestamp, like like/rating/review) so state, request and store agree.
            const selectedWatchedAt = selection ? resolveWatchedAtTimestamp(selection) : undefined;
            const nextWatchedAt = servieWatchStateNew
                ? (selectedWatchedAt !== undefined ? selectedWatchedAt : watchedAtCurrent)
                : null;
            setData(current => current ? { ...current, watchedAt: nextWatchedAt } : current);

            try {
                const response = await axiosInstance.put(`servies/${childType}/${tmdbId}/watch`,
                    null,
                    {
                        params: {
                            newServieWatchState: servieWatchStateNew,
                            // TODO(backend): /watch needs to accept watchedAt so a fresh
                            // watch establishes the date in one call.
                            ...(selectedWatchedAt !== undefined ? { watchedAt: selectedWatchedAt ?? '' } : {}),
                        },
                    }
                );

                if (response.status === 200) {
                    update(childType, tmdbId, { completed: servieWatchStateNew, watchedAt: nextWatchedAt });
                    setAlert({ type: "success", message: `Updated watch status of ${childType} ${tmdbId} successfully !!` });
                }

            } catch (error) {

                setServieWatchState(servieWatchStateCurrent);
                setServieWatchRuntime(servieWatchRuntimeCurrent);
                setTotalEpWatched(EpWatchCountCurrent);
                setData(current => current ? { ...current, watchedAt: watchedAtCurrent } : current);

                console.error('Failed to update watch status', error);
                setAlert({ type: "danger", message: "Failed to update watch status !!" });
            }
        };

        // Turning watch ON is one of the actions that establishes watched for Movie/Episode.
        // If we don't already know a date, ask — same 4 options as everywhere else.
        if (servieWatchStateNew && !watchedAtCurrent) {
            // Optimistic: reflect the toggle immediately, then confirm/rollback with the popup.
            setServieWatchState(true);
            watchedDateGate.requestDate({
                initialSelection: defaultWatchedSelection(),
                apply: (selection) => commitWatch(selection),
                revert: () => setServieWatchState(servieWatchStateCurrent),
            });
            return;
        }

        // Turning it off, or turning it on when a date is already known: commit right away.
        await commitWatch();
    };

    const handleEpWatchCountChange = (data: { totalWatchedEp: number; totalWatchedRuntime: number }) => {
        setTotalEpWatched(data.totalWatchedEp);
        setServieWatchRuntime(data.totalWatchedRuntime);
        setServieWatchState((data.totalWatchedEp === totalEpisodes) ? true : false);
    };

    function formatRuntime(totalMinutes: number): string {
        const days = Math.floor(totalMinutes / 1440);
        const hours = Math.floor((totalMinutes % 1440) / 60);
        const minutes = totalMinutes % 60;

        const parts: string[] = [];

        if (days > 0)
            parts.push(`${days}d`);
        if (hours > 0)
            parts.push(`${hours}hr`);
        if (minutes > 0)
            parts.push(`${minutes}min`);

        return parts.length > 0 ? parts.join(' ') : '0min';
    }

    // ── Like / rating pipeline ────────────────────────────────────────────────
    // 1. Optimistically apply the interaction and (movie only) mark it watched, before any popup.
    // 2. If it wasn't watched yet, ask for the date. Cancel/dismiss rolls everything back.
    // 3. Send interaction + watchedAt in ONE request (watchedAt omitted = leave date alone,
    //    null = unknown date, string = timestamp).
    // 4. Only on success, mirror the same values into userInteractionStore.
    // establishesWatched = false => save-only (series rule; also unlike / clearing a rating).
    const saveInteraction = async (
        fields: { liked?: boolean; rated?: number | null },
        body: { liked?: boolean; rating?: number | null },
        establishesWatched: boolean,
        failMessage: string,
        successMessage?: string,
    ) => {
        const prev = {
            liked: data?.liked ?? false,
            rated: data?.rated ?? null,
            watchedAt: data?.watchedAt ?? null,
            watched: servieWatchState,
        };
        const needsDate = establishesWatched && !prev.watched;

        const rollback = () => {
            setData(current => current ? {
                ...current,
                ...('liked' in fields ? { liked: prev.liked } : {}),
                ...('rated' in fields ? { rated: prev.rated } : {}),
                watchedAt: prev.watchedAt,
            } : current);
            setServieWatchState(prev.watched);
        };

        // Optimistic: the interaction and the watched flag flip on tap.
        setData(current => current ? { ...current, ...fields } : current);
        if (needsDate) setServieWatchState(true);

        const commit = async (selection?: WatchedDateSelection) => {
            // Resolved once so state, request body and store hold the same instant.
            const watchedAt = selection ? resolveWatchedAtTimestamp(selection) : undefined;
            if (watchedAt !== undefined)
                setData(current => current ? { ...current, watchedAt } : current);

            try {
                await axiosInstance.patch(`/servies/${childType}/${tmdbId}/review`, {
                    ...body,
                    ...(watchedAt !== undefined ? { watchedAt } : {}),
                });
                update(childType, tmdbId, {
                    ...fields,
                    ...(watchedAt !== undefined ? { completed: true, watchedAt } : {}),
                });
                if (successMessage)
                    setAlert({ type: "success", message: successMessage });
            } catch {
                rollback();
                setAlert({ type: "danger", message: failMessage });
            }
        };

        if (needsDate) {
            watchedDateGate.requestDate({
                initialSelection: defaultWatchedSelection(),
                apply: commit,
                revert: rollback,
            });
            return;
        }

        await commit();
    };

    const handleRatingChange = (newRating: number | null) =>
        saveInteraction(
            { rated: newRating },
            { rating: newRating },
            isMovie && newRating !== null,
            "Failed to update rating !!",
        );

    const handleSaveReview = async (reviewData: ReviewData) => {
        try {
            await saveServieReview(childType, tmdbId, reviewData);
            setData(prev =>
                prev
                    ? {
                        ...prev,
                        liked: reviewData.liked,
                        rated: reviewData.rating,
                        review: reviewData.review,
                        ...(isMovie && reviewData.watchedAt !== undefined ? { watchedAt: reviewData.watchedAt } : {}),
                    }
                    : prev
            );
            // Saving a review/like/rating on a Movie/Episode always confirms watched,
            // whether it just established the date or preserved an existing one.
            // Series: review is saved only and never marks it completed.
            if (isMovie)
                setServieWatchState(true);

            setAlert({ type: "success", message: "Saved successfully!" });
            update(childType, tmdbId, {
                liked: reviewData.liked,
                rated: reviewData.rating,
                review: reviewData.review,
                ...(isMovie ? { completed: true } : {}),
                ...(isMovie && reviewData.watchedAt !== undefined ? { watchedAt: reviewData.watchedAt } : {}),
            });
        }
        catch (error) {
            setAlert({ type: "danger", message: getAxiosErrorMessage(error), });
            throw error;
        }
    };

    const handleLikeClick = () => {
        const nextLiked = !(data?.liked ?? false);
        return saveInteraction(
            { liked: nextLiked },
            { liked: nextLiked },
            isMovie && nextLiked,
            "Failed to update like status.",
            "Updated like status",
        );
    };

    const handleEditWatchedDate = () => {
        if (!isMovie) return; // Series/Season date rules (propagation) come later
        const isWatchedCurrent = servieWatchState;
        const watchedAtCurrent = data?.watchedAt ?? null;
        const servieWatchRuntimeCurrent = servieWatchRuntime;
        const EpWatchCountCurrent = totalEpWatched;

        watchedDateGate.requestDate({
            heading: isWatchedCurrent ? "Edit watched date" : "When did you watch this?",
            initialSelection: selectionFromWatchedAt(isWatchedCurrent, watchedAtCurrent),
            apply: async (selection) => {
                // Optimistic: this control also establishes watched when used on an
                // unwatched entity, same as like/rating/toggle.
                const watchedAtTimestamp = resolveWatchedAtTimestamp(selection);
                setServieWatchState(true);
                setData(current => current ? { ...current, watchedAt: watchedAtTimestamp } : current);
                if (!isWatchedCurrent) {
                    setServieWatchRuntime(servieRuntime);
                    setTotalEpWatched(totalEpisodes);
                }

                try {
                    // TODO(backend): expects /watch to accept watchedAt directly for an
                    // already-watched entity too (not just newServieWatchState).
                    await axiosInstance.put(`servies/${childType}/${tmdbId}/watch`, null, {
                        params: {
                            newServieWatchState: true,
                            watchedAt: watchedAtTimestamp ?? '',
                        },
                    });
                    update(childType, tmdbId, { completed: true, watchedAt: watchedAtTimestamp });
                    setAlert({ type: "success", message: "Updated watched date." });
                } catch {
                    setServieWatchState(isWatchedCurrent);
                    setServieWatchRuntime(servieWatchRuntimeCurrent);
                    setTotalEpWatched(EpWatchCountCurrent);
                    setData(current => current ? { ...current, watchedAt: watchedAtCurrent } : current);
                    setAlert({ type: "danger", message: "Failed to update watched date." });
                }
            },
        });
    };

    const formatTitle = (title?: string): React.ReactNode => {
        if (!title) return title;

        if (title.length <= 35) return title;

        // Prefer breaking at " - " over ": "
        if (title.includes(" - ")) {
            const [first, ...rest] = title.split(" - ");

            return (
                <>
                    {first}
                    <br />
                    {rest.join(" - ")}
                </>
            );
        }

        if (title.includes(": ")) {
            const [first, ...rest] = title.split(": ");

            return (
                <>
                    {first}:
                    <br />
                    {rest.join(": ")}
                </>
            );
        }

        return title;
    };

    const navigateToPerson = (creator: Creator) => {
        navigate(`/person/${creator.personId}`, {
            state: {
                id: creator.personId,
                name: creator.name,
                profilePath: creator.profilePath,
            },
        });
    };

    const renderCreators = (label: string) => {
        if (!data?.creators?.length) return null;

        return (
            <>
                <span className={styles.separator}> • </span>
                <span className={styles.creatorLabel}>{label} </span>

                {data.creators.map((creator, index) => (
                    <span key={creator.personId}>
                        {index > 0 && ", "}
                        <span
                            className={styles.creatorLink}
                            onClick={() => navigateToPerson(creator)}
                        >
                            {creator.name}
                        </span>
                    </span>
                ))}
            </>
        );
    };

    return (
        <>
            <div className={styles.pageWrapper}>
                {/* Full-page background */}
                <div className={styles.fullPageBackdrop}>
                    <img
                        className={styles.backgroundImage}
                        src={`https://image.tmdb.org/t/p/original${data?.backdropPath}`}
                        alt={"Backdrop Unavailable"}
                        onError={(e) => {
                            e.currentTarget.src = '/defaultBackground.png';
                        }}
                    />
                    <div className={styles.backdropOverlay}></div>
                </div>

                {/* Content on top of background */}
                <div className={styles.pageContent}>
                    <AppHeader />

                    <div className="container">
                        <div className={styles.contentGrid}>

                            {/* Left Column - Main Content */}
                            <div className={styles.mainContent}>

                                <div className={styles.heroSection}>
                                    {/* Poster */}
                                    <img
                                        className={styles.heroPoster}
                                        src={`https://image.tmdb.org/t/p/w500${resolvedPosterPath}`}
                                        alt={data?.title}
                                        onError={() => {
                                            if (resolvedPosterPath !== data?.posterPath && data?.posterPath)
                                                setResolvedPosterPath(data.posterPath);
                                        }}
                                    />

                                    {/* Hero Info */}
                                    <div className={styles.heroInfo}>

                                        {/* Title */}
                                        <h1 className={styles.title} title={data?.title}>
                                            {formatTitle(resolvedTitle ?? data?.title)}
                                        </h1>

                                        {/* ---------------------------------------------------------------------------- */}

                                        {/* Release Year - Movie */}
                                        {childType === "movie" && data?.releaseDate && (
                                            <div className={styles.yearInfo}>
                                                <span className={styles.yearText}>
                                                    {new Date(data.releaseDate).getFullYear()}
                                                </span>
                                                {renderCreators("Directed by")}
                                            </div>
                                        )}

                                        {/* Release Year - TV */}
                                        {childType === "tv" && data?.firstAirDate && (
                                            <div className={styles.yearInfo}>
                                                <span className={styles.yearText}>
                                                    {new Date(data.firstAirDate).getFullYear()} –{" "}
                                                    {new Date(data.lastAirDate!).getFullYear() === new Date().getFullYear()
                                                        ? "Present"
                                                        : new Date(data.lastAirDate!).getFullYear()}
                                                </span>
                                                {renderCreators("Created by")}
                                            </div>
                                        )}

                                        {/* ---------------------------------------------------------------------------- */}

                                        {/* Rating */}
                                        <div className="glass-panel rating-block">
                                            <div className="rating-label">
                                                {data?.rated ? "Your Rating" : "Rate this"}
                                            </div>
                                            <HalfStarRating
                                                maxStars={5}
                                                initialRating={data?.rated ?? null}
                                                onRatingChange={handleRatingChange}
                                            />
                                        </div>

                                        {/* ---------------------------------------------------------------------------- */}

                                        {/* Action Buttons */}
                                        <div className={styles.actionButtons}>
                                            <button
                                                onClick={toggleWatch}
                                                className={`btnTranslucent ${servieWatchState ? "btnSuccess" : ""}`}
                                            >
                                                <i className={`bi ${servieWatchState ? "bi-eye-fill" : "bi-eye-slash-fill"}`} />
                                                {servieWatchState ? "Watched" : "Mark as Watched"}
                                            </button>

                                            <button
                                                className={`btnTranslucent btnLike ${data?.liked ? "btnLikeActive" : ""}`}
                                                onClick={handleLikeClick}
                                                aria-label={data?.liked ? "Unlike episode" : "Like episode"}
                                            >
                                                <i className={`bi ${data?.liked ? "bi-heart-fill" : "bi-heart"}`}></i>
                                            </button>

                                            <button
                                                onClick={() => setIsReviewModalOpen(true)}
                                                className="btnTranslucent"
                                            >
                                                <i className="bi bi-pencil-square"></i> Add Review
                                            </button>

                                            {showHeatmap && (
                                                <button onClick={() => setIsHeatmapOpen(true)} className="btnTranslucent">
                                                    <i className="bi bi-grid-3x3-gap-fill" /> Ratings Heat Map
                                                </button>
                                            )}

                                            {/* Movie only for now. Setting a date on an unwatched movie
                                                marks it watched too, same as like/rating/toggle. */}
                                            {isMovie && (
                                                <button
                                                    onClick={handleEditWatchedDate}
                                                    className="btnTranslucent"
                                                    title={servieWatchState ? "Edit watched date" : "Set watched date"}
                                                >
                                                    <i className="bi bi-calendar3" />{' '}
                                                    {servieWatchState
                                                        ? (data?.watchedAt
                                                            ? format(new Date(data.watchedAt), 'dd MMM yyyy')
                                                            : "Unknown date")
                                                        : "Add Watched Date"}
                                                </button>
                                            )}

                                            {(data?.trailerSite === "YouTube" || data?.trailerSite === "Vimeo") && (
                                                <VideoPopup
                                                    videoSite={data.trailerSite}
                                                    videoKey={data.trailerKey}
                                                    buttonClassName="btnTranslucent"
                                                />
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* ---------------------------------------------------------------------------- */}

                                {/* Overview / Summary Section */}
                                {(hasOverview || hasSummary) && (
                                    <div className={`glass-panel ${styles.overviewSection}`}>

                                        {/* Header */}
                                        {showOverviewTabs ? (
                                            <div className={styles.overviewTabs}>

                                                <button
                                                    className={`btnTranslucent ${styles.tabBtn} ${overviewActiveTab === "overview" ? styles.active : ""
                                                        }`}
                                                    onClick={() => setOverviewActiveTab("overview")}
                                                >
                                                    Overview
                                                </button>

                                                <button
                                                    className={`btnTranslucent ${styles.tabBtn} ${overviewActiveTab === "summary" ? styles.active : ""}`}
                                                    onClick={() => setOverviewActiveTab("summary")}
                                                >
                                                    Summary
                                                </button>

                                            </div>
                                        ) : (
                                            <h4>{hasOverview ? "Overview" : "Summary"}</h4>
                                        )}

                                        {/* Tagline only for Overview */}
                                        {overviewActiveTab === "overview" && hasOverview && data?.tagline && (
                                            <h5 className={styles.tagline}>
                                                {data.tagline}
                                            </h5>
                                        )}

                                        {(() => {
                                            const isOverview =
                                                overviewActiveTab === "overview" || !hasSummary;

                                            const text = isOverview
                                                ? data?.overview
                                                : summary;

                                            const expanded = isOverview
                                                ? overviewExpanded
                                                : summaryExpanded;

                                            const toggleExpanded = () => {
                                                if (isOverview)
                                                    setOverviewExpanded(v => !v);
                                                else
                                                    setSummaryExpanded(v => !v);
                                            };

                                            return (
                                                <>
                                                    <p
                                                        className={`${styles.overviewText} ${!expanded ? styles.clamped : ""
                                                            }`}
                                                    >
                                                        {text}
                                                    </p>

                                                    {text && text.length > 400 && (
                                                        <button
                                                            className={styles.showMoreBtn}
                                                            onClick={toggleExpanded}
                                                        >
                                                            {expanded ? (
                                                                <>
                                                                    Show Less
                                                                    <i className="bi bi-chevron-up ms-2"></i>
                                                                </>
                                                            ) : (
                                                                <>
                                                                    Show More
                                                                    <i className="bi bi-chevron-down ms-2"></i>
                                                                </>
                                                            )}
                                                        </button>
                                                    )}
                                                </>
                                            );
                                        })()}

                                    </div>
                                )}

                                {/* ---------------------------------------------------------------------------- */}

                                {/* Cast Section */}
                                {childType === "movie" && hasMovieCast && (
                                    <div className={`glass-panel ${styles.castSection}`}>
                                        <h4>Cast</h4>
                                        <CastListSlider profiles={movieCast} childType={childType} />
                                    </div>
                                )}

                                {childType === "tv" && hasAnyCast && (
                                    <div className={`glass-panel ${styles.castSection}`}>
                                        <h4>Cast</h4>

                                        <div className={styles.castTabs}>
                                            {hasRegulars && (
                                                <button
                                                    className={`btnTranslucent ${styles.tabBtn} ${seriesCastActiveTab === "regulars" ? styles.active : ""}`}
                                                    onClick={() => setSeriesCastActiveTab("regulars")}
                                                >
                                                    Series Regulars ({regulars.length})
                                                </button>
                                            )}

                                            {hasGuests && (
                                                <button
                                                    className={`btnTranslucent ${styles.tabBtn} ${seriesCastActiveTab === "guests" ? styles.active : ""}`}
                                                    onClick={() => setSeriesCastActiveTab("guests")}
                                                >
                                                    Guest Stars ({guests.length})
                                                </button>
                                            )}
                                        </div>

                                        {seriesCastActiveTab === "regulars" && hasRegulars && (
                                            <CastListSlider profiles={regulars} childType={childType} />
                                        )}

                                        {seriesCastActiveTab === "guests" && hasGuests && (
                                            <CastListSlider profiles={guests} childType={childType} />
                                        )}
                                    </div>
                                )}

                                {/* ---------------------------------------------------------------------------- */}

                                {/* Movie Collection */}
                                {data?.collectionId && (
                                    <div className={`glass-panel ${styles.overviewSection}`}>
                                        <h5>{data.collectionName}</h5>
                                        <img
                                            className="rounded"
                                            src={`https://image.tmdb.org/t/p/w500${data.collectionPosterPath}`}
                                            alt="Poster Unavailable"
                                            style={{ width: "200px", height: "300px", cursor: "pointer" }}
                                            onClick={() => navigate(`/movie-collection/${data.collectionId}`)}
                                        />
                                    </div>
                                )}

                                {/* ---------------------------------------------------------------------------- */}

                                {/* Seasons Section */}
                                {childType === 'tv' && (
                                    <div
                                        ref={seasonsRef}
                                        className={`glass-panel ${styles.seasonsSection} ${seasonsStuck ? styles.stuck : ''}`}
                                    >
                                        {/* sticky header wrapper — overlay anchors to its bottom edge */}
                                        <div className={styles.seasonsHeaderWrapper}>
                                            <div className={styles.seasonsHeader}>
                                                <h4>{data?.totalSeasons} Seasons</h4>
                                                <ProgressBar episodesWatched={totalEpWatched} totalEpisodes={totalEpisodes} />
                                            </div>
                                            {/* <div className={styles.fadeOverlay} /> */}
                                        </div>
                                        <div className={styles.episodesInfo}>
                                            <span>Total Episodes Watched: {totalEpWatched}/{data?.totalEpisodes}</span>
                                        </div>
                                        {/* <div className={styles.seasonsScroll}> */}
                                        <div
                                            ref={seasonsScrollRef}
                                            className={`${styles.seasonsScroll} ${seasonsScrollable ? styles.seasonsScrollFade : ''}`}
                                        >
                                            <SeasonsList
                                                seasons={data?.seasons}
                                                tmdbId={tmdbId}
                                                onEpWatchCountChange={handleEpWatchCountChange}
                                                seasonBackdropPath={data?.backdropPath ?? null}
                                            />
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Right Column - Info Cards */}
                            <div className={styles.sidebar}>

                                {/* Genres Card */}
                                <div className={`glass-panel ${styles.infoCard}`}>
                                    <h4 className={styles.cardTitle}>Genres</h4>
                                    <div className={styles.genresGrid}>
                                        {data?.genres.map((genre) => (
                                            <a key={genre.id} href={`servies?genreIds=${genre.id}`} className={styles.genreTag}>
                                                {genre.name}
                                            </a>
                                        ))}
                                    </div>
                                </div>

                                {/* Keywords Card */}
                                {data?.keywords && data.keywords.length > 0 && (
                                    <div className={`glass-panel ${styles.infoCard}`}>
                                        <h4 className={styles.cardTitle}>Keywords</h4>
                                        <div className={styles.keywordsGrid}>
                                            {data.keywords.map((keyword) => (
                                                <a key={keyword.id} href={`servies?keywordIds=${keyword.id}`} className={styles.keywordTag}>
                                                    {keyword.name}
                                                </a>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {/* Details Card */}
                                <div className={`glass-panel ${styles.infoCard}`}>
                                    <h4 className={styles.cardTitle}>Details</h4>
                                    <div className={styles.detailsList}>
                                        {childType === 'tv' && data?.totalRuntime && (
                                            <div className={styles.detailItem}>
                                                <span className={styles.detailLabel}>Total Watched Runtime:</span>
                                                <span className={styles.detailValue}>
                                                    {formatRuntime(servieWatchRuntime)} / {formatRuntime(servieRuntime)}
                                                </span>
                                            </div>
                                        )}
                                        {childType === 'movie' && data?.releaseDate && (
                                            <div className={styles.detailItem}>
                                                <span className={styles.detailLabel}>Release Date:</span>
                                                <span className={styles.detailValue}>
                                                    {format(new Date(data.releaseDate), 'dd MMM yyyy')}
                                                </span>
                                            </div>
                                        )}
                                        {childType === 'movie' && data?.runtime && (
                                            <div className={styles.detailItem}>
                                                <span className={styles.detailLabel}>Runtime:</span>
                                                <span className={styles.detailValue}>
                                                    {formatRuntime(data?.runtime)}
                                                </span>
                                            </div>
                                        )}
                                        <div className={styles.detailItem}>
                                            <span className={styles.detailLabel}>Vote Average:</span>
                                            <span className={styles.detailValue}>
                                                {data && (data.voteAverage > 0 ? `${data.voteAverage} / 10` : 'Not Rated Yet')}
                                            </span>
                                        </div>
                                        <div className={styles.detailItem}>
                                            <span className={styles.detailLabel}>Vote Count:</span>
                                            <span className={styles.detailValue}>
                                                {data && (data.voteCount > 0 ? data.voteCount.toLocaleString() : 'No Votes Yet')}
                                            </span>
                                        </div>
                                        {childType === 'tv' && (
                                            <div className={styles.detailItem}>
                                                <span className={styles.detailLabel}>Last Modified:</span>
                                                <span className={styles.detailValue}>
                                                    {format(new Date(lastModified), 'dd-MM-yyyy HH:mm:ss')}
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Review Modal */}
            <ReviewModal
                isOpen={isReviewModalOpen}
                onClose={() => setIsReviewModalOpen(false)}
                title={data?.title || ''}
                year={
                    childType === 'movie'
                        ? (data?.releaseDate ? new Date(data.releaseDate).getFullYear().toString() : '')
                        : (data?.firstAirDate ? new Date(data.firstAirDate).getFullYear().toString() : '')
                }
                posterPath={`https://image.tmdb.org/t/p/w500${resolvedPosterPath || ''}`}
                releaseDate={childType === 'movie' ? (data?.releaseDate ?? null) : (data?.firstAirDate ?? null)}
                isWatched={servieWatchState}
                watchedAt={data?.watchedAt ?? null}
                initialData={{
                    liked: data?.liked ?? false,
                    rating: data?.rated ?? null,
                    review: data?.review ?? null
                }}
                onSave={handleSaveReview}
            />

            <RatingsHeatmapModal
                isOpen={isHeatmapOpen}
                onClose={() => setIsHeatmapOpen(false)}
                tmdbId={tmdbId}
                title={data?.title || ''}
            />

            {/* Quick watched-date popup, shared by the like/rating/watch-toggle gate
                and the "edit watched date" control */}
            <QuickWatchedDateModal
                isOpen={watchedDateGate.isOpen}
                heading={watchedDateGate.heading}
                initialSelection={watchedDateGate.initialSelection}
                title={data?.title || ''}
                releaseDate={childType === 'movie' ? (data?.releaseDate ?? null) : (data?.firstAirDate ?? null)}
                onConfirm={watchedDateGate.confirm}
                onCancel={watchedDateGate.cancel}
            />
        </>
    );
};

export default ServiePage;