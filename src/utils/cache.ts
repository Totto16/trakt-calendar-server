import type { EpisodeSummary, Movie, MovieSummary, Show, ShowSummary, TraktId } from "../services/trakt"
import { getTraktCacheEntryFor, type SummaryFor } from "./blob"
import { getCacheEntries, TraktType, type TraktCache } from "./db"
import { sql_enum, sql_peel, SQLPeeledType } from "./sql"


async function getCachedEntries<T extends TraktType>(type: T, ids: Set<TraktId>): Promise<Map<SQLPeeledType<TraktId>, SummaryFor<T> | null>> {

    const entries = await getCacheEntries([...ids], sql_enum(type))

    const entriesMap = new Map<SQLPeeledType<TraktId>, TraktCache | null>(
        entries.map(entry => [sql_peel(entry.trakt_id), entry])
    );

    const resultMap = new Map<SQLPeeledType<TraktId>, SummaryFor<T> | null>();

    const promises: Promise<void>[] = []

    for (const id of ids) {
        const entry = entriesMap.get(sql_peel(id))
        if (entry !== null && entry !== undefined) {
            promises.push((async (): Promise<void> => {
                await getTraktCacheEntryFor<T>(type, sql_peel(entry.cache_id))
            })())
        }
    }

    await Promise.all(promises)

    return resultMap;
}

export type ExtendedShow = {
    __extended: true,
    original: Show
    show: ShowSummary
    episode: EpisodeSummary
}

export type ExtendedMovie = {
    __extended: true,
    original: Movie
    movie: MovieSummary
}

export type AnyShow = Show | ExtendedShow

export type AnyMovie = Movie | ExtendedMovie


export function isExtendedShow(show: AnyShow): show is ExtendedShow {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-explicit-any
    return !!((show as any).__extended)
}

export function isExtendedMovie(movie: AnyMovie): movie is ExtendedMovie {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-explicit-any
    return !!((movie as any).__extended)
}

export async function extendEntries(originalShows: Show[], originalMovies: Movie[]): Promise<[AnyShow[], AnyMovie[]]> {

    const shows: AnyShow[] = []
    const movies: AnyMovie[] = []

    const need: Record<TraktType, Set<TraktId>> = { "episode": new Set(), "show": new Set(), "movie": new Set() }

    for (const show of originalShows) {
        if (show.show?.ids?.trakt) {
            need["show"].add(show.show?.ids?.trakt)
        }
        if (show.episode?.ids?.trakt) {
            need["episode"].add(show.episode?.ids?.trakt)
        }
    }

    for (const movie of originalMovies) {
        if (movie.movie?.ids?.trakt) {
            need["movie"].add(movie.movie?.ids?.trakt)
        }
    }

// get already cached entries

    const cachedEntries: [Map<number | bigint, ShowSummary | null>, Map<number | bigint, EpisodeSummary | null>, Map<number | bigint, MovieSummary | null>] = await Promise.all([getCachedEntries<TraktType.show>(TraktType.show, need["show"]), getCachedEntries<TraktType.episode>(TraktType.episode, need["episode"]), getCachedEntries<TraktType.movie>(TraktType.movie, need["movie"])])

    // setup new cached entries, this is done sequentially
    await 



    return [shows, movies]


}
