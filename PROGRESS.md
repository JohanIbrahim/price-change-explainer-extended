# Progress checklist (Scenario 2)

Status key: [x] done and verified · [~] built, not yet verified · [ ] not started · PENDING = needs Johan


## Done
- [x] Nuxt 4.7 project, Node >= 22.13 (node:sqlite built in), production build passes
- [x] SQLite with migrations (001 accounts/audit, 002 legacy master stub), WAL, data in NUXT_DATABASE_PATH
- [x] Accounts: bcrypt (cost 12), password rule, httpOnly + sameSite=strict cookie, secure flag by setting,
      login rate limit, lock after 5 failures, first admin from env only (no default password)
- [x] Audit trail append-only: database triggers refuse UPDATE/DELETE (verified by smoke test)
- [x] Request ID + JSON console logs, security headers (CSP, nosniff, DENY framing), API rate limit,
      64 KB body limit, same-origin check
- [x] /api/health, admin create/disable/enable/unlock with reason
- [x] Smoke test of `.output` build: health 200, 401 without session, 423 after 5 bad passwords

- [x] 9 vitest tests against the production build (roles 401/403, unknown supplier refused, lockout, disable
      ends sessions, login rate limit 429, audit append-only, no passwords in logs)
- [x] lint, nuxt typecheck, `npm audit --omit=dev --audit-level=high` clean (tar pinned to ^8 via overrides;
      9 moderate advisories remain inside Nuxt's build tooling)
- [x] Dockerfile (node:24-alpine, non-root, healthcheck), compose with named volume, APP_PORT setting
- [x] PR-5 in the production Docker image on the real data: a submission made before the backup is back after
      restore, one made after it is gone, clean stop logged (docs/backup_restore_test.md, run 2)
- [x] .github/workflows/ci.yml: lint, typecheck, build, test, audit, docker build (not run yet: needs push)

- [x] Legacy import job in TypeScript (`server/legacy/*`, `server/utils/importJob.ts`), ported from Scenario 1:
      runs on first start and from the admin page; read only; flags unknown suppliers/items, unreadable files and
      SAP prices without a price-list row (never drops them). exceljs added; unzipper/uuid pinned to fixed versions
- [x] Baseline: our costing reproduces CS03 for all 12 real products and the 3 sample products, line by line
      (`tests/unit/costing.test.ts`); stored with every import run; submissions are not applied to a product
      whose baseline fails
- [x] Effective-date pricing: an approved submission replaces that supplier's SAP price from its start date
      (Malaysia time); the day before, nothing changes (tested)
- [x] Supplier form + history, item manager queue (flagged first, reason quality shown, reject needs a note),
      SAP export file in SAP list format, admin import + audit pages, simulated e-mail (outbox)
- [x] Double submission prevented (request key + one pending per supplier/item/date), >30% change flagged
- [x] Procurement page: re-costed vs CS03 vs last year, item contributions add up exactly, prices used with
      their source or submission reason; AI answer with prompt procurement_v1, per-user hourly limit, daily cost
      cap, time budget, retries, validation, fallback, ai_calls log; console log without supplier text or key
- [x] Real AI check 2026-12-08 (gpt-6-luna, development product 200002): ok, 19.9 s, 0 validation problems,
      13 items explained, 3 unexplained, 10 doubts; 200002 = 67.0459 -> 71.8726 (+4.8267, +7.2%) as in Scenario 1
- [x] Fixed on the way: startup race (requests now wait for startup; health says "starting"), zod refine 500
      on "1,25", AbortSignal needs whole milliseconds, token counts hidden in logs
- [x] 27 tests pass (`npm test`, production build), lint, typecheck, `npm audit --omit=dev --audit-level=high`
- [x] Pages checked in the browser on the real data (procurement, fallback answer, approval queue)

- [x] e2e test of the main journey in Chrome (playwright-core, phone width, keyboard sign-in)
- [x] Load test, 20 users, 60 s, production build, real data: 1,617 requests, 0 errors, p95 15 ms
      (docs/capacity.md). Fixed on the way: rate limits now per person / per address + user name
- [x] First-run setup page `/setup` (only with no account, only from the server's own computer); sample data
      imported when no legacy folder is set (tests/unit/setup.test.ts)
- [x] 28 tests, lint, typecheck, build, audit (high) pass after these changes

- [x] Installer parts: `scripts/launch.mjs` (settings: environment, then %APPDATA%\PriceChangeExplainerExtended\settings.json;
      127.0.0.1, port 3000 or a free one; opens the browser; restarts after setup; closing it stops the system),
      `installer/build.mjs` (stages Node runtime + build + sample; refuses .env, .sqlite, tests, keys),
      `installer/pcx.iss` (Inno Setup, per-user, Start menu + desktop shortcut, uninstall asks "remove my data?" default No),
      `.github/workflows/release.yml` (v* tag -> Windows runner -> Release)
- [x] First-run pop-up: key + Test key (free /models request), model under Advanced, folders with Browse and a
      plain-words check, Use sample data, first administrator; local only; key shown masked; Settings later
- [x] Installed-copy check 2026-12-08: staged folder copied elsewhere, own APPDATA, stand-in AI service: pop-up
      first, wrong key refused, save -> settings.json (5 NUXT_ names only) -> launcher restart -> health "ai":"configured",
      key not in the log, admin signs in, Settings shows ****0001; killing the launcher stops the server
- [x] `sample_data/make-sample.mjs` re-creates all 51 sample files byte for byte from the full folders
- [x] Setup .exe compiled on this PC (Inno Setup, `subst P:`) and tested with the real key (`docs/installer_test.md`);
      the clean-machine test is still open (see Pending)

- [x] Runbook (docs/runbook.md, PR-16) and data protection (docs/data_protection.md, PR-17): retention is automatic
      for sessions (8 h), notifications (12 months) and AI call records (400 days); `scripts/erase-user.mjs` and
      `scripts/set-password.mjs` added and tested
- [x] README (prescribed "Which scenario fits you?" text, user steps, sample products, demo accounts, what is
      simulated / designed, assumptions, risks, time saved), DEVELOPING, ARCHITECTURE, docs/architecture.png,
      docs/demo_script.md
- [x] Demo accounts only when the database holds only the 3 sample products (tested)
- [x] Prompt moved to the top-level prompts/ folder; opt-in AI run log (NUXT_AI_RUN_LOG) for the evaluation
- [x] .gitignore: sample_data/exports and sample_data/company_files re-included (the required `exports/` and
      `company_files/` lines had hidden them), in both repositories
- [x] Fixed on the way: the import scanner read "…, plus a month" in a comment as exports, so `housekeeping` was not
      imported and startup would fail quietly; tests now fail on any "startup failed" log line

- [x] 2026-12-08 (during the Scenario 1 installer test): uninstall question now `SuppressibleMsgBox` (a silent
      uninstall answers No instead of waiting); `.env.example` values emptied as SUBMISSION.md asks

- [x] 2026-12-08 installed-copy test (`docs/installer_test.md`): Setup compiled (27.5 MB), installs, runs on its own
      Node.js, database in %APPDATA%, stops with the launcher, uninstalls cleanly. Shortcuts renamed "... Extended"

- [x] 2026-12-08 installed copy, real key, full journey in the browser (`docs/installer_test.md`): wrong key refused,
      supplier submit 1.3 s, flagged vague 60 % change rejected, approve 1.3 s, SAP export, real AI answer 15.5 s citing
      submission #1, audit trail
- [x] Time saved filled in: about 67 -> 5.5 minutes per question (92 %), 10 -> about 1 per price change (90 %);
      machine steps measured, reading estimated (README)
- [x] Improvement plan written (README); edit it into your own words before submitting
- [x] Demo video recorded: `..\demo_videos\scenario2_demo.webm`, 2:41, 2.3 MB (re-recorded with the SAP look), subtitles, typing, real AI answer,
      hard case (vague 60 % change flagged and rejected; "no usable reason" items)
- [x] 2026-12-08 SAP Fiori Horizon-like look, same as Scenario 1 (`app/assets/css/main.css`, header and status bar in
      `app/layouts/default.vue`). Checked every page at 1440 and 1024 px and on a phone; lint and 32 tests pass.
      New README screenshot `docs/images/supplier-page.png`
- [x] Installer rebuilt with the new look (`installer/Output/PriceChangeExplainerExtended-Setup-1.0.0.exe`, 29 MB)

## Pending (needs Johan)
- [x] GitHub user name JohanIbrahim filled in (READMEs, DEVELOPING, `johan_ibrahim_capstone1.txt`)
- [ ] Commit and push yourself; push tag `v1.0.0`; check the Release has the Setup .exe and both Actions runs are green
- [x] Uploaded `scenario2_demo.webm` (GITHUB_GUIDE.md step 6) and pasted the link under "Demo video" in the README
- [ ] Clean-PC install test (this PC is Windows 11 Home: no Windows Sandbox) (`docs/installer_test.md`)
- [ ] Optional: a stopwatch rehearsal to replace the reading estimates in Time saved
- [ ] Read the improvement plan and make it your own; be ready to explain it and the code in the live demo
