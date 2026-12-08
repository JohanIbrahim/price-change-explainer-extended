// settings.ts - the installed system's settings file and first-run setup (SUBMISSION.md 3.3, PR-1, PR-2).
// One loader for everyone: scripts/launch.mjs reads environment variables first, then settings.json, and starts
// the server with them. The server only writes the file; the launcher restarts it so the new values apply.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type { H3Event } from 'h3'
import { loadCompany, loadSap } from '../legacy/read'

// the only names the file may hold: the same names as .env.example
export const SETTING_NAMES = ['NUXT_LLM_API_KEY', 'NUXT_LLM_MODEL', 'NUXT_LLM_BASE_URL', 'NUXT_EXPORTS_DIR', 'NUXT_COMPANY_DIR'] as const
type Settings = Partial<Record<typeof SETTING_NAMES[number], string>>

export function settingsFile() {
  return process.env.PCX_SETTINGS_FILE
    || join(process.env.APPDATA || join(homedir(), '.config'), 'PriceChangeExplainerExtended', 'settings.json')
}

// started by the launcher (installer or `npm start`): it restarts the server after setup saves
export const underLauncher = () => process.env.PCX_LAUNCHER === '1'

export function readSettings(): Settings {
  try {
    return JSON.parse(readFileSync(settingsFile(), 'utf8'))
  }
  catch {
    return {}
  }
}

export function writeSettings(values: Settings) {
  const file = settingsFile()
  const merged: Settings = { ...readSettings() }
  for (const name of SETTING_NAMES) if (values[name] !== undefined) merged[name] = values[name]
  mkdirSync(dirname(file), { recursive: true })
  // write a new file, then swap it in, so a crash never leaves half a file
  writeFileSync(`${file}.new`, JSON.stringify(merged, null, 2), { mode: 0o600 })
  renameSync(`${file}.new`, file)
}

// the browser never gets the key back, only its last four characters
export const masked = (key: string) => (key ? `****${key.slice(-4)}` : '')

// First run is complete when an administrator exists and, for the installed system, the settings are saved.
export function setupNeeded() {
  return userCount() === 0 || (underLauncher() && !existsSync(settingsFile()))
}

// The setup endpoints answer only on the server's own computer. The proxy header is ignored on purpose:
// a request that came through a proxy is never "local".
export function isLocalRequest(event: H3Event) {
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(getRequestIP(event) || '')
}

// Setup is open while first run is not complete; afterwards only an administrator, on this computer, may change settings.
export function requireSetupAccess(event: H3Event) {
  if (!isLocalRequest(event)) {
    throw createError({ statusCode: 403, statusMessage: 'Settings can only be changed on the computer that runs the app.' })
  }
  if (setupNeeded()) return null
  return requireUser(event, ['admin'])
}

export function sampleFolders() {
  const root = process.env.PCX_SAMPLE_DIR || join(process.cwd(), 'sample_data')
  return { exportsDir: join(root, 'exports'), companyDir: join(root, 'company_files') }
}

// The legacy folders from the settings; when they are not set, the sample data shipped with the app,
// so a first start always has something to show.
export function legacyFolders() {
  const config = useRuntimeConfig()
  const sample = sampleFolders()
  const useSample = !config.exportsDir || !config.companyDir
  return {
    exportsDir: config.exportsDir || (existsSync(sample.exportsDir) ? sample.exportsDir : ''),
    companyDir: config.companyDir || (existsSync(sample.companyDir) ? sample.companyDir : ''),
    sample: useSample,
  }
}

// Reads a folder the way the import does, and says in plain words what it found.
export async function checkFolder(kind: 'exports' | 'company', folder: string) {
  if (!folder || !existsSync(folder)) return { ok: false, message: 'That folder does not exist.' }
  try {
    if (kind === 'exports') {
      const sap = loadSap(folder)
      if (!sap.costingDate) return { ok: false, message: 'The costed BOM export has no costing date.' }
      return { ok: true, message: `Found the SAP exports: ${new Set(sap.bom.map(b => b.product)).size} products, ${sap.conditions.length} price conditions, costing date ${sap.costingDate}.` }
    }
    const company = await loadCompany(folder)
    if (!company.priceLists.length && !company.oldBoms.size) return { ok: false, message: 'No supplier price lists or old BOM workbooks were found here.' }
    return { ok: true, message: `Found ${company.priceLists.length} supplier price lists and ${company.oldBoms.size} old BOM workbooks.` }
  }
  catch (error) {
    return { ok: false, message: `This does not look like the ${kind === 'exports' ? 'SAP export' : 'company Excel'} folder: ${(error as Error).message}` }
  }
}

// One tiny request that costs nothing: list the models the key may use.
export async function testKey(key: string, baseUrl: string, model: string) {
  if (!key) return { ok: false, message: 'Paste your key first.' }
  try {
    const res = await fetch(`${baseUrl.replace(/\/$/, '')}/models`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10_000) })
    if (res.status === 401 || res.status === 403) return { ok: false, message: 'The AI service rejected this key.' }
    if (!res.ok) return { ok: false, message: `The AI service answered with error ${res.status}. Try again in a minute.` }
    const models = ((await res.json()) as { data?: { id: string }[] }).data?.map(m => m.id) || []
    if (models.length && !models.includes(model)) return { ok: false, message: `The key works, but model ${model} is not available to it.` }
    return { ok: true, message: 'The key works.' }
  }
  catch {
    return { ok: false, message: 'The AI service could not be reached. Check the internet connection and the address under Advanced.' }
  }
}
