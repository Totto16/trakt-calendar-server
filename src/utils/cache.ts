import { AxiosError } from "axios"
import { getSummaryEpisode, getSummaryMovie, getSummaryShow, to_trakt_id, type EpisodeSummary, type Movie, type MovieSummary, type Show, type ShowSummary, type TraktId } from "../services/trakt"
import { getTraktCacheEntryFor, setTraktCacheEntryFor, type SummaryFor } from "./blob"
import { addToDateFrac, type TimeRange } from "./date"
import { addTraktCache, addTraktEpisodeMap, getCacheEntries, getTraktEpisodeMap, TraktType, updateTraktCacheSetAsUpdated, type TraktCache } from "./db"
import { sql_bigint, sql_enum, sql_int, sql_peel, SQLPeeledType } from "./sql"


async function getCachedEntries<T extends TraktType>(type: T, ids: Set<SQLPeeledType<TraktId>>): Promise<Map<SQLPeeledType<TraktId>, SummaryFor<T>>> {

    const entries = await getCacheEntries([...ids].map(id => sql_bigint(id)), sql_enum(type))

    const entriesMap = new Map<SQLPeeledType<TraktId>, TraktCache>(
        entries.map(entry => [sql_peel(entry.trakt_id), entry])
    );

    const resultMap = new Map<SQLPeeledType<TraktId>, SummaryFor<T>>();

    const promises: Promise<void>[] = []

    for (const id of ids) {
        const entry = entriesMap.get(id)
        if (entry) {
            promises.push((async (): Promise<void> => {
                const value = await getTraktCacheEntryFor<T>(type, sql_peel(entry.cache_id))
                if (value) {
                    resultMap.set(id, value)
                }
            })())
        }
    }

    await Promise.all(promises)

    return resultMap;
}

async function addTraktCacheEntryFor<T extends TraktType>(type: T, trakt_id: TraktId, summary: SummaryFor<T>): Promise<void> {

    const entry = await addTraktCache(trakt_id, sql_enum(type))

    await setTraktCacheEntryFor<T>(type, sql_peel(entry.cache_id), summary)

}

export async function updateTraktCacheEntryFor<T extends TraktType>(type: T, trakt_id: TraktId, summary: SummaryFor<T>): Promise<void> {

    const entry = await updateTraktCacheSetAsUpdated(trakt_id)

    await setTraktCacheEntryFor<T>(type, sql_peel(entry.cache_id), summary)

}



type FillOptionsRaw<T extends TraktType> = {
    callback: (id: TraktId, entry: SummaryFor<T>) => Promise<boolean> | boolean
}

export type EpisodeData = {
    show_id: TraktId,
    season: number
    episode: number
}

export type FillOptions<T extends TraktType> = T extends TraktType.episode ? FillOptionsRaw<T> & { map: Map<SQLPeeledType<TraktId>, EpisodeData> }
    : FillOptionsRaw<T>

function isRateLimitError(err: unknown): err is AxiosError {
    if (err instanceof AxiosError) {
        if (err.response?.status === 429) {
            return true
        }
    }
    return false;
}

function parseIntSafe(value: string | undefined | null): number | null {
    if (value === undefined || value === null) {
        return null;
    }

    const result = parseInt(value)
    if (isNaN(result)) {
        return null
    }

    return result
}

type EntryResultOk = {
    type: "ok"
}

type EntryResultErr = {
    type: "err"
    err: Error
}

type EntryResultAborted = {
    type: "aborted"
}

type EntryResultRateLimited = {
    type: "rate_limited"
    retry_after: null | TimeRange
}

export type FillAddCallback<T extends TraktType> = (type: T, trakt_id: TraktId, summary: SummaryFor<T>) => Promise<void>;

export type EntryResult = EntryResultOk | EntryResultErr | EntryResultRateLimited | EntryResultAborted

