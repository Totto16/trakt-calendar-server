// src/utils/ical.ts
import ical, { ICalCategory, ICalEventClass, type ICalCalendar } from "ical-generator"
import dayjs from "dayjs"
import { isExtendedShow, isExtendedMovie, type TranslatedShow, type TranslatedMovie } from "./cache"
import { sql_peel, type SQLPeeledType } from "./sql"
import type { TraktId } from "../services/trakt"
import type { User } from "./db"

const COLOR_OLD = "#9e49c3"
// const COLOR_NEW = "#5135a4"

interface ShowData {
  start: Date
  end: Date | null,
  url: URL | null,
  network: string | null
  images: string[] | null
  show: {
    title: string
  },
  episode: {
    season: number
    number: number
    title: string
  },
  translated: {
    show: string | null,
    episode: string | null,
  }
  trakt_id: SQLPeeledType<TraktId>
}

// we changed the structure of the entries in some cases, so i e.g. imported the events into Google calendar, but set class to private, and now it want update it, as it's the same sequence, so this is kind of an "ABI" for the type, if we use the default 0 or this everywhere doesn't make that huge of a difference for new imports, but it fixes my old ones
const SEQUENCE_FOR_INTERNAL_CHANGE = 5

function createShowEvent(calendar: ICalCalendar, data: ShowData, showCategory: ICalCategory): void {
  const event = calendar.createEvent({
    start: data.start,
    summary: `${data.show.title} S${data.episode.season.toString().padStart(2, "0")}E${data.episode.number.toString().padStart(2, "0")}`,
    description: data.episode.title,
    end: data.end,
    sequence: SEQUENCE_FOR_INTERNAL_CHANGE
  })


  event.uid(`trakt-show-${data.trakt_id.toString()}`)
  event.class(ICalEventClass.PUBLIC)
  event.categories([showCategory])
  if (data.network) {
    event.location(data.network)
  }
  if (data.images) {
    event.attachments(data.images)
  }

  //TODO: set to the last data get state
  // event.stamp()

  if (data.url) {
    event.url(data.url.toString())
  }

  event.x("X-TRAKT-ID", data.trakt_id.toString() ?? "<NONE>")
  event.x("X-TRAKT-TYPE", "show")
  event.x("X-LANGUAGE", data.translated.episode && data.translated.show ? data.translated.show : data.translated.episode || data.translated.show ? (`Partial (${data.translated.episode ? "episode" : "show"}): ${data.translated.episode ?? data.translated.show}`) : "<ORIGINAL>")
}

interface MovieData {
  start: Date
  movie: {
    title: string
  },
  trakt_id: SQLPeeledType<TraktId>,
  translated: string | null,
}


function createMovieEvent(calendar: ICalCalendar, data: MovieData, movieCategory: ICalCategory): void {
  const event = calendar.createEvent({
    start: data.start,
    summary: data.movie.title,
    end: null,
    sequence: SEQUENCE_FOR_INTERNAL_CHANGE
  })



  event.uid(`trakt-movie-${data.trakt_id.toString()}`)
  event.class(ICalEventClass.PUBLIC)
  event.categories([movieCategory])
  // event.location()
  // event.organizer()

  event.x("X-TRAKT-ID", data.trakt_id.toString() ?? "<NONE>")
  event.x("X-TRAKT-TYPE", "movie")
  event.x("X-LANGUAGE", data.translated ?? "<ORIGINAL>")
}


function toURL(str: string): string | null {
  try {
    if (str.startsWith("http")) {
      return (new URL(str)).toString()
    }
    return (new URL(`https://${str}`)).toString()
  } catch (_err) {
    return null
  }
}

function isNull<T>(n: T | null): n is null {
  return n === null
}

type GenerateOptions = {
  language: string
  user: User
}

function translate<T extends string, A extends { [key in T]: string }, B extends { [key in T]?: string | null | undefined }>(key: T, original: A, translation: B | null | undefined): string {

  if (translation && translation[key]) {
    return translation[key]
  }

  return original[key]

}

function hasTranslation<T extends string, A extends { [key in T]: string }, B extends { [key in T]?: string | null | undefined }>(key: T, original: A, translation: B | null | undefined): boolean {
  if (translation && translation[key]) {
    return true;
  }

  return false

}

type Translation = {
  name: string,
  description: string,
}

const DEFAULT_TRANSLATION: Translation = {
  name: "Trakt Calendar",
  description: "A generated trakt calendar",
}

//NOTE: add your own language here
const INTERNAL_TRANSLATIONS: Record<string, Partial<Translation>> = {
  "en": DEFAULT_TRANSLATION,
  "de": {
    name: "Trakt Kalender",
    description: "Ein generierter Trakt Kalender",
  }
} as const

