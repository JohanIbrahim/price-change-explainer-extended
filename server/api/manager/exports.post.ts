// POST /api/manager/exports - item manager: put every approved, not yet exported price into one file for SAP (PR-9).
export default defineEventHandler((event) => {
  const user = requireUser(event, ['item_manager'])
  return buildExport(event, user)
})
