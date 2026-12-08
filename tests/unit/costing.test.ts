// The re-costing must reproduce today's SAP cost (CS03) before any submission is applied.
// Always run on the sample data; also on the real exports when NUXT_EXPORTS_DIR / NUXT_COMPANY_DIR are set.
import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { costBom, legacyRound, type PriceRow } from '../../server/legacy/costing'
import { Decimal } from '../../server/legacy/parse'
import { loadCompany, loadSap, precisePrices } from '../../server/legacy/read'

const SETS = [['sample', 'sample_data/exports', 'sample_data/company_files']]
if (process.env.NUXT_EXPORTS_DIR && existsSync(process.env.NUXT_EXPORTS_DIR)) {
  SETS.push(['real', process.env.NUXT_EXPORTS_DIR, process.env.NUXT_COMPANY_DIR ?? ''])
}

describe.each(SETS)('re-costing reproduces CS03 (%s data)', (_name, exportsDir, companyDir) => {
  it('every line and every product total, to the last digit', async () => {
    const sap = loadSap(exportsDir!)
    const company = await loadCompany(companyDir!)
    precisePrices(sap, company.priceLists)
    const prices: PriceRow[] = sap.conditions.map(c => ({ supplier: c.vendor, item: c.item, price: c.exactPrice,
      currency: c.currency, per: c.per, from: c.validFrom, to: c.validTo, origin: 'sap', ref: c.src }))
    const products = [...new Set(sap.costed.map(l => l.product))]
    expect(products.length).toBeGreaterThan(0)
    const diffs: string[] = []
    for (const product of products) {
      const lines = sap.bom.filter(l => l.product === product)
      const result = costBom(lines, prices, sap.rates, sap.costingDate!)
      for (const line of result.lines) {
        const cs03 = sap.costed.find(c => c.product === product && c.pos === line.pos)!
        if (!line.unitCost?.eq(cs03.unitCost) || !line.value?.eq(cs03.value)) {
          diffs.push(`${product}/${line.pos} ${line.item}: ours ${line.unitCost}/${line.value}, SAP ${cs03.unitCost}/${cs03.value}`)
        }
      }
      if (!result.materialCost.eq(sap.materialCost.get(product)!.value)) diffs.push(`${product} total ${result.materialCost}`)
    }
    expect(diffs).toEqual([])
  })
})

it('rounds like SAP floating point, not like exact decimals', () => {
  expect(legacyRound(new Decimal('0.93595'), 4).toString()).toBe('0.9359') // the double is 0.935949999...
  expect(new Decimal('0.93595').toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toString()).toBe('0.936')
})
