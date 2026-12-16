// api/user.ts
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getTokenFromCode, getTraktUserInfo, type UserInfo } from "../../../src/services/trakt";
import { fixDate } from "../../../src/utils/date";
import { NeonDbError } from "@neondatabase/serverless";
import { AxiosError } from "axios";
import { initializeGlobals } from "../../../src/utils/globals";
import { prisma, type AuthState, type User } from "../../../src/utils/db";
import { PrismaClientKnownRequestError } from "@prisma/client/runtime/client";
import { DEFAULT_LANGUAGE } from "../../../src/utils/ical";


function getUserSecret(): string {

  function generateRandomString(length: number): string {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    const randomValues = crypto.getRandomValues(new Uint8Array(length));

    return Array.from(randomValues, value => chars[value % chars.length]).join("");
  }

  const secret = generateRandomString(16);

  return secret
}

async function getExistingUserICalUrl(trakt_user: UserInfo | null): Promise<string | null> {

  try {
    if (!process.env.HOSTNAME) {
      throw new Error("Missing HOSTNAME")
    }

    if (trakt_user === null) {
      return null;
    }

    const user: User | null = await prisma.user.findUnique({
      where: {
        trakt_uuid: trakt_user.user.ids.uuid
      }
    })

    if (user === null) {
      return null;
    }


    const ical_url = `https://${process.env.HOSTNAME}/api/v2/ical?user_id=${user.user_id.toString()}&secret=${user.secret}&language=${DEFAULT_LANGUAGE}`

    return ical_url

  } catch (_err) {
    return null;
  }

}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<VercelResponse> {

  let auth_state: AuthState | null = null
  let trakt_user: UserInfo | null = null

  try {

    if (!process.env.HOSTNAME) {
      throw new Error("Missing HOSTNAME")
    }

    const { code, state } = req.query

    if (!code || typeof code !== 'string') {
      return res.status(400).send('Missing or invalid code')
    }

    if (!state || typeof state !== 'string') {
      return res.status(400).send('Missing or invalid state')
    }

    initializeGlobals()


    auth_state = await prisma.authState.findUnique({ where: { state } })
    if (auth_state == null) {
      return res.status(401).send("Invalid state, this means this url was called twice, as the state is not valid anymore")
    }


    //NOTE: this works, even if this url is not really needed at this point in time, just use the same as in start 
    const redirect_url = `https://${process.env.HOSTNAME}/api/v2/auth/callback`

    const result = await getTokenFromCode(code, { verifier: auth_state.code_verifier }, redirect_url)

    const expires_at = new Date(fixDate(result.expires_at))

    const user_secret = getUserSecret()

    trakt_user = await getTraktUserInfo(result.access_token)

    const user: User = await prisma.user.create({
      data: {
        secret: user_secret,
        access_token: result.access_token,
        refresh_token: result.refresh_token,
        expires_at: expires_at,
        trakt_uuid: trakt_user.user.ids.uuid
      }
    })


    const ical_url = `https://${process.env.HOSTNAME}/api/v2/ical?user_id=${user.user_id.toString()}&secret=${user.secret}&language=${DEFAULT_LANGUAGE}`

    return res.status(200).send(`Your Trakt Calendar URL is: ${ical_url}`)

  } catch (err: unknown) {
    if (err instanceof NeonDbError) {
      if (err.code == "23505") {
        const iCal_url = await getExistingUserICalUrl(trakt_user);

        if (iCal_url != null) {
          return res.status(200).send(`User already existed\nYour Trakt Calendar URL is: ${iCal_url}`)
        }

        return res.status(400).send('An User with this trakt ID already exists')
      }
    } if (err instanceof PrismaClientKnownRequestError) {
      if (err.code == "P2002") {
        const iCal_url = await getExistingUserICalUrl(trakt_user);

        if (iCal_url != null) {
          return res.status(200).send(`User already existed\nYour Trakt Calendar URL is: ${iCal_url}`)
        }

        return res.status(400).send('An User with this trakt ID already exists')
      }
    } else if (err instanceof AxiosError) {
      if (err.code == "ERR_BAD_REQUEST") {
        return res.status(400).send('An API request to trakt failed, this means this url was called twice, as the code is not valid anymore!')
      }
    }

    console.error(err)
    try {
      res.setHeader('X-ERROR', JSON.stringify(err))
    } catch (_err) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/restrict-template-expressions
      res.setHeader('X-ERROR', `${err as any}`)
    }

    return res.status(500).send('Internal Server Error')
  } finally {
    if (auth_state !== null) {
      await prisma.authState.delete({ where: { state: auth_state.state } })
    }
  }
}

export const maxDuration = 30; // This function can run for a maximum of 30 seconds
