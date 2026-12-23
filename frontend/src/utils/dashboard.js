// The backend returns a single current snapshot, not a historical time series.
// Reject missing or malformed fields rather than silently substituting zero.
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const count = (value) => {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('Invalid count')
  return value
}
const label = (value) => {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Invalid label')
  return value
}
const counts = (value) => {
  if (!record(value)) throw new Error('Invalid counts')
  return Object.fromEntries(Object.entries(value).map(([key, value]) => [label(key), count(value)]))
}
const list = (value, mapper) => {
  if (!Array.isArray(value)) throw new Error('Invalid list')
  return value.map((item) => {
    if (!record(item)) throw new Error('Invalid record')
    return mapper(item)
  })
}
export const total = (values) => Object.values(values).reduce((sum, value) => sum + value, 0)
export const titleCase = (label) => label.replace(/[_-]+/g, ' ').replace(/\b\w/g, (v) => v.toUpperCase())

export function parseDashboard(data) {
  const m = data?.metrics
  if (data?.status !== 'success' || !record(m) || !record(m.inventory)) throw new Error('Invalid snapshot')
  const asOf = label(m.as_of)
  if (!Number.isFinite(Date.parse(asOf)) || typeof m.revenue_available !== 'boolean') throw new Error('Invalid metadata')
  const inventory = Object.fromEntries(
    ['total_products', 'active_products', 'low_stock', 'out_of_stock', 'low_stock_threshold']
      .map((key) => [key, count(m.inventory[key])]),
  )
  if (inventory.active_products > inventory.total_products || inventory.low_stock + inventory.out_of_stock > inventory.total_products) {
    throw new Error('Invalid inventory totals')
  }
  return {
    asOf,
    scope: label(m.scope),
    customers: count(m.customers),
    inventory,
    revenueAvailable: m.revenue_available,
    overdueOrders: count(m.overdue_orders),
    leads: counts(m.leads_by_status),
    orders: counts(m.orders_by_status),
    followups: counts(m.followups_by_status),
    quotations: list(m.quotations, (q) => ({
      status: label(q.status),
      count: count(q.count),
      // Currency is not supplied by this API; do not show ambiguous amounts.
    })),
    tickets: list(m.tickets, (t) => ({
      status: label(t.status),
      category: label(t.category),
      priority: label(t.priority),
      count: count(t.count),
    })),
    stockAlerts: list(m.stock_alerts, (p) => ({
      sku: label(p.sku),
      name: label(p.product_name),
      quantity: count(p.stock_quantity),
    })),
  }
}
