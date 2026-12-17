// src/utils/dbs/blob.ts

import { get, put } from "@vercel/blob";
import { to_bigint, type EpisodeSummary, type EpisodeTranslations, type Movie, type MovieSummary, type MovieTranslations, type Show, type ShowSummary, type ShowTranslations, type TraktId, type TraktIdRaw } from "../services/trakt";
import { prisma, type CalendarInfo, type TraktType, type User } from "./db";


function getUserFilenames(user: User): { episodesFile: string, moviesFile: string } {
    return {
        episodesFile: `users/by_id/${user.user_id.toString()}/episodes.json`,
        moviesFile: `users/by_id/${user.user_id.toString()}/movies.json`,
    }
}

function getCacheFilename(type: TraktType, cache_id: string): string {
    return `cache/by_type/${type}/${cache_id}.json`
}

function getTranslateCacheFilename(type: TraktType, cache_id: string): string {
    return `translation_cache/by_type/${type}/${cache_id}.json`
}


async function getJSONBlobOr<T>(pathname: string, def: T): Promise<T> {
    const result = await get(pathname, { access: "private" })

    if (result == null) {
        return def
    }

    return await new Response(result.stream).json() as T;
}

export interface UpdateStats {
    new: number
    changed: number
}

async function markAsChangedCache(trakt_id: TraktId): Promise<void> {
    await Promise.all([
        prisma.traktCache.update({ where: { trakt_id }, data: { needs_update: true } }),
        prisma.traktTranslateCache.update({ where: { trakt_id }, data: { needs_update: true } }),
    ])
}

async function updateCalendarInfoOnChange(trakt_id: TraktId): Promise<void> {

    // NOTE: not using upsert on purpose

    await prisma.$transaction(async (tx) => {
        const info: CalendarInfo | null = await tx.calendarInfo.findUnique({ where: { trakt_id } })
        if (info == null) {
            return await prisma.calendarInfo.create({
                data: {
                    trakt_id,
                    sequence: 0,
                }
            })
        }

        return await prisma.calendarInfo.update({
            where: {
                trakt_id
            },
            data: {
                sequence: info.sequence + 1,
                last_updated: new Date()
            }
        })
    });
}

async function updateArrayBlob<T>(pathname: string, array: T[], idFn: (entry: T) => TraktIdRaw | null | undefined): Promise<UpdateStats> {
    const previous: T[] = await getJSONBlobOr<T[]>(pathname, [])

    const newData: T[] = []
    const ids: Set<TraktId> = new Set<TraktId>()

    const dataMap: Map<TraktId, T> = new Map<TraktId, T>()
    const changedEntries: Set<TraktId> = new Set<TraktId>()
    const newEntries: Set<TraktId> = new Set<TraktId>()

    function isTheSame(a: T, b: T): boolean {
        //TODO: use a better method then json stringify
        return JSON.stringify(a) == JSON.stringify(b)
    }

    //NOTE: use newer ones first, so that updates to the data get used first, and than the old data gets added
    for (const [data, prev] of [...array.map(a => [a, false]), ...previous.map(b => [b, true])] as ([T, boolean])[]) {
        const id_raw = idFn(data)
        if (id_raw === null || id_raw === undefined) {
            continue;
        }

        const id = to_bigint(id_raw)

        if (!ids.has(id)) {
            newData.push(data)
            dataMap.set(id, data)
            ids.add(id)

            if (!prev) {
                newEntries.add(id)
            }
        } else {
            if (prev) {
                const b: T | undefined = dataMap.get(id);
                if (b && !isTheSame(data, b)) {
                    changedEntries.add(id)
                }

                newEntries.delete(id)
            }
        }
    }


    // mark all data in changed as needs update in the cache and also update the changed data properties
    await Promise.all([...[...changedEntries].map(async (id): Promise<void> => {
        await Promise.all([
            markAsChangedCache(id),
            updateCalendarInfoOnChange(id),
        ])
    }), ...[...newEntries].map(async (trakt_id): Promise<void> => {
        await prisma.calendarInfo.create({
            data: {
                trakt_id,
                sequence: 0,
            }
        })
    }), ...[...dataMap.keys()].map(async (trakt_id): Promise<void> => {

        if (changedEntries.has(trakt_id)) {
            return;
        }

        if (newEntries.has(trakt_id)) {
            return;
        }

        // if we never have set up this (old entries, where this wasn't used, we just create one
        await prisma.$transaction(async (tx) => {
            const info: CalendarInfo | null = await tx.calendarInfo.findUnique({ where: { trakt_id } })
            if (info == null) {
                return await prisma.calendarInfo.create({
                    data: {
                        trakt_id,
                        sequence: 0,
                    }
                })
            }

        });

    })])



    const _result = await put(pathname, JSON.stringify(newData), { access: "private", allowOverwrite: true, contentType: 'application/json', })

    const addedAmount = newData.length - previous.length;

    return { new: addedAmount, changed: changedEntries.size, }

}


export async function getAllEntries(user: User): Promise<[Show[], Movie[]]> {

    const { episodesFile, moviesFile } = getUserFilenames(user);

    return await Promise.all([
        getJSONBlobOr<Show[]>(episodesFile, []),
        getJSONBlobOr<Movie[]>(moviesFile, [])
    ])
}


function getMovieId(movie: Movie): TraktIdRaw | null | undefined {
    return movie.movie.ids.trakt
}

function getEpisodeId(show: Show): TraktIdRaw | null | undefined {
    return show.episode.ids.trakt
}

export async function addNewEntries(user: User, entries: [Show[], Movie[]]): Promise<[UpdateStats, UpdateStats]> {
    const [shows, movies] = entries
    const { episodesFile, moviesFile } = getUserFilenames(user);

    const result = await Promise.all([
        updateArrayBlob<Show>(episodesFile, shows, getEpisodeId),
        updateArrayBlob<Movie>(moviesFile, movies, getMovieId)
    ])

    return result

}

export type SummaryFor<T> = T extends typeof TraktType.show ? ShowSummary : T extends typeof TraktType.episode ? EpisodeSummary : T extends typeof TraktType.movie ? MovieSummary : never


export async function getTraktCacheEntryFor<T extends TraktType>(type: T, cache_id: string): Promise<SummaryFor<T> | null> {

    const filename = getCacheFilename(type, cache_id)

    return getJSONBlobOr<SummaryFor<T> | null>(filename, null);

}

export async function setTraktCacheEntryFor<T extends TraktType>(type: T, cache_id: string, summary: SummaryFor<T>): Promise<void> {

    const filename = getCacheFilename(type, cache_id)

    const _result = await put(filename, JSON.stringify(summary), { access: "private", allowOverwrite: true, contentType: 'application/json', })

}


export type TranslationsFor<T> = T extends typeof TraktType.show ? ShowTranslations : T extends typeof TraktType.episode ? EpisodeTranslations : T extends typeof TraktType.movie ? MovieTranslations : never



export async function getTraktTranslateCacheEntryFor<T extends TraktType>(type: T, cache_id: string): Promise<TranslationsFor<T> | null> {

    const filename = getTranslateCacheFilename(type, cache_id)

    return getJSONBlobOr<TranslationsFor<T> | null>(filename, null);

}

export async function setTraktTranslateCacheEntryFor<T extends TraktType>(type: T, cache_id: string, translation: TranslationsFor<T>): Promise<void> {

    const filename = getTranslateCacheFilename(type, cache_id)

    const _result = await put(filename, JSON.stringify(translation), { access: "private", allowOverwrite: true, contentType: 'application/json', })

}
