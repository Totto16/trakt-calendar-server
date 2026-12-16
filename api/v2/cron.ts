// api/cron.ts
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { deleteState, getAllAuthStates, getAllTraktCaches, getAllUsers, getTraktEpisodeMap, TraktType, type AuthState, type TraktCache, type User } from "../../src/utils/db";
import { refreshDataForUser, type RefreshDataEntry } from "../../src/utils/fetch";
import { addToDate, addToDateFrac, type TimeRange } from "../../src/utils/date";
import { sql_no_annotation, sql_peel, type SQLPeeledType } from "../../src/utils/sql";
import { processEntries, updateTraktCacheEntryFor, type EntryResult, type EpisodeData, type FillOptionsEntry } from "../../src/utils/cache";
import { global_stats, initializeGlobals, type GlobalStats } from "../../src/utils/globals";
import { to_trakt_id, type TraktId } from "../../src/services/trakt";
import type { SummaryFor } from "../../src/utils/blob";


interface RefreshData {
  users: {
    [key: number]: RefreshDataEntry
  }
}

async function refreshDataForAllUsers(days: number): Promise<RefreshData> {

  const users = await getAllUsers()

  const result: [User, RefreshDataEntry][] = await Promise.all(users.map(async (user): Promise<[User, RefreshDataEntry]> => {
    const data = await refreshDataForUser(user, days);
    return [user, data]
  }))

  const data: RefreshData = { users: {} }

  for (const [user, d] of result) {
    data.users[sql_peel(user.user_id)] = d
  }

  return data
}


const AUTH_STATE_VALID_RANGE: TimeRange = { range: "min", amount: 5 }

type AuthStateCleanup = {
  deleted: number
}

async function cleanupAuthStates(): Promise<AuthStateCleanup> {

  const authStates: AuthState[] = await getAllAuthStates()

  const now = new Date()

  const toDelete: AuthState[] = []

  for (const authState of authStates) {
    if (addToDate(sql_peel(authState.created_at), AUTH_STATE_VALID_RANGE).getTime() < now.getTime()) {
      toDelete.push(authState)
    }
  }

  await Promise.all(toDelete.map(del => deleteState(del)))

  return { deleted: toDelete.length }

}

type RefreshCacheEntry = {
  total: number
  ok: number
  failed: number
}


async function updateTraktCacheImpl(cache: TraktCache, stopAt: Date, episodesMap: Map<SQLPeeledType<TraktId>, EpisodeData>): Promise<EntryResult> {

  const callback = <T extends TraktType>(_id: TraktId, _entry: SummaryFor<T>): boolean => {
    const now = new Date()

    //TODO: set the translation cache to need updates

    return (stopAt.getTime() >= now.getTime());
  }

  const options: FillOptionsEntry<TraktType> = sql_peel(cache.type) == TraktType.episode ? {
    callback,
    map: episodesMap
  } : {
    callback
  }


  const result = await processEntries(sql_peel(cache.type), sql_peel(cache.trakt_id), options, updateTraktCacheEntryFor)

  return result;

}

const CACHE_STATE_VALID_RANGE: TimeRange = { range: "day", amount: 30 }

async function refreshTraktCache(options: RefreshOptions): Promise<RefreshCacheEntry> {

  const traktCaches: TraktCache[] = await getAllTraktCaches()

  const now = new Date()

  const toUpdate: TraktCache[] = []

  const episodesMap: Map<SQLPeeledType<TraktId>, EpisodeData> = new Map<SQLPeeledType<TraktId>, EpisodeData>()

  const episodeMapPromises: Promise<void>[] = []


  for (const traktCache of traktCaches) {
    if (sql_peel(traktCache.needs_update) || addToDate(sql_peel(traktCache.last_updated), CACHE_STATE_VALID_RANGE).getTime() < now.getTime()) {
      toUpdate.push(traktCache)
      if (sql_peel(traktCache.type) == TraktType.episode) {
        episodeMapPromises.push((async (): Promise<void> => {
          const entry = await getTraktEpisodeMap(sql_no_annotation(traktCache.trakt_id))

          if (entry == null) {
            //TODO: fetch that relation by using 
            // getShowsEpisodeSummary, but how do we get the show id for this first?
            throw new Error("Can't get episode info for required episode!")
          }

          episodesMap.set(sql_peel(entry.trakt_id), {
            show_id: to_trakt_id(sql_peel(entry.show_id)),
            season: sql_peel(entry.season),
            episode: sql_peel(entry.episode)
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

async function refreshTraktTranslateCache(): Promise<RefreshCacheEntry> {
  //TODO
  await (new Promise((resolve) => setTimeout(resolve, 1)))
  return { total: 0, failed: 0, ok: 0 }
}

type RefreshCache = {
  entry: RefreshCacheEntry
  translate: RefreshCacheEntry
}


type RefreshOptions = {
  runtime: TimeRange
  start: Date
}

async function refreshCache(options: RefreshOptions): Promise<RefreshCache> {

  const [entry, translate] = await Promise.all([refreshTraktCache(options), refreshTraktTranslateCache()])

  return {
    entry,
    translate
  }
}

interface CronJob<T> {
  promise: Promise<T>
  name: string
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

    const { days = '30' } = req.query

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

    const data: { stats: GlobalStats, jobs: Record<string, unknown> } = { stats: global_stats, jobs: {} }

    for (let i = 0; i < cronjobs.length; ++i) {
      data.jobs[cronjobs[i].name] = promise_data[i]
    }


    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    return res.status(200).send(data)
  } catch (err: unknown) {
    console.error(err)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    res.setHeader('X-ERROR', `${err as any}`)
    return res.status(500).send('Internal Server Error')
  }
}

export const maxDuration = 300; // This function can run for a maximum of 300 seconds
