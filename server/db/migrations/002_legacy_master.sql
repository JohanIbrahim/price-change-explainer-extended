-- 002: master data imported read-only from the legacy export files (PR-9).
-- in_sap = 0 marks a supplier or item that appears in a company file but not in the SAP export: flagged, not dropped.
CREATE TABLE suppliers (
  code        TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  currency    TEXT,
  in_sap      INTEGER NOT NULL DEFAULT 1,
  source      TEXT NOT NULL              -- file > sheet > row
);
CREATE TABLE items (
  code        TEXT PRIMARY KEY,
  description TEXT NOT NULL DEFAULT '',
  in_sap      INTEGER NOT NULL DEFAULT 1,
  source      TEXT NOT NULL
);
CREATE TABLE supplier_items (
  supplier_code TEXT NOT NULL REFERENCES suppliers(code),
  item_code     TEXT NOT NULL REFERENCES items(code),
  source        TEXT NOT NULL,
  PRIMARY KEY (supplier_code, item_code)
);
CREATE TABLE import_runs (
  id          INTEGER PRIMARY KEY,
  at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  files       TEXT NOT NULL,             -- JSON: name, size, sha256 of every file read
  counts      TEXT NOT NULL,             -- JSON
  flags       TEXT NOT NULL              -- JSON: unmatched or unusual rows
);
