import { AxiosError } from "axios"
import { getEpisodeTranslations, getMovieTranslations, getShowTranslations, getSummaryEpisode, getSummaryMovie, getSummaryShow, to_bigint, type EpisodeSummary, type EpisodeTranslation, type EpisodeTranslations, type Movie, type MovieSummary, type MovieTranslation, type MovieTranslations, type Show, type ShowSummary, type ShowTranslation, type ShowTranslations, type TraktId } from "../services/trakt"
import { getTraktCacheEntryFor, getTraktTranslateCacheEntryFor, setTraktCacheEntryFor, setTraktTranslateCacheEntryFor, type SummaryFor, type TranslationsFor } from "./blob"
import { addToDateFrac, type TimeRange } from "./date"
import { type CalendarInfo, prisma, type TraktCache, type TraktEpisodeMap, type TraktTranslateCache, TraktType } from "@platform/db"


async function getCachedEntries<T extends TraktType>(type: T, ids: Set<TraktId>): Promise<Map<TraktId, SummaryFor<T>>> {

    const entries: TraktCache[] = await prisma.traktCache.findMany({
        where: {
            type: type,
            trakt_id: {
                in: [...ids]
            }

        }
    })

    const entriesMap = new Map<TraktId, TraktCache>(
        entries.map(entry => [entry.trakt_id, entry])
    );

    const resultMap = new Map<TraktId, SummaryFor<T>>();

    const promises: Promise<void>[] = []

    for (const id of ids) {
        const entry = entriesMap.get(id)
        if (entry) {
            promises.push((async (): Promise<void> => {
                const value = await getTraktCacheEntryFor<T>(type, entry.cache_id)
                if (value) {
                    resultMap.set(id, value)
                }
            })())
        }
    }

    await Promise.all(promises)

    return resultMap;
}

