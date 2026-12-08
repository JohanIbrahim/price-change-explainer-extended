# Runbook (PR-16)

For the person who runs the Price Change Explainer for the company. Commands are for the **Docker** deployment on a
server. The installed Windows copy (one PC) has the same steps under "Installed copy" in each section.

## 1. Install

**Server (Docker).** You need Docker Engine with Compose v2 and the two legacy folders on this server.

```
git clone <repository URL> price-change-explainer-extended
cd price-change-explainer-extended
cp .env.example .env        # then fill it in, see section 2
docker compose up -d --build
```

Open `http://127.0.0.1:3000/api/health`; it should answer `{"status":"ok","database":"ok",...}`.
The port is published on 127.0.0.1 only. To serve the office, put a reverse proxy with HTTPS in front (for example
IIS, nginx or Caddy), then set `NUXT_COOKIE_SECURE=true` and `NUXT_TRUST_PROXY=true`.

**Installed copy.** Run `PriceChangeExplainerExtended-Setup-<version>.exe` from the Releases page. Windows may show
"Windows protected your PC": click **More info**, then **Run anyway**. The first start opens the setup pop-up.

## 2. Configuration

Every setting is an environment variable. `.env.example` lists them all, with comments. The ones you must set:

| Setting | What |
| --- | --- |
| `NUXT_ADMIN_USERNAME`, `NUXT_ADMIN_PASSWORD` | The first administrator. Used once, when the database has no account. Remove the password from `.env` after the first start. |
| `LEGACY_EXPORTS_DIR`, `LEGACY_COMPANY_DIR` | The legacy folders on the server. They are mounted read only; without them the sample data is used. |
| `NUXT_LLM_API_KEY` | The AI service key. Without it, the system gives the answer without AI. |

