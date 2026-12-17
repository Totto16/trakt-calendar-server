// api/ical.ts
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { fetchMyTraktCalendar, type Movie, type Show } from '../../src/services/trakt'
import { generateCalendar } from '../../src/utils/ical'
import { initializeGlobals } from '../../src/utils/globals'

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<VercelResponse> {
    try {
        const { token, days = '30' } = req.query

        if (!token || typeof token !== 'string') {
            return res.status(400).send('Missing or invalid token')
        }

        const numDays = Number(days)
        if (Number.isNaN(numDays) || numDays <= 0) {
            return res.status(400).send('Invalid days parameter')
        }

        initializeGlobals()

        const [shows, movies] = await Promise.all<[Promise<Show[]>, Promise<Movie[]>]>([
            fetchMyTraktCalendar<"shows">(token, 'shows', numDays),
            fetchMyTraktCalendar<"movies">(token, 'movies', numDays),
        ])

        const ics = generateCalendar(shows.map((show) => ({ show, translations: null, info: null })), movies.map((movie) => ({ movie, translation: null, info: null })), null)

        res.setHeader('Content-Type', 'text/calendar; charset=utf-8')
        res.setHeader('Cache-Control', 'public, max-age=3600')

        return res.status(200).send(ics)
    } catch (err) {
        console.error(err)
        return res.status(500).send('Internal Server Error')
    }
}

export const maxDuration = 300; // This function can run for a maximum of 300 seconds
