// src/services/trakt.ts
import axios, { type RawAxiosRequestHeaders } from 'axios'
import { global_stats } from '../utils/globals'
import type { TraktCache } from "@platform/db"
import { packageInfo } from "../package"

const TRAKT_API = 'https://api.trakt.tv'
const TRAKT_AUTH_API = 'https://auth.trakt.tv'


export type TraktId = TraktCache["trakt_id"]


export type TraktIdRaw = bigint | number


export function to_bigint(value: TraktIdRaw): TraktId {
  if (typeof value == "bigint") {
    return value
  }
  return BigInt(value.toString())

}


interface TraktIds {
  "imdb"?: string | null,
  "plex"?: {
    "guid": string | null,
    "slug"?: string
  },
  "slug"?: string,
  "tmdb": number | null,
  "tvdb": number | null,
  "trakt": TraktIdRaw,
}

interface ShowV0 {
  "show": {
    "ids": TraktIds,
    "year": number,
    "title": string,
    "aired_episodes": number
  },
  "episode": {
    "ids": TraktIds,
    "title": string,
    "number": number,
    "season": number
  },
  "first_aired": string,
  "released": string
}

//when trakt changes its data, we need this
//type ShowV1 = ShowV0

export type Show = ShowV0 /* | ShowV1 */


interface MovieV0 {
  "movie": {
    "ids": TraktIds,
    "year": number,
    "title": string
  },
  "released"?: string | undefined
}

export type Movie = MovieV0 /* | MovieV1 */


const USER_AGENT = `com.github.${packageInfo.author}/${packageInfo.name}/${packageInfo.version}`

type RequiredOauth<T> = T;

type OptionalOauth<T> = T | null;

type Headers = RawAxiosRequestHeaders

function add_oauth<T extends Headers>(obj: T, token: string | null): T {
  if (token === null) {
    return obj;
  }

  return {
    ...obj,
    Authorization: `Bearer ${token}`,
  }
}

function trakt_headers(token: string | null): Headers {

  if (!process.env.TRAKT_CLIENT_ID) {
    throw new Error("Missing TRAKT_CLIENT_ID")
  }

  const headers: RawAxiosRequestHeaders = {
    "User-Agent": USER_AGENT,
    'trakt-api-key': process.env.TRAKT_CLIENT_ID,
    'trakt-api-version': '2',
  }

  return add_oauth(headers, token)
}

export async function fetchMyTraktCalendar<T extends "shows" | "movies">(
  token: RequiredOauth<string>,
  type: T,
  days: number
): Promise<T extends "shows" ? Show[] : Movie[]> {

  const startDate = new Date().toISOString().split('T')[0]

  const response = await axios.get(
    `${TRAKT_API}/calendars/my/${type}/${startDate}/${days.toString()}`,
    {
      headers: trakt_headers(token),
    }
  )

  if (response.status != 200) {
    global_stats.http.trakt.errors++;
    throw new Error(response.data as string)
  }

  global_stats.http.trakt.get++;
  return response.data as (typeof type extends "shows" ? Show[] : Movie[])
}

export interface MovieSummary {
  "ids": TraktIds,
  "year": number,
  "title": string,
  "votes"?: number,
  "colors"?: {
    "poster"?: string[]
  },
  "genres"?: string[],
  "images"?: {
    "logo"?: string[],
    "thumb"?: string[],
    "banner"?: string[],
    "fanart"?: string[],
    "poster"?: string[],
    "clearart"?: string[]
  },
  "rating"?: number
  "status"?: string,
  "country"?: string,
  "runtime": number,
  "tagline"?: string | null,
  "trailer": "https://youtube.com/watch?v=5Wlm-Rz8dqQ",
  "homepage"?: string | null,
  "language": string,
  "overview": string,
  "released": string,
  "languages": string[],
  "subgenres": string[],
  "social_ids"?: {
    "twitter"?: string | null,
    "facebook"?: string | null,
    "instagram"?: string | null,
    "wikipedia"?: string | null
  },
  "updated_at": string,
  "after_credits"?: boolean,
  "certification"?: string | null,
  "comment_count": number,
  "during_credits"?: boolean,
  "original_title"?: string,
  "available_translations"?: string[]
}
export async function getSummaryMovie(
  token: OptionalOauth<string>,
  id: TraktId
): Promise<MovieSummary> {

  const response = await axios.get(
    `${TRAKT_API}/movies/${id.toString()}?extended=full`,
    {
      headers: trakt_headers(token),
    }
  )

  if (response.status != 200) {
    global_stats.http.trakt.errors++;
    throw new Error(response.data as string)
  }

  global_stats.http.trakt.get++;
  return response.data as MovieSummary
}

