// read.ts - the legacy files -> clean records, each with its source (file > sheet > row). Ported from Scenario 1
// importer.py, where the same rules reproduce every CS03 line exactly (docs/reconciliation.md there).
import { existsSync, readdirSync } from 'node:fs'
import { basename, join } from 'node:path'
import { csvRows, excelRows, FileProblem, readText, source, type Row } from './files'
import { anyDate, Decimal, excelDecimal, material, matchSupplier, nameKey, sapDate, sapNumber, tcurrDate, vendor } from './parse'

type Rec = Record<string, string>

// ---- SAP report lists: title lines, page headers repeated on every page, '*' total lines
const HEADER_STARTS = new Set(['Product', 'Vendor'])

export function sapList(path: string): { rows: Rec[], totals: Rec[] } {
  const rows: Rec[] = []
  const totals: Rec[] = []
  let header: string[] | null = null
  for (const row of csvRows(path)) {
    const cells = row.cells as string[]
    const first = cells[0] ?? ''
    if (HEADER_STARTS.has(first)) {
      header = cells
      continue
    }
    if (!header || !(/^\d/.test(first) || first === '*')) continue
    const record: Rec = { src: source(row) }
    header.forEach((name, i) => (record[name] = cells[i] ?? ''))
    ;(first === '*' ? totals : rows).push(record)
  }
  return { rows, totals }
}

export function se16(path: string): Rec[] {
  const lines = readText(path).split(/\r?\n/)
  const start = lines.findIndex(l => l.includes('\t'))
  if (start < 0) throw new FileProblem(`${basename(path)}: no table found.`)
  const header = lines[start]!.split('\t').map(h => h.trim())
  const out: Rec[] = []
  lines.slice(start + 1).forEach((line, i) => {
    if (!line.trim()) return
    const cells = line.split('\t')
    const record: Rec = { src: `${basename(path)} > row ${start + i + 2}` }
    header.forEach((name, j) => (record[name] = (cells[j] ?? '').trim()))
    out.push(record)
  })
  return out
}

export interface Condition {
  vendor: string
  vendorName: string
  item: string
  price: Decimal
  exactPrice: Decimal
  priceSrc: string
  currency: string
  per: Decimal
  validFrom: string
  validTo: string | null
  src: string
}
export interface Rate { currency: string, date: string, rate: Decimal, src: string }
export interface SapData {
  bom: { product: string, productName: string, pos: string, item: string, itemName: string, qty: Decimal, uom: string, src: string }[]
  costed: { product: string, pos: string, item: string, qty: Decimal, unitCost: Decimal, value: Decimal, src: string }[]
  materialCost: Map<string, { value: Decimal, src: string }>
  costingDate: string | null
  conditions: Condition[]
  vendors: Map<string, { name: string, country: string, currency: string, src: string }>
  materials: Map<string, { name: string, uom: string, src: string }>
  rates: Rate[]
  files: string[]
}

const need = (v: Decimal | null, what: string, src: string) => {
  if (v === null) throw new FileProblem(`${src}: ${what} is not a number.`)
  return v
}

