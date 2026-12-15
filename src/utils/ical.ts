// src/utils/ical.ts
import ical, { ICalCategory, ICalEventClass, type ICalCalendar } from "ical-generator"
import dayjs from "dayjs"
import { type AnyShow, type AnyMovie, isExtendedShow, isExtendedMovie } from "./cache"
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
  trakt_id: SQLPeeledType<TraktId>
}

function createShowEvent(calendar: ICalCalendar, data: ShowData, showCategory: ICalCategory, language: string): void {
  const event = calendar.createEvent({
    start: data.start,
    summary: `${data.show.title} S${data.episode.season.toString().padStart(2, "0")}E${data.episode.number.toString().padStart(2, "0")}`,
    description: data.episode.title,
    end: data.end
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
  event.x("X-LANGUAGE", language.toUpperCase())
}

interface MovieData {
  start: Date
  movie: {
    title: string
  },
  trakt_id: SQLPeeledType<TraktId>
}

function createMovieEvent(calendar: ICalCalendar, data: MovieData, movieCategory: ICalCategory, language: string): void {
  const event = calendar.createEvent({
    start: data.start,
    summary: data.movie.title,
    end: null
  })



  event.uid(`trakt-movie-${data.trakt_id.toString()}`)
  event.class(ICalEventClass.PUBLIC)
  event.categories([movieCategory])
  // event.location()
  // event.organizer()

  event.x("X-TRAKT-ID", data.trakt_id.toString() ?? "<NONE>")
  event.x("X-TRAKT-TYPE", "movie")
  event.x("X-LANGUAGE", language.toUpperCase())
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

export function generateCalendar(shows: AnyShow[], movies: AnyMovie[], options: GenerateOptions | null): string {

  if (!process.env.HOSTNAME) {
    throw new Error("Missing HOSTNAME")
  }

  const language = options ? options.language : "en"

  const calendar = ical({
    name: "Trakt Calendar",
    timezone: "UTC",
    color: COLOR_OLD,
    description: "Trakt Calendar",
    prodId: `//${process.env.HOSTNAME}//trakt-calendar-server//${language.toUpperCase()}`,

    source: "https://trakt.tv/",

  })

  //NOTE: google calendar doesn't support color, even if there are RFC's specifying how to use it, apple uses a custom "X-" identifier for color
  // COLOR     Property     RFC 7986 section 5.9. COLOR Property

  calendar.color(COLOR_OLD)
  calendar.x("X-CALENDAR-COLOR", COLOR_OLD)
  calendar.x("X-COLOR", COLOR_OLD)

  if (options) {
    calendar.url(new URL((`https://${process.env.HOSTNAME}/api/v2/ical?user_id=${sql_peel(options.user.user_id)}}&secret=${sql_peel(options.user.secret)}&language=${options.language}`)).toString())
  }


  const showCategory = new ICalCategory({ name: "SHOW" })

  for (const item of shows) {
    if (isExtendedShow(item)) {

      const trakt_id = sql_peel(item.original.episode.ids.trakt)

      let images: string[] | null = null
      if (item.episode.images?.screenshot) {
        const screenshots: string[] = item.episode.images?.screenshot.map(sc => toURL(sc)).filter<string>(sc => !isNull(sc));
        images = screenshots
      }

      let url: URL | null = null

      if (item.episode.ids.slug) {
        url = new URL(`https://app.trakt.tv/shows/${item.episode.ids.slug}?season=${item.original.episode.season}&view=episode&episode=${item.original.episode.number}`)
      }

      createShowEvent(calendar, {
        start: dayjs(item.original.first_aired).toDate(),
        end: item.episode.runtime ? dayjs(item.original.first_aired).add(item.episode.runtime, "minutes").toDate() : null,
        network: item.show.network ? item.show.network : null,
        images,
        url,
        episode: {
          season: item.original.episode.season,
          number: item.original.episode.number,
          title: item.original.episode.title
        }, show: {
          title: item.original.show.title
        },
        trakt_id
      }, showCategory, language)
    } else {
      if (!item.first_aired || !item.episode) continue

      const trakt_id = sql_peel(item.episode.ids.trakt)

      createShowEvent(calendar, {
        start: dayjs(item.first_aired).toDate(),
        end: null,
        images: null,
        network: null,
        url: null,
        episode: {
          season: item.episode.season,
          number: item.episode.number,
          title: item.episode.title
        }, show: {
          title: item.show.title
        },
        trakt_id
      }, showCategory, language)


    }

  }

  const movieCategory = new ICalCategory({ name: "MOVIE" })

  for (const item of movies) {
    if (isExtendedMovie(item)) {

      const trakt_id = sql_peel(item.original.movie.ids.trakt)

      //TODO: add more info
      createMovieEvent(calendar, {
        start: dayjs(item.original.released).toDate(),
        movie: { title: item.original.movie.title, },
        trakt_id
      }, movieCategory, language)

    } else {

      if (!item.released) continue

      const trakt_id = sql_peel(item.movie.ids.trakt)

      createMovieEvent(calendar, {
        start: dayjs(item.released).toDate(),
        movie: { title: item.movie.title, },
        trakt_id
      }, movieCategory, language)


    }

  }

  return calendar.toString()
}
