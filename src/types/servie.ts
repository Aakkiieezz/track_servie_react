export interface Servie {
    // Servie fields
    tmdbId: number;
    childtype: "movie" | "tv";
    title: string;
    posterPath?: string | null;
    popularity?: number | null;

    // Movie fields
    releaseDate?: string | null;

    // Series fields
    totalEpisodes?: number | null;
    firstAirDate?: string | null;
    lastAirDate?: string | null;

    // UserServieData fields
    episodesWatched?: number;
    completed: boolean;
    watchedAt: string | null;
    liked: boolean;
    rated?: number | null;
    review?: string | null;
}

export interface ReviewData {
    watchedAt: string | null;    // null when unwatched, or watched with an unknown date
    liked: boolean;
    rating: number | null;
    review: string | null;
    tags?: string[];
}