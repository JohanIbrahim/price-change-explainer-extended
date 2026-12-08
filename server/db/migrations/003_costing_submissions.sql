-- 003: legacy costing data (read from the export files by the import job, PR-9), supplier submissions (PR-8)
-- and SAP export batches. Every price and quantity is TEXT holding an exact decimal, never REAL (PR-3).
-- Dates are YYYY-MM-DD. Effective dates are calendar days in Malaysia time (Asia/Kuala_Lumpur, UTC+8):
-- a price with effective date D applies from 00:00 MYT on D.
-- Legacy tables are emptied and filled again by each import run; submissions are never deleted.

CREATE TABLE products (
  code        TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  source      TEXT NOT NULL
);
CREATE TABLE bom_lines (            -- SAP_EXPORT_BOM.csv
  product     TEXT NOT NULL,
  pos         TEXT NOT NULL,
  item        TEXT NOT NULL,
  qty         TEXT NOT NULL,
  uom         TEXT NOT NULL,
  source      TEXT NOT NULL,
  PRIMARY KEY (product, pos)
);
CREATE TABLE cs03_lines (           -- SAP_EXPORT_COSTED_BOM.csv: today's cost in SAP
  product     TEXT NOT NULL,
  pos         TEXT NOT NULL,
  item        TEXT NOT NULL,
  qty         TEXT NOT NULL,
  unit_cost   TEXT NOT NULL,
  value       TEXT NOT NULL,
  source      TEXT NOT NULL,
  PRIMARY KEY (product, pos)
);
CREATE TABLE cs03_totals (
  product       TEXT PRIMARY KEY,
  material_cost TEXT NOT NULL,
  costing_date  TEXT NOT NULL,
  source        TEXT NOT NULL
);
CREATE TABLE conditions (           -- SAP_EXPORT_PRICE_CONDITIONS.csv, with the full price from the price list
  id            INTEGER PRIMARY KEY,
  supplier_code TEXT NOT NULL,
  item_code     TEXT NOT NULL,
  printed_price TEXT NOT NULL,      -- as SAP prints it (2 decimals)
  price         TEXT NOT NULL,      -- full precision used for costing
  price_source  TEXT NOT NULL,
  currency      TEXT NOT NULL,
  per           TEXT NOT NULL,
  valid_from    TEXT NOT NULL,
  valid_to      TEXT,               -- NULL = open-ended (SAP 31.12.9999)
  source        TEXT NOT NULL
);
CREATE INDEX conditions_item ON conditions (item_code, supplier_code);
CREATE TABLE fx_rates (             -- SE16_TCURR.txt, converted to MYR per 1 unit of currency
  currency    TEXT NOT NULL,
  valid_from  TEXT NOT NULL,
  rate        TEXT NOT NULL,
  source      TEXT NOT NULL,
  PRIMARY KEY (currency, valid_from)
);
CREATE TABLE old_boms (             -- Old Product Bom/*.xlsx: last year's frozen costing
  product       TEXT PRIMARY KEY,
  costing_date  TEXT,
  material_cost TEXT,
  source        TEXT NOT NULL
);
CREATE TABLE old_bom_lines (
  product     TEXT NOT NULL,
  pos         TEXT NOT NULL,
  item        TEXT NOT NULL,
  qty         TEXT,
  unit_cost   TEXT,
  value       TEXT,
  source      TEXT NOT NULL,
  PRIMARY KEY (product, pos)
);
CREATE TABLE legacy_remarks (       -- price_lists/*.xlsx rows dated in 2026: the suppliers' reasons before this system
  id            INTEGER PRIMARY KEY,
  item_code     TEXT NOT NULL,
  supplier_code TEXT,               -- NULL when the name matches no SAP vendor (flagged in the import run)
  supplier_name TEXT NOT NULL,
  date          TEXT NOT NULL,
  remark        TEXT NOT NULL,
  quality       TEXT NOT NULL,      -- ok / vague / blank / suspicious, decided in code
  no_reply      INTEGER NOT NULL DEFAULT 0,
  source        TEXT NOT NULL
);
CREATE INDEX legacy_remarks_item ON legacy_remarks (item_code);
ALTER TABLE import_runs ADD COLUMN baseline TEXT;  -- JSON: does our costing reproduce CS03, product by product

-- Supplier submissions (PR-8). History is kept: rows are never deleted, and only the status columns change.
CREATE TABLE submissions (
  id              INTEGER PRIMARY KEY,
  supplier_code   TEXT NOT NULL REFERENCES suppliers(code),
  item_code       TEXT NOT NULL REFERENCES items(code),
  price           TEXT NOT NULL,     -- exact decimal, as typed
  currency        TEXT NOT NULL,
  per             INTEGER NOT NULL CHECK (per IN (1, 100, 1000)),
  effective_date  TEXT NOT NULL,
  reason          TEXT NOT NULL,
  reason_quality  TEXT NOT NULL,     -- ok / vague / suspicious: shown to the item manager
  previous_price  TEXT,              -- latest price per unit in MYR when submitted (NULL if none)
  change_percent  TEXT,              -- against previous_price
  flagged         INTEGER NOT NULL DEFAULT 0,  -- change above NUXT_FLAG_CHANGE_PERCENT
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  request_key     TEXT NOT NULL UNIQUE,        -- one key per form: a double click cannot submit twice
  submitted_by    INTEGER NOT NULL REFERENCES users(id),
  submitted_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  decided_by      INTEGER REFERENCES users(id),
  decided_at      TEXT,
  decision_note   TEXT,
  export_batch    INTEGER REFERENCES sap_exports(id)
);
-- one open submission per supplier, item and date: a second one is refused until the first is decided
CREATE UNIQUE INDEX submissions_one_pending ON submissions (supplier_code, item_code, effective_date)
  WHERE status = 'pending';
CREATE INDEX submissions_supplier ON submissions (supplier_code, submitted_at);

CREATE TABLE sap_exports (          -- approved prices handed to the item manager for entry into SAP (ME12)
  id          INTEGER PRIMARY KEY,
  created_by  INTEGER NOT NULL REFERENCES users(id),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  filename    TEXT NOT NULL,
  content     TEXT NOT NULL,
  rows        INTEGER NOT NULL
);
