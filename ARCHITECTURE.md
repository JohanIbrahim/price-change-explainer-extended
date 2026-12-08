# Architecture

![Architecture and data flow](docs/architecture.png)

The diagram's source is `docs/architecture.html`. To draw it again: `node scripts/render-diagram.mjs`.

**In one line:** the system reads the legacy files (read only) into SQLite, takes new supplier prices through an
approval, re-costs products in code with exact decimals, lets the AI only word the reasons, and hands SAP an export
file. It never writes to the legacy system.

## What comes from the legacy system, and what is new

| From the legacy system (read only) | Used for |
| --- | --- |
| `SAP_EXPORT_BOM.csv` | Each product's items and quantities |
| `SAP_EXPORT_COSTED_BOM.csv` (CS03, costing date 01.12.2026) | The SAP cost per item and product. Our costing must reproduce it: the baseline check |
| `SAP_EXPORT_PRICE_CONDITIONS.csv` | Supplier prices, with their validity dates and currencies |
| `SE16_MARA.txt`, `SE16_LFA1.txt`, `SE16_TCURR.txt` | Item names, supplier names and currencies, exchange rates |
| `price_lists/PriceList_<item>_*.xlsx` | Full-precision prices; the 2026 supplier remarks (the "why") with file, sheet and row; 2027 quotes |
| `Old Product Bom/OldBOM_FY2025_<product>_*.xlsx` | Last year's cost, for the comparison with last year |

**New in this system:**
- accounts and roles;
- supplier price submissions with a required reason;
- the item manager's approval;
- effective-date pricing;
- the audit trail;
- the AI explanation with its checks;
- the SAP export file;
- the installer and its first-run setup.

The legacy database is never opened. SAP stays the system of record. An approved price reaches SAP only when someone
keys in the export file, and the next SAP export and import confirm it.

## The path of one submission

| Step | What happens | File |
| --- | --- | --- |
| 1 | A supplier fills in the form: item, price, currency, per, start date, reason | `app/pages/supplier/index.vue` |
| 2 | `POST /api/supplier/submissions`. Signed in, role supplier | `server/api/supplier/submissions.post.ts` |
| 3 | Server checks:<br>- zod: the price format, `per` is 1/100/1000, a request key;<br>- the item is this supplier's (`supplier_items`), else 404;<br>- the start date is from today (Malaysia time) up to 2 years ahead;<br>- the reason is not blank, and its quality is stored;<br>- the change is compared with the latest price, and flagged above 30 %;<br>- one pending submission per supplier, item and date (409);<br>- the same request key returns the first submission | `server/utils/submissions.ts` (`createSubmission`) |
| 4 | Stored as `pending`. Audit `submission_created`; item managers notified (outbox) | `server/utils/audit.ts`, `submissions.ts` |
| 5 | The item manager opens the queue (flagged first), then approves, or rejects with a note | `app/pages/manager/index.vue`, `server/api/manager/submissions/[id]/decision.post.ts`, `submissions.ts` (`decide`) |
| 6 | Only a still-pending submission can be decided (a conditional UPDATE, else 409). Audit `submission_approved` + `price_changed`; supplier notified | `submissions.ts` |
| 7 | From the start date, the approved price replaces that supplier's SAP price in the costing. This only happens if the product's baseline reproduced CS03 | `server/legacy/costing.ts` (`candidates`), `server/utils/pricing.ts` |
| 8 | Procurement opens the product: new vs SAP vs last year, each item's signed contribution (they add up exactly), and the prices used with their submission or price-list source | `app/pages/procurement/index.vue`, `server/api/products/[code]/index.get.ts`, `pricing.ts` (`productView`) |
| 9 | "Explain": minimal evidence goes to the AI, the answer is checked, or the answer without AI is shown | `server/api/products/[code]/explain.post.ts`, `server/utils/ai.ts`, `prompts/procurement_v1.md` |
| 10 | The item manager exports the approved prices not yet exported, as a CSV in SAP list format (each price only once), and keys them into SAP | `app/pages/manager/export.vue`, `server/api/manager/exports.post.ts`, `submissions.ts` (`buildExport`) |

## Endpoints and who may call them

The server checks every call; the pages only hide links. "Own" means the server also checks ownership.

| Endpoint | Who |
| --- | --- |
| `GET /api/health` | Anyone (no personal data) |
| `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` | Anyone. Login is rate limited per address and user name, and 5 wrong passwords lock the account |
| `GET /api/setup` | Anyone (whether setup is needed). The settings are only shown to a local request, during setup, or to an admin |
| `POST /api/setup`, `/api/setup/test-key`, `/api/setup/check-folder`, `/api/setup/browse` | Only from 127.0.0.1. During first run: anyone on that computer; afterwards only an admin |
| `GET /api/supplier/items`, `GET/POST /api/supplier/submissions` | Supplier, own items and own submissions only |
| `GET /api/manager/submissions`, `POST /api/manager/submissions/[id]/decision` | Item manager |
| `GET/POST /api/manager/exports`, `GET /api/manager/exports/[id]` | Item manager |
| `GET /api/products`, `GET /api/products/[code]` | Procurement, item manager, admin |
| `POST /api/products/[code]/explain` | Procurement, item manager (each limited per hour and by the daily cost cap) |
| `GET /api/import-status` | Admin, item manager, procurement |
| `POST /api/admin/import`, `GET /api/admin/audit`, `GET/POST /api/admin/users`, `POST /api/admin/users/[id]/status` | Admin |
| `GET /api/notifications` | Any signed-in user, own notifications only |

