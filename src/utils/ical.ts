// src/utils/ical.ts
import ical, { ICalCategory, ICalEventClass } from "ical-generator"
import dayjs from "dayjs"
import { type AnyShow, type AnyMovie, isExtendedShow, isExtendedMovie } from "./cache"
import { sql_peel } from "./sql"

const COLOR_OLD = "#9e49c3"
// const COLOR_NEW = "#5135a4"

export function generateCalendar(shows: AnyShow[], movies: AnyMovie[]): string {
  const calendar = ical({ name: "Trakt Calendar", timezone: "UTC" })

  //NOTE: google calendar doesn't support color, even if there are RFC's specifying how to use it, apple uses a custom "X-" identifier for color
  // COLOR     Property     RFC 7986 section 5.9. COLOR Property

  calendar.color(COLOR_OLD)
  calendar.x("CALENDAR-COLOR", COLOR_OLD)
  calendar.x("COLOR", COLOR_OLD)

  const showCategory = new ICalCategory({ name: "SHOW" })

  for (const item of shows) {
    if (isExtendedShow(item)) {
      //TODO
      continue
    } else {
      if (!item.first_aired || !item.episode) continue


      const event = calendar.createEvent({
        start: dayjs(item.first_aired).toDate(),
        summary: `${item.show?.title} S${item.episode.season!.toString().padStart(2, "0")}E${item.episode.number!.toString().padStart(2, "0")}`,
        description: item.episode.title ?? "",
        end: null
      })

      const trakt_id = item.episode.ids?.trakt ? sql_peel(item.episode.ids?.trakt) : undefined

      event.uid(`trakt-show-${trakt_id}`)
      event.class(ICalEventClass.PRIVATE)
      event.categories([showCategory])
      // event.location()
      // event.organizer()

      event.x("TRAKT-ID", trakt_id?.toString() ?? "<NONE>")
      event.x("TRAKT-TYPE", "show")
    }

  }

  const movieCategory = new ICalCategory({ name: "MOVIE" })

  for (const item of movies) {
    if (isExtendedMovie(item)) {
      //TODO
      continue
    } else {

      if (!item.released) continue

      const event = calendar.createEvent({
        start: dayjs(item.released).toDate(),
        summary: item.movie?.title ?? "",
        end: null
      })

      const trakt_id = item.movie?.ids?.trakt ? sql_peel(item.movie?.ids?.trakt) : undefined


      event.uid(`trakt-movie-${trakt_id}`)
      event.class(ICalEventClass.PRIVATE)
      event.categories([movieCategory])
      // event.location()
      // event.organizer()

      event.x("TRAKT-ID", trakt_id?.toString() ?? "<NONE>")
      event.x("TRAKT-TYPE", "movie")
    }

  }

  return calendar.toString()
}
