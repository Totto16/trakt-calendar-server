import 'dotenv/config';
import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import type { Contract } from './contract.d.js';
import contractJson from './contract.json' with { type: 'json' };
import { PrismaNeonHttp, PrismaNeon } from "@prisma/adapter-neon"


export const contract = contractFromJson<Contract>(contractJson);

const adapter = new PrismaNeon({
  connectionString: process.env.DATABASE_URL!,
})

export const db = postgres({
  contract,
  url: process.env['DATABASE_URL']!,
  binding: {
    client: adapter
  }
});