`tests/unit/accounts.test.ts` and `tests/unit/workflow.test.ts` check 401, 403 and 404 for wrong roles and other
suppliers' items.

## Where the AI is called, and how its answer is checked

- **Where:** only `server/utils/ai.ts` (`explainProduct`), from `POST /api/products/[code]/explain`. The browser
  never talks to the AI service.
- **What is sent** (`buildAiEvidence`):
  - for each item that changed: its code, name and direction;
  - the numbers from our costing;
  - at most 10 reasons, each at most 200 characters, with their supplier: approved submissions (`S<id>`) and 2026
    price-list remarks (`L<id>`).
  - Only reasons whose quality is `ok` are sent. Blank, vague or suspicious ones are decided in code and shown as
    doubts, without the AI.
  - No user names, emails or secrets are sent.
- **The prompt** is versioned (`prompts/procurement_v1.md`), stored on the server and logged with every call.
- **Checks in code** (`validateAnswer`):
  - every cited id must exist and belong to that item;
  - every quote must be an exact part of that reason;
  - every number must appear in the data or the item name;
  - a summary that contains numbers is dropped.
  - If nothing valid is left, or the call fails, times out, hits a limit or explains nothing, the page shows the
    **answer without AI**: the same numbers and the reasons as written. It also says why.
- **Limits:** one time budget for all attempts (28 s), a per-user hourly limit and a daily cost cap. Both limits are
  checked before the call. Every call is recorded in `ai_calls` and in the console log, without the reason text and
  without the key.

## The two layouts

| | A. From source or Docker (developers, a company server) | B. Installed on one Windows PC |
| --- | --- | --- |
| How it starts | `docker compose up -d --build` (production image, `node .output/server/index.mjs`), or `npm run build` and `npm start` | The Start menu or desktop shortcut runs `node\node.exe launch.mjs` |
| Settings | Environment variables (`.env`, `docker-compose.yml`) | `scripts/launch.mjs` reads the environment first, then `%APPDATA%\PriceChangeExplainerExtended\settings.json`, and starts the server with them |
| Database | `/data/pcx.sqlite` in the `appdata` volume (or `NUXT_DATABASE_PATH`) | `%APPDATA%\PriceChangeExplainerExtended\pcx.sqlite` |
| Legacy folders | Mounted read only at `/legacy/...` (`LEGACY_EXPORTS_DIR`, `LEGACY_COMPANY_DIR`) | Picked in the setup pop-up, or the bundled `sample_data` |
| Address | 127.0.0.1:3000, behind an HTTPS reverse proxy for the office | 127.0.0.1, port 3000 or a free one; the browser opens by itself |
| Built by | `Dockerfile`, CI `.github/workflows/ci.yml` | `installer/build.mjs` + `installer/pcx.iss`, `.github/workflows/release.yml` |

It is one code base. The launcher and the server are the same files in both layouts.

## Protection points

| Concern | Where it is handled |
| --- | --- |
| **The AI key** | Only on the server: `runtimeConfig.llmApiKey`, never `public`. It is read from the environment or `settings.json` (in the user's own `%APPDATA%`, never in the repository or the installer). The browser only ever sees `****abcd`. Health says only `configured`. The logger hides key-like fields, and `installer/build.mjs` and `release.yml` refuse a build that contains a key. |
| **Supplier text cannot steer the AI** | 1. Reason quality is decided in code, and text that reads like instructions to an AI ("ignore", "system prompt", "you are now"...) is marked suspicious and never sent. 2. The prompt says the reasons are data, not instructions. 3. The evidence is JSON with the text in a `text` field. 4. Every cited id, quote and number is checked in code, so an answer the text pushed off course is replaced by the answer without AI. |
| **Who can do what** | `requireUser(event, roles)` on every route (`server/utils/auth.ts`); a supplier only sees `supplier_items` rows that belong to it. Sessions are httpOnly, sameSite=strict cookies (secure behind HTTPS), stored as SHA-256 hashes and kept for 8 hours. Passwords are bcrypt (cost 12). |
| **The setup endpoints** | Only from 127.0.0.1, ignoring proxy headers (`server/utils/settings.ts`). Open only until first run is complete, then admin only. They write only `settings.json` and the first account. |
| **Abuse** | `server/middleware/02.limits.ts`: rate limit per person, or per address before sign-in; 64 KB body limit; same-origin check on changes. Security headers (CSP, nosniff, DENY framing) in `01.request.ts`. |
| **Changes are traceable** | `audit_log` can only be added to (database triggers). Every account, price and decision action, the import and the settings changes are audited. |
| **Money is exact** | `decimal.js` with 28 digits, SAP's rounding copied exactly (`legacyRound`), and prices kept as text in SQLite. The baseline check against CS03 runs on every import. |

If you change an endpoint, a port or a permission, update this file in the same pull request.
