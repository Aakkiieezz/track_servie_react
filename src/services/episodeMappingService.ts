import axiosInstance from '@/utils/axiosInstance';

export type MappingStatus =
    | 'PENDING'
    | 'VERIFIED_TMDB'
    | 'VERIFIED_MANUAL';

export type MappingConfidence = 'HIGH' | 'MEDIUM' | 'LOW';

export interface EpisodeVerificationResult {
    episodeId: string;
    status: MappingStatus;
    idChanged: boolean;
    previousImdbId: string | null;
    currentImdbId: string | null;
    message: string;
}

export interface ManualVerificationResult {
    requestedCount: number;
    verifiedCount: number;
    skippedCount: number;
    verifiedEpisodeIds: string[];
}

export interface ManualVerificationRequest {
    episodeIds: string[];
}

export const verifyEpisodeFromTmdb = async (episodeId: string): Promise<EpisodeVerificationResult> => {
    const response = await axiosInstance.post(`/admin/episode-mappings/episode/${episodeId}/verify-tmdb`);
    return response.data;
};

export interface MappingProposal {
    episodeId: string;
    tmdbTitle: string;
    tmdbSeasonNo: number;
    tmdbEpisodeNo: number;
    previousImdbId: string | null;
    imdbId: string;
    imdbTitle: string;
    imdbSeasonNo: number;
    imdbEpisodeNo: number;

    matchType: string;
    matchTags: string[];
    similarityPercent: number;
    score: number;

    // Review and confidence information
    verified?: boolean;
    confidence?: MappingConfidence;
    requiresReview?: boolean;

    // Persisted mapping status
    matchStatus?: MappingStatus | null;
}

export interface MappingDiagnostic {
    title: string;
    type: string;
    tmdbOccurrences: number;
    imdbOccurrences: number;
    message: string;
}

export interface ReconciliationPreview {
    tmdbId: number;
    tmdbEpisodeCount: number;
    imdbEpisodeCount: number;
    proposals: MappingProposal[];
    diagnostics: MappingDiagnostic[];
    pendingMappings: MappingProposal[];
    verifiedMappings: MappingProposal[];
}

export interface DashboardSummary {
    seriesCount: number;
    totalEpisodes: number;
    mapped: number;
    unresolved: number;
    verified: number;
    pendingVerification: number;
}

export interface DashboardItem {
    tmdbId: number;
    title: string;
    imdbId: string;
    popularity: number | null;
    totalEpisodes: number;
    mapped: number;
    unresolved: number;
    verified: number;
    pendingVerification: number;
    processingStatus: string;
    lastStrategy: string | null;
    lastProcessedAt: string | null;
    lastProposalCount: number;
    lastDiagnosticCount: number;
}

export interface DashboardResponse {
    summary: DashboardSummary;
    items: DashboardItem[];
    page: number;
    size: number;
    totalItems: number;
    totalPages: number;
}

export interface ProcessingRun {
    runId: number;
    tmdbId: number;
    status: 'RUNNING' | 'COMPLETED' | 'FAILED';
    startedAt: string;
    completedAt: string | null;
    proposalCount: number;
    diagnosticCount: number;
    errorMessage: string | null;
}

export interface MappingRunHistoryItem {
    runId: number;
    status: string;
    startedAt: string;
    completedAt: string | null;
    proposalCount: number;
    diagnosticCount: number;
    errorMessage: string | null;
}

export async function fetchEpisodeMappingPreview(
    tmdbId: number
): Promise<ReconciliationPreview> {
    const response = await axiosInstance.get<ReconciliationPreview>(
        `/admin/episode-mappings/preview/${tmdbId}`
    );
    return response.data;
}

export async function fetchMappingDashboard(params: {
    search: string;
    page: number;
    size: number;
    sort: string;
    direction: 'asc' | 'desc';
}): Promise<DashboardResponse> {
    const response = await axiosInstance.get<DashboardResponse>(
        '/admin/episode-mappings/dashboard',
        { params }
    );

    return response.data;
}

export async function processEpisodeMappings(
    tmdbId: number
): Promise<ProcessingRun> {
    const response = await axiosInstance.post<ProcessingRun>(
        `/admin/episode-mappings/process/${tmdbId}`
    );

    return response.data;
}

export async function applyApprovedMappings(
    tmdbId: number,
    mappings: MappingProposal[]
): Promise<{ appliedCount: number }> {
    const response = await axiosInstance.post<{ appliedCount: number }>(
        `/admin/episode-mappings/apply/${tmdbId}`,
        mappings
    );

    return response.data;
}


export const verifyEpisodesManually = async (
    episodeIds: string[]
): Promise<ManualVerificationResult> => {
    const response = await axiosInstance.post(
        '/admin/episode-mappings/verify-manual',
        { episodeIds }
    );

    return response.data;
};

export const verifyAllPendingManually = async (tmdbId: number): Promise<ManualVerificationResult> => {
    const response = await axiosInstance.post(`/admin/episode-mappings/${tmdbId}/verify-manual-pending`);
    return response.data;
};