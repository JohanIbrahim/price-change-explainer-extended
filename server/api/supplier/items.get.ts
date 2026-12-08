// GET /api/supplier/items - supplier only: the items THIS supplier supplies, with its current price and currencies.
// The supplier code comes from the session, never from the request, so no one can ask for another supplier (PR-7).
export default defineEventHandler((event) => {
  const user = requireUser(event, ['supplier'])
  const today = todayMYT()
  const items = useDb().prepare(`SELECT i.code, i.description, i.in_sap FROM supplier_items si JOIN items i ON i.code = si.item_code
    WHERE si.supplier_code = ? ORDER BY i.code`).all(user.supplierCode) as { code: string, description: string, in_sap: number }[]
  return {
    today,
    currencies: currencies(),
    items: items.map((i) => {
      const current = priceRows(i.code).filter(p => p.supplier === user.supplierCode && p.from <= today && (p.to === null || today <= p.to))
        .sort((a, b) => a.from.localeCompare(b.from)).at(-1)
      return { code: i.code, description: i.description, inSap: !!i.in_sap,
        current: current ? { price: current.price.toString(), currency: current.currency, per: current.per.toString(), from: current.from, origin: current.origin } : null }
    }),
  }
})
