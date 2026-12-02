import { useEffect, useState } from 'react';
import axiosInstance from '@/utils/axiosInstance';

/* =========================================================================
   Types (match the two endpoints)
   ========================================================================= */

export type Source = 'tmdb' | 'imdb';

export interface SeasonRating {
    seasonNo: number;
    episodeCount: number;
    ratedCount: number;
    average: number | null;
    votes: number;
    // IMDb has no season rating: imdbAverage is the mean of the season's rated episodes
    imdbRatedCount: number;
    imdbAverage: number | null;
    imdbVotes: number;
}

export interface EpisodeRating {
    episodeNo: number;
    name: string | null;
    rating: number | null;
    votes: number | null;
    imdbRating: number | null; // null = unknown (no IMDb id yet, or not rated), never 0
    imdbVotes: number | null;
}

/* =========================================================================
   Rules (tune here)
   ========================================================================= */

export const MIN_RATED = 5;               // gate: at least this many rated episodes
export const MIN_COVERAGE = 0.25;         // gate: at least this share of episodes rated
export const MAX_GRID_SEASONS = 12;       // full grid only up to this many seasons...
export const MAX_GRID_SEASON_EPISODES = 60; // ...and no season longer than this
export const MAX_EPISODE_CELLS = 100;     // single-season view bins above this many squares

// fewer votes than this => square is faded. IMDb vote counts run much higher than TMDB's,
// so the IMDb value is a starting guess: tune it after looking at real data.
export const LOW_VOTES: Record<Source, number> = { tmdb: 5, imdb: 25 };

export const SOURCE_LABEL: Record<Source, string> = { tmdb: 'TMDB', imdb: 'IMDb' };

export const isRated = (r: number | null | undefined): r is number => r != null && r > 0;

/* ---- Per-source accessors ---------------------------------------------- */

export function seasonStats(s: SeasonRating, source: Source) {
    return source === 'imdb'
        ? { average: s.imdbAverage ?? null, ratedCount: s.imdbRatedCount ?? 0, votes: s.imdbVotes ?? 0 }
        : { average: s.average, ratedCount: s.ratedCount, votes: s.votes };
}

export function episodeStats(e: EpisodeRating, source: Source) {
    return source === 'imdb'
        ? { rating: e.imdbRating ?? null, votes: e.imdbVotes ?? null }
        : { rating: e.rating, votes: e.votes };
}

/* ---- Series-level ------------------------------------------------------ */

export function coverage(seasons: SeasonRating[], source: Source = 'tmdb') {
    const rated = seasons.reduce((n, s) => n + seasonStats(s, source).ratedCount, 0);
    const total = seasons.reduce((n, s) => n + s.episodeCount, 0);
    return { rated, total };
}

/** Show the heat map button only when there is something worth looking at. */
export function passesGate(seasons: SeasonRating[], source: Source = 'tmdb'): boolean {
    const { rated, total } = coverage(seasons, source);
    return rated >= MIN_RATED && total > 0 && rated / total >= MIN_COVERAGE;
}

/** Full seasons x episodes grid is only for normal-sized series. */
export function canShowFullGrid(seasons: SeasonRating[]): boolean {
    return (
        seasons.length <= MAX_GRID_SEASONS &&
        seasons.every((s) => s.episodeCount <= MAX_GRID_SEASON_EPISODES)
    );
}

/** Same gate for one season. Small seasons can't reach 5, so cap at the season size. */
export function seasonPassesGate(s: SeasonRating, source: Source = 'tmdb'): boolean {
    const rated = seasonStats(s, source).ratedCount;
    const need = Math.min(MIN_RATED, s.episodeCount);
    return rated >= need && s.episodeCount > 0 && rated / s.episodeCount >= MIN_COVERAGE;
}

/** Same gate, computed from a season's loaded episodes (used in the single-season view). */
export function episodesPassGate(episodes: EpisodeRating[], source: Source = 'tmdb'): boolean {
    const rated = episodes.filter((e) => isRated(episodeStats(e, source).rating)).length;
    const need = Math.min(MIN_RATED, episodes.length);
    return episodes.length > 0 && rated >= need && rated / episodes.length >= MIN_COVERAGE;
}

