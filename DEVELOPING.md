# Developing

For developers. Users install the Windows installer instead (README).

## What you need

- **Node.js 22.13 or later** (24 LTS recommended). `node:sqlite` is built in, so there is no database server and no
  native build step.
- **Git**.
- **Docker Desktop**, only for the production deployment (PR-1).
- **Google Chrome**, only for the end-to-end test and for drawing the diagram.
- **Inno Setup 6**, only to build the installer by hand.

## Get the code

```powershell
git clone <repository URL> price-change-explainer-extended
cd price-change-explainer-extended
```

To suggest a change to someone else's copy, fork it on GitHub, clone your fork and open a pull request.

## Run it from source (Windows PowerShell)

1. Copy the settings template. Never share or commit `.env`:

   ```powershell
   Copy-Item .env.example .env
   ```

   For a first try you can leave everything empty. The app then uses `sample_data/` and shows the setup page.

2. Install, build and start the production build (the same launcher the installer uses):

   ```powershell
   npm ci
   npm run build
   npm start
   ```

   It opens `http://127.0.0.1:3000` (or a free port, printed in the window). On the first start, the setup page asks
   for the AI key, the folders (or **Use sample data**) and the first administrator. `npm start` does not read
   `.env`: it reads your environment and then `%APPDATA%\PriceChangeExplainerExtended\settings.json`. To use `.env`,
   run with Node's env-file option:

   ```powershell
   node --env-file=.env scripts/launch.mjs
   ```

3. **Point it at the legacy folders:** set `NUXT_EXPORTS_DIR` and `NUXT_COMPANY_DIR` (in `.env` or on the setup page)
   to the folders with the SAP export files and the company's Excel files. Leave them empty for `sample_data/`.
   To try all three roles on the sample, set `NUXT_DEMO_ACCOUNTS=true`. The demo accounts are only made when the
   data is the sample (README).

**Development server** (hot reload, not for production): `npm run dev`. It reads `.env` itself.

**Production with Docker** (PR-1): fill in `.env`, then `docker compose up -d --build`. See `docs/runbook.md`.

## Tests

```powershell
npm run build
npm test
```

- `npm test` runs every test file in `tests/` against the **production build** (`.output`). Each test starts the
  real server on a free port with a new temporary database.
- No test calls the real AI service. `tests/unit/ai.test.ts` and `setup.test.ts` start a small stand-in AI service
  on 127.0.0.1, so the tests cost nothing.
- The end-to-end test (`tests/e2e/journey.test.ts`, playwright-core) drives Chrome through the whole journey, at
  phone width and with the keyboard.
- `NUXT_EXPORTS_DIR` / `NUXT_COMPANY_DIR` set to the real folders also runs the CS03 baseline check on all 12 real
  products (`tests/unit/costing.test.ts`).

CI (`.github/workflows/ci.yml`) runs on every push and pull request:
1. `npm ci`
2. lint
3. typecheck
4. build
5. `npm test`
6. `npm audit --omit=dev --audit-level=high`
7. `docker build`

Run the same before you push:

```powershell
npm run lint
npm run typecheck
npm run build
npm test
npm audit --omit=dev --audit-level=high
```

Other tools:
- `npm run loadtest`: 20 users, run against a **test** server (`docs/capacity.md`).
- `node scripts/render-diagram.mjs`: draws `docs/architecture.png` again.
- `node sample_data/make-sample.mjs <exports> <company_files>`: cuts the sample again from the full folders.

## Build the installer

The installer is built **on Windows**.

**Automatically:** push a version tag. `.github/workflows/release.yml` builds on a Windows runner and attaches
`PriceChangeExplainerExtended-Setup-<version>.exe` to the GitHub Release:

```powershell
git tag v1.0.0
git push origin v1.0.0
```

**By hand:**

```powershell
npm ci
npm run build
node installer/build.mjs
& "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe" /DAppVersion=1.0.0 installer\pcx.iss
```