export interface ShowSummary {
  "ids": TraktIds,
  "airs": {
    "day": number
    "time": string,
    "timezone": string
  },
  "year": number,
  "title": string
  "votes"?: number,
  "colors"?: {
    "poster"?: string[]
  },
  "ending"?: null,
  "genres"?: string[],
  "images"?: {
    "logo"?: string[],
    "thumb"?: string[],
    "banner"?: string[],
    "fanart"?: string[],
    "poster"?: string[],
    "clearart"?: string[]
  },
  "rating"?: number
  "status"?: string,
  "country"?: string,
  "network"?: string,
  "runtime": number,
  "tagline"?: string | null,
  "trailer"?: string,
  "homepage"?: string | null,
  "language": string,
  "overview": string,
  "languages": string[],
  "subgenres": string[],
  "last_aired": string,
  "social_ids"?: {
    "twitter"?: string | null,
    "facebook"?: string | null,
    "instagram"?: string | null,
    "wikipedia"?: string | null
  },
  "updated_at": string,
  "first_aired": string,
  "certification"?: string | null,
  "comment_count": number,
  "total_runtime": number,
  "aired_episodes"?: number,
  "original_title"?: string,
  "available_translations"?: string[]
}

export async function getSummaryShow(
  token: OptionalOauth<string>,
  id: TraktId
): Promise<ShowSummary> {

  const response = await axios.get(
    `${TRAKT_API}/shows/${id.toString()}?extended=full`,
    {
      headers: trakt_headers(token),
    }
  )

  if (response.status != 200) {
    global_stats.http.trakt.errors++;
    throw new Error(response.data as string)
  }

  global_stats.http.trakt.get++;
  return response.data as ShowSummary
}

export interface EpisodeSummary {
  "ids": TraktIds,
  "title": string,
  "votes": number,
  "images"?: {
    "screenshot"?: string[]
  },
  "number": number,
  "rating"?: number,
  "season": number,
  "runtime": number,
  "overview": string,
  "released": string,
  "number_abs"?: number,
  "updated_at": string,
  "first_aired": string,
  "episode_type"?: string,
  "after_credits"?: boolean,
  "comment_count": number,
  "during_credits"?: boolean,
  "original_title"?: string,
  "available_translations": string[],
  "effective_release_date": string
}

export async function getSummaryEpisode(
  token: OptionalOauth<string>,
  show_id: TraktId,
  season: number,
  episode: number,
): Promise<EpisodeSummary> {

  const response = await axios.get(
    `${TRAKT_API}/shows/${show_id.toString()}/seasons/${season.toString()}/episodes/${episode.toString()}?extended=full`,
    {
      headers: trakt_headers(token),
    }
  )

  if (response.status != 200) {
    global_stats.http.trakt.errors++;
    throw new Error(response.data as string)
  }

  global_stats.http.trakt.get++;
  return response.data as EpisodeSummary
}

export interface MovieTranslation {
  "title": string | null,
  "overview": string | null,
  "tagline": string | null,
  "language": string,
  "country": string

}

export type MovieTranslations = MovieTranslation[]

export async function getMovieTranslations(
  token: OptionalOauth<string>,
  id: TraktId,
  language: string | null
): Promise<MovieTranslations> {

  const response = await axios.get(
    `${TRAKT_API}/movies/${id.toString()}/translations${language ? `?language=${language}` : ""}`,
    {
      headers: trakt_headers(token),
    }
  )

  if (response.status != 200) {
    global_stats.http.trakt.errors++;
    throw new Error(response.data as string)
  }

  global_stats.http.trakt.get++;
  return response.data as MovieTranslations
}


