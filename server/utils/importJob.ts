// importJob.ts - the legacy import (PR-9). Reads the export files and company workbooks (read only), replaces the
// legacy tables in one transaction, and checks that our costing reproduces CS03 before anything else uses it.
// Safe to run again: master data is updated in place, submissions and accounts are never touched.
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { costBom, type PriceRow } from '../legacy/costing'
import { matchSupplier, reasonQuality } from '../legacy/parse'
import { loadCompany, loadSap, precisePrices } from '../legacy/read'

export interface Baseline {
  costingDate: string
  ok: boolean
  products: Record<string, { ours: string, sap: string, ok: boolean, diffs: string[] }>
}

function fingerprint(folder: string, names: string[], sub = '') {
  return names.map((name) => {
    const path = sub ? join(folder, sub, name) : join(folder, name)
    return { name: sub ? `${sub}/${name}` : name, bytes: statSync(path).size, sha256: createHash('sha256').update(readFileSync(path)).digest('hex') }
  })
}

export async function runImport(exportsDir: string, companyDir: string) {
  if (!exportsDir || !companyDir) throw new Error('Set NUXT_EXPORTS_DIR and NUXT_COMPANY_DIR to the legacy folders.')
  const sap = loadSap(exportsDir)
  const company = await loadCompany(companyDir)
  const exact = precisePrices(sap, company.priceLists)
  if (!sap.costingDate) throw new Error('The CS03 export has no costing date.')

  // ---- flags: things SAP does not know, or that disagree. Flagged, never dropped.
  const flags: { kind: string, detail: string, source: string }[] = []
  for (const c of exact.unmatched) {
    flags.push({ kind: 'sap_price_not_in_price_list', detail: `Item ${c.item}, vendor ${c.vendor}, ${c.validFrom}: SAP ${c.price} has no matching price-list row; SAP's printed price is used.`, source: c.src })
  }
  const unknownSuppliers = new Map<string, string>()
  const unknownItems = new Map<string, string>()
  for (const list of company.priceLists) {
    list.flags.forEach(f => flags.push({ kind: 'price_list', detail: f, source: list.file }))
    if (list.item && !sap.materials.has(list.item)) unknownItems.set(list.item, list.file)
    for (const e of list.entries) {
      if (e.supplier && !matchSupplier(e.supplier, sap.vendors)[0]) unknownSuppliers.set(e.supplier, e.src)
    }
  }
  unknownSuppliers.forEach((src, name) => flags.push({ kind: 'supplier_not_in_sap', detail: `"${name}" matches no SAP vendor.`, source: src }))
  unknownItems.forEach((file, item) => flags.push({ kind: 'item_not_in_sap', detail: `Item ${item} has a price list but is not in MARA.`, source: file }))
  company.oldBoms.forEach(b => b.flags.forEach(f => flags.push({ kind: 'old_bom', detail: f, source: b.file })))
  company.problems.forEach(p => flags.push({ kind: 'unreadable_file', detail: p, source: '' }))

  // ---- baseline: our costing with SAP's own prices must give CS03, line by line (before any submission is used)
  const prices: PriceRow[] = sap.conditions.map(c => ({ supplier: c.vendor, item: c.item, price: c.exactPrice,
    currency: c.currency, per: c.per, from: c.validFrom, to: c.validTo, origin: 'sap', ref: c.priceSrc }))
  const baseline: Baseline = { costingDate: sap.costingDate, ok: true, products: {} }
  for (const product of new Set(sap.bom.map(l => l.product))) {
    const result = costBom(sap.bom.filter(l => l.product === product), prices, sap.rates, sap.costingDate)
    const diffs: string[] = []
    for (const line of result.lines) {
      const cs03 = sap.costed.find(c => c.product === product && c.pos === line.pos)
      if (!cs03 || !line.unitCost?.eq(cs03.unitCost) || !line.value?.eq(cs03.value)) {
        diffs.push(`${line.pos} ${line.item}: ours ${line.unitCost ?? 'no price'} / ${line.value ?? '-'}, CS03 ${cs03?.unitCost ?? '-'} / ${cs03?.value ?? '-'}`)
      }
    }
    const sapTotal = sap.materialCost.get(product)?.value
    const ok = !diffs.length && !!sapTotal && result.materialCost.eq(sapTotal)
    baseline.products[product] = { ours: result.materialCost.toString(), sap: sapTotal?.toString() ?? '-', ok, diffs }
    baseline.ok &&= ok
  }

  // ---- write everything in one transaction: all or nothing
  const files = [...fingerprint(exportsDir, sap.files), ...company.files.map(name => ({ name }))]
  const counts = { products: Object.keys(baseline.products).length, bomLines: sap.bom.length, conditions: sap.conditions.length,
    exactPrices: exact.matched, vendors: sap.vendors.size, materials: sap.materials.size, rates: sap.rates.length,
    oldBoms: company.oldBoms.size, priceLists: company.priceLists.length, flags: flags.length }
  const oldDate = [...company.oldBoms.values()].map(b => b.costingDate).find(Boolean) ?? '2025-12-31'
  const runId = inTransaction(() => {
    const db = useDb()
    for (const t of ['products', 'bom_lines', 'cs03_lines', 'cs03_totals', 'conditions', 'fx_rates', 'old_bom_lines', 'old_boms', 'legacy_remarks', 'supplier_items']) {
      db.exec(`DELETE FROM ${t}`)
    }
    db.exec('UPDATE suppliers SET in_sap = 0; UPDATE items SET in_sap = 0') // gone from SAP: kept, but flagged
    const upsertSupplier = db.prepare(`INSERT INTO suppliers (code, name, currency, in_sap, source) VALUES (?, ?, ?, 1, ?)
      ON CONFLICT(code) DO UPDATE SET name = excluded.name, currency = excluded.currency, in_sap = 1, source = excluded.source`)
    sap.vendors.forEach((v, code) => upsertSupplier.run(code, v.name, v.currency, v.src))
    const upsertItem = db.prepare(`INSERT INTO items (code, description, in_sap, source) VALUES (?, ?, ?, ?)
      ON CONFLICT(code) DO UPDATE SET description = excluded.description, in_sap = excluded.in_sap, source = excluded.source`)
    sap.materials.forEach((m, code) => upsertItem.run(code, m.name, 1, m.src))
    unknownItems.forEach((file, code) => upsertItem.run(code, '', 0, file))
    const product = db.prepare('INSERT OR IGNORE INTO products (code, name, source) VALUES (?, ?, ?)')
    const bom = db.prepare('INSERT INTO bom_lines (product, pos, item, qty, uom, source) VALUES (?, ?, ?, ?, ?, ?)')
    for (const l of sap.bom) {
      product.run(l.product, l.productName, l.src)
      bom.run(l.product, l.pos, l.item, l.qty.toString(), l.uom, l.src)
    }
    const cs03 = db.prepare('INSERT INTO cs03_lines (product, pos, item, qty, unit_cost, value, source) VALUES (?, ?, ?, ?, ?, ?, ?)')
    sap.costed.forEach(l => cs03.run(l.product, l.pos, l.item, l.qty.toString(), l.unitCost.toString(), l.value.toString(), l.src))
    const total = db.prepare('INSERT INTO cs03_totals (product, material_cost, costing_date, source) VALUES (?, ?, ?, ?)')
    sap.materialCost.forEach((t, code) => total.run(code, t.value.toString(), sap.costingDate, t.src))
    const cond = db.prepare(`INSERT INTO conditions (supplier_code, item_code, printed_price, price, price_source, currency, per,
      valid_from, valid_to, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    const link = db.prepare('INSERT OR IGNORE INTO supplier_items (supplier_code, item_code, source) VALUES (?, ?, ?)')
    for (const c of sap.conditions) {
      cond.run(c.vendor, c.item, c.price.toString(), c.exactPrice.toString(), c.priceSrc, c.currency, c.per.toString(), c.validFrom, c.validTo, c.src)
      if (sap.vendors.has(c.vendor) && sap.materials.has(c.item)) link.run(c.vendor, c.item, c.src)
    }
    const rate = db.prepare('INSERT OR REPLACE INTO fx_rates (currency, valid_from, rate, source) VALUES (?, ?, ?, ?)')
    sap.rates.forEach(r => rate.run(r.currency, r.date, r.rate.toString(), r.src))
    const old = db.prepare('INSERT INTO old_boms (product, costing_date, material_cost, source) VALUES (?, ?, ?, ?)')
    const oldLine = db.prepare('INSERT OR IGNORE INTO old_bom_lines (product, pos, item, qty, unit_cost, value, source) VALUES (?, ?, ?, ?, ?, ?, ?)')
    company.oldBoms.forEach((b, code) => {
      old.run(code, b.costingDate, b.materialCost?.toString() ?? null, b.src || b.file)
      b.lines.forEach(l => oldLine.run(code, l.pos, l.item, l.qty?.toString() ?? null, l.unitCost?.toString() ?? null, l.value?.toString() ?? null, l.src))
    })
    // this year's supplier reasons from the price lists (after last year's costing, up to today's CS03)
    const remark = db.prepare(`INSERT INTO legacy_remarks (item_code, supplier_code, supplier_name, date, remark, quality, no_reply, source)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    for (const list of company.priceLists) {
      for (const e of list.entries) {
        if (!list.item || !e.date || e.date <= oldDate || e.date > sap.costingDate!) continue
        remark.run(list.item, matchSupplier(e.supplier, sap.vendors)[0], e.supplier, e.date, e.remark, reasonQuality(e.remark), e.noReply ? 1 : 0, e.src)
      }
    }
    const run = db.prepare('INSERT INTO import_runs (files, counts, flags, baseline) VALUES (?, ?, ?, ?)')
      .run(JSON.stringify(files), JSON.stringify(counts), JSON.stringify(flags), JSON.stringify(baseline))
    return Number(run.lastInsertRowid)
  })
  return { runId, counts, flags, baseline }
}

export function latestImport() {
  const row = useDb().prepare('SELECT id, at, counts, flags, baseline FROM import_runs ORDER BY id DESC LIMIT 1').get() as
    { id: number, at: string, counts: string, flags: string, baseline: string | null } | undefined
  if (!row) return null
  return { id: row.id, at: row.at, counts: JSON.parse(row.counts), flags: JSON.parse(row.flags) as { kind: string, detail: string, source: string }[],
    baseline: row.baseline ? JSON.parse(row.baseline) as Baseline : null }
}
