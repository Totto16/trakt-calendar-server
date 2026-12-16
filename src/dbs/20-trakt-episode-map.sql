CREATE TABLE IF NOT EXISTS public.trakt_episode_map (
    trakt_id BIGINT PRIMARY KEY NOT NULL,
    show_id BIGINT NOT NULL,
    season INT NOT NULL,
    episode INT NOT NULL
);
