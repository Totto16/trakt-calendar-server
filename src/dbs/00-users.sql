
-- version 1
-- CREATE TABLE IF NOT EXISTS users (
--     user_id SERIAL PRIMARY KEY,
--     secret VARCHAR(255) NOT NULL,
--     access_token TEXT NOT NULL,
--     expires_at DATE NOT NULL,
--     refresh_token TEXT NOT NULL,
--     trakt_uuid TEXT UNIQUE NOT NULL
-- );


-- version 2
CREATE TABLE IF NOT EXISTS public.users (
    user_id SERIAL PRIMARY KEY NOT NULL,
    secret VARCHAR(255) NOT NULL,
    access_token TEXT NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    refresh_token TEXT NOT NULL,
    trakt_uuid TEXT UNIQUE NOT NULL
);
