// src/utils/dbs/blob.ts

import { get, put } from "@vercel/blob";
import type { EpisodeSummary, EpisodeTranslation, Movie, MovieSummary, MovieTranslation, Show, ShowSummary, ShowTranslation, TraktId } from "../services/trakt";
import type { TraktType, User } from "./db";
import { sql_peel } from "./sql";


function getUserFilenames(user: User) {
    return {
        episodesFile: `users/by_id/${sql_peel(user.user_id)}/episodes.json`,
        moviesFile: `users/by_id/${sql_peel(user.user_id)}/movies.json`,
    }
}

function getCacheFilename(type: TraktType, cache_id: string): string {
    return `cache/by_type/${type}/${cache_id}.json`
}

function getTranslateCacheFilename(type: TraktType, language: string, cache_id: string): string {
    return `cache/by_language/${language}/by_type/${type}/${cache_id}.json`
}


async function getJSONBlobOr<T>(pathname: string, def: T): Promise<T> {
    const result = await get(pathname, { access: "private" })

    if (result == null) {
        return def
    }

    return await new Response(result.stream).json() as T;
}

type ID = string | number | TraktId

async function updateArrayBlob<T>(pathname: string, array: T[], idFn: (entry: T) => ID | null | undefined): Promise<number> {
    const previous = await getJSONBlobOr<T[]>(pathname, [])

    const newData = []
    const ids: Set<ID> = new Set()

    //NOTE: use newer ones first, so that updates to the data get used first, and than the old data gets added
    for (const data of [...array, ...previous]) {
        const id = idFn(data)
        if (id === null || id === undefined) {
            continue;
        }

        if (!ids.has(id)) {
            newData.push(data)
            ids.add(id)
        }
    }

    const _result = await put(pathname, JSON.stringify(newData), { access: "private", allowOverwrite: true, contentType: 'application/json', })

    const addedAmount = newData.length - previous.length;

    return addedAmount

}


export async function getAllEntries(user: User): Promise<[Show[], Movie[]]> {

    const { episodesFile, moviesFile } = getUserFilenames(user);

    return await Promise.all([
        getJSONBlobOr<Show[]>(episodesFile, []),
        getJSONBlobOr<Movie[]>(moviesFile, [])
    ])
}


function getMovieId(movie: Movie): ID | null | undefined {
    return movie.movie.ids.trakt
}

function getShowId(show: Show): ID | null | undefined {
    return show.episode.ids.trakt
}

export async function addNewEntries(user: User, entries: [Show[], Movie[]]): Promise<[number, number]> {
    const [shows, movies] = entries
    const { episodesFile, moviesFile } = getUserFilenames(user);

    const result = await Promise.all([
        updateArrayBlob<Show>(episodesFile, shows, getShowId),
        updateArrayBlob<Movie>(moviesFile, movies, getMovieId)
    ])

    return result

}

export type SummaryFor<T> = T extends TraktType.show ? ShowSummary : T extends TraktType.episode ? EpisodeSummary : T extends TraktType.movie ? MovieSummary : never


export async function getTraktCacheEntryFor<T extends TraktType>(type: T, cache_id: string): Promise<SummaryFor<T> | null> {

    const filename = getCacheFilename(type, cache_id)

    return getJSONBlobOr<SummaryFor<T> | null>(filename, null);

}

export async function setTraktCacheEntryFor<T extends TraktType>(type: T, cache_id: string, summary: SummaryFor<T>): Promise<void> {

    const filename = getCacheFilename(type, cache_id)

    const _result = await put(filename, JSON.stringify(summary), { access: "private", allowOverwrite: true, contentType: 'application/json', })

}


export type TranslationFor<T> = T extends TraktType.show ? ShowTranslation : T extends TraktType.episode ? EpisodeTranslation : T extends TraktType.movie ? MovieTranslation : never



export async function getTraktTranslateCacheEntryFor<T extends TraktType>(type: T, language: string, cache_id: string): Promise<TranslationFor<T> | null> {

    const filename = getTranslateCacheFilename(type, language, cache_id)

    return getJSONBlobOr<TranslationFor<T> | null>(filename, null);

}

export async function setTraktTranslateCacheEntryFor<T extends TraktType>(type: T, language: string, cache_id: string, translation: TranslationFor<T>): Promise<void> {

    const filename = getTranslateCacheFilename(type, language, cache_id)

    const _result = await put(filename, JSON.stringify(translation), { access: "private", allowOverwrite: true, contentType: 'application/json', })

}
