import { fetchMyTraktCalendar, refreshAccessToken, type Movie, type Show } from "../services/trakt";
import { prisma, type User } from "@platform/db";
import { addNewEntries, type UpdateStats } from "./blob";
import { fixDate } from "./date";

async function refreshUserToken(user: User): Promise<User> {

    if (!process.env.HOSTNAME) {
        throw new Error("Missing HOSTNAME")
    }

    const redirect_url = `https://${process.env.HOSTNAME}/api/v2/auth/callback`

    const result = await refreshAccessToken(user.refresh_token, redirect_url)

    const expires_at = new Date(fixDate(result.expires_at))

    //NOTE: normal APIs don't update the refresh token, but this APi also updates the refresh_token, so we need to update that token too
    return await prisma.user.update({
        where: {
            user_id: user.user_id
        },
        data: {
            access_token: result.access_token, refresh_token: result.refresh_token, expires_at: expires_at
        }

    })

}

export async function getCurrentToken(user: User, force_token_refresh: boolean): Promise<string> {

    const now = new Date()

    if (force_token_refresh || now.getTime() > user.expires_at.getTime()) {
        const newUser = await refreshUserToken(user)
        return newUser.access_token
    }

    return user.access_token;
}

export interface RefreshDataEntry {
    shows: UpdateStats,
    movies: UpdateStats
}

export async function refreshDataForUser(user: User, days: number, force_token_refresh = false): Promise<RefreshDataEntry> {

    const token = await getCurrentToken(user, force_token_refresh)

    const entries: [Show[], Movie[]] = await Promise.all([
        fetchMyTraktCalendar(token, 'shows', days),
        fetchMyTraktCalendar(token, 'movies', days),
    ])

    const [shows, movies] = await addNewEntries(user, entries)

    return { shows, movies }
}
