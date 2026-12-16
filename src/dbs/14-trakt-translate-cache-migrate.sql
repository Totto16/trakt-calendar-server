ALTER TABLE public.trakt_translate_cache
ADD COLUMN needs_update BOOLEAN NOT NULL DEFAULT FALSE;
