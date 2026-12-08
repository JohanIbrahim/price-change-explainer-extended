# Backup and restore test (PR-5)

**PR-5:** a submission made before a backup is back after a restore, and the app starts normally.

## Run 2 - 2026-12-08, production Docker image, real legacy data - PASSED

- **Image:** `node:24-alpine`, built from this repo's `Dockerfile`. Started with
  `docker compose -p pcxdrill up -d --build`, with `APP_PORT=3614` and the real Capstone1_student folders mounted read
  only.
- **First start:** it created the first administrator from `.env` and imported the legacy files. The log line was
  `"products":12, "conditions":506, "exactPrices":504, "flags":7, "baselineReproducesCS03":true`.
- **The steps:** driven by a small client script that signs in like a browser.

| Step | Command | Result |
| --- | --- | --- |
| Health | `GET /api/health` | `{"status":"ok","database":"ok","migrations":3}` |
| Data before backup | admin creates supplier account `drill_sup` (vendor 100001); supplier submits a price, starting in 10 days | submission **1**, `pending` |
| Restart | `docker compose restart` | supplier signs in; history `[1]` (data survives a restart) |
| Backup, app running | `docker compose exec -T app node scripts/backup.mjs /backups` | `{"msg":"backup written","bytes":376832,"integrity":"ok","users":2,"audit":7}` |
| Data after backup | supplier submits another price | submission **2**; history `[2,1]` |
| Stop | `docker compose stop` | log: `{"level":"info","msg":"stopped cleanly"}` |
| Restore | `docker compose run --rm -T app node scripts/restore.mjs /backups/pcx-2026-12-08T03-28-36-077Z.sqlite` | `{"msg":"restored","to":"/data/pcx.sqlite"}` |
| Start and check | `docker compose start` | health `ok`; supplier history `[1]`. Submission 1 is back. Submission 2 is gone, as expected, because it was made after the backup |

### What this shows

- **Backups while the app runs.** The backup is taken with the app running (`VACUUM INTO` makes a consistent copy) and
  checked with `PRAGMA integrity_check` before it is reported.
- **Restore refuses a broken backup.** The restore checks the backup's integrity before it changes anything.
- **Restores can be undone.** The current database is kept as `pcx.sqlite.before-restore-<time>`.
- **Clean stops.** The app gets SIGTERM directly, with no shell in between, so it closes the database before it stops.

**Note for Windows Git Bash:** start `docker compose exec/run` with `MSYS_NO_PATHCONV=1`. Otherwise Git Bash turns
`/backups` into a Windows path inside the container. PowerShell and Command Prompt do not do this.

## Run 1 - 2026-12-08, accounts only (before submissions existed)

The same steps with user accounts instead of submissions. `beforebackup` was back after the restore, and
`afterbackup` was gone. Run 2 replaces this run as the PR-5 evidence.
