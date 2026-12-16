-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "trakt_type" AS ENUM ('show', 'episode', 'movie');

-- CreateTable
CREATE TABLE "users" (
    "user_id" SERIAL NOT NULL,
    "secret" VARCHAR(255) NOT NULL,
    "access_token" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "refresh_token" TEXT NOT NULL,
    "trakt_uuid" TEXT NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "auth_state" (
    "state" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code_verifier" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_state_pkey" PRIMARY KEY ("state")
);

-- CreateTable
CREATE TABLE "trakt_cache" (
    "trakt_id" BIGINT NOT NULL,
    "type" "trakt_type" NOT NULL,
    "cache_id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "last_updated" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "needs_update" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "trakt_cache_pkey" PRIMARY KEY ("trakt_id")
);

-- CreateTable
CREATE TABLE "trakt_episode_map" (
    "trakt_id" BIGINT NOT NULL,
    "show_id" BIGINT NOT NULL,
    "season" INTEGER NOT NULL,
    "episode" INTEGER NOT NULL,

    CONSTRAINT "trakt_episode_map_pkey" PRIMARY KEY ("trakt_id")
);

-- CreateTable
CREATE TABLE "trakt_translate_cache" (
    "trakt_id" BIGINT NOT NULL,
    "cache_id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "last_updated" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "needs_update" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "trakt_translate_cache_pkey" PRIMARY KEY ("trakt_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_trakt_uuid_key" ON "users"("trakt_uuid");

-- CreateIndex
CREATE UNIQUE INDEX "trakt_cache_cache_id_key" ON "trakt_cache"("cache_id");

-- CreateIndex
CREATE UNIQUE INDEX "trakt_translate_cache_cache_id_key" ON "trakt_translate_cache"("cache_id");

-- AddForeignKey
ALTER TABLE "trakt_translate_cache" ADD CONSTRAINT "trakt_translate_cache_trakt_id_fkey" FOREIGN KEY ("trakt_id") REFERENCES "trakt_cache"("trakt_id") ON DELETE CASCADE ON UPDATE NO ACTION;

