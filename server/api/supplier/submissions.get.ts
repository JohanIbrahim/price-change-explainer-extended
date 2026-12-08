// GET /api/supplier/submissions - supplier only: this supplier's own history, newest first. Nothing is overwritten.
export default defineEventHandler((event) => {
  const user = requireUser(event, ['supplier'])
  return useDb().prepare(`SELECT s.id, s.item_code AS item, i.description, s.price, s.currency, s.per, s.effective_date AS effectiveDate,
      s.reason, s.status, s.flagged, s.change_percent AS changePercent, s.submitted_at AS submittedAt, s.decided_at AS decidedAt,
      s.decision_note AS decisionNote
    FROM submissions s JOIN items i ON i.code = s.item_code WHERE s.supplier_code = ? ORDER BY s.submitted_at DESC, s.id DESC`)
    .all(user.supplierCode)
})
