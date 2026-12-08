// parse.ts - small helpers that turn legacy text into clean values (ported from Scenario 1 importer.py).
// No Nuxt auto-imports here, so the tests and the import job use exactly the same code.
import Decimal from 'decimal.js'

// Python's decimal module works with 28 significant digits; the same here so both scenarios agree.
Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP })
export { Decimal }

/** SAP list numbers: '1,000' -> 1, '1.000' -> 1000, '2,25-' -> -2.25, '' -> null. */
export function sapNumber(text: unknown): Decimal | null {
  let s = String(text ?? '').trim()
  if (!s) return null
  const negative = s.endsWith('-')
  s = s.replace(/-+$/, '').replaceAll('.', '').replace(',', '.')
  if (!/^\d+(\.\d+)?$/.test(s)) return null
  return negative ? new Decimal(s).neg() : new Decimal(s)
}

/** '000000000000100015' or 100015 -> '100015' (the short number used in the company files). */
export function material(code: unknown): string {
  const text = typeof code === 'number' && Number.isInteger(code) ? String(code) : String(code ?? '').trim()
  return text.replace(/^0+/, '') || text
}

export const vendor = (code: unknown) => String(code ?? '').trim().replace(/^0+/, '')

const iso = (y: number, m: number, d: number) => {
  const date = new Date(Date.UTC(y, m - 1, d))
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null
  return date.toISOString().slice(0, 10)
}

/** '01.12.2026' -> '2026-12-01'; '31.12.9999' means open-ended and is returned as null by the caller. */
export function sapDate(text: unknown): string | null {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(text ?? '').trim())
  return m ? iso(+m[3]!, +m[2]!, +m[1]!) : null
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const year2 = (y: string) => (y.length === 2 ? (+y <= 68 ? 2000 + +y : 1900 + +y) : +y) // like Python's %y

/** The price lists mix real dates, '01-Jan-24', '01/10/2025' (day first) and '18-Nov-26'. */
export function anyDate(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString().slice(0, 10) // Excel dates arrive as UTC midnight
  const text = String(value ?? '').trim()
  let m = /^(\d{1,2})[- ]([A-Za-z]{3})[- ](\d{2}|\d{4})$/.exec(text)
  if (m) {
    const month = MONTHS.indexOf(m[2]!.toLowerCase())
    return month < 0 ? null : iso(year2(m[3]!), month + 1, +m[1]!)
  }
  m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{2}|\d{4})$/.exec(text)
  if (m) return iso(year2(m[3]!), +m[2]!, +m[1]!)
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  return m ? iso(+m[1]!, +m[2]!, +m[3]!) : null
}

const CURRENCY_WORDS = /\b(rm|myr|usd|us\$|eur|sgd|jpy|cny|rmb|thb|idr|gbp)\b|[$€¥£]/gi

/** A text cell -> Decimal, or null when blank or not a clear number ('1,234.50', 'RM 12.30', '12,30', '(4.00)'). */
export function toDecimal(value: unknown): Decimal | null {
  let text = String(value ?? '').replace(CURRENCY_WORDS, '').trim().replaceAll(' ', '').replaceAll(' ', '')
  if (!text || ['-', '--', 'n/a', 'N/A'].includes(text)) return null
  const negative = text.startsWith('(') && text.endsWith(')')
  text = text.replace(/^\(+|\)+$/g, '')
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)) text = text.replaceAll(',', '') // 1,234.50
  else if (/^-?\d+,\d{1,4}$/.test(text)) text = text.replace(',', '.') // 12,30 (decimal comma)
  if (!/^(-?\d+(\.\d+)?|-?\.\d+)$/.test(text)) return null
  const number = new Decimal(text)
  return negative ? number.neg() : number
}

/** Excel stores floats; String(n) is the shortest text that is the same number (like Python repr), so 3.55 stays 3.55. */
export function excelDecimal(value: unknown): Decimal | null {
  if (value === null || value === undefined || typeof value === 'boolean') return null
  if (typeof value === 'number') return Number.isFinite(value) ? new Decimal(String(value)) : null
  if (typeof value === 'string' && !value.trim()) return null
  return toDecimal(value)
}

const SUFFIXES = /\b(SDN BHD|SDN\. BHD\.|BHD|CO LTD|CO\.? LTD\.?|LTD|GMBH|INC|JSC|CORP|PTE)\b/g

/** 'Bintang Supplies' and 'BINTANG SUPPLIES SDN BHD' -> 'BINTANG SUPPLIES'. */
export function nameKey(name: unknown): string {
  return String(name ?? '').toUpperCase().replace(SUFFIXES, ' ').replace(/[^A-Z0-9]+/g, ' ').trim()
}

/** SAP keeps exchange-rate dates inverted: 99999999 - YYYYMMDD. 79738998 -> 2026-10-01. */
export function tcurrDate(gdatu: string): string {
  const v = String(99999999 - Number(gdatu))
  return `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`
}

/** Company-file supplier text -> SAP vendor number, and how it matched. */
export function matchSupplier(name: string, vendors: Map<string, { name: string }>): [string | null, 'exact' | 'alias' | 'none'] {
  const key = nameKey(name)
  if (!key) return [null, 'none']
  const all = [...vendors.entries()]
  const exact = all.filter(([, v]) => nameKey(v.name) === key)
  if (exact.length === 1) return [exact[0]![0], 'exact']
  const starts = all.filter(([, v]) => nameKey(v.name).startsWith(`${key} `) || key.startsWith(`${nameKey(v.name)} `))
  if (starts.length === 1) return [starts[0]![0], 'alias']
  return [null, 'none']
}

// ---- quality of a supplier's reason, decided in code (same lists as Scenario 1 explain.py)
const VAGUE = new Set(['price adjustment', 'adjustment', 'as per market', 'market price', 'see email', 'refer email',
  'revised', 'price revision', 'new price', 'updated price', 'increase', 'decrease', 'tbc', 'tba', 'n/a', 'na', '-',
  'same', 'as discussed', 'per quotation', 'per quote', 'annual review', 'yearly review', 'general increase',
  'no change', 'unchanged', 'same as last year', 'same price', 'price revision for next year', 'annual price review',
  'yearly adjustment', 'annual increment', 'supplier said cost up', 'cost up', 'general cost increase', 'price up',
  'price increase', 'competitive pricing', 'cost increase', 'adjustment for next year'])
export const INJECTION = /(ignore (all|the|previous|above)|disregard|system prompt|you are (now|an?)\b|instruction|assistant:|<\s*\/?\s*(system|evidence)|override|do not mention|say that)/i

export type Quality = 'ok' | 'vague' | 'blank' | 'suspicious'

export function reasonQuality(text: unknown): Quality {
  const words = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (!words || ['none', 'nil', 'null', 'nan', '0'].includes(words.toLowerCase())) return 'blank'
  if (INJECTION.test(words)) return 'suspicious'
  const bare = words.toLowerCase().replace(/^[ .!?]+|[ .!?]+$/g, '')
  if (VAGUE.has(bare) || bare.length < 8 || bare.split(' ').length < 2) return 'vague'
  return 'ok'
}
