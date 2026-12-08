// GET /api/manager/exports - item manager: the export files made so far, and how many approved prices are waiting.
export default defineEventHandler((event) => {
  requireUser(event, ['item_manager'])
  const db = useDb()
  return {
    waiting: (db.prepare(`SELECT COUNT(*) AS n FROM submissions WHERE status = 'approved' AND export_batch IS NULL`).get() as { n: number }).n,
    files: db.prepare(`SELECT e.id, e.filename, e.rows, e.created_at AS createdAt, u.display_name AS createdBy
      FROM sap_exports e JOIN users u ON u.id = e.created_by ORDER BY e.id DESC`).all(),
  }
})
