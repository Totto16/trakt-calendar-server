


type TraktStats = {
    errors: number
    get: number
    post: number
}

type HttpStats = {
    trakt: TraktStats
}

export type GlobalStats = {
    http: HttpStats
}

export const global_stats: GlobalStats = { http: { trakt: { errors: 0, get: 0, post: 0 } } }

export function initializeGlobals(): void {
    global_stats.http = { trakt: { errors: 0, get: 0, post: 0 } }
}
