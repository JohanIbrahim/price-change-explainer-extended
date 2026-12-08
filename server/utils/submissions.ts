// submissions.ts - the supplier price workflow (PR-8): submit -> pending -> approved or rejected -> takes effect on
// its date. Checked here on the server again, whatever the page already checked (PR-10).
import type { H3Event } from 'h3'
import { z } from 'zod'
import { Decimal, reasonQuality } from '../legacy/parse'

/** Read and check a JSON body; the first problem goes back in plain words. */
export async function validBody<T extends z.ZodType>(event: H3Event, schema: T): Promise<z.infer<T>> {
  const parsed = schema.safeParse(await readBody(event).catch(() => undefined))
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!
    const field = issue.path.join('.')
    throw createError({ statusCode: 400, statusMessage: field ? `${field}: ${issue.message}` : issue.message })
  }
  return parsed.data
}

const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10)

export function currencies(): string[] {
  const rows = useDb().prepare('SELECT DISTINCT currency FROM fx_rates ORDER BY currency').all() as { currency: string }[]
  return ['MYR', ...rows.map(r => r.currency)]
}

const PRICE = /^\d{1,9}(\.\d{1,6})?$/

export const NewSubmission = z.object({
  itemCode: z.string().trim().regex(/^\d{6}$/, 'Choose one of your items.'),
  price: z.string().trim()
    .regex(PRICE, 'Write the price as a number, for example 12.50 (up to 6 decimals, no commas).')
    .refine(v => !PRICE.test(v) || new Decimal(v).gt(0), 'The price must be more than zero.'), // zod runs this even after the format check fails
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, 'Choose a currency.'),
  per: z.union([z.literal(1), z.literal(100), z.literal(1000)], { message: 'Price per must be 1, 100 or 1000 units.' }),
  effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose the date the price starts.'),
  reason: z.string().trim().min(10, 'Please explain the reason in at least 10 characters.').max(500, 'Keep the reason under 500 characters.'),
  requestKey: z.uuid('Reload the page and try again.'),
})
export type NewSubmissionInput = z.infer<typeof NewSubmission>

function notify(userIds: number[], subject: string, body: string) {
  const insert = useDb().prepare('INSERT INTO outbox (to_user_id, subject, body) VALUES (?, ?, ?)')
  userIds.forEach(id => insert.run(id, subject, body)) // e-mail is simulated: shown on the page (README)
}
const usersWithRole = (role: string) =>
  (useDb().prepare('SELECT id FROM users WHERE role = ? AND active = 1').all(role) as { id: number }[]).map(u => u.id)

