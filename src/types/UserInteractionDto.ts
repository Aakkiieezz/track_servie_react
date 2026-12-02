export interface UserInteractionDto {
    tmdbId: number;
    childtype: "movie" | "tv";
    completed: boolean;          // false for unwatched movies; for TV derived from episode progress
    watchedAt: string | null;    // null when unwatched, or watched with an unknown date
    liked: boolean;
    rated: number | null;
    review: string | null;
    episodesWatched: number | null; // null for movies
}