`installer/build.mjs` copies these into `installer/stage/`:
- the Node.js runtime you run it with (`NODE_EXE` to choose another);
- `.output`;
- the migrations;
- `sample_data`;
- `scripts/launch.mjs`.

It **stops** if it finds a `.env`, a `.sqlite` file, tests, or anything that looks like an API key. The result is in
`installer/Output/`. Never commit `installer/stage/` or `installer/Output/`: they are in `.gitignore`.

If ISCC stops with "The system cannot find the path specified", your project folder path is too long for Windows
(some files inside `.output` are deep). Map a short drive letter for the build, then remove it:

```powershell
subst P: (Get-Location)
& "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe" /DAppVersion=1.0.0 P:\installer\pcx.iss
subst P: /D
```

**Test it on a clean machine:** a Windows 10/11 PC or virtual machine with no Node.js, Python or Docker. Install
from the Release page, as a user would. Check the following:
- the setup pop-up appears;
- a wrong key is refused;
- **Use sample data** works;
- the browser opens;
- closing the launcher window stops the system;
- the uninstaller asks about the data, with **No** as the default.

## Working rules

- Work on a branch and merge through a pull request. Commit small.
- Never commit `.env`, a key, `installer/stage/`, `installer/Output/`, a database, `backups/` or the company's full
  legacy files. Only `sample_data/` goes in.
- Run the checks above before you push, and the two checks from the course's `SUBMISSION.md` section 2 (no `.env`
  tracked, no key in the files); both must print nothing:

  ```powershell
  git ls-files | Select-String -Pattern '(^|/)\.env$'
  git grep -n -I -E "sk-[A-Za-z0-9_-]{20,}"
  ```

- A pull request says what changed and how you checked it.
- If you change an endpoint, a port or a permission, update `ARCHITECTURE.md` in the same pull request.

## Where things live

| You want to change... | Edit |
| --- | --- |
| The AI's instructions | `prompts/procurement_v<n>.md` (new file, new version) and `AI_PROMPT_VERSION` in `server/utils/ai.ts` |
| What is sent to the AI, how its answer is checked, the fallback | `server/utils/ai.ts` (`buildAiEvidence`, `validateAnswer`, `fallbackAnswer`) |
| Reading the SAP files and the Excel workbooks | `server/legacy/read.ts`, `server/legacy/files.ts`, `server/legacy/parse.ts` (number and date formats, vague words, injection words) |
| The costing rule (average, exchange rate, SAP rounding) | `server/legacy/costing.ts` |
| Effective dates, which price is used, item contributions | `server/utils/pricing.ts` |
| The submission rules (date range, flag %, duplicates), approval, the SAP export format | `server/utils/submissions.ts` |
| Who may call what | `requireUser(...)` in each file under `server/api/`, `server/utils/auth.ts` |
| Rate limits, request size, security headers | `server/middleware/01.request.ts`, `02.limits.ts` |
| The database tables | a new file in `server/db/migrations/` (never edit one that has shipped) |
| The pages | `app/pages/`, the layout, menus and status bar in `app/layouts/default.vue` |
| The look (SAP Fiori-like colours, cards, buttons, tables, small screens) | `app/assets/css/main.css`: colours are the `--sap-*` variables at the top; pages only use its shared class names (`card`, `grid`, `secondary`, `flag`, `error`, `ok`, `num`) |
| Settings and their defaults | `nuxt.config.ts` (`runtimeConfig`) and `.env.example` |
| The setup pop-up and settings file | `app/pages/setup.vue`, `server/api/setup/`, `server/utils/settings.ts` |
| The launcher (port, browser, restart) | `scripts/launch.mjs` |
| The installer | `installer/build.mjs`, `installer/pcx.iss`, `.github/workflows/release.yml` |
| How long personal data is kept | `server/utils/housekeeping.ts`, `docs/data_protection.md` |
