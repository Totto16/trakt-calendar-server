// api/cron.ts
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { prisma, TraktType, type AuthState, type TraktCache, type TraktEpisodeMap, type TraktTranslateCache, type User } from "../../src/utils/db";
import { refreshDataForUser, type RefreshDataEntry } from "../../src/utils/fetch";
import { addToDate, addToDateFrac, type TimeRange } from "../../src/utils/date";
import { processEntries, processTranslationEntries, updateTraktCacheEntryFor, updateTraktTranslateCacheEntryFor, type EntryResult, type EpisodeData, type FillOptionsEntry, type FillOptionsTranslation } from "../../src/utils/cache";
import { global_stats, initializeGlobals, type GlobalStats } from "../../src/utils/globals";
import { type TraktId } from "../../src/services/trakt";
import type { SummaryFor, TranslationsFor } from "../../src/utils/blob";


interface RefreshData {
  users: Record<number, RefreshDataEntry>
}

async function refreshDataForAllUsers(days: number): Promise<RefreshData> {

  const users: User[] = await prisma.user.findMany({ where: {} })

  const result: [User, RefreshDataEntry][] = await Promise.all(users.map(async (user): Promise<[User, RefreshDataEntry]> => {
    const data = await refreshDataForUser(user, days);
    return [user, data]
  }))

  const data: RefreshData = { users: {} }

  for (const [user, d] of result) {
    data.users[user.user_id] = d
  }

  return data
}


const AUTH_STATE_VALID_RANGE: TimeRange = { range: "min", amount: 5 }

interface AuthStateCleanup {
  deleted: number
}

async function cleanupAuthStates(): Promise<AuthStateCleanup> {

  const authStates: AuthState[] = await prisma.authState.findMany({ where: {} })

  const now = new Date()

  const toDelete: AuthState[] = []

  for (const authState of authStates) {
    if (addToDate(authState.created_at, AUTH_STATE_VALID_RANGE).getTime() < now.getTime()) {
      toDelete.push(authState)
    }
  }

  await prisma.authState.deleteMany({ where: { state: { in: toDelete.map(state => state.state) } } })


  return { deleted: toDelete.length }

}

interface RefreshCacheEntry {
  total: number
  ok: number
  failed: number
}


async function updateTraktCacheImpl(cache: TraktCache, stopAt: Date, episodesMap: Map<TraktId, EpisodeData>): Promise<EntryResult> {

  const callback = async <T extends TraktType>(id: TraktId, _entry: SummaryFor<T>): Promise<boolean> => {
    const now = new Date()

    await prisma.traktTranslateCache.update({
      where: {
        trakt_id: id
      },
      data: {
        needs_update: true
      }
    })

    return (stopAt.getTime() >= now.getTime());
  }

  const options: FillOptionsEntry<TraktType> = cache.type == TraktType.episode ? {
    callback,
    map: episodesMap
  } : {
    callback
  }


  const result = await processEntries(cache.type, cache.trakt_id, options, updateTraktCacheEntryFor)

  return result;

}

const CACHE_STATE_VALID_RANGE: TimeRange = { range: "day", amount: 30 }

async function refreshTraktCache(options: RefreshOptions): Promise<RefreshCacheEntry> {

  const traktCaches: TraktCache[] = await prisma.traktCache.findMany({ where: {} })

  const now = new Date()

  const toUpdate: TraktCache[] = []

  const episodesMap: Map<TraktId, EpisodeData> = new Map<TraktId, EpisodeData>()

  const episodeMapPromises: Promise<void>[] = []


  for (const traktCache of traktCaches) {
    if (traktCache.needs_update || addToDate(traktCache.last_updated, CACHE_STATE_VALID_RANGE).getTime() < now.getTime()) {
      toUpdate.push(traktCache)
      if (traktCache.type == TraktType.episode) {
        episodeMapPromises.push((async (): Promise<void> => {
          const entry: TraktEpisodeMap | null = await prisma.traktEpisodeMap.findUnique({ where: { trakt_id: traktCache.trakt_id } })

          if (entry == null) {
            //TODO: fetch that relation by using 
            // getShowsEpisodeSummary, but how do we get the show id for this first?
            throw new Error("Can't get episode info for required episode!")
          }

          episodesMap.set(entry.trakt_id, {
            show_id: entry.show_id,
            season: entry.season,
            episode: entry.episode
          })

        })())
      }
    }
  }

  // wait for episodesMap to be populated
  await Promise.all(episodeMapPromises)


  // stop at 90% of the runtime or at a ratelimit (ratelimit is handled internally)
  const stopAt = addToDateFrac(options.start, options.runtime, 0.9)


  const result: EntryResult[] = await Promise.all(toUpdate.map(upd => updateTraktCacheImpl(upd, stopAt, episodesMap)))

  const [ok, failed] = result.reduce<[number, number]>(([ok, err], val) => {
    if (val.type == "ok") {
      return [ok + 1, err]
    }
    return [ok, err + 1]
  }, [0, 0])

  return { total: toUpdate.length, ok, failed }


}

async function updateTraktTranslateCacheImpl(cache: TraktTranslateCacheWithParent, stopAt: Date, episodesMap: Map<TraktId, EpisodeData>): Promise<EntryResult> {

  const callback = async <T extends TraktType>(id: TraktId, _entry: TranslationsFor<T>): Promise<boolean> => {
    const now = new Date()

    await prisma.traktTranslateCache.update({
      where: {
        trakt_id: id
      },
      data: {
        needs_update: true
      }
    })

    return (stopAt.getTime() >= now.getTime());
  }

  const options: FillOptionsTranslation<TraktType> = cache.trakt_cache.type == TraktType.episode ? {
    callback,
    map: episodesMap
  } : {
    callback
  }


  const result = await processTranslationEntries(cache.trakt_cache.type, cache.trakt_id, options, updateTraktTranslateCacheEntryFor)

  return result;

}

