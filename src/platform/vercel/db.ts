import { config } from 'dotenv';
import { PrismaNeon } from '@prisma/adapter-neon';
import { PrismaClient } from '../../generated/prisma/client';

config({ path: ['.env.local', '.env'], quiet: true });

const adapter = new PrismaNeon({
	connectionString: process.env.DATABASE_URL,
});

export const prisma = new PrismaClient({ adapter });

export { type User, type AuthState, type TraktCache, type TraktEpisodeMap, type TraktTranslateCache, type CalendarInfo, TraktType } from '../../generated/prisma/client';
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
