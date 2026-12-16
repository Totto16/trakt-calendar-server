import { neon, types } from "@neondatabase/serverless";
import type { SQLBigInt, SQLBigIntPeeledType, SQLBoolean, SQLChar, SQLDefault, SQLEnum, SQLInt, SQLNotNull, SQLPrimaryKey, SQLSerial, SQLTable, SQLText, SQLTimestampZ, SQLTypeFor, SQLUnique, SQLUUID, SQLVarChar } from "./sql";


export interface User extends SQLTable<"User"> {
    user_id: SQLPrimaryKey<SQLSerial>;
    secret: SQLNotNull<SQLVarChar<255>>

    "access_token": SQLNotNull<SQLText>
    "expires_at": SQLNotNull<SQLTimestampZ>
    "refresh_token": SQLNotNull<SQLText>

    trakt_uuid: SQLNotNull<SQLUnique<SQLText>>
}


export function getDb() {
    if (!process.env.DATABASE_URL) {
        throw new Error("Missing DATABASE_URL")
    }

    types.setTypeParser(
        types.builtins.INT8,
        (value): SQLBigIntPeeledType => {
            const bigint = BigInt(value)

            if (bigint < Number.MAX_SAFE_INTEGER) {
                return Number(bigint.toString())
            }

            return bigint
        }
    );

    const sql = neon(process.env.DATABASE_URL);

    return sql;
}


