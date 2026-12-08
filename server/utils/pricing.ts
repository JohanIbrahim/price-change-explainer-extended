// pricing.ts - re-cost a product on a day with SAP prices plus approved submissions, and compare it with
// today's SAP cost (CS03) and last year's BOM. All maths here, in exact decimals; the AI never calculates.
import { costBom, rateOn, type PriceRow, type RateRow } from '../legacy/costing'
import { Decimal } from '../legacy/parse'

/** Effective dates are calendar days in Malaysia time (PR-3). */
export const todayMYT = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date())

interface SubmissionRow { id: number, supplier_code: string, item_code: string, price: string, currency: string, per: number, effective_date: string, reason: string, decided_at: string }

export function priceRows(item?: string): PriceRow[] {
  const db = useDb()
  const where = item ? ' WHERE item_code = ?' : ''
  const args = item ? [item] : []
  const sap = (db.prepare(`SELECT * FROM conditions${where} ORDER BY id`).all(...args) as Record<string, string>[]).map(c => ({
    supplier: c.supplier_code!, item: c.item_code!, price: new Decimal(c.price!), currency: c.currency!, per: new Decimal(c.per!),
    from: c.valid_from!, to: c.valid_to ?? null, origin: 'sap' as const, ref: c.price_source!,
  }))
  const subs = (db.prepare(`SELECT * FROM submissions WHERE status = 'approved'${item ? ' AND item_code = ?' : ''} ORDER BY decided_at, id`)
    .all(...args) as unknown as SubmissionRow[]).map(s => ({
    supplier: s.supplier_code, item: s.item_code, price: new Decimal(s.price), currency: s.currency, per: new Decimal(s.per),
    from: s.effective_date, to: null, origin: 'submission' as const, ref: `submission #${s.id}`,
  }))
  return [...sap, ...subs]
}

export function rateRows(): RateRow[] {
  return (useDb().prepare('SELECT currency, valid_from, rate, source FROM fx_rates ORDER BY valid_from').all() as Record<string, string>[])
    .map(r => ({ currency: r.currency!, date: r.valid_from!, rate: new Decimal(r.rate!), src: r.source! }))
}

/** The supplier's current price for one unit, in MYR, on the day (for the >30% check). */
export function latestUnitPrice(supplier: string, item: string, day: string): Decimal | null {
  const rows = priceRows(item).filter(p => p.supplier === supplier && p.from <= day && (p.to === null || day <= p.to))
  if (!rows.length) return null
  const newest = rows.reduce((a, b) => (b.from > a.from || (b.from === a.from && b.origin === 'submission') ? b : a))
  return newest.price.div(newest.per).mul(rateOn(rateRows(), newest.currency, day).rate)
}

export function myrPerUnit(price: Decimal, per: number, currency: string, day: string): Decimal {
  return price.div(per).mul(rateOn(rateRows(), currency, day).rate)
}

const dec = (v: string | null | undefined) => (v === null || v === undefined ? null : new Decimal(v))
const fmt = (v: Decimal | null) => (v === null ? null : v.toString())