export function generateCalendar(shows: TranslatedShow[], movies: TranslatedMovie[], options: GenerateOptions | null): string {

  if (!process.env.HOSTNAME) {
    throw new Error("Missing HOSTNAME")
  }

  const language = options ? options.language : "en"


  const translation: Partial<Translation> | null = INTERNAL_TRANSLATIONS[language] ?? null

  const calendar = ical({
    name: translate("name", DEFAULT_TRANSLATION, translation),
    timezone: "UTC",
    color: COLOR_OLD,
    description: translate("description", DEFAULT_TRANSLATION, translation),
    prodId: `//${process.env.HOSTNAME}//trakt-calendar-server//${language.toUpperCase()}`,
    source: "https://trakt.tv/",
  })

  calendar.x("X-LANGUAGE", language)


  //NOTE: google calendar doesn't support color, even if there are RFC's specifying how to use it, apple uses a custom "X-" identifier for color
  // COLOR     Property     RFC 7986 section 5.9. COLOR Property

  calendar.color(COLOR_OLD)
  calendar.x("X-CALENDAR-COLOR", COLOR_OLD)
  calendar.x("X-COLOR", COLOR_OLD)

  if (options) {
    calendar.url(new URL((`https://${process.env.HOSTNAME}/api/v2/ical?user_id=${sql_peel(options.user.user_id)}&secret=${sql_peel(options.user.secret)}&language=${options.language}`)).toString())
  }


  const showCategory = new ICalCategory({ name: "SHOW" })

  for (const { show, translations } of shows) {
    if (isExtendedShow(show)) {

      const trakt_id = sql_peel(show.original.episode.ids.trakt)

      let images: string[] | null = null
      if (show.episode.images?.screenshot) {
        const screenshots: string[] = show.episode.images?.screenshot.map(sc => toURL(sc)).filter<string>(sc => !isNull(sc));
        images = screenshots
      }

      let url: URL | null = null

      if (show.episode.ids.slug) {
        url = new URL(`https://app.trakt.tv/shows/${show.episode.ids.slug}?season=${show.original.episode.season}&view=episode&episode=${show.original.episode.number}`)
      }

      createShowEvent(calendar, {
        start: dayjs(show.original.first_aired).toDate(),
        end: show.episode.runtime ? dayjs(show.original.first_aired).add(show.episode.runtime, "minutes").toDate() : null,
        network: show.show.network ? show.show.network : null,
        images,
        url,
        episode: {
          season: show.original.episode.season,
          number: show.original.episode.number,
          title: translate("title", show.original.episode, translations?.episode ?? null)
        }, show: {
          title: translate("title", show.original.show, translations?.show ?? null)
        },
        translated: {
          episode: hasTranslation("title", show.original.episode, translations?.episode ?? null) ? language : null,
          show: hasTranslation("title", show.original.show, translations?.show ?? null) ? language : null
        },
        trakt_id
      }, showCategory)
    } else {
      if (!show.first_aired || !show.episode) continue

      const trakt_id = sql_peel(show.episode.ids.trakt)

      createShowEvent(calendar, {
        start: dayjs(show.first_aired).toDate(),
        end: null,
        images: null,
        network: null,
        url: null,
        episode: {
          season: show.episode.season,
          number: show.episode.number,
          title: translate("title", show.episode, translations?.episode ?? null)
        }, show: {
          title: translate("title", show.show, translations?.show ?? null)
        },
        translated: {
          episode: hasTranslation("title", show.episode, translations?.episode ?? null) ? language : null,
          show: hasTranslation("title", show.show, translations?.show ?? null) ? language : null
        },
        trakt_id
      }, showCategory)


    }

  }

  const movieCategory = new ICalCategory({ name: "MOVIE" })

  for (const { movie, translation } of movies) {
    if (isExtendedMovie(movie)) {

      const trakt_id = sql_peel(movie.original.movie.ids.trakt)

      //TODO: add more info
      createMovieEvent(calendar, {
        start: dayjs(movie.original.released).toDate(),
        movie: { title: translate("title", movie.original.movie, translation), },
        translated: hasTranslation("title", movie.original.movie, translation) ? language : null,
        trakt_id
      }, movieCategory)

    } else {

      if (!movie.released) continue

      const trakt_id = sql_peel(movie.movie.ids.trakt)

      createMovieEvent(calendar, {
        start: dayjs(movie.released).toDate(),
        movie: { title: translate("title", movie.movie, translation), },
        translated: hasTranslation("title", movie.movie, translation) ? language : null,
        trakt_id
      }, movieCategory)


    }

  }

  return calendar.toString()
}
