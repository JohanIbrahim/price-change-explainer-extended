// POST /api/setup - Save and start. First run: AI key, legacy folders (or the sample) and the first administrator.
// Later (administrator, this computer only): change the key, model or folders.
// Writes only the settings file (and the first account); the launcher then restarts the server with the new values.
import { z } from 'zod'

const Body = z.object({
  key: z.string().trim().max(300), // empty later = keep the saved key
  model: z.string().trim().min(1).max(100),
  baseUrl: z.url().max(200),
  useSample: z.boolean(),
  demoAccounts: z.boolean().optional(), // only with the sample data
  exportsDir: z.string().trim().max(500),
  companyDir: z.string().trim().max(500),
  admin: NewUser.pick({ username: true, displayName: true, email: true, password: true }).optional(),
})

let busy = false

export default defineEventHandler(async (event) => {
  const admin = requireSetupAccess(event)
  const body = await validBody(event, Body)
  // two clicks at once must not create two administrators
  if (busy) throw createError({ statusCode: 409, statusMessage: 'Setup is already being saved.' })
  busy = true
  try {
    const firstAdmin = userCount() === 0
    if (firstAdmin && !body.admin) throw createError({ statusCode: 400, statusMessage: 'Create the first administrator.' })
    const config = useRuntimeConfig()
    // the server checks again what the page already checked
    const key = body.key || (admin ? String(config.llmApiKey || '') : '')
    const test = await testKey(key, body.baseUrl, body.model)
    if (!test.ok) throw createError({ statusCode: 400, statusMessage: test.message })
    const folders = body.useSample ? sampleFolders() : { exportsDir: body.exportsDir, companyDir: body.companyDir }
    for (const kind of ['exports', 'company'] as const) {
      const found = await checkFolder(kind, kind === 'exports' ? folders.exportsDir : folders.companyDir)
      if (!found.ok) throw createError({ statusCode: 400, statusMessage: found.message })
    }
    if (firstAdmin && body.admin) {
      const id = await createUser({ ...body.admin, role: 'admin' })
      audit(event, { action: 'user_created', entity: 'user', entityId: id, newValue: { username: body.admin.username, role: 'admin' }, reason: 'first-run setup' })
    }
    if (body.useSample && body.demoAccounts) await createDemoAccounts()
    writeSettings({ NUXT_LLM_API_KEY: key, NUXT_LLM_MODEL: body.model, NUXT_LLM_BASE_URL: body.baseUrl,
      NUXT_EXPORTS_DIR: folders.exportsDir, NUXT_COMPANY_DIR: folders.companyDir })
    // what changed, never the key itself
    audit(event, { action: 'settings_saved', entity: 'settings', entityId: null,
      newValue: { key: masked(key), model: body.model, sampleData: body.useSample } }, admin)
    log('info', 'settings saved', { requestId: event.context.requestId, model: body.model, sampleData: body.useSample })
    if (underLauncher()) {
      // after the answer has gone out: close the database and ask the launcher for a restart
      setTimeout(() => {
        closeDb()
        process.exit(75)
      }, 300)
    }
    return { ok: true, restarting: underLauncher() }
  }
  finally {
    busy = false
  }
})
