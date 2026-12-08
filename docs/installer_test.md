# Installer test

**Date:** 2026-12-08. **Machine:** the development PC (Windows 11). **Not yet a clean machine: PENDING (Johan).**

| Step | Result |
| --- | --- |
| `node installer/build.mjs` | Stage made: Node.js, the production build, migrations, sample data, launcher, licence; no `.env`, database, test or key |
| `ISCC.exe /DAppVersion=1.0.0 installer\pcx.iss` | `PriceChangeExplainerExtended-Setup-1.0.0.exe`, 27.5 MB. On this PC the project folder path is very long, so it was compiled through a short drive letter (`subst`, see `DEVELOPING.md`); the GitHub runner does not need this |
| Silent install into a test folder | Exit 0; Node.js inside; Start menu and desktop shortcuts **Price Change Explainer Extended**; no administrator prompt |
| Start with only Windows on the PATH (no Node.js, Python or Docker) | `GET /api/health`: ok, database ok, 3 migrations; `/setup` shown (setup needed, no administrator yet, sample data in use) |
| Data folder | `pcx.sqlite` created in `%APPDATA%\PriceChangeExplainerExtended`, not in the install folder |
| Launcher killed | The server stopped too (parent watch); port closed |
| Silent uninstall | Program folder, shortcuts and uninstall entry removed; finished without waiting (the "remove my data?" question answers No when silent) |

The setup page itself (key test, folders, first administrator, restart) was tested end to end by `tests/unit/setup.test.ts`
and in the browser (`docs/images/first-run-setup.png`).

Fixes from this test: the shortcuts were renamed from "Price Change Explainer" to "Price Change Explainer Extended",
so that Scenario 1 and Scenario 2 can be installed side by side; `SuppressibleMsgBox` for the uninstall question.

## Real key, full journey on the installed copy (2026-12-08)

Installed again from the Setup, started with only Windows on the PATH, then set up through its own `/api/setup` (the
same call the setup page makes; the key was read from `.env` by a script, never typed or shown):

| Step | Result |
| --- | --- |
| Setup with a wrong key | 400 "The AI service rejected this key." |
| Setup with the real key, sample data, demo accounts, first administrator | 200, restarted by the launcher; `/api/health`: AI configured |
| Supplier signs in, submits a price with a reason (browser) | Submitted in 1.3 s |
| Same item, 60 % higher, vague reason | Accepted, flagged (change 59.86 %, "reason is quite general") |
| Item manager rejects it with a note, approves the other | Approved in 1.3 s; SAP export file made |
| Procurement, product 200012 | Re-costed with the approved price (submission #1); real AI answer in 15.5 s (19.3 s in an earlier run), citing the submission |
| Administrator, audit trail | Every sign-in, submission, decision and export listed |

The test copy, its database and settings (which held the key) were deleted afterwards.

## PENDING (Johan)

This PC runs Windows 11 **Home**, which has no Windows Sandbox, and no clean Windows image was available for a virtual
machine. The installed program carries its own Node.js and was run with only Windows on the PATH, the closest check
possible here.

On a **clean** Windows PC or Windows Sandbox: download the Setup from the GitHub Release, install, open, wrong key
rejected, real key accepted, sample data or the two real folders, first administrator created, a supplier submits, the
item manager approves, procurement presses **Explain**.
