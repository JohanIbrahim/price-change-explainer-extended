// startup.ts - on start: open the database (runs migrations), create the first administrator from the environment
// if there is no account yet, import the legacy files once, and close the database cleanly on stop (PR-2, PR-6, PR-9).
// Requests wait until this has finished (server/utils/ready.ts); if it fails, /api/health reports the database state.
export default defineNitroPlugin(async (nitro) => {
  nitro.hooks.hook('close', () => {
    closeDb()
    log('info', 'stopped cleanly')
  })
  // installed system: if the launcher window is gone, stop too (closing the launcher stops the system)
  if (underLauncher()) {
    setInterval(() => {
      try {
        process.kill(process.ppid, 0)
      }
      catch {
        closeDb()
        log('info', 'launcher closed: stopped cleanly')
        process.exit(0)
      }
    }, 2000).unref()
  }
  try {
    useDb()
    const config = useRuntimeConfig()
    if (userCount() === 0 && config.adminUsername && config.adminPassword) {
      const id = await createUser({ username: config.adminUsername, displayName: 'Administrator', role: 'admin',
        password: config.adminPassword, email: '' })
      audit(null, { action: 'user_created', entity: 'user', entityId: id, newValue: { username: config.adminUsername, role: 'admin' }, reason: 'first administrator from environment' })
      log('info', 'first administrator created', { user: config.adminUsername })
    }
    if (userCount() === 0) log('warn', 'no accounts yet: set NUXT_ADMIN_USERNAME and NUXT_ADMIN_PASSWORD, or open /setup in a browser on this computer')
    // first start: import once (the legacy folders, or the sample data when they are not set), so the pages have data (the admin can re-run it any time)
    const folders = legacyFolders()
    if (!latestImport() && folders.exportsDir && folders.companyDir) {
      try {
        const run = await runImport(folders.exportsDir, folders.companyDir)
        audit(null, { action: 'legacy_import', entity: 'import_run', entityId: run.runId, newValue: run.counts,
          reason: folders.sample ? 'first start, sample data' : 'first start' })
        log(run.baseline.ok ? 'info' : 'warn', 'legacy import', { ...run.counts, baselineReproducesCS03: run.baseline.ok, sampleData: folders.sample })
      }
      catch (error) {
        log('error', 'legacy import failed: the pages show no products until an administrator runs it', { error: String(error) })
      }
    }
    if (config.demoAccounts) {
      await createDemoAccounts().catch(error => log('warn', 'no demo accounts', { error: String(error.statusMessage || error) }))
    }
    housekeeping()
    setInterval(() => housekeeping(), 6 * 3600_000).unref()
    log('info', 'started', { database: dbPath(), node: process.version })
  }
  catch (error) {
    log('error', 'startup failed', { error: String(error) })
  }
  finally {
    markReady()
  }
})
