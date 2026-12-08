// POST /api/admin/import - admin only. Re-reads the legacy export files (read only) and checks the CS03 baseline (PR-9).
export default defineEventHandler(async (event) => {
  requireUser(event, ['admin'])
  const folders = legacyFolders()
  try {
    const run = await runImport(folders.exportsDir, folders.companyDir)
    audit(event, { action: 'legacy_import', entity: 'import_run', entityId: run.runId, newValue: { ...run.counts, baselineOk: run.baseline.ok, sampleData: folders.sample } })
    log('info', 'legacy import', { requestId: event.context.requestId, ...run.counts, baselineReproducesCS03: run.baseline.ok })
    return { runId: run.runId, counts: run.counts, baselineOk: run.baseline.ok, flags: run.flags.length }
  }
  catch (error) {
    log('error', 'legacy import failed', { requestId: event.context.requestId, error: String(error) })
    throw createError({ statusCode: 422, statusMessage: `The legacy files could not be read: ${(error as Error).message}` })
  }
})