export function loadSap(folder: string): SapData {
  const file = (name: string) => join(folder, name)
  const bom = sapList(file('SAP_EXPORT_BOM.csv'))
  const costed = sapList(file('SAP_EXPORT_COSTED_BOM.csv'))
  const conditions = sapList(file('SAP_EXPORT_PRICE_CONDITIONS.csv'))
  const title = readText(file('SAP_EXPORT_COSTED_BOM.csv')).match(/Costing date:\s*(\d{2}\.\d{2}\.\d{4})/)
  const materialCost = new Map<string, { value: Decimal, src: string }>()
  for (const r of costed.totals) {
    const m = /(\d{6,})/.exec(r['Component description'] || Object.values(r).join(' '))
    if (m) materialCost.set(material(m[1]), { value: need(sapNumber(r.Value), 'Value', r.src!), src: r.src! })
  }
  return {
    bom: bom.rows.map(r => ({ product: material(r.Product), productName: (r['Product description'] ?? '').trim(),
      pos: r.Item!, item: material(r.Component), itemName: (r['Component description'] ?? '').trim(),
      qty: need(sapNumber(r.Qty), 'Qty', r.src!), uom: r.UoM ?? '', src: r.src! })),
    costed: costed.rows.map(r => ({ product: material(r.Product), pos: r.Item!, item: material(r.Component),
      qty: need(sapNumber(r.Qty), 'Qty', r.src!), unitCost: need(sapNumber(r['Unit cost']), 'Unit cost', r.src!),
      value: need(sapNumber(r.Value), 'Value', r.src!), src: r.src! })),
    materialCost,
    costingDate: title ? sapDate(title[1]) : null,
    conditions: conditions.rows.map((r) => {
      const price = need(sapNumber(r['Net price']), 'Net price', r.src!)
      const from = sapDate(r['Valid from'])
      const to = sapDate(r['Valid to'])
      if (!from) throw new FileProblem(`${r.src}: 'Valid from' is not a date.`)
      return { vendor: vendor(r.Vendor), vendorName: (r['Vendor name'] ?? '').trim(), item: material(r.Material),
        price, exactPrice: price, priceSrc: r.src!, currency: r.Crcy ?? 'MYR', per: sapNumber(r.Per) ?? new Decimal(1),
        validFrom: from, validTo: to === '9999-12-31' ? null : to, src: r.src! }
    }),
    vendors: new Map(se16(file('SE16_LFA1.txt')).map(r => [vendor(r.LIFNR), { name: r.NAME1 ?? '', country: r.LAND1 ?? '',
      currency: r.WAERS ?? '', src: r.src! }])),
    materials: new Map(se16(file('SE16_MARA.txt')).map(r => [material(r.MATNR), { name: r.MAKTX ?? '', uom: r.MEINS ?? '', src: r.src! }])),
    rates: se16(file('SE16_TCURR.txt')).map(r => ({ currency: r.FCURR!, date: tcurrDate(r.GDATU!),
      rate: new Decimal(r.UKURS!).mul(r.TFACT || 1).div(r.FFACT || 1), src: r.src! }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    files: ['SAP_EXPORT_BOM.csv', 'SAP_EXPORT_COSTED_BOM.csv', 'SAP_EXPORT_PRICE_CONDITIONS.csv', 'SE16_LFA1.txt',
      'SE16_MARA.txt', 'SE16_TCURR.txt'],
  }
}

// ---- company files
const pad = (cells: unknown[], n: number) => [...cells, ...Array(n).fill(null)]
const str = (v: unknown) => String(v ?? '').trim()

export interface OldBom {
  file: string
  product: string | null
  costingDate: string | null
  materialCost: Decimal | null
  src: string
  lines: { pos: string, item: string, qty: Decimal | null, unitCost: Decimal | null, value: Decimal | null, src: string }[]
  flags: string[]
}

export async function oldBom(path: string): Promise<OldBom> {
  const sheets = await excelRows(path)
  const name = [...sheets.keys()].find(n => n.toLowerCase().startsWith('costing'))
  if (!name) throw new FileProblem(`${basename(path)}: no 'Costing' sheet.`)
  const out: OldBom = { file: basename(path), product: /_(\d{6})_/.exec(basename(path))?.[1] ?? null, costingDate: null,
    materialCost: null, src: '', lines: [], flags: [] }
  let header = false
  let inSheet: string | null = null
  for (const row of sheets.get(name)!) {
    const cells = pad(row.cells, 14)
    const label = str(cells[0])
    if (label === 'Product' && cells[2] !== null) inSheet = material(cells[2])
    if (str(cells[5]).startsWith('Costing date') && cells[6]) out.costingDate = anyDate(cells[6])
    if (label === 'Item' && str(cells[1]) === 'Part No') {
      header = true
      continue
    }
    if (!header) continue
    if (label.toUpperCase().startsWith('TOTAL MATERIAL COST')) {
      out.materialCost = excelDecimal(cells[12])
      out.src = source(row)
    }
    else if (/^\d{4}$/.test(label) && cells[1] !== null) {
      out.lines.push({ pos: label, item: material(cells[1]), qty: excelDecimal(cells[3]), unitCost: excelDecimal(cells[11]),
        value: excelDecimal(cells[12]), src: source(row) })
    }
  }
  if (inSheet && out.product && inSheet !== out.product) out.flags.push(`File name says product ${out.product} but the sheet says ${inSheet}.`)
  return out
}

const YEAR_ROW = /^-+\s*(\d{4})\s*-+$/
// The 49 price lists use 4 layouts. Each column is found by its title, so one reader handles all of them.
const COLUMNS: Record<string, string[]> = {
  date: ['eff. date', 'date', 'effective'],
  supplier: ['supplier name', 'supplier', 'vendor'],
  currency: ['ccy', 'cur', 'curr'],
  per: ['uom qty', 'per'],
  price: ['unit price', 'price', 'after', 'new price'],
  remark: ['supplier remarks', 'why', 'remarks', 'reason (supplier)'],
}
const YELLOW = ['FFFF00', 'FFFF99', 'FFEB9C', 'FFF2CC', 'FFFFCC']

/** {role: column} when this row holds the column titles. Like the Python dict, a later title wins. */
function headerMap(cells: unknown[]): Record<string, number> | null {
  const titles = cells.map(c => str(c).toLowerCase())
  const found: Record<string, number> = {}
  for (const [role, names] of Object.entries(COLUMNS)) {
    for (const n of names) if (titles.includes(n)) found[role] = titles.indexOf(n)
  }
  return 'date' in found && 'supplier' in found && 'price' in found ? found : null
}

export interface PriceEntry {
  item: string
  date: string | null
  supplier: string
  currency: string
  per: Decimal | null
  price: Decimal | null
  remark: string
  noReply: boolean
  src: string
}

export async function priceList(path: string): Promise<{ item: string | null, entries: PriceEntry[], flags: string[] }> {
  const sheets = await excelRows(path)
  const [, rows] = [...sheets.entries()][0]!
  const item = /_(\d{6})_/.exec(basename(path))?.[1] ?? null
  const out = { item, entries: [] as PriceEntry[], flags: [] as string[] }
  let cols: Record<string, number> | null = null
  let supplier = ''
  for (const row of rows) {
    const cells = pad(row.cells, 12)
    if (!cols) {
      cols = headerMap(cells)
      continue
    }
    if (cells.every(c => c === null || str(c) === '') || YEAR_ROW.test(str(cells[0]))) continue
    const get = (role: string) => (role in cols! ? cells[cols![role]!] : null)
    supplier = str(get('supplier')) || supplier // layout B names the supplier once per group
    out.entries.push({ item: item ?? '', date: anyDate(get('date')), supplier, currency: str(get('currency')).toUpperCase(),
      per: excelDecimal(get('per')), price: excelDecimal(get('price')), remark: get('remark') === null ? '' : str(get('remark')),
      noReply: row.fills.some(f => YELLOW.some(y => f.toUpperCase().endsWith(y))), src: source(row) })
  }
  if (!cols) out.flags.push('No column-title row found: file not read.')
  return out
}

export async function loadCompany(folder: string) {
  const list = (sub: string) => {
    const dir = join(folder, sub)
    return existsSync(dir) ? readdirSync(dir).filter(f => /\.xls[xm]$/i.test(f) && !f.startsWith('~$')).sort().map(f => join(dir, f)) : []
  }
  const oldBoms = new Map<string, OldBom>()
  const priceLists: { item: string | null, entries: PriceEntry[], flags: string[], file: string }[] = []
  const problems: string[] = []
  for (const path of list('Old Product Bom')) {
    try {
      const sheet = await oldBom(path)
      if (sheet.product) oldBoms.set(sheet.product, sheet)
    }
    catch (error) {
      problems.push((error as Error).message)
    }
  }
  for (const path of list('price_lists')) {
    try {
      priceLists.push({ ...(await priceList(path)), file: basename(path) })
    }
    catch (error) {
      problems.push((error as Error).message)
    }
  }
  return { oldBoms, priceLists, problems, files: [...list('Old Product Bom'), ...list('price_lists')].map(p => basename(p)) }
}

/** SAP prints condition prices rounded to 2 decimals but costs with the full price, which is in the price list:
 *  same item, same supplier, same date, and a price that rounds to SAP's. Returns the conditions it could not match. */
export function precisePrices(sap: SapData, priceLists: { item: string | null, entries: PriceEntry[] }[]) {
  const byKey = new Map<string, PriceEntry[]>()
  for (const sheet of priceLists) {
    for (const e of sheet.entries) {
      const [code] = matchSupplier(e.supplier, sap.vendors)
      if (code && e.date && e.price) {
        const key = `${sheet.item}|${code}|${e.date}`
        byKey.set(key, [...(byKey.get(key) ?? []), e])
      }
    }
  }
  const unmatched: Condition[] = []
  let matched = 0
  for (const c of sap.conditions) {
    const option = (byKey.get(`${c.item}|${c.vendor}|${c.validFrom}`) ?? [])
      .find(e => e.price!.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).eq(c.price))
    if (option) {
      c.exactPrice = option.price!
      c.priceSrc = option.src
      matched++
    }
    else unmatched.push(c)
  }
  return { matched, unmatched }
}

export { nameKey, type Row }
