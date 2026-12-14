CREATE TABLE IF NOT EXISTS public.trakt_cache (
    trakt_id TEXT PRIMARY KEY NOT NULL,
    type public.trakt_type NOT NULL,
    cache_id UUID NOT NULL UNIQUE,
    last_updated TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