/** Which source to show: the user's pick if usable, otherwise IMDb when it has enough data, else TMDB. */
export function resolveSource(chosen: Source | null, enabled: Record<Source, boolean>): Source {
    if (chosen && enabled[chosen]) return chosen;
    return enabled.imdb ? 'imdb' : 'tmdb';
}

/* =========================================================================
   Colour scale
   -------------------------------------------------------------------------
   Most episodes sit between 7 and 9, so a plain red->green line packs them into
   a few similar greens. Instead the scale spends its colour range where the data
   is: finer steps from 7 to 9.5, a lime -> green -> teal run for the top, and
   lightness that changes along with hue so neighbours also differ in brightness.
   Tune STOPS only; the legend ramp is generated from it.
   ========================================================================= */

// [rating, hue, saturation %, lightness %]
const STOPS: ReadonlyArray<readonly [number, number, number, number]> = [
    [5.0, 0, 75, 42],    // deep red
    [6.0, 14, 80, 46],   // red-orange
    [7.0, 38, 85, 48],   // amber
    [7.5, 54, 82, 46],   // yellow
    [8.0, 84, 66, 42],   // lime
    [8.5, 122, 58, 38],  // green
    [9.0, 158, 66, 34],  // deep green
    [9.5, 192, 78, 38],  // teal-blue (top tier)
];

const SCALE_MIN = STOPS[0][0];
const SCALE_MAX = STOPS[STOPS.length - 1][0];

export function ratingColor(r: number): string {
    if (r <= SCALE_MIN) {
        const [, h, s, l] = STOPS[0];
        return `hsl(${h} ${s}% ${l}%)`;
    }
    for (let i = 1; i < STOPS.length; i++) {
        const [r1, h1, s1, l1] = STOPS[i];
        if (r <= r1 || i === STOPS.length - 1) {
            const [r0, h0, s0, l0] = STOPS[i - 1];
            const t = Math.min(1, Math.max(0, (r - r0) / (r1 - r0)));
            const mix = (a: number, b: number) => Math.round(a + (b - a) * t);
            return `hsl(${mix(h0, h1)} ${mix(s0, s1)}% ${mix(l0, l1)}%)`;
        }
    }
    return 'hsl(0 0% 50%)';
}

/** Legend ramp, built from STOPS so it can never drift from the squares. Same 55% tint as .cell. */
export const RATING_RAMP = `linear-gradient(to right, ${STOPS.map(
    ([r, h, s, l]) => `hsl(${h} ${s}% ${l}% / 0.55) ${(((r - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)) * 100).toFixed(1)}%`
).join(', ')})`;

export const RATING_TOP = SCALE_MAX;

/* =========================================================================
   Fetchers (promise cache => reopening the modal costs nothing)
   ========================================================================= */

const seasonCache = new Map<number, Promise<SeasonRating[]>>();
const episodeCache = new Map<string, Promise<EpisodeRating[]>>();

export function fetchSeasonRatings(tmdbId: number): Promise<SeasonRating[]> {
    let p = seasonCache.get(tmdbId);
    if (!p) {
        // NOTE: your doc shows .../Season/:seasonNo/Episode/season-ratings, which looks like a
        // copy-paste slip. If the backend really is that path, change it here (only place).
        p = axiosInstance
            .get<{ seasons: SeasonRating[] }>(`servies/${tmdbId}/season-ratings`)
            .then((r) => r.data.seasons ?? []);
        p.catch(() => seasonCache.delete(tmdbId)); // failed calls are not cached
        seasonCache.set(tmdbId, p);
    }
    return p;
}

