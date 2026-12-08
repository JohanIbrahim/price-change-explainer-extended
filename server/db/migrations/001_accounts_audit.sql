-- 001: accounts, sessions and the audit trail (PR-3, PR-4, PR-6).
-- Money is never stored here as REAL: prices are TEXT holding an exact decimal (see 002).
-- Times are ISO-8601 UTC text. Effective dates are plain YYYY-MM-DD in Malaysia time (Asia/Kuala_Lumpur).

CREATE TABLE users (
  id              INTEGER PRIMARY KEY,
  username        TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name    TEXT NOT NULL,
  email           TEXT,                 -- work address only, for notifications (PR-17)
  role            TEXT NOT NULL CHECK (role IN ('supplier', 'item_manager', 'procurement', 'admin')),
  supplier_code   TEXT,                 -- set only for role 'supplier'
  password_hash   TEXT NOT NULL,        -- bcrypt, cost 12
  active          INTEGER NOT NULL DEFAULT 1,
  failed_logins   INTEGER NOT NULL DEFAULT 0,
  locked_until    TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK ((role = 'supplier') = (supplier_code IS NOT NULL))
);

CREATE TABLE sessions (
  token_hash  TEXT PRIMARY KEY,         -- sha256 of the cookie value; the cookie itself is never stored
  user_id     INTEGER NOT NULL REFERENCES users(id),
  created_at  TEXT NOT NULL,
  expires_at  TEXT NOT NULL
);

-- Audit trail: who, what, when, old and new value, reason. The app can only INSERT.
CREATE TABLE audit_log (
  id          INTEGER PRIMARY KEY,
  at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  actor_id    INTEGER,
  actor       TEXT NOT NULL,            -- username at the time, or 'system'
  action      TEXT NOT NULL,            -- login, login_failed, submission_created, approved, rejected, price_effective ...
  entity      TEXT NOT NULL,
  entity_id   TEXT,
  old_value   TEXT,
  new_value   TEXT,
  reason      TEXT,
  request_id  TEXT
);
CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;

-- Simulated e-mail (README: what is simulated)
CREATE TABLE outbox (
  id          INTEGER PRIMARY KEY,
  at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  to_user_id  INTEGER NOT NULL REFERENCES users(id),
  subject     TEXT NOT NULL,
  body        TEXT NOT NULL,
  read_at     TEXT
);

-- PR-12: each AI call, for the per-user limit and the daily cost cap
CREATE TABLE ai_calls (
  id              INTEGER PRIMARY KEY,
  at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  user_id         INTEGER NOT NULL,
  product_code    TEXT NOT NULL,
  prompt_version  TEXT NOT NULL,
  model           TEXT NOT NULL,
  tokens_in       INTEGER NOT NULL DEFAULT 0,
  tokens_out      INTEGER NOT NULL DEFAULT 0,
  cost_usd        TEXT NOT NULL DEFAULT '0',
  ms              INTEGER NOT NULL DEFAULT 0,
  status          TEXT NOT NULL,
  problems        TEXT
);
