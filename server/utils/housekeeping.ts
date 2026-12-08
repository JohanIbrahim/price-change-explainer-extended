// housekeeping.ts - keep personal data only as long as stated in docs/data_protection.md (PR-17).
// Runs at start and every 6 hours. Never touches submissions, prices or the audit trail (kept for accountability).
export const OUTBOX_KEEP_DAYS = 365
// AI call records: a year of cost evidence and one more month to check the last bill
export const AI_CALLS_KEEP_DAYS = 400

export function housekeeping() {
  const db = useDb()
  const now = new Date()
  const sessions = db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now.toISOString()).changes
  const cutoff = new Date(now.getTime() - OUTBOX_KEEP_DAYS * 864e5).toISOString()
  const outbox = db.prepare('DELETE FROM outbox WHERE at < ?').run(cutoff).changes
  const aiCutoff = new Date(now.getTime() - AI_CALLS_KEEP_DAYS * 864e5).toISOString()
  const aiCalls = db.prepare('DELETE FROM ai_calls WHERE at < ?').run(aiCutoff).changes
  if (sessions || outbox || aiCalls) log('info', 'housekeeping', { expiredSessions: sessions, oldNotifications: outbox, oldAiCalls: aiCalls })
}
