-- CreateTable
CREATE TABLE "calendar_info" (
    "trakt_id" BIGINT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "last_updated" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "calendar_info_pkey" PRIMARY KEY ("trakt_id")
);
