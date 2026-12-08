// GET /api/products - staff: the finished products from the SAP BOM export, with today's SAP material cost.
export default defineEventHandler((event) => {
  requireUser(event, ['procurement', 'item_manager', 'admin'])
  return useDb().prepare(`SELECT p.code, p.name, t.material_cost AS sapCost, t.costing_date AS sapDate
    FROM products p LEFT JOIN cs03_totals t ON t.product = p.code ORDER BY p.code`).all()
})
