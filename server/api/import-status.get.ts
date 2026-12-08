// GET /api/import-status - staff only. When the legacy files were last read, what was flagged, and whether our
// costing reproduces CS03 for every product (the baseline check, done before any submission is applied).
export default defineEventHandler((event) => {
  requireUser(event, ['admin', 'item_manager', 'procurement'])
  return latestImport() ?? { id: null }
})
