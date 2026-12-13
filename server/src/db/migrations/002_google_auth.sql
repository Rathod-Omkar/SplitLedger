-- Migration: allow Google Sign-In users (nullable password_hash + google_sub).
-- Keeps all existing user rows intact.
BEGIN;

ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE users ADD COLUMN google_sub TEXT;
CREATE UNIQUE INDEX users_google_sub_key ON users (google_sub) WHERE google_sub IS NOT NULL;
ALTER TABLE users ADD CONSTRAINT users_auth_method_chk
    CHECK (password_hash IS NOT NULL OR google_sub IS NOT NULL);

COMMIT;