export interface ShowTranslation {
  "title": string | null,
  "overview": string | null,
  "tagline": string | null,
  "language": string,
  "country": string

}

export type ShowTranslations = ShowTranslation[]

export async function getShowTranslations(
  token: OptionalOauth<string>,
  id: TraktId,
  language: string | null
): Promise<ShowTranslations> {

  const response = await axios.get(
    `${TRAKT_API}/shows/${id.toString()}/translations${language ? `?language=${language}` : ""}`,
    {
      headers: trakt_headers(token),
    }
  )

  if (response.status != 200) {
    global_stats.http.trakt.errors++;
    throw new Error(response.data as string)
  }

  global_stats.http.trakt.get++;
  return response.data as ShowTranslations
}




export interface EpisodeTranslation {
  "title": string | null,
  "overview": string | null,
  "language": string,
  "country": string
}

export type EpisodeTranslations = EpisodeTranslation[]


export async function getEpisodeTranslations(
  token: OptionalOauth<string>,
  show_id: TraktId,
  season: number,
  episode: number,
  language: string | null
): Promise<EpisodeTranslations> {

  const response = await axios.get(
    `${TRAKT_API}/shows/${show_id.toString()}/seasons/${season.toString()}/episodes/${episode.toString()}/translations${language ? `?language=${language}` : ""}`,
    {
      headers: trakt_headers(token),
    }
  )

  if (response.status != 200) {
    global_stats.http.trakt.errors++;
    throw new Error(response.data as string)
  }

  global_stats.http.trakt.get++;
  return response.data as EpisodeTranslations
}


export interface CodeVerifier {
  verifier: string
}

export interface CodeChallenge {
  challenge: string
}

export function createCodeVerifier(): CodeVerifier {
  // A random string of 43-128 characters from A-Z, a-z, 0-9, and -._~.

  function generateRandomString(length = 43): string {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";
    const randomValues = crypto.getRandomValues(new Uint8Array(length));

    return Array.from(randomValues, value => chars[value % chars.length]).join("");
  }
  const amount = Math.floor(Math.random() * (128 - 43 + 1)) + 43;

  const code_verifier = generateRandomString(amount);

  return { verifier: code_verifier }
}

export async function getCodeChallenge(code_verifier: CodeVerifier): Promise<CodeChallenge> {

  const data = new TextEncoder().encode(code_verifier.verifier);
  const hash = await crypto.subtle.digest("SHA-256", data);

  const bytes = new Uint8Array(hash);
  const binary = Array.from(bytes, byte => String.fromCharCode(byte)).join("");
  const base64 = btoa(binary);

  const challenge = base64
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  return { challenge }

}

export function getConnectUserUrl(code_challenge: CodeChallenge, redirect_url: string, state: string): string {

  if (!process.env.TRAKT_CLIENT_ID) {
    throw new Error("Missing TRAKT_CLIENT_ID")
  }


  return `${TRAKT_AUTH_API}/oauth/authorize?response_type=code&client_id=${process.env.TRAKT_CLIENT_ID}&redirect_uri=${redirect_url}&code_challenge=${code_challenge.challenge}&code_challenge_method=S256&state=${state}`

}

export interface Token {
  "access_token": string;
  "expires_in": number;
  "expires_at": number;
  "token_type": string;
  "refresh_token": string;
  "scope": string;
  "created_at": number;
}


export async function getTokenFromCode(
  code: string, code_verifier: CodeVerifier, redirect_url: string,
): Promise<Token> {

  if (!process.env.TRAKT_CLIENT_ID) {
    throw new Error("Missing TRAKT_CLIENT_ID")
  }

  const response = await axios.post(
    `${TRAKT_AUTH_API}/oauth/token`, {
    "code": code,
    "code_verifier": code_verifier.verifier,
    "client_id": process.env.TRAKT_CLIENT_ID,
    "redirect_uri": redirect_url,
    "grant_type": "authorization_code"
  }
  )


  if (response.status != 200) {
    global_stats.http.trakt.errors++;
    throw new Error(response.data as string)
  }

  global_stats.http.trakt.post++;
  return response.data as Token
}