Useful ones: `APP_PORT` (default 3000), `NUXT_FLAG_CHANGE_PERCENT` (default 30), `NUXT_AI_DAILY_COST_CAP_USD`
(default 2.00), `NUXT_AI_CALLS_PER_USER_PER_HOUR` (default 20), `NUXT_LLM_PRICE_IN_PER_MILLION` and
`..._OUT_...` (keep them equal to the provider's price list, so the cost cap is right).

After changing `.env`: `docker compose up -d` (it recreates the container; the data stays in the `appdata` volume).

**Installed copy.** The settings are in `%APPDATA%\PriceChangeExplainerExtended\settings.json`. Change them on the
**Settings** page (admin, on that PC). Environment variables, if set, win over the file.

## 3. Start and stop

| | Docker | Installed copy |
| --- | --- | --- |
| Start | `docker compose up -d` | Start menu or desktop: **Price Change Explainer** |
| Stop | `docker compose stop` (waits up to 15 s; the log shows `stopped cleanly`) | Close the black launcher window |
| Restart | `docker compose restart` | Close the window, then start again |
| Is it up? | `curl http://127.0.0.1:3000/api/health` and `docker compose ps` (healthy) | The browser page opens |

The container restarts by itself after a crash or a server reboot (`restart: unless-stopped`).

## 4. Accounts

- **Create:** an administrator signs in, then **Accounts**, then fills in the form. The roles are supplier (needs a
  supplier code that is in SAP), item manager, procurement and admin. Give the password to the person privately.
  They should choose their own as soon as you can offer it (see "known limits").
- **Disable** (someone leaves): **Accounts**, then **Disable**, with a reason. They are signed out at once. Their
  submissions and decisions stay.
- **Unlock** (5 wrong passwords lock an account for 15 minutes): **Accounts**, then **Unlock**.
- **Forgotten password:**
  `docker compose exec -e PCX_NEW_PASSWORD='<new password>' app node scripts/set-password.mjs <username>`.
  This also unlocks the account and signs it out everywhere.
- **The only admin is locked out:** use the same `set-password` command. If no admin account exists, use
  `docker compose exec -e PCX_NEW_PASSWORD='...' app node scripts/create-user.mjs <username> admin`.
- **Erase a person's details** (PDPA): first disable the account, then
  `docker compose exec app node scripts/erase-user.mjs <username> "<reason>"`. See `docs/data_protection.md`.

Every one of these actions is written to the audit trail: **Audit trail** page, admin only.

**Installed copy.** Run the same scripts from the install folder in Command Prompt:

```
cd "%LOCALAPPDATA%\Programs\PriceChangeExplainerExtended"
set NUXT_DATABASE_PATH=%APPDATA%\PriceChangeExplainerExtended\pcx.sqlite
```

Then run `node\node.exe` with the script. The scripts are not in the installer, so copy them from the repository's
`scripts/` folder first.

## 5. The legacy import

- The import runs on the first start, and again whenever an admin presses **Legacy import, Run import** (for example
  after SAP produces new export files).
- It reads the files only and never connects to the legacy database.
- The page shows the baseline check: does our costing reproduce SAP's CS03 for every product?
  - **If it does not**, that product keeps using SAP prices only, and approved prices are not applied to it.
    Compare the flagged lines with the export, and check that the export files are complete.
  - **Flags** list data the import could not match: an unknown supplier or item, a SAP price that is not in a price
    list, or an unreadable file. They do not stop the import. Pass them to the buyer who owns that supplier.

## 6. Backup and restore

The database is one SQLite file: `/data/pcx.sqlite` in the container, and
`%APPDATA%\PriceChangeExplainerExtended\pcx.sqlite` on an installed copy.

- **Back up** (safe while the app runs; do it daily, for example with Task Scheduler or cron):
  `docker compose exec -T app node scripts/backup.mjs /backups`. The file goes to `./backups` on the server, and the
  command prints `"integrity":"ok"`. Copy the backups to a second place, and keep 30 days of them.
- **Restore:**
  1. `docker compose stop`
  2. `docker compose run --rm -T app node scripts/restore.mjs /backups/<file>`
  3. `docker compose start`, then check `/api/health`.

  The restore refuses a damaged backup. It keeps the previous database as `pcx.sqlite.before-restore-<time>`, so a
  restore can itself be undone.
- This was tested on 2026-12-08 (`docs/backup_restore_test.md`).
- On Git Bash for Windows, put `MSYS_NO_PATHCONV=1` in front of these commands.

## 7. Rotate secrets

| Secret | How |
| --- | --- |
| AI key (it leaked, or once a year) | 1. Create a new key at the provider and delete the old one. 2. Put the new key in `.env` (`NUXT_LLM_API_KEY`). 3. Run `docker compose up -d`. Installed copy: the Settings page, then **Test key**, then **Save and start**. |
| Admin password | `set-password` (section 4). Remove `NUXT_ADMIN_PASSWORD` from `.env`; it is only read when there is no account. |
| Everyone's sessions (suspected break-in) | `docker compose exec app node -e "const {DatabaseSync}=require('node:sqlite');new DatabaseSync('/data/pcx.sqlite').exec('DELETE FROM sessions')"`. Everyone signs in again. Sessions end by themselves after 8 hours. |

The key is never in the repository, the image, the installer or the logs. The health check only says `configured`.

## 8. Logs

- **Where:** `docker compose logs -f app`. On an installed copy, the launcher window.
- **Format:** one JSON line per event, with `time`, `level` and `msg`. Requests have a `requestId`, the same as the
  `x-request-id` response header, so a user's error can be matched to its line.
- **Never logged:** passwords, the key, cookies or supplier remark text.

| Look for | Means |
| --- | --- |
| `"level":"error"` | Something failed. Read `msg` and `error`. |
| `legacy import` with `"baselineReproducesCS03":false` | See section 5. |
| `ai call` with `status` other than `ok` | The AI did not answer well; the user got the answer without AI (section 9). |
| `login_failed` / `account_locked` in the audit trail | Wrong passwords; many of them from one address may be an attack. |
| `housekeeping` | Old sessions and notifications were removed (`docs/data_protection.md`). |

## 9. When something is down

**The AI service is down or refuses the key.**
- Users still get the full costing, the item contributions and the supplier reasons, as the "answer without AI".
  A note says why.
- Check the `status` of the log line:

| `status` | What to do |
| --- | --- |
| `key_rejected` | Rotate the key (section 7). |
| `daily_cap` | The day's budget is used up. Wait for midnight (Malaysia time), or raise `NUXT_AI_DAILY_COST_CAP_USD`. |
| `user_limit` | The user's hourly limit (`NUXT_AI_CALLS_PER_USER_PER_HOUR`) is used up. |
| `timeout`, `http_500`/`http_503`, `http_429`, `error:...` | The provider is slow, down or busy (the app already retried). Check its status page. Nothing to do here. |
| `no_key` | No key is set. Set one (section 7). |
| `no_reasons`, `ai_explained_nothing` | Not a fault: there was nothing for the AI to explain, or its answer explained nothing. |

**The database is down** (`/api/health` gives 503 with `"database":"unavailable"`).
1. Read the log: disk full? The file was deleted?
2. Check the disk: `docker system df`, and free space on the server.
3. `docker compose restart`.
4. If the file is damaged: restore the newest backup (section 6). Submissions made after that backup are lost. Ask
   the suppliers to send them again: their history page shows what they have.

**The page does not open.**
- Run `docker compose ps`. Is the app `healthy`?
- Is something else using port 3000? Set another `APP_PORT`.
- Installed copy: the launcher window shows the address; it picks a free port when 3000 is busy.

## 10. Update

1. Back up (section 6).
2. `git pull`, then `docker compose up -d --build`.
3. The app runs new database migrations by itself at start. `/api/health` shows the count.

**Installed copy:** run the new Setup file. It replaces the program, and the data and settings in `%APPDATA%` stay.

**Uninstall:** Windows Settings, then Apps. The uninstaller asks "Also remove my data?" The default is **No**.

## Known limits

- Users cannot change their own password yet. An admin sets it (section 4).
- Notifications are not e-mailed. They show on the user's page (the "outbox").
- One app container and SQLite serve one company's team (`docs/capacity.md`). For hundreds of users, move to
  PostgreSQL and more containers.