export async function processEntries<T extends TraktType>(type: T, id: SQLPeeledType<TraktId>, options: FillOptions<T>, add_callback: FillAddCallback<T>): Promise<EntryResult> {
    try {
        switch (type) {
            case TraktType.show: {
                const trakt_id = to_trakt_id(id)
                const summary = await getSummaryShow(null, trakt_id)
                const [canProceed, _] = await Promise.all([(options as FillOptions<TraktType.show>).callback(trakt_id, summary), (add_callback as FillAddCallback<TraktType.show>)(type, trakt_id, summary)])
                if (!canProceed) {
                    return { type: "aborted" }
                }

                return { "type": "ok" };
            }
            case TraktType.episode: {
                const trakt_id = to_trakt_id(id)

                const entry = (options as FillOptions<TraktType.episode>).map.get(id)

                if (entry == undefined) {
                    throw new Error("Invalid get of episode")
                }

                const summary = await getSummaryEpisode(null, entry.show_id, entry.season, entry.episode)
                const [canProceed, _] = await Promise.all([(options as FillOptions<TraktType.episode>).callback(trakt_id, summary), (add_callback as FillAddCallback<TraktType.episode>)(type, trakt_id, summary)])
                if (!canProceed) {
                    return { type: "aborted" }
                }

                return { "type": "ok" };
            }
            case TraktType.movie: {
                const trakt_id = to_trakt_id(id)
                const summary = await getSummaryMovie(null, trakt_id)
                const [canProceed, _] = await Promise.all([(options as FillOptions<TraktType.movie>).callback(trakt_id, summary), (add_callback as FillAddCallback<TraktType.movie>)(type, trakt_id, summary)])
                if (!canProceed) {
                    return { type: "aborted" }
                }

                return { "type": "ok" };
            }
            default: {
                throw new Error("Invalid trakt type")
            }
        }

    } catch (err) {
        if (isRateLimitError(err)) {
            // see: https://developer.trakt.tv/docs/rate-limiting
            const retry_after = parseIntSafe(err.response?.headers["Retry-After"] as string | undefined);

            return { type: "rate_limited", retry_after: retry_after ? { range: "sec", amount: retry_after } : null };
        }

        return { type: "err", err: err as Error }
    }

}

async function fillEntries<T extends TraktType>(type: T, ids: Set<SQLPeeledType<TraktId>>, options: FillOptions<T>): Promise<EntryResult> {
    for (const id of ids) {
        const result = await processEntries(type, id, options, addTraktCacheEntryFor)
        if (result.type != "ok") {
            return result
        }
    }

    return { type: "ok" };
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
    return !!((show as { __extended?: boolean }).__extended)
}

export function isExtendedMovie(movie: AnyMovie): movie is ExtendedMovie {
    return !!((movie as { __extended?: boolean }).__extended)
}

export type ExtendOptions = {
    runtime: TimeRange
    start: Date
}

async function persistEpisodeMap(episodesMap: Map<SQLPeeledType<TraktId>, EpisodeData>): Promise<void> {

    console.error("persistEpisodeMap", Object.entries(episodesMap))

    await Promise.all((Object.entries(episodesMap) as [unknown, unknown][] as [SQLPeeledType<TraktId>, EpisodeData][]).map(async ([key, value]): Promise<void> => {

        const entry = await getTraktEpisodeMap(sql_bigint(key))

        if (entry == null) {
            await addTraktEpisodeMap(sql_bigint(key), { show_id: value.show_id, season: sql_int(value.season), episode: sql_int(value.episode), })
        }


    }))


}