export function productView(product: string, day: string) {
  const db = useDb()
  const info = db.prepare('SELECT code, name FROM products WHERE code = ?').get(product) as { code: string, name: string } | undefined
  if (!info) return null
  const bom = (db.prepare('SELECT pos, item, qty FROM bom_lines WHERE product = ? ORDER BY pos').all(product) as Record<string, string>[])
    .map(l => ({ pos: l.pos!, item: l.item!, qty: new Decimal(l.qty!) }))
  // submissions are applied only where our costing has been shown to reproduce CS03 (the baseline check)
  const imported = latestImport()
  const baseline = imported?.baseline?.products[product] ?? null
  const blocked = !baseline?.ok
  const result = costBom(bom, priceRows().filter(p => !blocked || p.origin === 'sap'), rateRows(), day)
  const cs03 = db.prepare('SELECT * FROM cs03_lines WHERE product = ?').all(product) as Record<string, string>[]
  const cs03Total = db.prepare('SELECT material_cost, costing_date FROM cs03_totals WHERE product = ?').get(product) as { material_cost: string, costing_date: string } | undefined
  const old = db.prepare('SELECT * FROM old_bom_lines WHERE product = ?').all(product) as Record<string, string | null>[]
  const oldTotal = db.prepare('SELECT material_cost, costing_date, source FROM old_boms WHERE product = ?').get(product) as { material_cost: string | null, costing_date: string | null, source: string } | undefined
  const names = new Map((db.prepare('SELECT code, description FROM items').all() as { code: string, description: string }[]).map(i => [i.code, i.description]))
  const subs = new Map((db.prepare(`SELECT s.id, s.supplier_code, s.effective_date, s.reason, s.submitted_at, p.name AS supplier_name
    FROM submissions s JOIN suppliers p ON p.code = s.supplier_code WHERE s.status = 'approved'`).all() as Record<string, string>[]).map(s => [`submission #${s.id}`, s]))
  const supplierNames = new Map((db.prepare('SELECT code, name FROM suppliers').all() as { code: string, name: string }[]).map(s => [s.code, s.name]))

  // one row per item (an item may sit on two BOM positions); items only in last year's BOM show as removed
  const items = [...new Set([...bom.map(l => l.item), ...old.map(l => l.item!)])]
  const sum = (values: (Decimal | null)[]) => (values.length ? values.reduce<Decimal>((a, v) => a.add(v ?? 0), new Decimal(0)) : null)
  const rows = items.map((item) => {
    const ours = result.lines.filter(l => l.item === item)
    const sapLines = cs03.filter(l => l.item === item)
    const oldLines = old.filter(l => l.item === item)
    const now = sum(ours.map(l => l.value))
    const sap = sum(sapLines.map(l => dec(l.value)))
    const before = sum(oldLines.map(l => dec(l.value)))
    const used = ours.flatMap(l => l.used).map(u => ({
      supplier: u.supplier, supplierName: supplierNames.get(u.supplier) ?? u.supplier, origin: u.origin,
      price: u.price.toString(), currency: u.currency, per: u.per.toString(), from: u.from, myrPerUnit: u.myrPerUnit.toDecimalPlaces(5).toString(),
      submission: u.origin === 'submission' ? { id: Number(u.ref.split('#')[1]), date: subs.get(u.ref)?.effective_date, reason: subs.get(u.ref)?.reason } : null,
      source: u.origin === 'sap' ? u.ref : null,
    }))
    const vsSap = now && sap ? now.sub(sap) : null
    const vsOld = (now ?? new Decimal(0)).sub(before ?? 0)
    return {
      item, name: names.get(item) ?? '', qty: fmt(sum(ours.map(l => l.qty)) ?? sum(oldLines.map(l => dec(l.qty)))),
      oldValue: fmt(before), sapValue: fmt(sap), newValue: fmt(now), newUnitCost: fmt(ours[0]?.unitCost ?? null),
      vsSap: fmt(vsSap), vsOld: fmt(vsOld),
      directionVsOld: vsOld.isZero() ? 'same' : vsOld.isPos() ? 'up' : 'down',
      status: !before ? 'added' : !ours.length ? 'removed' : 'kept',
      usesSubmission: used.some(u => u.origin === 'submission'), used,
      oldSource: oldLines[0]?.source ?? null,
    }
  })
  const newTotal = result.materialCost
  const sapTotal = dec(cs03Total?.material_cost)
  const oldTotalValue = dec(oldTotal?.material_cost)
  const changeVsOld = oldTotalValue ? newTotal.sub(oldTotalValue) : null
  for (const row of rows) {
    (row as Record<string, unknown>).shareOfChange = changeVsOld && !changeVsOld.isZero()
      ? new Decimal(row.vsOld!).div(changeVsOld).mul(100).toDecimalPlaces(1).toString()
      : null
  }
  return {
    product: info.code, name: info.name, day,
    totals: {
      old: fmt(oldTotalValue), oldDate: oldTotal?.costing_date ?? null, oldSource: oldTotal?.source ?? null,
      sap: fmt(sapTotal), sapDate: cs03Total?.costing_date ?? null,
      new: newTotal.toString(),
      vsSap: sapTotal ? newTotal.sub(sapTotal).toString() : null,
      vsOld: fmt(changeVsOld),
      vsOldPercent: changeVsOld && oldTotalValue ? changeVsOld.div(oldTotalValue).mul(100).toDecimalPlaces(2).toString() : null,
      // the item rows add up to the total change exactly (checked, not assumed)
      addsUp: changeVsOld ? rows.reduce((a, r) => a.add(r.vsOld!), new Decimal(0)).eq(changeVsOld) : null,
    },
    missingPrices: result.missing,
    baseline,
    submissionsBlocked: blocked,
    baselineDate: imported?.baseline?.costingDate ?? null,
    rows: rows.sort((a, b) => new Decimal(b.vsOld!).abs().cmp(new Decimal(a.vsOld!).abs())),
  }
}