export async function getUser(id: SQLTypeFor<User["user_id"]>, secret: SQLTypeFor<User["secret"]>): Promise<User | null> {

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
const TRAKT_CACHE_TABLE = `${PUBLIC_SCHEMA}.trakt_cache`
const TRAKT_TRANSLATE_CACHE_TABLE = `${PUBLIC_SCHEMA}.trakt_translate_cache`
const TRAKT_EPISODE_MAP_TABLE = `${PUBLIC_SCHEMA}.trakt_episode_map`


export async function getAllUsers(): Promise<User[]> {

    const sql = getDb();

    const data = await sql`SELECT * FROM ${sql.unsafe(USER_TABLE)};`;

    return data as User[]
}

export interface UserInfo {
    access_token: SQLTypeFor<User["access_token"]>, expires_at: SQLTypeFor<User["expires_at"]>, refresh_token: SQLTypeFor<User["refresh_token"]>
}

export async function addUser(secret: SQLTypeFor<User["secret"]>, info: UserInfo, trakt_uuid: SQLTypeFor<User["trakt_uuid"]>): Promise<User> {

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
WHERE user_id = ${user.user_id}
RETURNING *;`;

    if (data.length != 1) {
        throw new Error("Error updating user")
    }

    return data[0] as User
}



export interface AuthState extends SQLTable<"AuthState"> {
    state: SQLDefault<SQLPrimaryKey<SQLUUID>, "gen_random_uuid()">;
    code_verifier: SQLNotNull<SQLText>
    created_at: SQLDefault<SQLNotNull<SQLTimestampZ>, "now()">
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



export async function getAuthState(state: SQLTypeFor<AuthState["state"]>): Promise<AuthState | null> {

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
    trakt_id: SQLPrimaryKey<SQLBigInt>,
    type: SQLNotNull<SQLEnum<TraktType>>,
    cache_id: SQLDefault<SQLNotNull<SQLUnique<SQLUUID>>, "gen_random_uuid()">,
    last_updated: SQLDefault<SQLNotNull<SQLTimestampZ>, "now()">
    needs_update: SQLDefault<SQLNotNull<SQLBoolean>, "FALSE">
}


export interface TraktTranslateCache extends SQLTable<"TraktTranslateCache"> {
    trakt_id: SQLNotNull<SQLBigInt>,
    language: SQLNotNull<SQLChar<2>>,
    cache_id: SQLDefault<SQLNotNull<SQLUnique<SQLUUID>>, "gen_random_uuid()">,
    last_updated: SQLDefault<SQLNotNull<SQLTimestampZ>, "now()">
    needs_update: SQLDefault<SQLNotNull<SQLBoolean>, "FALSE">

    __primary_key: [
        "trakt_id",
        "language"
    ]

    __foreign_keys: {
        "trakt_id": {
            references: {
                "table": TraktCache,
                "column": "trakt_id",
                type: TraktCache["trakt_id"]
            }
        }
    }

}

export async function getCacheEntry(trakt_id: SQLTypeFor<TraktCache["trakt_id"]>, trakt_type: SQLTypeFor<TraktCache["type"]>): Promise<TraktCache | null> {

    const sql = getDb();

    const data = await sql`SELECT * FROM ${sql.unsafe(TRAKT_CACHE_TABLE)} WHERE
        trakt_id = ${trakt_id}
        AND type = ${trakt_type}
    ;`;

    if (data.length == 0) {
        return null;
    }

    if (data.length == 1) {
        return data[0] as TraktCache;
    }

    throw new Error("Unreachable, multiple ids")
}


export async function getCacheEntries(trakt_ids: Array<SQLTypeFor<TraktCache["trakt_id"]>>, trakt_type: SQLTypeFor<TraktCache["type"]>): Promise<TraktCache[]> {

    const sql = getDb();

    const data = await sql`SELECT * FROM ${sql.unsafe(TRAKT_CACHE_TABLE)} WHERE
        trakt_id = ANY(${trakt_ids})
        AND type = ${trakt_type}
    ;`;


    return data as TraktCache[]
}


export async function addTraktCache(trakt_id: SQLTypeFor<TraktCache["trakt_id"]>, trakt_type: SQLTypeFor<TraktCache["type"]>): Promise<TraktCache> {

    const sql = getDb();

    const data = await sql`INSERT INTO ${sql.unsafe(TRAKT_CACHE_TABLE)} (trakt_id, type)
VALUES
    (${trakt_id}, ${trakt_type})
RETURNING *;`;

    if (data.length != 1) {
        throw new Error("Error adding trakt_cache")
    }

    return data[0] as TraktCache
}

export async function updateTraktCacheSetNeedsUpdate(trakt_id: SQLTypeFor<TraktCache["trakt_id"]>, needs_update: SQLTypeFor<TraktCache["needs_update"]>): Promise<TraktCache> {

    const sql = getDb();

    const data = await sql`UPDATE ${sql.unsafe(TRAKT_CACHE_TABLE)}
SET needs_update = ${needs_update}
WHERE trakt_id = ${trakt_id}
RETURNING *;`;

    if (data.length != 1) {
        throw new Error("Error updating trakt_cache")
    }

    return data[0] as TraktCache
}

export async function updateTraktCacheSetAsUpdated(trakt_id: SQLTypeFor<TraktCache["trakt_id"]>): Promise<TraktCache> {

    const sql = getDb();

    const data = await sql`UPDATE ${sql.unsafe(TRAKT_CACHE_TABLE)}
SET needs_update = ${false},
    last_updated = NOW()
WHERE trakt_id = ${trakt_id}
RETURNING *;`;

    if (data.length != 1) {
        throw new Error("Error updating trakt_cache")
    }

    return data[0] as TraktCache
}


export async function getAllTraktCaches(): Promise<TraktCache[]> {

    const sql = getDb();

    const data = await sql`SELECT * FROM ${sql.unsafe(TRAKT_CACHE_TABLE)};`;

    return data as TraktCache[]
}

export async function getTranslateCacheEntry(trakt_id: SQLTypeFor<TraktTranslateCache["trakt_id"]>, language: SQLTypeFor<TraktTranslateCache["language"]>): Promise<TraktTranslateCache | null> {

    const sql = getDb();

    const data = await sql`SELECT * FROM ${sql.unsafe(TRAKT_TRANSLATE_CACHE_TABLE)} WHERE
        trakt_id = ${trakt_id}
        AND language = ${language}
    ;`;

    if (data.length == 0) {
        return null;
    }

    if (data.length == 1) {
        return data[0] as TraktTranslateCache;
    }

    throw new Error("Unreachable, multiple ids")
}

export async function getTranslateCacheEntries(trakt_ids: Array<SQLTypeFor<TraktCache["trakt_id"]>>, language: SQLTypeFor<TraktTranslateCache["language"]>): Promise<TraktTranslateCache[]> {

    const sql = getDb();

    const data = await sql`SELECT * FROM ${sql.unsafe(TRAKT_TRANSLATE_CACHE_TABLE)} WHERE
        trakt_id = ANY(${trakt_ids})
        AND language = ${language}
    ;`;


    return data as TraktTranslateCache[]
}

export async function addTraktTranslateCache(trakt_id: SQLTypeFor<TraktTranslateCache["trakt_id"]>, language: SQLTypeFor<TraktTranslateCache["language"]>): Promise<TraktTranslateCache> {

    const sql = getDb();

    const data = await sql`INSERT INTO ${sql.unsafe(TRAKT_TRANSLATE_CACHE_TABLE)} (trakt_id, language)
VALUES
    (${trakt_id}, ${language})
RETURNING *;`;

    if (data.length != 1) {
        throw new Error("Error adding trakt_translate_cache")
    }

    return data[0] as TraktTranslateCache
}



export interface TraktEpisodeMap extends SQLTable<"TraktEpisodeMap"> {
    trakt_id: SQLPrimaryKey<SQLBigInt>,
    show_id: SQLNotNull<SQLBigInt>,
    season: SQLNotNull<SQLInt>,
    episode: SQLNotNull<SQLInt>,
}

export interface TraktEpisodeMapInfo {
    show_id: SQLTypeFor<TraktEpisodeMap["show_id"]>, season: SQLTypeFor<TraktEpisodeMap["season"]>, episode: SQLTypeFor<TraktEpisodeMap["episode"]>
}

export async function addTraktEpisodeMap(trakt_id: SQLTypeFor<TraktEpisodeMap["trakt_id"]>, info: TraktEpisodeMapInfo): Promise<TraktEpisodeMap> {

    const sql = getDb();

    const data = await sql`INSERT INTO ${sql.unsafe(TRAKT_EPISODE_MAP_TABLE)} (trakt_id, show_id, season, episode)
VALUES
    (${trakt_id}, ${info.show_id}, ${info.season}, ${info.episode})
RETURNING *;`;

    if (data.length != 1) {
        throw new Error("Error adding trakt_episode_info")
    }

    return data[0] as TraktEpisodeMap
}

export async function getTraktEpisodeMap(trakt_id: SQLTypeFor<TraktEpisodeMap["trakt_id"]>): Promise<TraktEpisodeMap | null> {

    const sql = getDb();

    const data = await sql`SELECT * FROM ${sql.unsafe(TRAKT_EPISODE_MAP_TABLE)} WHERE
        trakt_id = ${trakt_id}
    ;`;

    if (data.length == 0) {
        return null;
    }

    if (data.length == 1) {
        return data[0] as TraktEpisodeMap;
    }

    throw new Error("Unreachable, multiple ids")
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
