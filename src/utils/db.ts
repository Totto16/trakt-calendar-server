import { neon } from "@neondatabase/serverless";
import type { SQLEnum, SQLSerial, SQLTable, SQLText, SQLTimestampZ, SQLUnique, SQLUUID, SQLVarChar } from "./sql";


export interface User extends SQLTable<"User"> {
    user_id: SQLSerial;
    secret: SQLVarChar<255>

    "access_token": SQLText
    "expires_at": SQLTimestampZ
    "refresh_token": SQLText

    trakt_uuid: SQLText
}


export function getDb() {
    if (!process.env.DATABASE_URL) {
        throw new Error("Missing DATABASE_URL")
    }

    const sql = neon(process.env.DATABASE_URL);

    return sql;
}


export async function getUser(id: User["user_id"], secret: User["secret"]): Promise<User | null> {

    const sql = getDb();

    const data = await sql`SELECT * FROM ${sql.unsafe(USER_TABLE)} WHERE
        user_id = ${id}
        AND secret = ${secret}
    ;`;

    if (data.length == 0) {
        return null;
    }

    if (data.length == 1) {
        return data[0] as User;
    }

    throw new Error("Unreachable, multiple ids")
}

const PUBLIC_SCHEMA = "public"

const USER_TABLE = `${PUBLIC_SCHEMA}.users`

const AUTH_STATE_TABLE = `${PUBLIC_SCHEMA}.auth_state`

export async function getAllUsers(): Promise<User[]> {

    const sql = getDb();

    const data = await sql`SELECT * FROM ${sql.unsafe(USER_TABLE)};`;

    return data as User[]
}

export interface UserInfo {
    access_token: User["access_token"], expires_at: User["expires_at"], refresh_token: User["refresh_token"]
}

export async function addUser(secret: User["secret"], info: UserInfo, trakt_uuid: User["trakt_uuid"]): Promise<User> {

    const sql = getDb();

    const data = await sql`INSERT INTO ${sql.unsafe(USER_TABLE)} (secret, access_token, expires_at, refresh_token, trakt_uuid)
VALUES
    (${secret}, ${info.access_token}, ${info.expires_at}, ${info.refresh_token}, ${trakt_uuid})
RETURNING *;`;

    if (data.length != 1) {
        throw new Error("Error adding user")
    }

    return data[0] as User
}

export async function updateUser(user: User, info: UserInfo): Promise<User> {

    const sql = getDb();

    const data = await sql`UPDATE ${sql.unsafe(USER_TABLE)}
SET access_token = ${info.access_token},
    refresh_token = ${info.refresh_token},
    expires_at = ${info.expires_at}
WHERE   user_id = ${user.user_id}
RETURNING *;`;

    if (data.length != 1) {
        throw new Error("Error updating user")
    }

    return data[0] as User
}



export interface AuthState extends SQLTable<"AuthState"> {
    state: SQLUUID;
    code_verifier: SQLText
    created_at: SQLTimestampZ
}

export async function addAuthState(code_verifier: AuthState["code_verifier"]): Promise<AuthState> {

    const sql = getDb();

    const data = await sql`INSERT INTO ${sql.unsafe(AUTH_STATE_TABLE)} (code_verifier)
VALUES
    (${code_verifier})
RETURNING *;`;

    if (data.length != 1) {
        throw new Error("Error adding state")
    }

    return data[0] as AuthState
}



export async function getAuthState(state: AuthState["state"]): Promise<AuthState | null> {

    const sql = getDb();

    const data = await sql`SELECT * FROM ${sql.unsafe(AUTH_STATE_TABLE)} WHERE
        state = ${state}
    ;`;

    if (data.length == 0) {
        return null;
    }

    if (data.length == 1) {
        return data[0] as AuthState;
    }

    throw new Error("Unreachable, multiple states")
}

export async function getAllAuthStates(): Promise<AuthState[]> {

    const sql = getDb();

    const data = await sql`SELECT * FROM ${sql.unsafe(AUTH_STATE_TABLE)};`;

    return data as AuthState[]
}


export async function deleteState(state: AuthState): Promise<void> {

    const sql = getDb();

    const _data = await sql`DELETE FROM ${sql.unsafe(AUTH_STATE_TABLE)} WHERE
        state = ${state.state}
    ;`;

}

// SQL ENUM
export enum TraktType {
    'show' = 'show',
    'episode' = 'episode',
    'movie' = 'movie'
}

export interface TraktCache extends SQLTable<"TraktCache"> {
    trakt_id: SQLText,
    type: SQLEnum<TraktType>,
    cache_id: SQLUnique<SQLUUID>,
    last_updated: SQLTimestampZ
}




//TODO: maybe use neon auth
/* import { createNeonAuth } from '@neondatabase/auth/next/server';

export const auth = createNeonAuth({
    baseUrl: process.env.NEON_AUTH_BASE_URL,
    cookies: {
        secret: process.env.NEON_AUTH_COOKIE_SECRET,
        // sessionDataTtl: 300, // optional session_data cache TTL in seconds (default: 300)
    },
    // logLevel: 'silent', // disable Managed Better Auth logging
    // logLevel: 'debug',  // verbose proxy/upstream logging
});
 */
