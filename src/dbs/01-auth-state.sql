
-- version 1
-- CREATE TABLE IF NOT EXISTS auth_state (
--     state UUID PRIMARY KEY DEFAULT gen_random_uuid(),
--     code_verifier TEXT NOT NULL
-- );

-- version 2
CREATE TABLE IF NOT EXISTS public.auth_state (
    state UUID PRIMARY KEY NOT NULL DEFAULT gen_random_uuid(),
    code_verifier TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
