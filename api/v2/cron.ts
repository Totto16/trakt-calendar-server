// api/cron.ts
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { deleteState, getAllAuthStates, getAllTraktCaches, getAllUsers, type AuthState, type TraktCache, type User } from "../../src/utils/db";
import { refreshDataForUser, type RefreshDataEntry } from "../../src/utils/fetch";
import { addToDate, type TimeRange } from "../../src/utils/date";
import { sql_peel } from "../../src/utils/sql";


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

async function cleanupAuthStates(): Promise<number> {

  const authStates: AuthState[] = await getAllAuthStates()

  const now = new Date()

  const toDelete: AuthState[] = []

  for (const authState of authStates) {
    if (addToDate(sql_peel(authState.created_at), AUTH_STATE_VALID_RANGE).getTime() < now.getTime()) {
      toDelete.push(authState)
    }
  }

  await Promise.all(toDelete.map(del => deleteState(del)))

  return toDelete.length

}

type RefreshCacheEntry = {
  total: number
  ok: number
  failed: number
}


type CacheUpdateResult = "ok" | "err"

async function updateTraktCache(cache: TraktCache): Promise<CacheUpdateResult> {

  //TODO

  return "err"

}

const CACHE_STATE_VALID_RANGE: TimeRange = { range: "day", amount: 30 }


async function refreshTraktCache(): Promise<RefreshCacheEntry> {


  const traktCaches: TraktCache[] = await getAllTraktCaches()

  const now = new Date()

  const toUpdate: TraktCache[] = []

  for (const traktCache of traktCaches) {
    if (sql_peel(traktCache.needs_update) || addToDate(sql_peel(traktCache.last_updated), CACHE_STATE_VALID_RANGE).getTime() < now.getTime()) {
      toUpdate.push(traktCache)
    }
  }

  const result: CacheUpdateResult[] = await Promise.all(toUpdate.map(upd => updateTraktCache(upd)))

  const [ok, failed] = result.reduce<[number, number]>(([ok, err], val) => {
    if (val == "ok") {
      return [ok + 1, err]
    }
    return [ok, err + 1]
  }, [0, 0])

  return { total: toUpdate.length, ok, failed }


}

async function refreshTraktTranslateCache(): Promise<RefreshCacheEntry> {
  //TODO
  return { total: 0, failed: 0, ok: 0 }
}

type RefreshCache = {
  cache: RefreshCacheEntry
  translate_cache: RefreshCacheEntry
}


async function refreshCache(): Promise<RefreshCache> {

  const [cache, translate_cache] = await Promise.all([refreshTraktCache(), refreshTraktTranslateCache()])

  return {
    cache,
    translate_cache
  }
}

interface CronJob<T> {
  promise: Promise<T>
  name: string
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<VercelResponse> {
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

    const refreshDataCronJob: CronJob<RefreshData> = {
      name: "refresh_data",
      promise: refreshDataForAllUsers(daysNum)
    }

    const cleanupAuthStatesCronJob: CronJob<number> = {
      name: "cleanup_auth_state",
      promise: cleanupAuthStates()
    }

    const refreshCacheCronJob: CronJob<RefreshCache> = {
      name: "refresh_cache",
      promise: refreshCache()
    }

    const cronjobs: CronJob<unknown>[] = [refreshDataCronJob, cleanupAuthStatesCronJob, refreshCacheCronJob]

    const promise_data: unknown[] = await Promise.all(cronjobs.map(cronjob => cronjob.promise))

    const data: Record<string, unknown> = {}

    for (let i = 0; i < cronjobs.length; ++i) {
      data[cronjobs[i].name] = promise_data[i]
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
