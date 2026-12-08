// costing.ts - how SAP costs a BOM, rebuilt in code (all exact decimals, no AI). Same rule as Scenario 1 costing.py:
// for each component, take each supplier's price valid on the costing date, turn it into MYR per unit
// (price / per x the latest exchange rate on or before that date) and take the simple average.
// Unit cost = average rounded to 5 decimals; line value = qty x unit cost rounded to 4; material cost = sum of lines.
// New here: an APPROVED submission replaces that supplier's SAP price from its effective date (PR-8).
import { Decimal } from './parse'

/** SAP works in binary floating point, so 0.93595 is really 0.93594999... and rounds DOWN. We copy that only to
 *  reproduce SAP's printed numbers: Number(x) is the nearest double, toFixed(40) its exact digits, then half-up. */
export function legacyRound(value: Decimal, places: number): Decimal {
  return new Decimal(Number(value.toString()).toFixed(40)).toDecimalPlaces(places, Decimal.ROUND_HALF_UP)
}

export interface PriceRow {
  supplier: string
  item: string
  price: Decimal
  currency: string
  per: Decimal
  from: string
  to: string | null
  origin: 'sap' | 'submission'
  ref: string // condition source (file > row) or 'submission #12'
}
export interface RateRow { currency: string, date: string, rate: Decimal, src: string }
export interface UsedPrice extends PriceRow { rate: Decimal, rateSrc: string, myrPerUnit: Decimal }

export function rateOn(rates: RateRow[], currency: string, day: string): { rate: Decimal, src: string } {
  if (currency === 'MYR') return { rate: new Decimal(1), src: 'MYR' }
  const found = rates.filter(r => r.currency === currency && r.date <= day)
  if (!found.length) throw new Error(`No ${currency} to MYR exchange rate on or before ${day}`)
  const last = found.at(-1)!
  return { rate: last.rate, src: last.src }
}

/** The prices that count on the day. SAP averages every condition valid that day, so with no submissions this is
 *  exactly SAP's rule. For one supplier, its newest approved submission replaces its SAP conditions when it started
 *  on or after them (a tie goes to the submission: it is the newer information). Order is kept as stored. */
export function candidates(prices: PriceRow[], item: string, day: string): PriceRow[] {
  const valid = prices.filter(p => p.item === item && p.from <= day && (p.to === null || day <= p.to))
  const chosen = new Map<string, PriceRow>()
  for (const p of valid) {
    if (p.origin !== 'submission') continue
    const newestSap = valid.filter(o => o.origin === 'sap' && o.supplier === p.supplier).reduce((m, o) => (o.from > m ? o.from : m), '')
    const seen = chosen.get(p.supplier)
    if (p.from >= newestSap && (!seen || p.from >= seen.from)) chosen.set(p.supplier, p)
  }
  return valid.filter(p => (chosen.has(p.supplier) ? chosen.get(p.supplier) === p : p.origin === 'sap'))
}

export interface Line { pos: string, item: string, qty: Decimal }
export interface CostedLine extends Line { unitCost: Decimal | null, exactUnitCost: Decimal | null, value: Decimal | null, used: UsedPrice[] }

export function costBom(lines: Line[], prices: PriceRow[], rates: RateRow[], day: string) {
  const out: CostedLine[] = []
  const missing: string[] = []
  let total = new Decimal(0)
  for (const line of lines) {
    const used: UsedPrice[] = candidates(prices, line.item, day).map((p) => {
      const { rate, src } = rateOn(rates, p.currency, day)
      return { ...p, rate, rateSrc: src, myrPerUnit: p.price.div(p.per.isZero() ? 1 : p.per).mul(rate) }
    })
    if (!used.length) {
      missing.push(line.item)
      out.push({ ...line, unitCost: null, exactUnitCost: null, value: null, used })
      continue
    }
    const average = used.reduce((sum, u) => sum.add(u.myrPerUnit), new Decimal(0)).div(used.length)
    const unit = legacyRound(average, 5)
    const value = legacyRound(line.qty.mul(unit), 4)
    total = total.add(value)
    out.push({ ...line, unitCost: unit, exactUnitCost: average, value, used })
  }
  return { lines: out, materialCost: total, missing, date: day }
}