export async function extendEntries(originalShows: Show[], originalMovies: Movie[], options: ExtendOptions): Promise<[AnyShow[], AnyMovie[]]> {


    const need: Record<TraktType, Set<SQLPeeledType<TraktId>>> = { "episode": new Set(), "show": new Set(), "movie": new Set() }

    const episodesMap: Map<SQLPeeledType<TraktId>, EpisodeData> = new Map<SQLPeeledType<TraktId>, EpisodeData>()

    { // setup needed ids

        for (const show of originalShows) {

            need["show"].add(sql_peel(show.show.ids.trakt))


            need["episode"].add(sql_peel(show.episode.ids.trakt))
            episodesMap.set(sql_peel(show.episode.ids.trakt), {
                show_id: show.show.ids.trakt,
                season: show.episode.season,
                episode: show.episode.number,
            })
        }

        for (const movie of originalMovies) {
            need["movie"].add(sql_peel(movie.movie.ids.trakt))

        }
    }

    // persist map for later usage (especially in cronjobs), we don't await it here, as nothing depends on this, we eventually await it, so that it is finished until the end
    const persistMap = persistEpisodeMap(episodesMap)

    // get already cached entries

    const [cachedShows, cachedEpisodes, cachedMovies]: [Map<number | bigint, ShowSummary>, Map<number | bigint, EpisodeSummary>, Map<number | bigint, MovieSummary>] = await Promise.all([getCachedEntries<TraktType.show>(TraktType.show, need["show"]), getCachedEntries<TraktType.episode>(TraktType.episode, need["episode"]), getCachedEntries<TraktType.movie>(TraktType.movie, need["movie"])])


    { // update needed entries, remove the ones we got
        for (const [show, _] of cachedShows) {
            need["show"].delete(show)
        }

        for (const [episode, _] of cachedEpisodes) {
            need["episode"].delete(episode)
        }

        for (const [movie, _] of cachedMovies) {
            need["movie"].delete(movie)
        }


    }


    // TODO: decide based on attributes when to refresh the cache (e.g. number of episodes changed, see all present attributes in the normal info from the calendar) and based on the last_updated timestamp! 


    {

        // stop at 90% of the runtime or at a ratelimit (ratelimit is handled internally)
        const stopAt = addToDateFrac(options.start, options.runtime, 0.9)

        // setup new cached entries, this is done sequentially (atm), as we need to catch ratelimits and also the function duration limit
        //TODO: maybe use batches?
        for (const type of [TraktType.show, TraktType.episode, TraktType.movie]) {

            const callback = <T extends TraktType>(id: TraktId, entry: SummaryFor<T>): boolean => {

                switch (type) {
                    case TraktType.show: {
                        cachedShows.set(sql_peel(id), entry as SummaryFor<TraktType.show>)
                        break;
                    }
                    case TraktType.episode: {
                        cachedEpisodes.set(sql_peel(id), entry as SummaryFor<TraktType.episode>)
                        break;
                    }
                    case TraktType.movie: {
                        cachedMovies.set(sql_peel(id), entry as SummaryFor<TraktType.movie>)
                        break;
                    }
                    default: {
                        throw new Error("Invalid trakt type")
                    }
                }

                const now = new Date()

                return (stopAt.getTime() >= now.getTime());
            }

            const fillOptions = type == TraktType.episode ? {
                callback,
                map: episodesMap
            } : {
                callback
            }

            const result = await fillEntries(type, need[type], fillOptions)

            if (!result) {
                break;
            }

        }

    }

    const shows: AnyShow[] = []
    const movies: AnyMovie[] = []

    {// setup the final lists
        for (const show of originalShows) {

            const showEntry = cachedShows.get(sql_peel(show.show.ids.trakt))
            const episodeEntry = cachedEpisodes.get(sql_peel(show.episode.ids.trakt))

            if (showEntry && episodeEntry) {
                const extendedShow: ExtendedShow = {
                    __extended: true,
                    original: show,
                    show: showEntry,
                    episode: episodeEntry,

                }
                shows.push(extendedShow)
            } else {
                shows.push(show)
            }

        }

        for (const movie of originalMovies) {
            const movieEntry = cachedMovies.get(sql_peel(movie.movie.ids.trakt))

            if (movieEntry) {
                const extendedMovie: ExtendedMovie = {
                    __extended: true,
                    original: movie,
                    movie: movieEntry

                }
                movies.push(extendedMovie)
            } else {
                movies.push(movie)
            }

        }

    }

    // wait until this is finished
    await persistMap

    return [shows, movies]
}
