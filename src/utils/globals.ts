


interface TraktStats {
    errors: number
    get: number
    post: number
}

interface HttpStats {
    trakt: TraktStats
}

export interface GlobalStats {
    http: HttpStats
}

export const global_stats: GlobalStats = { http: { trakt: { errors: 0, get: 0, post: 0 } } }

export function initializeGlobals(): void {
    global_stats.http = { trakt: { errors: 0, get: 0, post: 0 } }
}