export async function refreshAccessToken(
  refresh_token: string,
  redirect_url: string,
): Promise<Token> {

  if (!process.env.TRAKT_CLIENT_ID) {
    throw new Error("Missing TRAKT_CLIENT_ID")
  }

  const response = await axios.post(
    `${TRAKT_AUTH_API}/oauth/token`, {
    "client_id": process.env.TRAKT_CLIENT_ID,
    "grant_type": "refresh_token",
    "refresh_token": refresh_token,
    "redirect_uri": redirect_url,
  }
  )


  if (response.status != 200) {
    global_stats.http.trakt.errors++;
    throw new Error(response.data as string)
  }

  global_stats.http.trakt.post++;
  return response.data as Token
}

export interface UserInfo {
  "user": {
    "ids": {
      "slug": string,
      "trakt": number,
      "uuid": string
    },
  }
}

export async function getTraktUserInfo(
  token: RequiredOauth<string>,
): Promise<UserInfo> {

  const response = await axios.get(
    `${TRAKT_API}/users/settings`,
    {
      headers: trakt_headers(token),
    }
  )

  if (response.status != 200) {
    global_stats.http.trakt.errors++;
    throw new Error(response.data as string)
  }

  global_stats.http.trakt.get++;
  return response.data as UserInfo
}

export function isValidLanguage(language: string): boolean {
  // you can get this by using https://api.trakt.tv/languages/shows and https://api.trakt.tv/languages/movies 

  // but I don't want to cache and lookup that data, so i just run this locally and paste the data in xD
  // see languages_generator.ts

  const languages = [
    'ab', 'aa', 'af', 'ak', 'sq', 'am', 'ar', 'an', 'hy', 'as', 'av', 'ae',
    'ay', 'az', 'bm', 'ba', 'eu', 'be', 'bn', 'bh', 'bi', 'nb', 'bs', 'br',
    'bg', 'my', 'ca', 'km', 'ch', 'ce', 'ny', 'zh', 'cu', 'cv', 'kw', 'co',
    'cr', 'hr', 'cs', 'da', 'dv', 'nl', 'dz', 'en', 'eo', 'et', 'ee', 'fo',
    'fj', 'fi', 'fr', 'ff', 'gd', 'gl', 'lg', 'ka', 'de', 'el', 'gn', 'gu',
    'ht', 'ha', 'he', 'hz', 'hi', 'ho', 'hu', 'is', 'io', 'ig', 'id', 'ia',
    'ie', 'iu', 'ik', 'ga', 'it', 'ja', 'jv', 'kl', 'kn', 'kr', 'ks', 'kk',
    'ki', 'rw', 'ky', 'kv', 'kg', 'ko', 'kj', 'ku', 'lo', 'la', 'lv', 'li',
    'ln', 'lt', 'lu', 'lb', 'mk', 'mg', 'ms', 'ml', 'mt', 'gv', 'mi', 'mr',
    'mh', 'mn', 'na', 'nv', 'nd', 'nr', 'ng', 'ne', 'se', 'no', 'nn', 'oc',
    'oj', 'or', 'om', 'os', 'pi', 'pa', 'fa', 'pl', 'pt', 'ps', 'qu', 'ro',
    'rm', 'rn', 'ru', 'sm', 'sg', 'sa', 'sc', 'sr', 'sn', 'ii', 'sd', 'si',
    'sk', 'sl', 'so', 'st', 'es', 'su', 'sw', 'ss', 'sv', 'tl', 'ty', 'tg',
    'ta', 'tt', 'te', 'th', 'bo', 'ti', 'to', 'ts', 'tn', 'tr', 'tk', 'tw',
    'ug', 'uk', 'ur', 'uz', 've', 'vi', 'vo', 'wa', 'cy', 'fy', 'wo', 'xh',
    'yi', 'yo', 'za', 'zu'
  ]

  return languages.includes(language)
}
