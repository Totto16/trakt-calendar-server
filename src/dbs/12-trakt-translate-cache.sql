-- version 1
-- CREATE TABLE IF NOT EXISTS public.trakt_translate_cache (
--     trakt_id BIGINT NOT NULL,
--     language CHAR(2) NOT NULL,

--     cache_id UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
--     last_updated TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),

--     PRIMARY KEY (trakt_id, language),

--     FOREIGN KEY (trakt_id)
--         REFERENCES public.trakt_cache(trakt_id)
--         ON DELETE CASCADE
-- );

-- version 2
-- CREATE TABLE IF NOT EXISTS public.trakt_translate_cache (
--     trakt_id BIGINT NOT NULL,
--     language CHAR(2) NOT NULL,

--     cache_id UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
--     last_updated TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
--     needs_update BOOLEAN NOT NULL DEFAULT FALSE,

--     PRIMARY KEY (trakt_id, language),

--     FOREIGN KEY (trakt_id)
--         REFERENCES public.trakt_cache(trakt_id)
--         ON DELETE CASCADE
-- );


-- version 3, can't be automatically migrated, if you ever used version 1-2, delete all the associated things with this
CREATE TABLE IF NOT EXISTS public.trakt_translate_cache (
    trakt_id BIGINT PRIMARY KEY NOT NULL,

    cache_id UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    last_updated TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    needs_update BOOLEAN NOT NULL DEFAULT FALSE,

    FOREIGN KEY (trakt_id)
        REFERENCES public.trakt_cache(trakt_id)
        ON DELETE CASCADE
);
