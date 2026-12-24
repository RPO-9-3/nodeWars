CREATE TABLE IF NOT EXISTS players (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username VARCHAR(24) NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS players_username_ci ON players (lower(username));

CREATE TABLE IF NOT EXISTS match_results (
    match_id TEXT PRIMARY KEY,
    owner_id BIGINT NOT NULL REFERENCES players(id),
    guest_id BIGINT NOT NULL REFERENCES players(id),
    winner_id BIGINT CHECK (winner_id IN (owner_id, guest_id)),
    owner_nodes INTEGER NOT NULL,
    guest_nodes INTEGER NOT NULL,
    turns INTEGER NOT NULL,
    reason TEXT NOT NULL,
    finished_at TIMESTAMPTZ NOT NULL,
    CHECK (owner_id <> guest_id)
);
CREATE INDEX IF NOT EXISTS results_owner ON match_results(owner_id, finished_at DESC);
CREATE INDEX IF NOT EXISTS results_guest ON match_results(guest_id, finished_at DESC);
