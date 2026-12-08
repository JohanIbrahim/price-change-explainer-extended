// GET /api/manager/submissions?status=pending - item manager: the queue, with the reason's quality and the size of the change.
import { z } from 'zod'

export default defineEventHandler((event) => {
  requireUser(event, ['item_manager'])
  const status = z.enum(['pending', 'approved', 'rejected', 'all']).catch('pending').parse(getQuery(event).status)
  const where = status === 'all' ? '' : 'WHERE s.status = ?'
  return useDb().prepare(`SELECT s.id, s.supplier_code AS supplier, p.name AS supplierName, p.in_sap AS supplierInSap,
      s.item_code AS item, i.description, i.in_sap AS itemInSap, s.price, s.currency, s.per, s.effective_date AS effectiveDate,
      s.reason, s.reason_quality AS reasonQuality, s.previous_price AS previousMyrPerUnit, s.change_percent AS changePercent,
      s.flagged, s.status, s.submitted_at AS submittedAt, u.display_name AS submittedBy, s.decided_at AS decidedAt,
      s.decision_note AS decisionNote, s.export_batch AS exportBatch
    FROM submissions s JOIN suppliers p ON p.code = s.supplier_code JOIN items i ON i.code = s.item_code
    JOIN users u ON u.id = s.submitted_by ${where} ORDER BY s.flagged DESC, s.submitted_at, s.id`)
    .all(...(status === 'all' ? [] : [status]))
})
