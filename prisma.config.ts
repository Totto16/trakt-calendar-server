import { config } from 'dotenv'
import { defineConfig, env } from 'prisma/config'

// neon link writes .env.local, or .env if that file exists
config({ path: ['.env.local', '.env'] })

export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: {
    url: env('DATABASE_URL_UNPOOLED'),
  },
})
