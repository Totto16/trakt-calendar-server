import { AxiosError } from "axios"
import { getEpisodeTranslation, getMovieTranslation, getShowTranslation, getSummaryEpisode, getSummaryMovie, getSummaryShow, to_trakt_id, type EpisodeSummary, type EpisodeTranslation, type EpisodeTranslationSingle, type Movie, type MovieSummary, type MovieTranslation, type MovieTranslationSingle, type Show, type ShowSummary, type ShowTranslation, type ShowTranslationSingle, type TraktId } from "../services/trakt"
import { getTraktCacheEntryFor, getTraktTranslateCacheEntryFor, setTraktCacheEntryFor, setTraktTranslateCacheEntryFor, type SummaryFor, type TranslationFor } from "./blob"
import { addToDateFrac, type TimeRange } from "./date"
import { addTraktCache, addTraktEpisodeMap, addTraktTranslateCache, getCacheEntries, getTraktEpisodeMap, getTranslateCacheEntries, TraktType, updateTraktCacheSetAsUpdated, type TraktCache, type TraktTranslateCache } from "./db"
import { sql_bigint, sql_char, sql_enum, sql_int, sql_peel, SQLPeeledType } from "./sql"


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

async function getCachedTranslationEntries<T extends TraktType>(language: string, type: T, ids: Set<SQLPeeledType<TraktId>>): Promise<Map<SQLPeeledType<TraktId>, TranslationFor<T>>> {

    const entries = await getTranslateCacheEntries([...ids].map(id => sql_bigint(id)), sql_char<2>(language, 2))

    const entriesMap = new Map<SQLPeeledType<TraktId>, TraktTranslateCache>(
        entries.map(entry => [sql_peel(entry.trakt_id), entry])
    );

    const resultMap = new Map<SQLPeeledType<TraktId>, TranslationFor<T>>();

    const promises: Promise<void>[] = []

    for (const id of ids) {
        const entry = entriesMap.get(id)
        if (entry) {
            promises.push((async (): Promise<void> => {
                const value = await getTraktTranslateCacheEntryFor<T>(type, language, sql_peel(entry.cache_id))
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



type FillOptionsRaw<E> = {
    callback: (id: TraktId, entry: E) => Promise<boolean> | boolean
}

export type EpisodeData = {
    show_id: TraktId,
    season: number
    episode: number
}

type FillOptionsImpl<T extends TraktType, E> = T extends TraktType.episode ? FillOptionsRaw<E> & { map: Map<SQLPeeledType<TraktId>, EpisodeData> }
    : FillOptionsRaw<E>

export type FillOptionsEntry<T extends TraktType> = FillOptionsImpl<T, SummaryFor<T>>

export type FillOptionsTranslation<T extends TraktType> = FillOptionsImpl<T, TranslationFor<T>>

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

export type FillAddCallbackEntry<T extends TraktType> = (type: T, trakt_id: TraktId, summary: SummaryFor<T>) => Promise<void>;

export type FillAddCallbackTranslation<T extends TraktType> = (type: T, language: string, trakt_id: TraktId, summary: TranslationFor<T>) => Promise<void>;

export type EntryResult = EntryResultOk | EntryResultErr | EntryResultRateLimited | EntryResultAborted

export async function processEntries<T extends TraktType>(type: T, id: SQLPeeledType<TraktId>, options: FillOptionsEntry<T>, add_callback: FillAddCallbackEntry<T>): Promise<EntryResult> {
    try {
        switch (type) {
            case TraktType.show: {
                const trakt_id = to_trakt_id(id)
                const summary = await getSummaryShow(null, trakt_id)
                const [canProceed, _] = await Promise.all([(options as FillOptionsEntry<TraktType.show>).callback(trakt_id, summary), (add_callback as FillAddCallbackEntry<TraktType.show>)(type, trakt_id, summary)])
                if (!canProceed) {
                    return { type: "aborted" }
                }

                return { "type": "ok" };
            }
            case TraktType.episode: {
                const trakt_id = to_trakt_id(id)

                const entry = (options as FillOptionsEntry<TraktType.episode>).map.get(id)

                if (entry == undefined) {
                    throw new Error("Invalid get of episode")
                }

                const summary = await getSummaryEpisode(null, entry.show_id, entry.season, entry.episode)
                const [canProceed, _] = await Promise.all([(options as FillOptionsEntry<TraktType.episode>).callback(trakt_id, summary), (add_callback as FillAddCallbackEntry<TraktType.episode>)(type, trakt_id, summary)])
                if (!canProceed) {
                    return { type: "aborted" }
                }

                return { "type": "ok" };
            }
            case TraktType.movie: {
                const trakt_id = to_trakt_id(id)
                const summary = await getSummaryMovie(null, trakt_id)
                const [canProceed, _] = await Promise.all([(options as FillOptionsEntry<TraktType.movie>).callback(trakt_id, summary), (add_callback as FillAddCallbackEntry<TraktType.movie>)(type, trakt_id, summary)])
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

async function fillEntries<T extends TraktType>(type: T, ids: Set<SQLPeeledType<TraktId>>, options: FillOptionsEntry<T>): Promise<EntryResult> {
    for (const id of ids) {
        const result = await processEntries(type, id, options, addTraktCacheEntryFor)
        if (result.type != "ok") {
            return result
        }
    }

    return { type: "ok" };
}

async function addTraktTranslateCacheEntryFor<T extends TraktType>(type: T, language: string, trakt_id: TraktId, summary: TranslationFor<T>): Promise<void> {

    const entry = await addTraktTranslateCache(trakt_id, sql_char<2>(language, 2));

    await setTraktTranslateCacheEntryFor<T>(type, language, sql_peel(entry.cache_id), summary)

}


export async function processTranslationEntries<T extends TraktType>(type: T, language: string, id: SQLPeeledType<TraktId>, options: FillOptionsTranslation<T>, add_callback: FillAddCallbackTranslation<T>): Promise<EntryResult> {
    try {
        switch (type) {
            case TraktType.show: {
                const trakt_id = to_trakt_id(id)
                const summary = await getShowTranslation(null, trakt_id)
                const [canProceed, _] = await Promise.all([(options as FillOptionsTranslation<TraktType.show>).callback(trakt_id, summary), (add_callback as FillAddCallbackTranslation<TraktType.show>)(type, language, trakt_id, summary)])
                if (!canProceed) {
                    return { type: "aborted" }
                }

                return { "type": "ok" };
            }
            case TraktType.episode: {
                const trakt_id = to_trakt_id(id)

                const entry = (options as FillOptionsTranslation<TraktType.episode>).map.get(id)

                if (entry == undefined) {
                    throw new Error("Invalid get of episode")
                }

                const summary = await getEpisodeTranslation(null, entry.show_id, entry.season, entry.episode)
                const [canProceed, _] = await Promise.all([(options as FillOptionsTranslation<TraktType.episode>).callback(trakt_id, summary), (add_callback as FillAddCallbackTranslation<TraktType.episode>)(type, language, trakt_id, summary)])
                if (!canProceed) {
                    return { type: "aborted" }
                }

                return { "type": "ok" };
            }
            case TraktType.movie: {
                const trakt_id = to_trakt_id(id)
                const summary = await getMovieTranslation(null, trakt_id)
                const [canProceed, _] = await Promise.all([(options as FillOptionsTranslation<TraktType.movie>).callback(trakt_id, summary), (add_callback as FillAddCallbackTranslation<TraktType.movie>)(type, language, trakt_id, summary)])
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

async function fillTranslationEntries<T extends TraktType>(type: T, language: string, ids: Set<SQLPeeledType<TraktId>>, options: FillOptionsTranslation<T>): Promise<EntryResult> {
    for (const id of ids) {
        const result = await processTranslationEntries(type, language, id, options, addTraktTranslateCacheEntryFor)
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

type AllShowTranslation = {
    show: ShowTranslationSingle | null
    episode: EpisodeTranslationSingle | null
}

export type TranslatedShow = {
    show: AnyShow
    translations: AllShowTranslation | null
}


export type AnyMovie = Movie | ExtendedMovie

export type TranslatedMovie = {
    movie: AnyMovie
    translation: MovieTranslationSingle | null
}


export function isExtendedShow(show: AnyShow): show is ExtendedShow {
    return !!((show as { __extended?: boolean }).__extended)
}

export function isExtendedMovie(movie: AnyMovie): movie is ExtendedMovie {
    return !!((movie as { __extended?: boolean }).__extended)
}

export type ExtendOptions = {
    runtime: TimeRange
    start: Date
    language: string
}

async function persistEpisodeMap(episodesMap: Map<SQLPeeledType<TraktId>, EpisodeData>): Promise<void> {

    await Promise.all([...episodesMap.entries()].map(async ([key, value]): Promise<void> => {

        const entry = await getTraktEpisodeMap(sql_bigint(key))

        if (entry == null) {
            await addTraktEpisodeMap(sql_bigint(key), { show_id: value.show_id, season: sql_int(value.season), episode: sql_int(value.episode), })
        }


    }))

}

interface HasLanguage {
    language: string
}

function getTranslationForLanguage<T extends HasLanguage>(language: string, entries: T[] | null): T | null {
    if (entries === null) {
        return null;
    }

    for (const entry of entries) {
        if (entry.language == language) {
            return entry;
        }
    }


    return null;
}

export async function extendEntries(originalShows: Show[], originalMovies: Movie[], options: ExtendOptions): Promise<[TranslatedShow[], TranslatedMovie[]]> {


    const need: { entry: Record<TraktType, Set<SQLPeeledType<TraktId>>>, translation: Record<TraktType, Set<SQLPeeledType<TraktId>>> } = { entry: { "episode": new Set(), "show": new Set(), "movie": new Set() }, translation: { "episode": new Set(), "show": new Set(), "movie": new Set() } }

    const episodesMap: Map<SQLPeeledType<TraktId>, EpisodeData> = new Map<SQLPeeledType<TraktId>, EpisodeData>()

    { // setup needed ids

        for (const show of originalShows) {
            need.entry["show"].add(sql_peel(show.show.ids.trakt))
            need.translation["show"].add(sql_peel(show.show.ids.trakt))

            need.entry["episode"].add(sql_peel(show.episode.ids.trakt))
            need.translation["episode"].add(sql_peel(show.episode.ids.trakt))

            episodesMap.set(sql_peel(show.episode.ids.trakt), {
                show_id: show.show.ids.trakt,
                season: show.episode.season,
                episode: show.episode.number,
            })
        }

        for (const movie of originalMovies) {
            need.entry["movie"].add(sql_peel(movie.movie.ids.trakt))
            need.translation["movie"].add(sql_peel(movie.movie.ids.trakt))
        }
    }

    // persist map for later usage (especially in cronjobs), we don't await it here, as nothing depends on this, we eventually await it, so that it is finished until the end
    const persistMap = persistEpisodeMap(episodesMap)

    // get already cached entries

    const [cachedShowEntries, cachedEpisodeEntries, cachedMovieEntries, cachedShowTranslations, cachedEpisodeTranslations, cachedMovieTranslations]: [Map<number | bigint, ShowSummary>, Map<number | bigint, EpisodeSummary>, Map<number | bigint, MovieSummary>, Map<number | bigint, ShowTranslation>, Map<number | bigint, EpisodeTranslation>, Map<number | bigint, MovieTranslation>] = await Promise.all([
        getCachedEntries<TraktType.show>(TraktType.show, need.entry["show"]),
        getCachedEntries<TraktType.episode>(TraktType.episode, need.entry["episode"]),
        getCachedEntries<TraktType.movie>(TraktType.movie, need.entry["movie"]),
        getCachedTranslationEntries<TraktType.show>(options.language, TraktType.show, need.translation["show"]),
        getCachedTranslationEntries<TraktType.episode>(options.language, TraktType.episode, need.translation["episode"]),
        getCachedTranslationEntries<TraktType.movie>(options.language, TraktType.movie, need.translation["movie"]),
    ])


    { // update needed entries, remove the ones we got
        for (const [show, _] of cachedShowEntries) {
            need.entry["show"].delete(show)
        }

        for (const [episode, _] of cachedEpisodeEntries) {
            need.entry["episode"].delete(episode)
        }

        for (const [movie, _] of cachedMovieEntries) {
            need.entry["movie"].delete(movie)
        }

        /// translations

        for (const [show, _] of cachedShowTranslations) {
            need.translation["show"].delete(show)
        }

        for (const [episode, _] of cachedEpisodeTranslations) {
            need.translation["episode"].delete(episode)
        }

        for (const [movie, _] of cachedMovieTranslations) {
            need.translation["movie"].delete(movie)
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
                        cachedShowEntries.set(sql_peel(id), entry as SummaryFor<TraktType.show>)
                        break;
                    }
                    case TraktType.episode: {
                        cachedEpisodeEntries.set(sql_peel(id), entry as SummaryFor<TraktType.episode>)
                        break;
                    }
                    case TraktType.movie: {
                        cachedMovieEntries.set(sql_peel(id), entry as SummaryFor<TraktType.movie>)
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

            const result = await fillEntries(type, need.entry[type], fillOptions)

            if (!result) {
                break;
            }

        }

        // now for translations

        for (const type of [TraktType.show, TraktType.episode, TraktType.movie]) {

            const callback = <T extends TraktType>(id: TraktId, entry: TranslationFor<T>): boolean => {

                switch (type) {
                    case TraktType.show: {
                        cachedShowTranslations.set(sql_peel(id), entry as TranslationFor<TraktType.show>)
                        break;
                    }
                    case TraktType.episode: {
                        cachedEpisodeTranslations.set(sql_peel(id), entry as TranslationFor<TraktType.episode>)
                        break;
                    }
                    case TraktType.movie: {
                        cachedMovieTranslations.set(sql_peel(id), entry as TranslationFor<TraktType.movie>)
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

            const result = await fillTranslationEntries(type, options.language, need.translation[type], fillOptions)

            if (!result) {
                break;
            }

        }


    }

    const shows: TranslatedShow[] = []
    const movies: TranslatedMovie[] = []

    {// setup the final lists
        for (const show of originalShows) {

            const showEntry = cachedShowEntries.get(sql_peel(show.show.ids.trakt))
            const episodeEntry = cachedEpisodeEntries.get(sql_peel(show.episode.ids.trakt))

            let showImpl: AnyShow

            if (showEntry && episodeEntry) {
                const extendedShow: ExtendedShow = {
                    __extended: true,
                    original: show,
                    show: showEntry,
                    episode: episodeEntry,

                }
                showImpl = extendedShow
            } else {
                showImpl = show
            }

            const showTranslationEntry = getTranslationForLanguage(options.language, cachedShowTranslations.get(sql_peel(show.show.ids.trakt)) ?? null)
            const episodeTranslationEntry = getTranslationForLanguage(options.language, cachedEpisodeTranslations.get(sql_peel(show.episode.ids.trakt)) ?? null)
            const translations: AllShowTranslation | null = { episode: episodeTranslationEntry, show: showTranslationEntry }

            shows.push({ show: showImpl, translations })


        }

        for (const movie of originalMovies) {
            const movieEntry = cachedMovieEntries.get(sql_peel(movie.movie.ids.trakt))

            let movieImpl: AnyMovie

            if (movieEntry) {
                const extendedMovie: ExtendedMovie = {
                    __extended: true,
                    original: movie,
                    movie: movieEntry

                }
                movieImpl = extendedMovie
            } else {
                movieImpl = movie
            }

            const translation: MovieTranslationSingle | null = getTranslationForLanguage(options.language, cachedMovieTranslations.get(sql_peel(movie.movie.ids.trakt)) ?? null)


            movies.push({ movie: movieImpl, translation })

        }

    }

    // wait until this is finished
    await persistMap

    return [shows, movies]
}