async function getCachedTranslationEntries<T extends TraktType>(type: T, ids: Set<TraktId>): Promise<Map<TraktId, TranslationsFor<T>>> {

    const entries: TraktTranslateCache[] = await prisma.traktTranslateCache.findMany({
        where: {
            trakt_id: {
                in: [...ids]
            }
        }
    })

    const entriesMap = new Map<TraktId, TraktTranslateCache>(
        entries.map(entry => [entry.trakt_id, entry])
    );

    const resultMap = new Map<TraktId, TranslationsFor<T>>();

    const promises: Promise<void>[] = []

    for (const id of ids) {
        const entry = entriesMap.get(id)
        if (entry) {
            promises.push((async (): Promise<void> => {
                const value = await getTraktTranslateCacheEntryFor<T>(type, entry.cache_id)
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

    const entry: TraktCache = await prisma.traktCache.create({
        data: {
            trakt_id,
            type,
        }
    })

    await setTraktCacheEntryFor<T>(type, entry.cache_id, summary)

}

export async function updateTraktCacheEntryFor<T extends TraktType>(type: T, trakt_id: TraktId, summary: SummaryFor<T>): Promise<void> {

    const entry: TraktCache = await prisma.traktCache.update({ where: { trakt_id }, data: { needs_update: false, last_updated: new Date(), } })

    await setTraktCacheEntryFor<T>(type, entry.cache_id, summary)

}


export async function updateTraktTranslateCacheEntryFor<T extends TraktType>(type: T, trakt_id: TraktId, translations: TranslationsFor<T>): Promise<void> {

    const entry: TraktTranslateCache = await prisma.traktTranslateCache.update({ where: { trakt_id }, data: { needs_update: false, last_updated: new Date(), } })

    await setTraktTranslateCacheEntryFor<T>(type, entry.cache_id, translations)

}



interface FillOptionsRaw<E> {
    callback: (id: TraktId, entry: E) => Promise<boolean> | boolean
}

export interface EpisodeData {
    show_id: TraktId,
    season: number
    episode: number
}

type FillOptionsImpl<T extends TraktType, E> = T extends typeof TraktType.episode ? FillOptionsRaw<E> & { map: Map<TraktId, EpisodeData> }
    : FillOptionsRaw<E>

export type FillOptionsEntry<T extends TraktType> = FillOptionsImpl<T, SummaryFor<T>>

export type FillOptionsTranslation<T extends TraktType> = FillOptionsImpl<T, TranslationsFor<T>>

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

interface EntryResultOk {
    type: "ok"
}

interface EntryResultErr {
    type: "err"
    err: Error
}

interface EntryResultAborted {
    type: "aborted"
}

interface EntryResultRateLimited {
    type: "rate_limited"
    retry_after: null | TimeRange
}

export type FillAddCallbackEntryImpl<T extends TraktType, E> = (type: T, trakt_id: TraktId, summary: E) => Promise<void>;

export type FillAddCallbackEntry<T extends TraktType> = FillAddCallbackEntryImpl<T, SummaryFor<T>>

export type FillAddCallbackTranslation<T extends TraktType> = FillAddCallbackEntryImpl<T, TranslationsFor<T>>

export type EntryResult = EntryResultOk | EntryResultErr | EntryResultRateLimited | EntryResultAborted

export async function processEntries<T extends TraktType>(type: T, trakt_id: TraktId, options: FillOptionsEntry<T>, add_callback: FillAddCallbackEntry<T>): Promise<EntryResult> {
    try {
        switch (type) {
            case TraktType.show: {
                const summary = await getSummaryShow(null, trakt_id)
                const [canProceed, _] = await Promise.all([(options as FillOptionsEntry<typeof TraktType.show>).callback(trakt_id, summary), (add_callback as FillAddCallbackEntry<typeof TraktType.show>)(type, trakt_id, summary)])
                if (!canProceed) {
                    return { type: "aborted" }
                }

                return { "type": "ok" };
            }
            case TraktType.episode: {

                const entry = (options as FillOptionsEntry<typeof TraktType.episode>).map.get(trakt_id)

                if (entry == undefined) {
                    throw new Error("Invalid get of episode")
                }

                const summary = await getSummaryEpisode(null, entry.show_id, entry.season, entry.episode)
                const [canProceed, _] = await Promise.all([(options as FillOptionsEntry<typeof TraktType.episode>).callback(trakt_id, summary), (add_callback as FillAddCallbackEntry<typeof TraktType.episode>)(type, trakt_id, summary)])
                if (!canProceed) {
                    return { type: "aborted" }
                }

                return { "type": "ok" };
            }
            case TraktType.movie: {
                const summary = await getSummaryMovie(null, trakt_id)
                const [canProceed, _] = await Promise.all([(options as FillOptionsEntry<typeof TraktType.movie>).callback(trakt_id, summary), (add_callback as FillAddCallbackEntry<typeof TraktType.movie>)(type, trakt_id, summary)])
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

        console.error(err)
        return { type: "err", err: err as Error }
    }

}

async function fillEntries<T extends TraktType>(type: T, ids: Set<TraktId>, options: FillOptionsEntry<T>): Promise<EntryResult> {
    for (const id of ids) {
        const result = await processEntries(type, id, options, addTraktCacheEntryFor)
        if (result.type != "ok") {
            return result
        }
    }

    return { type: "ok" };
}

async function addTraktTranslateCacheEntryFor<T extends TraktType>(type: T, trakt_id: TraktId, summary: TranslationsFor<T>): Promise<void> {

    const entry: TraktTranslateCache = await prisma.traktTranslateCache.create({
        data: {
            trakt_id
        }
    });

    await setTraktTranslateCacheEntryFor<T>(type, entry.cache_id, summary)

}


export async function processTranslationEntries<T extends TraktType>(type: T, trakt_id: TraktId, options: FillOptionsTranslation<T>, add_callback: FillAddCallbackTranslation<T>): Promise<EntryResult> {
    try {
        switch (type) {
            case TraktType.show: {
                const translations = await getShowTranslations(null, trakt_id, null)
                const [canProceed, _] = await Promise.all([(options as FillOptionsTranslation<typeof TraktType.show>).callback(trakt_id, translations), (add_callback as FillAddCallbackTranslation<typeof TraktType.show>)(type, trakt_id, translations)])
                if (!canProceed) {
                    return { type: "aborted" }
                }

                return { "type": "ok" };
            }
            case TraktType.episode: {

                const entry = (options as FillOptionsTranslation<typeof TraktType.episode>).map.get(trakt_id)

                if (entry == undefined) {
                    throw new Error("Invalid get of episode")
                }

                const translations = await getEpisodeTranslations(null, entry.show_id, entry.season, entry.episode, null)
                const [canProceed, _] = await Promise.all([(options as FillOptionsTranslation<typeof TraktType.episode>).callback(trakt_id, translations), (add_callback as FillAddCallbackTranslation<typeof TraktType.episode>)(type, trakt_id, translations)])
                if (!canProceed) {
                    return { type: "aborted" }
                }

                return { "type": "ok" };
            }
            case TraktType.movie: {
                const translations = await getMovieTranslations(null, trakt_id, null)
                const [canProceed, _] = await Promise.all([(options as FillOptionsTranslation<typeof TraktType.movie>).callback(trakt_id, translations), (add_callback as FillAddCallbackTranslation<typeof TraktType.movie>)(type, trakt_id, translations)])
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

        console.error(err)
        return { type: "err", err: err as Error }
    }

}

async function fillTranslationEntries<T extends TraktType>(type: T, ids: Set<TraktId>, options: FillOptionsTranslation<T>): Promise<EntryResult> {
    for (const id of ids) {
        const result = await processTranslationEntries(type, id, options, addTraktTranslateCacheEntryFor)
        if (result.type != "ok") {
            return result
        }
    }

    return { type: "ok" };
}


export interface ExtendedShow {
    __extended: true,
    original: Show
    show: ShowSummary
    episode: EpisodeSummary
}

export interface ExtendedMovie {
    __extended: true,
    original: Movie
    movie: MovieSummary
}

export type AnyShow = Show | ExtendedShow

interface AllShowTranslation {
    show: ShowTranslation | null
    episode: EpisodeTranslation | null
}

export interface TranslatedShow {
    show: AnyShow
    translations: AllShowTranslation | null
    info: CalendarInfo | null
}


export type AnyMovie = Movie | ExtendedMovie

export interface TranslatedMovie {
    movie: AnyMovie
    translation: MovieTranslation | null
    info: CalendarInfo | null
}


export function isExtendedShow(show: AnyShow): show is ExtendedShow {
    return !!((show as { __extended?: boolean }).__extended)
}

export function isExtendedMovie(movie: AnyMovie): movie is ExtendedMovie {
    return !!((movie as { __extended?: boolean }).__extended)
}

export interface ExtendOptions {
    runtime: TimeRange
    start: Date
    language: string
}

async function persistEpisodeMap(episodesMap: Map<TraktId, EpisodeData>): Promise<void> {

    await Promise.all([...episodesMap.entries()].map(async ([key, value]): Promise<void> => {

        const entry: TraktEpisodeMap | null = await prisma.traktEpisodeMap.findUnique({ where: { trakt_id: key } })

        if (entry == null) {
            await prisma.traktEpisodeMap.create({ data: { trakt_id: key, show_id: value.show_id, season: value.season, episode: value.episode, } })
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

async function getCalendarInfoFor(ids: TraktId[]): Promise<Map<TraktId, CalendarInfo>> {

    const entries: CalendarInfo[] = await prisma.calendarInfo.findMany({
        where: {
            trakt_id: {
                in: ids
            }
        }
    })

    const map = new Map<TraktId, CalendarInfo>(
        entries.map(entry => [entry.trakt_id, entry])
    );

    return map

}

export async function extendEntries(originalShows: Show[], originalMovies: Movie[], options: ExtendOptions): Promise<[TranslatedShow[], TranslatedMovie[]]> {


    const need: { entry: Record<TraktType, Set<TraktId>>, translation: Record<TraktType, Set<TraktId>> } = { entry: { "episode": new Set(), "show": new Set(), "movie": new Set() }, translation: { "episode": new Set(), "show": new Set(), "movie": new Set() } }

    const episodesMap: Map<TraktId, EpisodeData> = new Map<TraktId, EpisodeData>()

    { // setup needed ids

        for (const show of originalShows) {
            const show_id = to_bigint(show.show.ids.trakt)
            const episode_id = to_bigint(show.episode.ids.trakt)

            need.entry.show.add(show_id)
            need.translation.show.add(show_id)

            need.entry.episode.add(episode_id)
            need.translation.episode.add(episode_id)

            episodesMap.set(episode_id, {
                show_id: show_id,
                season: show.episode.season,
                episode: show.episode.number,
            })
        }

        for (const movie of originalMovies) {
            const movie_id = to_bigint(movie.movie.ids.trakt)

            need.entry.movie.add(movie_id)
            need.translation.movie.add(movie_id)
        }
    }

    // persist map for later usage (especially in cronjobs), we don't await it here, as nothing depends on this, we eventually await it, so that it is finished until the end
    const persistMapPromise: Promise<void> = persistEpisodeMap(episodesMap)

    // get the info for every needed if (movie and episode, we don't await it here, just start it here, it is awaited when needed)
    const [episodeCalendarInfoPromise, movieCalendarInfoPromise] = [
        getCalendarInfoFor([...need.entry.episode]),
        getCalendarInfoFor([...need.entry.movie]),
    ]

    // get already cached entries

    const [cachedShowEntries, cachedEpisodeEntries, cachedMovieEntries, cachedShowTranslations, cachedEpisodeTranslations, cachedMovieTranslations]: [Map<bigint, ShowSummary>, Map<bigint, EpisodeSummary>, Map<bigint, MovieSummary>, Map<bigint, ShowTranslations>, Map<bigint, EpisodeTranslations>, Map<bigint, MovieTranslations>] = await Promise.all([
        getCachedEntries<typeof TraktType.show>(TraktType.show, need.entry.show),
        getCachedEntries<typeof TraktType.episode>(TraktType.episode, need.entry.episode),
        getCachedEntries<typeof TraktType.movie>(TraktType.movie, need.entry.movie),
        getCachedTranslationEntries<typeof TraktType.show>(TraktType.show, need.translation.show),
        getCachedTranslationEntries<typeof TraktType.episode>(TraktType.episode, need.translation.episode),
        getCachedTranslationEntries<typeof TraktType.movie>(TraktType.movie, need.translation.movie),
    ])


    { // update needed entries, remove the ones we got
        for (const [show, _] of cachedShowEntries) {
            need.entry.show.delete(show)
        }

        for (const [episode, _] of cachedEpisodeEntries) {
            need.entry.episode.delete(episode)
        }

        for (const [movie, _] of cachedMovieEntries) {
            need.entry.movie.delete(movie)
        }

        /// translations

        for (const [show, _] of cachedShowTranslations) {
            need.translation.show.delete(show)
        }

        for (const [episode, _] of cachedEpisodeTranslations) {
            need.translation.episode.delete(episode)
        }

        for (const [movie, _] of cachedMovieTranslations) {
            need.translation.movie.delete(movie)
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
                        cachedShowEntries.set(id, entry as SummaryFor<typeof TraktType.show>)
                        break;
                    }
                    case TraktType.episode: {
                        cachedEpisodeEntries.set(id, entry as SummaryFor<typeof TraktType.episode>)
                        break;
                    }
                    case TraktType.movie: {
                        cachedMovieEntries.set(id, entry as SummaryFor<typeof TraktType.movie>)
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

            if (result.type != "ok") {
                break;
            }

        }

        // now for translations

        for (const type of [TraktType.show, TraktType.episode, TraktType.movie]) {

            const callback = <T extends TraktType>(id: TraktId, entry: TranslationsFor<T>): boolean => {

                switch (type) {
                    case TraktType.show: {
                        cachedShowTranslations.set(id, entry as TranslationsFor<typeof TraktType.show>)
                        break;
                    }
                    case TraktType.episode: {
                        cachedEpisodeTranslations.set(id, entry as TranslationsFor<typeof TraktType.episode>)
                        break;
                    }
                    case TraktType.movie: {
                        cachedMovieTranslations.set(id, entry as TranslationsFor<typeof TraktType.movie>)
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

            const result = await fillTranslationEntries(type, need.translation[type], fillOptions)

            if (result.type != "ok") {
                break;
            }

        }


    }

    // now we need that info. so await it
    const [episodeCalendarInfo, movieCalendarInfo] = await Promise.all([episodeCalendarInfoPromise, movieCalendarInfoPromise])


    const shows: TranslatedShow[] = []
    const movies: TranslatedMovie[] = []

    {// setup the final lists
        for (const show of originalShows) {
            const show_id = to_bigint(show.show.ids.trakt)
            const episode_id = to_bigint(show.episode.ids.trakt)

            const showEntry = cachedShowEntries.get(show_id)
            const episodeEntry = cachedEpisodeEntries.get(episode_id)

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

            const showTranslationEntry = getTranslationForLanguage(options.language, cachedShowTranslations.get(show_id) ?? null)
            const episodeTranslationEntry = getTranslationForLanguage(options.language, cachedEpisodeTranslations.get(episode_id) ?? null)

            const translations: AllShowTranslation | null = { episode: episodeTranslationEntry, show: showTranslationEntry }

            const info: CalendarInfo | null = episodeCalendarInfo.get(episode_id) ?? null

            shows.push({ show: showImpl, translations, info })


        }

        for (const movie of originalMovies) {
            const movie_id = to_bigint(movie.movie.ids.trakt)

            const movieEntry = cachedMovieEntries.get(movie_id)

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

            const translation: MovieTranslation | null = getTranslationForLanguage(options.language, cachedMovieTranslations.get(movie_id) ?? null)

            const info: CalendarInfo | null = movieCalendarInfo.get(movie_id) ?? null

            movies.push({ movie: movieImpl, translation, info })

        }

    }

    // wait until this is finished
    await persistMapPromise

    return [shows, movies]
}
