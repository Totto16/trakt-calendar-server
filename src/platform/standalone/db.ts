import { config } from 'dotenv';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@generated/prisma/client';

config({ path: ['.env.local', '.env'], quiet: true });

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL ?? process.env.DATABASE_URL_UNPOOLED });
const prisma = new PrismaClient({ adapter });

export { prisma };

export { type User, type AuthState, type TraktCache, type TraktEpisodeMap, type TraktTranslateCache, type CalendarInfo, TraktType } from '@generated/prisma/client';
