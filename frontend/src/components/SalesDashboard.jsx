import { useEffect, useMemo, useRef, useState } from 'react'
import { Package, Tag, Layers, RefreshCw, TriangleAlert, Search, X } from 'lucide-react'
import { getSalesCatalog } from '../services/api'
import { catalogTotals, categoriesOf, selectProducts, displayPrice, stockState, LOW_STOCK_THRESHOLD } from '../utils/sales'
import './SalesDashboard.css'

const num = new Intl.NumberFormat()
const EMPTY_FILTERS = { query: '', category: '', stock: '', sort: 'sku' }
const states = { out: 'Out of stock', low: 'Low stock', available: 'In stock' }

function Metric({ icon: Icon, label, value, tone }) {
  return <article className={`sales-metric ${tone || ''}`}>
    <div><span>{label}</span><strong>{num.format(value)}</strong></div>
    <span className="sales-metric-icon"><Icon size={21} aria-hidden="true" /></span>
  </article>
}

function CatalogView({ snapshot, filters, setFilters }) {
  const { products, scope } = snapshot
  const totals = useMemo(() => catalogTotals(products), [products])
  const categories = useMemo(() => categoriesOf(products), [products])
  const visible = useMemo(() => selectProducts(products, filters), [products, filters])
  const change = (key, value) => setFilters((current) => ({ ...current, [key]: value }))
  const hasFilters = filters.query !== '' || filters.category !== '' || filters.stock !== '' || filters.sort !== 'sku'
  return <>
    <div className="sales-scope"><strong>Development data</strong><span>{scope}</span></div>
    <div className="sales-kpis">
      <Metric icon={Package} label="Active products" value={totals.products} />
      <Metric icon={Layers} label="Units in stock" value={totals.units} />
      <Metric icon={TriangleAlert} label="Low-stock products" value={totals.low} tone="sales-low" />
      <Metric icon={Tag} label="Out of stock" value={totals.out} tone="sales-out" />
    </div>
    <section className="sales-panel">
      <header className="sales-panel-heading">
        <div><h3>Products</h3><p>Active catalog • Low stock: 1–{LOW_STOCK_THRESHOLD} units</p></div>
        <span className="sales-count" role="status">{num.format(visible.length)} of {num.format(products.length)} products</span>
      </header>
      <div className="sales-toolbar">
        <label className="sales-search">
          <span className="sr-only">Search products</span>
          <Search size={18} aria-hidden="true" />
          <input type="search" placeholder="Search products, SKU…" value={filters.query}
            onChange={(e) => change('query', e.target.value)} />
        </label>
        <label className="sales-control">
          <span>Category</span>
          <select value={filters.category} onChange={(e) => change('category', e.target.value)}>
            <option value="">All categories</option>
            {filters.category && !categories.includes(filters.category) && <option value={filters.category}>{filters.category} (no longer listed)</option>}
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className="sales-control">
          <span>Stock</span>
          <select value={filters.stock} onChange={(e) => change('stock', e.target.value)}>
            <option value="">All stock levels</option>
            <option value="available">In stock (&gt;{LOW_STOCK_THRESHOLD})</option>
            <option value="low">Low stock</option>
            <option value="out">Out of stock</option>
          </select>
        </label>
        <label className="sales-control">
          <span>Sort by</span>
          <select value={filters.sort} onChange={(e) => change('sort', e.target.value)}>
            <option value="sku">SKU</option>
            <option value="name">Product name</option>
            <option value="priceAsc">Price: low to high</option>
            <option value="priceDesc">Price: high to low</option>
            <option value="stockAsc">Stock: low to high</option>
            <option value="stockDesc">Stock: high to low</option>
          </select>
        </label>
      </div>
      {hasFilters && <div className="sales-reset"><button className="btn btn--ghost btn--sm" type="button" onClick={() => setFilters(EMPTY_FILTERS)}><X size={15} aria-hidden="true" /> Reset filters</button></div>}
      {visible.length ? <div className="sales-table-wrap">
        <table className="sales-table">
          <thead><tr><th scope="col">Product</th><th scope="col">SKU</th><th scope="col">Category</th><th scope="col" className="sales-num">Unit price</th><th scope="col" className="sales-num">Stock</th><th scope="col">Status</th></tr></thead>
          <tbody>{visible.map((p) => {
            const state = stockState(p.stock)
            return <tr key={p.sku}>
              <td><strong>{p.name}</strong></td>
              <td><code>{p.sku}</code></td>
              <td className="sales-muted">{p.category}</td>
              <td className="sales-num">{displayPrice(p.price)}</td>
              <td className="sales-num">{num.format(p.stock)}</td>
              <td><span className={`sales-status sales-${state}`}>{states[state]}</span></td>
            </tr>
          })}</tbody>
        </table>
      </div> : <div className="sales-empty" role="status"><Package size={25} aria-hidden="true" /><h4>{products.length ? 'No matching products' : 'No active products'}</h4><p>{products.length ? 'Try another search or change the filters.' : 'The catalog returned an empty list.'}</p></div>}
      <p className="sales-note">Prices are database unit prices; currency is not specified in the catalog response. Inventory figures reflect the snapshot above.</p>
    </section>
  </>
}

export default function SalesDashboard({ onAuthFailure }) {
  const [requestId, setRequestId] = useState(0)
  const [state, setState] = useState({ kind: 'loading' })
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const authFailure = useRef(onAuthFailure)
  useEffect(() => { authFailure.current = onAuthFailure }, [onAuthFailure])
  useEffect(() => {
    const controller = new AbortController()
    setState({ kind: 'loading' })
    getSalesCatalog({ signal: controller.signal }).then((snapshot) => {
      if (!controller.signal.aborted) setState({ kind: 'ready', snapshot })
    }).catch((error) => {
      if (controller.signal.aborted || error.kind === 'aborted') return
      if (error.kind === 'auth_required' || error.kind === 'forbidden') {
        setState({ kind: 'error', message: 'Your access has been rejected.' })
        authFailure.current?.()
      } else {
        setState({ kind: 'error', message: error.userMessage || 'Unable to load the sales catalog.' })
      }
    })
    return () => controller.abort()
  }, [requestId])
  const refresh = () => setRequestId((id) => id + 1)
  return <div className="sales-page" aria-busy={state.kind === 'loading'}>
    <div className="sales-inner">
      <div className="sales-heading">
        <div><h2>Product catalog</h2><p>{state.kind === 'ready' ? `Snapshot: ${new Date(state.snapshot.asOf).toLocaleString()}` : 'Inventory and unit pricing from Supabase'}</p></div>
        <button type="button" className="btn btn--ghost sales-refresh" onClick={refresh} disabled={state.kind === 'loading'}>
          <RefreshCw size={16} className={state.kind === 'loading' ? 'spin' : ''} aria-hidden="true" /> Refresh
        </button>
      </div>
      {state.kind === 'loading' ? <div className="sales-state" role="status"><RefreshCw size={23} className="spin" /><h3>Loading catalog</h3><p>Retrieving the current active products.</p></div>
        : state.kind === 'error' ? <div className="sales-state sales-error" role="alert"><TriangleAlert size={25} /><h3>Catalog unavailable</h3><p>{state.message}</p><button className="btn btn--primary" type="button" onClick={refresh}>Try again</button></div>
        : <CatalogView snapshot={state.snapshot} filters={filters} setFilters={setFilters} />}
    </div>
  </div>
}
