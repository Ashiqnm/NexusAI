import test from 'node:test'
import assert from 'node:assert/strict'
import { parseDashboard, total, titleCase } from '../src/utils/dashboard.js'

// Fixture mirrors the observed API contract. Never imported by the app.
export function fixture() {
  return { status: 'success', metrics: {
    as_of: '2026-12-21T05:38:59.584211+00:00',
    scope: 'Development sales and inventory; demo support orders and their tickets',
    tickets: [{ count: 1, status: 'open', category: 'damaged_product', priority: 'high' }],
    customers: 5,
    inventory: { low_stock: 1, out_of_stock: 1, total_products: 6, active_products: 6, low_stock_threshold: 10 },
    quotations: [{ count: 1, status: 'approved', quotation_value: 292050 }, { count: 4, status: 'draft', quotation_value: 1198998 }, { count: 1, status: 'rejected', quotation_value: 123310 }],
    stock_alerts: [{ sku: 'ACC-002', product_name: 'USB-C Hub (Demo)', stock_quantity: 0 }, { sku: 'MON-001', product_name: '24-inch Monitor (Demo)', stock_quantity: 8 }],
    overdue_orders: 2,
    leads_by_status: { new: 2, lost: 1, qualified: 3, interested: 2 },
    orders_by_status: { shipped: 2, cancelled: 1, confirmed: 1, delivered: 1, processing: 1 },
    revenue_available: false,
    followups_by_status: { drafted: 2, pending: 4 },
  } }
}
test('parses actual contract and computes real totals', () => {
  const m = parseDashboard(fixture())
  assert.equal(total(m.leads), 8)
  assert.equal(total(m.orders), 6)
  assert.equal(m.quotations.reduce((a, q) => a + q.count, 0), 6)
  assert.equal(m.overdueOrders, 2)
  assert.equal(m.stockAlerts[0].quantity, 0)
  assert.equal(m.revenueAvailable, false)
  assert.equal('quotation_value' in m.quotations[0], false)
  assert.equal(titleCase('damaged_product'), 'Damaged Product')
})
test('zero is a valid count; empty groups remain empty', () => {
  const d = fixture()
  d.metrics.customers = 0
  d.metrics.leads_by_status = {}
  d.metrics.tickets = []
  assert.equal(parseDashboard(d).customers, 0)
  assert.equal(total(parseDashboard(d).leads), 0)
})
test('rejects malformed response, missing fields, invalid counts and timestamps', () => {
  for (const value of [null, {}, { status: 'error', metrics: fixture().metrics }]) assert.throws(() => parseDashboard(value))
  for (const mutate of [
    (m) => delete m.customers,
    (m) => m.inventory.out_of_stock = -1,
    (m) => m.as_of = 'not a date',
    (m) => m.revenue_available = 'false',
    (m) => m.leads_by_status = [],
    (m) => m.orders_by_status.shipped = '2',
  ]) {
    const d = fixture()
    mutate(d.metrics)
    assert.throws(() => parseDashboard(d))
  }
})