type TraktTranslateCacheWithParent = (TraktTranslateCache & { trakt_cache: Omit<TraktCache, "trakt_id" | "cache_id"> })

async function refreshTraktTranslateCache(options: RefreshOptions): Promise<RefreshCacheEntry> {

  const traktTranslateCaches: TraktTranslateCacheWithParent[] = await prisma.traktTranslateCache.findMany({ where: {}, include: { trakt_cache: { omit: { cache_id: true, trakt_id: true } } } })

  const now = new Date()

  const toUpdate: TraktTranslateCacheWithParent[] = []

  const episodesMap: Map<TraktId, EpisodeData> = new Map<TraktId, EpisodeData>()

  const episodeMapPromises: Promise<void>[] = []


  for (const traktTranslateCache of traktTranslateCaches) {
    if (traktTranslateCache.needs_update || addToDate(traktTranslateCache.last_updated, CACHE_STATE_VALID_RANGE).getTime() < now.getTime() || traktTranslateCache.trakt_cache.needs_update || addToDate(traktTranslateCache.trakt_cache.last_updated, CACHE_STATE_VALID_RANGE).getTime() < now.getTime()) {
      toUpdate.push(traktTranslateCache)
      if (traktTranslateCache.trakt_cache.type == TraktType.episode) {
        episodeMapPromises.push((async (): Promise<void> => {
          const entry: TraktEpisodeMap | null = await prisma.traktEpisodeMap.findUnique({ where: { trakt_id: traktTranslateCache.trakt_id } })

          if (entry == null) {
            //TODO: fetch that relation by using 
            // getShowsEpisodeSummary, but how do we get the show id for this first?
            throw new Error("Can't get episode info for required episode!")
          }

          episodesMap.set(entry.trakt_id, {
            show_id: entry.show_id,
            season: entry.season,
            episode: entry.episode
          })

        })())
      }
    }
  }

  // wait for episodesMap to be populated
  await Promise.all(episodeMapPromises)


  // stop at 90% of the runtime or at a ratelimit (ratelimit is handled internally)
  const stopAt = addToDateFrac(options.start, options.runtime, 0.9)


  const result: EntryResult[] = await Promise.all(toUpdate.map(upd => updateTraktTranslateCacheImpl(upd, stopAt, episodesMap)))

  const [ok, failed] = result.reduce<[number, number]>(([ok, err], val) => {
    if (val.type == "ok") {
      return [ok + 1, err]
    }
    return [ok, err + 1]
  }, [0, 0])

  return { total: toUpdate.length, ok, failed }


}

interface RefreshCache {
  entry: RefreshCacheEntry
  translate: RefreshCacheEntry
}


interface RefreshOptions {
  runtime: TimeRange
  start: Date
}

async function refreshCache(options: RefreshOptions): Promise<RefreshCache> {

  const [entry, translate] = await Promise.all([refreshTraktCache(options), refreshTraktTranslateCache(options)])

  return {
    entry,
    translate
  }
}

interface CronJob<T> {
  promise: Promise<T>
  name: string
}

interface CronResultData {
  stats: GlobalStats,
  jobs: Record<string, unknown>
  options: { force: boolean }
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<VercelResponse> {

  const startTime = new Date()

  try {

    if (!process.env.CRON_SECRET) {
      throw new Error("Missing CRON_SECRET")
    }

    const authHeader = req.headers.authorization;
    const cronSecret = process.env.CRON_SECRET;

    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      return res.status(401).send('Unauthorized');
    }

    const { days = '30', force: force_raw } = req.query

    const force = !!force_raw;

    const daysNum = Number(days)
    if (Number.isNaN(daysNum) || daysNum <= 0) {
      return res.status(400).send('Invalid days parameter')
    }

    initializeGlobals()

    const refreshDataCronJob: CronJob<RefreshData> = {
      name: "refresh_data",
      promise: refreshDataForAllUsers(daysNum)
    }

    const cleanupAuthStatesCronJob: CronJob<AuthStateCleanup> = {
      name: "cleanup_auth_state",
      promise: cleanupAuthStates()
    }

    const refreshCacheCronJob: CronJob<RefreshCache> = {
      name: "refresh_cache",
      promise: refreshCache({ start: startTime, runtime: { range: "sec", amount: maxDuration } })
    }

    const cronjobs: CronJob<unknown>[] = [refreshDataCronJob, cleanupAuthStatesCronJob, refreshCacheCronJob]

    const promise_data: unknown[] = await Promise.all(cronjobs.map(cronjob => cronjob.promise))

    const data: CronResultData = {
      stats: global_stats,
      jobs: {},
      options: {
        force
      }
    }

    for (let i = 0; i < cronjobs.length; ++i) {
      data.jobs[cronjobs[i].name] = promise_data[i]
    }


    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    return res.status(200).send(data)
  } catch (err: unknown) {
    console.error(err)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/restrict-template-expressions
    res.setHeader('X-ERROR', `${err as any}`)
    return res.status(500).send('Internal Server Error')
  }
}

export const maxDuration = 300; // This function can run for a maximum of 300 seconds
