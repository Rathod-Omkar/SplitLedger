-- Migration: allow DELETE on ledger_entries only inside a transaction
-- that sets app.allow_ledger_delete = 'true' (used when deleting a group).
-- UPDATE and TRUNCATE remain blocked. Keeps all existing data.
BEGIN;

CREATE OR REPLACE FUNCTION block_ledger_changes() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' AND current_setting('app.allow_ledger_delete', true) = 'true' THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION 'ledger_entries is append-only: % is not allowed', TG_OP;
END;
$$;

COMMIT;
