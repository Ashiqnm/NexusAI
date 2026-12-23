import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCatalog, catalogTotals, selectProducts, stockState, displayPrice, categoriesOf } from '../src/utils/sales.js'

// Test-only fixture with the actual observed API shape.
function fixture() {
  return {status:'success',catalog:{
    as_of:'2026-12-21T06:07:19.004484+00:00',
    scope:'Development active product catalog',
    products: [
      {sku:'ACC-001',name:'Wireless Mouse (Demo)',category:'Accessory',unit_price:'850.00',stock_quantity:120},
      {sku:'ACC-002',name:'USB-C Hub (Demo)',category:'Accessory',unit_price:'1249.00',stock_quantity:0},
      {sku:'LAP-001',name:'Dell Inspiron 15 (Demo)',category:'Laptop',unit_price:'55000.00',stock_quantity:12},
      {sku:'LAP-002',name:'Lenovo IdeaPad (Demo)',category:'Laptop',unit_price:'48000.00',stock_quantity:12},
      {sku:'MOB-001',name:'Samsung Galaxy (Demo)',category:'Mobile',unit_price:'24000.00',stock_quantity:40},
      {sku:'MON-001',name:'24-inch Monitor (Demo)',category:'Monitor',unit_price:'12500.00',stock_quantity:8}
    ]
  }}
}
test('valid response and data-derived inventory counts', () => {
  const c = parseCatalog(fixture())
  assert.deepEqual(catalogTotals(c.products), {products:6, units:192, low:1, out:1})
  assert.deepEqual(categoriesOf(c.products), ['Accessory','Laptop','Mobile','Monitor'])
  assert.equal(c.products[0].price,'850.00')
  assert.equal(displayPrice('55000.00','en-US'),'55,000.00')
  assert.equal(displayPrice('123456789012345678.120001','en-US'),'123,456,789,012,345,678.120001')
})
test('case-insensitive search, category and stock filters, no matches', () => {
  const {products} = parseCatalog(fixture())
  assert.equal(selectProducts(products,{query:' USB-c '})[0].sku,'ACC-002')
  assert.equal(selectProducts(products,{query:'acc-001'})[0].sku,'ACC-001')
  assert.equal(selectProducts(products,{category:'Laptop'}).length,2)
  assert.deepEqual(selectProducts(products,{category:'Accessory', stock:'out'}).map(p=>p.sku),['ACC-002'])
  assert.equal(selectProducts(products,{category:'Mobile',stock:'out'}).length,0)
  assert.equal(stockState(10),'low')
  assert.equal(stockState(0),'out')
  assert.equal(stockState(11),'available')
})
test('price and stock sorts do not mutate original products', () => {
  const {products} = parseCatalog(fixture())
  const original = structuredClone(products)
  for (const [sort, expected] of [['priceAsc','ACC-001'],['priceDesc','LAP-001'],['stockAsc','ACC-002'],['stockDesc','ACC-001']]) {
    assert.equal(selectProducts(products,{sort})[0].sku,expected)
  }
  assert.deepEqual(products,original)
})
test('empty catalog is valid', () => {
  const payload=fixture()
  payload.catalog.products=[]
  const {products}=parseCatalog(payload)
  assert.deepEqual(catalogTotals(products),{products:0,units:0,low:0,out:0})
  assert.deepEqual(selectProducts(products),[])
})
test('rejects malformed contract without inventing values', () => {
  assert.throws(()=>parseCatalog({status:'error',catalog:fixture().catalog}))
  for (const mutate of [
    c=>delete c.products,
    c=>c.as_of='not a date',
    c=>c.products[0].unit_price='FREE',
    c=>c.products[0].unit_price=850,
    c=>c.products[0].stock_quantity=-1,
    c=>delete c.products[0].name,
    c=>c.products[1].sku=c.products[0].sku
  ]) {
    const data=fixture()
    mutate(data.catalog)
    assert.throws(()=>parseCatalog(data))
  }
})
