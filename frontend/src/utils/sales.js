// The same explicit 10-unit development threshold used by the BI snapshot.
// All catalog data is obtained from FastAPI; only display/filter logic lives here.
export const LOW_STOCK_THRESHOLD = 10
const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const nonEmpty = (v) => {
  if (typeof v !== 'string' || !v.trim()) throw new Error('Invalid catalog text')
  return v
}
const pricePattern = /^\d{1,18}(?:\.\d{1,6})?$/

export function parseCatalog(data) {
  const catalog = data?.catalog
  if (data?.status !== 'success' || !record(catalog) || !Array.isArray(catalog.products)) {
    throw new Error('Invalid catalog')
  }
  const asOf = nonEmpty(catalog.as_of)
  const scope = nonEmpty(catalog.scope)
  if (!Number.isFinite(Date.parse(asOf))) throw new Error('Invalid catalog timestamp')
  const keys = new Set()
  const products = catalog.products.map((row) => {
    if (!record(row)) throw new Error('Invalid product')
    const sku = nonEmpty(row.sku)
    if (keys.has(sku)) throw new Error('Duplicate SKU')
    keys.add(sku)
    if (typeof row.unit_price !== 'string' || !pricePattern.test(row.unit_price)) {
      throw new Error('Invalid decimal price')
    }
    if (!Number.isSafeInteger(row.stock_quantity) || row.stock_quantity < 0) {
      throw new Error('Invalid stock quantity')
    }
    return {
      sku, name: nonEmpty(row.name), category: nonEmpty(row.category),
      price: row.unit_price, stock: row.stock_quantity,
    }
  })
  return { asOf, scope, products }
}
export function stockState(stock) {
  return stock === 0 ? 'out' : stock <= LOW_STOCK_THRESHOLD ? 'low' : 'available'
}
export function catalogTotals(products) {
  return products.reduce((totals, item) => {
    totals.products += 1
    totals.units += item.stock
    if (stockState(item.stock) === 'out') totals.out += 1
    if (stockState(item.stock) === 'low') totals.low += 1
    return totals
  }, { products: 0, units: 0, low: 0, out: 0 })
}
export function categoriesOf(products) {
  return [...new Set(products.map((p) => p.category))].sort((a, b) => a.localeCompare(b))
}
// Price comparison retains exact decimal values; no floating point rounding.
function priceKey(price) {
  const [whole, fraction = ''] = price.split('.')
  return BigInt(whole) * 1000000n + BigInt(fraction.padEnd(6, '0'))
}
function comparePrice(a, b) {
  const x = priceKey(a.price), y = priceKey(b.price)
  return x < y ? -1 : x > y ? 1 : 0
}
export function displayPrice(price, locale) {
  const [whole, fraction = ''] = price.split('.')
  const formatted = new Intl.NumberFormat(locale).format(BigInt(whole))
  const separator = new Intl.NumberFormat(locale).formatToParts(1.1).find((p) => p.type === 'decimal')?.value || '.'
  return formatted + separator + fraction.padEnd(2, '0')
}
export function selectProducts(products, { query = '', category = '', stock = '', sort = 'sku' } = {}) {
  const q = query.trim().toLowerCase()
  const sorters = {
    sku: (a, b) => a.sku.localeCompare(b.sku),
    name: (a, b) => a.name.localeCompare(b.name),
    priceAsc: comparePrice,
    priceDesc: (a, b) => comparePrice(b, a),
    stockAsc: (a, b) => a.stock - b.stock,
    stockDesc: (a, b) => b.stock - a.stock,
  }
  const sorter = sorters[sort] || sorters.sku
  return products.filter((p) =>
    (!q || [p.name, p.sku, p.category].some((v) => v.toLowerCase().includes(q))) &&
    (!category || p.category === category) &&
    (!stock || stockState(p.stock) === stock),
  ).sort((a, b) => sorter(a, b) || a.sku.localeCompare(b.sku))
}
