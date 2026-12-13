-- Expense Splitter schema (PostgreSQL). Run once on an empty database.
-- All money is stored as integer paise (Rs 1 = 100 paise).
BEGIN;

CREATE TABLE users (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name          TEXT NOT NULL,
    email         TEXT NOT NULL,
    password_hash TEXT,
    google_sub    TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (password_hash IS NOT NULL OR google_sub IS NOT NULL)
);

-- Case-insensitive unique email and unique Google subject ID
CREATE UNIQUE INDEX users_email_lower_key ON users (lower(email));
CREATE UNIQUE INDEX users_google_sub_key ON users (google_sub) WHERE google_sub IS NOT NULL;

CREATE TABLE groups (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name       TEXT NOT NULL,
    created_by BIGINT NOT NULL REFERENCES users (id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE group_members (
    id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    group_id     BIGINT NOT NULL REFERENCES groups (id),
    user_id      BIGINT REFERENCES users (id),
    display_name TEXT NOT NULL,
    role         TEXT NOT NULL CHECK (role IN ('admin', 'member')),
    joined_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    left_at      TIMESTAMPTZ,
    UNIQUE (group_id, user_id),
    UNIQUE (id, group_id)
);

CREATE TABLE expenses (
    id                   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    group_id             BIGINT NOT NULL REFERENCES groups (id),
    paid_by_member_id    BIGINT NOT NULL,
    created_by_member_id BIGINT NOT NULL,
    description          TEXT NOT NULL,
    total_paise          BIGINT NOT NULL CHECK (total_paise > 0),
    idempotency_key      TEXT NOT NULL,
    voided_at            TIMESTAMPTZ,
    voided_by_member_id  BIGINT,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (id, group_id),
    UNIQUE (group_id, idempotency_key),
    FOREIGN KEY (paid_by_member_id, group_id)    REFERENCES group_members (id, group_id),
    FOREIGN KEY (created_by_member_id, group_id) REFERENCES group_members (id, group_id),
    FOREIGN KEY (voided_by_member_id, group_id)  REFERENCES group_members (id, group_id),
    CHECK ((voided_at IS NULL) = (voided_by_member_id IS NULL))
);

CREATE TABLE expense_splits (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    expense_id  BIGINT NOT NULL,
    group_id    BIGINT NOT NULL,
    member_id   BIGINT NOT NULL,
    share_paise BIGINT NOT NULL CHECK (share_paise >= 0),
    UNIQUE (expense_id, member_id),
    FOREIGN KEY (expense_id, group_id) REFERENCES expenses (id, group_id),
    FOREIGN KEY (member_id, group_id)  REFERENCES group_members (id, group_id)
);

CREATE TABLE settlements (
    id                   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    group_id             BIGINT NOT NULL REFERENCES groups (id),
    from_member_id       BIGINT NOT NULL,
    to_member_id         BIGINT NOT NULL,
    amount_paise         BIGINT NOT NULL CHECK (amount_paise > 0),
    idempotency_key      TEXT NOT NULL,
    created_by_member_id BIGINT NOT NULL,
    voided_at            TIMESTAMPTZ,
    voided_by_member_id  BIGINT,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (id, group_id),
    UNIQUE (group_id, idempotency_key),
    CHECK (from_member_id <> to_member_id),
    FOREIGN KEY (from_member_id, group_id)       REFERENCES group_members (id, group_id),
    FOREIGN KEY (to_member_id, group_id)         REFERENCES group_members (id, group_id),
    FOREIGN KEY (created_by_member_id, group_id) REFERENCES group_members (id, group_id),
    FOREIGN KEY (voided_by_member_id, group_id)  REFERENCES group_members (id, group_id),
    CHECK ((voided_at IS NULL) = (voided_by_member_id IS NULL))
);

CREATE TABLE ledger_entries (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    group_id          BIGINT NOT NULL REFERENCES groups (id),
    member_id         BIGINT NOT NULL,
    amount_paise      BIGINT NOT NULL CHECK (amount_paise <> 0),
    entry_type        TEXT NOT NULL CHECK (entry_type IN (
                          'EXPENSE_PAID', 'EXPENSE_SHARE',
                          'SETTLEMENT_PAID', 'SETTLEMENT_RECEIVED', 'REVERSAL')),
    expense_id        BIGINT,
    settlement_id     BIGINT,
    reversed_entry_id BIGINT UNIQUE REFERENCES ledger_entries (id),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (member_id, group_id)     REFERENCES group_members (id, group_id),
    FOREIGN KEY (expense_id, group_id)    REFERENCES expenses (id, group_id),
    FOREIGN KEY (settlement_id, group_id) REFERENCES settlements (id, group_id),
    CHECK ((expense_id IS NOT NULL) <> (settlement_id IS NOT NULL)),
    CHECK ((entry_type = 'REVERSAL') = (reversed_entry_id IS NOT NULL))
);

CREATE INDEX ledger_entries_group_member_idx ON ledger_entries (group_id, member_id);

-- Append-only: block UPDATE and TRUNCATE always; allow DELETE only during group deletion
CREATE FUNCTION block_ledger_changes() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' AND current_setting('app.allow_ledger_delete', true) = 'true' THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION 'ledger_entries is append-only: % is not allowed', TG_OP;
END;
$$;

CREATE TRIGGER ledger_no_update_delete
    BEFORE UPDATE OR DELETE ON ledger_entries
    FOR EACH ROW EXECUTE FUNCTION block_ledger_changes();

CREATE TRIGGER ledger_no_truncate
    BEFORE TRUNCATE ON ledger_entries
    FOR EACH STATEMENT EXECUTE FUNCTION block_ledger_changes();

COMMIT;
