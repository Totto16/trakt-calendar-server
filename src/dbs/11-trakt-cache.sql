-- version 1
-- CREATE TABLE IF NOT EXISTS public.trakt_cache (
--     trakt_id BIGINT PRIMARY KEY,
--     type public.trakt_type NOT NULL,
--     cache_id UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
--     last_updated TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
-- );

-- version 2
CREATE TABLE IF NOT EXISTS public.trakt_cache (
    trakt_id BIGINT PRIMARY KEY NOT NULL,
    type public.trakt_type NOT NULL,
    cache_id UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    last_updated TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    needs_update BOOLEAN NOT NULL DEFAULT FALSE
);