export function createSubmission(event: H3Event, user: SessionUser, input: NewSubmissionInput) {
  const db = useDb()
  const supplier = user.supplierCode!
  // a double click or a retried request sends the same key: give back the first submission, do not make a second
  const same = db.prepare('SELECT id, status FROM submissions WHERE request_key = ?').get(input.requestKey) as { id: number, status: string } | undefined
  if (same) return { id: same.id, status: same.status, repeated: true }
  // only items this supplier supplies; another supplier's item looks the same as an unknown one (PR-7)
  const linked = db.prepare('SELECT 1 FROM supplier_items WHERE supplier_code = ? AND item_code = ?').get(supplier, input.itemCode)
  if (!linked) throw createError({ statusCode: 404, statusMessage: 'That item is not on your list of items.' })
  if (!currencies().includes(input.currency)) {
    throw createError({ statusCode: 400, statusMessage: `currency: we have no exchange rate for ${input.currency}.` })
  }
  const today = todayMYT()
  if (input.effectiveDate < today) throw createError({ statusCode: 400, statusMessage: 'effectiveDate: the start date cannot be in the past.' })
  if (input.effectiveDate > addDays(today, 730)) throw createError({ statusCode: 400, statusMessage: 'effectiveDate: choose a date within the next two years.' })
  const quality = reasonQuality(input.reason)
  if (quality === 'blank') throw createError({ statusCode: 400, statusMessage: 'reason: please give the reason for the change.' })

  // compare with the latest price in MYR per unit (the exchange rate on the start date, or the newest one before it)
  const previous = latestUnitPrice(supplier, input.itemCode, input.effectiveDate)
  const next = myrPerUnit(new Decimal(input.price), input.per, input.currency, input.effectiveDate)
  const change = previous && !previous.isZero() ? next.sub(previous).div(previous).mul(100).toDecimalPlaces(2) : null
  const limit = new Decimal(useRuntimeConfig().flagChangePercent || '30')
  const flagged = change !== null && change.abs().gt(limit)
  try {
    const result = db.prepare(`INSERT INTO submissions (supplier_code, item_code, price, currency, per, effective_date, reason,
      reason_quality, previous_price, change_percent, flagged, request_key, submitted_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(supplier, input.itemCode, new Decimal(input.price).toString(), input.currency, input.per, input.effectiveDate, input.reason,
        quality, previous?.toDecimalPlaces(5).toString() ?? null, change?.toString() ?? null, flagged ? 1 : 0, input.requestKey, user.id)
    const id = Number(result.lastInsertRowid)
    audit(event, { action: 'submission_created', entity: 'submission', entityId: id,
      newValue: { supplier, item: input.itemCode, price: input.price, currency: input.currency, per: input.per, effectiveDate: input.effectiveDate, changePercent: change?.toString() ?? null, flagged },
      reason: input.reason })
    notify(usersWithRole('item_manager'), `New price from ${supplier} for item ${input.itemCode}${flagged ? ' (flagged: large change)' : ''}`,
      `Submission #${id} is waiting for your decision.`)
    return { id, status: 'pending', flagged, changePercent: change?.toString() ?? null, reasonQuality: quality, repeated: false }
  }
  catch (error) {
    if (String(error).includes('UNIQUE') && String(error).includes('submissions')) {
      throw createError({ statusCode: 409, statusMessage: 'You already have a pending price for this item and start date. Wait for the decision, or choose another date.' })
    }
    throw error
  }
}

export const Decision = z.object({
  decision: z.enum(['approve', 'reject'], { message: 'Choose approve or reject.' }),
  note: z.string().trim().max(500, 'Keep the note under 500 characters.').default(''),
})

export function decide(event: H3Event, user: SessionUser, id: number, input: z.infer<typeof Decision>) {
  if (input.decision === 'reject' && input.note.length < 5) {
    throw createError({ statusCode: 400, statusMessage: 'note: tell the supplier why it is rejected (at least 5 characters).' })
  }
  const db = useDb()
  return inTransaction(() => {
    const before = db.prepare('SELECT * FROM submissions WHERE id = ?').get(id) as Record<string, any> | undefined
    if (!before) throw createError({ statusCode: 404, statusMessage: 'No such submission.' })
    const status = input.decision === 'approve' ? 'approved' : 'rejected'
    // only a pending submission can be decided, once: a second click or a second manager gets 409
    const changed = db.prepare(`UPDATE submissions SET status = ?, decided_by = ?, decided_at = ?, decision_note = ?
      WHERE id = ? AND status = 'pending'`).run(status, user.id, new Date().toISOString(), input.note || null, id)
    if (Number(changed.changes) === 0) throw createError({ statusCode: 409, statusMessage: `This submission was already ${before.status}.` })
    audit(event, { action: status === 'approved' ? 'submission_approved' : 'submission_rejected', entity: 'submission', entityId: id,
      oldValue: { status: 'pending', latestPriceMyrPerUnit: before.previous_price },
      newValue: { status, price: before.price, currency: before.currency, per: before.per, effectiveDate: before.effective_date },
      reason: input.note || null })
    if (status === 'approved') {
      // the price change itself: from the effective date this price replaces the supplier's SAP price in our costing
      audit(event, { action: 'price_changed', entity: 'supplier_item', entityId: `${before.supplier_code}/${before.item_code}`,
        oldValue: before.previous_price ? { myrPerUnit: before.previous_price } : null,
        newValue: { price: before.price, currency: before.currency, per: before.per, effectiveDate: before.effective_date, submission: id },
        reason: before.reason })
    }
    const suppliers = (db.prepare('SELECT id FROM users WHERE supplier_code = ? AND active = 1').all(before.supplier_code) as { id: number }[]).map(u => u.id)
    notify(suppliers, `Your price for item ${before.item_code} was ${status}`,
      status === 'approved' ? `It takes effect on ${before.effective_date}.` : `Reason: ${input.note}`)
    return { id, status }
  })
}

/** One row per approved price not yet exported, in the layout of SAP's own condition list, for entry with ME12. */
export function buildExport(event: H3Event, user: SessionUser) {
  const db = useDb()
  return inTransaction(() => {
    const rows = db.prepare(`SELECT s.*, p.name AS supplier_name, i.description FROM submissions s
      JOIN suppliers p ON p.code = s.supplier_code JOIN items i ON i.code = s.item_code
      WHERE s.status = 'approved' AND s.export_batch IS NULL ORDER BY s.effective_date, s.id`).all() as Record<string, any>[]
    if (!rows.length) throw createError({ statusCode: 409, statusMessage: 'There are no approved prices waiting to be exported.' })
    const sapNumber = (v: string) => new Decimal(v).toFixed().replace('.', ',') // SAP lists use a decimal comma
    const sapDay = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`
    // text from suppliers: no separators or line breaks, and never a leading = + - @ that a spreadsheet would run
    const safe = (t: string) => t.replace(/[;\r\n\t]+/g, ' ').replace(/^[=+\-@]/, '\'$&')
    const header = 'Vendor;Vendor name;Material;Material description;Net price;Crcy;Per;Valid from;Valid to;Reason;Submission'
    const lines = rows.map(r => [r.supplier_code.padStart(10, '0'), safe(r.supplier_name), r.item_code.padStart(18, '0'), safe(r.description),
      sapNumber(r.price), r.currency, r.per, sapDay(r.effective_date), '31.12.9999', safe(r.reason), r.id].join(';'))
    const now = new Date().toISOString()
    const filename = `SAP_PRICE_UPDATE_${now.slice(0, 19).replace(/[-:T]/g, '')}.csv`
    const content = [`Approved supplier prices for entry in SAP (ME12, condition PB00) - created ${now} by ${user.username}`, header, ...lines].join('\r\n') + '\r\n'
    const batch = db.prepare('INSERT INTO sap_exports (created_by, filename, content, rows) VALUES (?, ?, ?, ?)').run(user.id, filename, content, rows.length)
    const batchId = Number(batch.lastInsertRowid)
    const mark = db.prepare('UPDATE submissions SET export_batch = ? WHERE id = ?')
    rows.forEach(r => mark.run(batchId, r.id))
    audit(event, { action: 'sap_export_created', entity: 'sap_export', entityId: batchId, newValue: { filename, rows: rows.length, submissions: rows.map(r => r.id) } })
    return { id: batchId, filename, rows: rows.length }
  })
}
