// launch.mjs - what the desktop shortcut (and `npm start`) runs.
// 1. Settings: environment variables first, then %APPDATA%\PriceChangeExplainerExtended\settings.json.
// 2. Starts the production server on 127.0.0.1, on port 3000 or a free one, with the database in the user's data folder.
// 3. Opens the browser. First run: the setup pop-up appears before anything else.
// 4. When setup saves new settings, the server exits with code 75 and is started again with them.
// Closing this window stops the system.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

process.title = 'Price Change Explainer'
const RESTART = 75
// the same names as .env.example and server/utils/settings.ts
const SETTING_NAMES = ['NUXT_LLM_API_KEY', 'NUXT_LLM_MODEL', 'NUXT_LLM_BASE_URL', 'NUXT_EXPORTS_DIR', 'NUXT_COMPANY_DIR']

// installed: <install>\launch.mjs next to <install>\app ; from source: scripts\launch.mjs in the repository
const here = dirname(fileURLToPath(import.meta.url))
const appDir = existsSync(join(here, 'app', '.output')) ? join(here, 'app') : resolve(here, '..')
const dataDir = join(process.env.APPDATA || join(homedir(), '.config'), 'PriceChangeExplainerExtended')
mkdirSync(dataDir, { recursive: true })
const settingsFile = process.env.PCX_SETTINGS_FILE || join(dataDir, 'settings.json')

function loadSettings() {
  let saved = {}
  try {
    saved = JSON.parse(readFileSync(settingsFile, 'utf8'))
  }
  catch {
    // first run: no settings yet
  }
  const env = {}
  for (const name of SETTING_NAMES) {
    // an empty variable counts as not set
    if (!process.env[name] && typeof saved[name] === 'string') env[name] = saved[name]
  }
  return env
}

function freePort(preferred) {
  return new Promise((done) => {
    const probe = createServer()
    probe.once('error', () => probe.listen(0, '127.0.0.1')) // in use: let Windows pick a free one
    probe.once('listening', () => {
      const { port } = probe.address()
      probe.close(() => done(port))
    })
    probe.listen(preferred, '127.0.0.1')
  })
}

function openBrowser(url) {
  if (process.env.PCX_NO_BROWSER) return
  const [cmd, args] = process.platform === 'win32'
    ? ['cmd', ['/c', 'start', '', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]]
  spawn(cmd, args, { stdio: 'ignore', detached: true }).unref()
}

const port = await freePort(Number(process.env.PORT) || 3000)
const url = `http://127.0.0.1:${port}`
let server = null
let opened = false

async function waitAndOpen() {
  for (let i = 0; i < 120 && !opened; i++) {
    try {
      if ((await fetch(`${url}/api/health`)).ok) {
        opened = true
        console.log(`\n  Price Change Explainer is running at ${url}\n  Keep this window open. Close it to stop the system.\n`)
        openBrowser(url)
      }
    }
    catch {
      // not up yet
    }
    await new Promise(r => setTimeout(r, 250))
  }
}

function start() {
  server = spawn(process.execPath, [join(appDir, '.output', 'server', 'index.mjs')], {
    cwd: appDir, // the sample data is in <app>\sample_data
    stdio: 'inherit',
    env: {
      NUXT_DATABASE_PATH: join(dataDir, 'pcx.sqlite'),
      ...process.env,
      ...loadSettings(),
      ...(existsSync(join(appDir, 'migrations')) ? { NUXT_MIGRATIONS_DIR: join(appDir, 'migrations') } : {}),
      HOST: '127.0.0.1',
      PORT: String(port),
      NODE_ENV: 'production',
      PCX_LAUNCHER: '1',
      PCX_SETTINGS_FILE: settingsFile,
    },
  })
  server.on('exit', (code) => {
    if (code === RESTART) {
      console.log('  Settings saved. Restarting with the new settings...')
      start()
    }
    else {
      process.exit(code ?? 0)
    }
  })
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(signal, () => server?.kill())
start()
waitAndOpen()