export function fetchEpisodeRatings(tmdbId: number, seasonNo: number): Promise<EpisodeRating[]> {
    const key = `${tmdbId}:${seasonNo}`;
    let p = episodeCache.get(key);
    if (!p) {
        p = axiosInstance
            .get<{ seasonNo: number; episodes: EpisodeRating[] }>(
                `servies/${tmdbId}/Season/${seasonNo}/Episode/episode-ratings`
            )
            .then((r) => [...(r.data.episodes ?? [])].sort((a, b) => a.episodeNo - b.episodeNo));
        p.catch(() => episodeCache.delete(key));
        episodeCache.set(key, p);
    }
    return p;
}

/* =========================================================================
   Hooks
   ========================================================================= */

interface AsyncState<T> {
    data: T | null;
    loading: boolean;
    error: boolean;
}

function useLoad<T>(load: (() => Promise<T>) | null, key: string): AsyncState<T> {
    const [state, setState] = useState<AsyncState<T>>({ data: null, loading: !!load, error: false });

    useEffect(() => {
        if (!load) {
            setState({ data: null, loading: false, error: false });
            return;
        }
        let alive = true;
        setState({ data: null, loading: true, error: false });
        load()
            .then((data) => alive && setState({ data, loading: false, error: false }))
            .catch(() => alive && setState({ data: null, loading: false, error: true }));
        return () => {
            alive = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);

    return state;
}

/** One cheap aggregate call. Also used by the page to decide whether to show the button. */
export function useSeasonRatings(tmdbId: number | undefined, enabled = true, reloadKey = 0) {
    const on = enabled && !!tmdbId;
    return useLoad<SeasonRating[]>(on ? () => fetchSeasonRatings(tmdbId as number) : null, `${on}:${tmdbId}:${reloadKey}`);
}

/** Episodes for one or many seasons, keyed by season number. */
export function useEpisodeRatings(
    tmdbId: number | undefined,
    seasonNos: number[],
    enabled = true,
    reloadKey = 0
) {
    const on = enabled && !!tmdbId && seasonNos.length > 0;
    return useLoad<Record<number, EpisodeRating[]>>(
        on
            ? async () => {
                const lists = await Promise.all(seasonNos.map((n) => fetchEpisodeRatings(tmdbId as number, n)));
                return Object.fromEntries(seasonNos.map((n, i) => [n, lists[i]]));
            }
            : null,
        `${on}:${tmdbId}:${seasonNos.join(',')}:${reloadKey}`
    );
}

/* =========================================================================
   Binning for huge seasons (e.g. Detective Conan, 1,216 episodes)
   ========================================================================= */

export interface Bin {
    from: number;
    to: number;
    count: number;
    rated: number;
    average: number | null; // simple mean of rated episodes (for the chosen source)
    votes: number;
    name: string | null;    // only set for single-episode bins
    firstVotes: number | null;
    episode: EpisodeRating | null; // the raw episode, only set for single-episode bins
}

export function binEpisodes(
    episodes: EpisodeRating[],
    maxCells = MAX_EPISODE_CELLS,
    source: Source = 'tmdb'
): Bin[] {
    const size = Math.max(1, Math.ceil(episodes.length / maxCells));
    const bins: Bin[] = [];
    for (let i = 0; i < episodes.length; i += size) {
        const chunk = episodes.slice(i, i + size);
        const stats = chunk.map((e) => episodeStats(e, source));
        const ratedEps = stats.filter((s) => isRated(s.rating));
        const sum = ratedEps.reduce((n, s) => n + (s.rating as number), 0);
        bins.push({
            from: chunk[0].episodeNo,
            to: chunk[chunk.length - 1].episodeNo,
            count: chunk.length,
            rated: ratedEps.length,
            average: ratedEps.length ? Math.round((sum / ratedEps.length) * 100) / 100 : null,
            votes: stats.reduce((n, s) => n + (s.votes ?? 0), 0),
            name: chunk.length === 1 ? chunk[0].name : null,
            firstVotes: chunk.length === 1 ? stats[0].votes : null,
            episode: chunk.length === 1 ? chunk[0] : null,
        });
    }
    return bins;
}