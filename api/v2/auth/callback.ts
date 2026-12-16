// api/user.ts
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { addUser, deleteState, getAuthState } from "../../../src/utils/db";
import { getTokenFromCode, getTraktUserInfo } from "../../../src/services/trakt";
import { fixDate } from "../../../src/utils/date";
import { NeonDbError } from "@neondatabase/serverless";
import { AxiosError } from "axios";
import { sql_cast_var_char, sql_peel, sql_text, sql_timestampZ, sql_uuid, sql_varchar, type SQLVarChar } from "../../../src/utils/sql";
import { initializeGlobals } from "../../../src/utils/globals";

function getUserSecret(): SQLVarChar<255> {

  function generateRandomString<T extends number>(length: T): SQLVarChar<T> {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    const randomValues = crypto.getRandomValues(new Uint8Array(length));

    return sql_varchar<T>(Array.from(randomValues, value => chars[value % chars.length]).join(""), length);
  }

  const secret = generateRandomString(16);

  return sql_cast_var_char(secret)
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<VercelResponse> {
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


    const auth_state = await getAuthState(sql_uuid(state))
    if (auth_state == null) {
      return res.status(401).send("Invalid state, this means this url was called twice, as the state is not valid anymore")
    }

    //NOTE: this works, even if this url is not really needed at this point in time, just use the same as in start 
    const redirect_url = `https://${process.env.HOSTNAME}/api/v2/auth/callback`

    const result = await getTokenFromCode(code, { verifier: sql_peel(auth_state.code_verifier) }, redirect_url)

    const expires_at = new Date(fixDate(result.expires_at))

    const user_secret = getUserSecret()

    const trakt_user = await getTraktUserInfo(result.access_token)

    const user = await addUser(user_secret, { access_token: sql_text(result.access_token), refresh_token: sql_text(result.refresh_token), expires_at: sql_timestampZ(expires_at) }, sql_text(trakt_user.user.ids.uuid))

    await deleteState(auth_state)

    const ical_url = `https://${process.env.HOSTNAME}/api/v2/ical?user_id=${sql_peel(user.user_id)}&secret=${sql_peel(user.secret)}`

    return res.status(200).send(`Your Trakt Calendar URL is: ${ical_url}`)

  } catch (err: unknown) {
    console.error(err)
    try {
      res.setHeader('X-ERROR', JSON.stringify(err))
    } catch (_err) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      res.setHeader('X-ERROR', `${err as any}`)
    }

    if (err instanceof NeonDbError) {
      if (err.code == "23505") {
        return res.status(400).send('An User with this trakt ID already exists')
      }
    } else if (err instanceof AxiosError) {
      if (err.code == "ERR_BAD_REQUEST") {
        return res.status(400).send('An API request to trakt failed, this means this url was called twice, as the code is not valid anymore!')
      }
    }
    return res.status(500).send('Internal Server Error')
  }
}

export const maxDuration = 30; // This function can run for a maximum of 30 seconds
