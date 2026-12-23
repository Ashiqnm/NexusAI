import { useEffect, useRef, useState } from 'react'
import {
  UserRound, Package, FileText, Headset, ChartColumn,
  RefreshCw, TriangleAlert, Clock, Check,
} from 'lucide-react'
import { getDashboard } from '../services/api'
import { titleCase, total } from '../utils/dashboard'
import './BusinessDashboard.css'
import BusinessInsightsPanel from './BusinessInsightsPanel'

const number = new Intl.NumberFormat()
const format = (value) => number.format(value)
const sumRows = (rows) => rows.reduce((sum, row) => sum + row.count, 0)
const priorityClass = (value) =>
  ['high', 'urgent', 'critical'].includes(value.toLowerCase()) ? 'bi-danger' :
    value.toLowerCase() === 'medium' ? 'bi-warning' : ''

function Metric({ icon: Icon, label, value, detail, tone = '' }) {
  return (
    <article className={`bi-metric ${tone}`}>
      <div className="bi-metric-top"><span>{label}</span><span className="bi-metric-icon"><Icon size={19} aria-hidden="true" /></span></div>
      <strong className="bi-metric-value">{format(value)}</strong>
      <span className="bi-metric-detail">{detail}</span>
    </article>
  )
}
function Panel({ title, subtitle, children, className = '' }) {
  return (
    <section className={`bi-panel ${className}`}>
      <header className="bi-panel-head">
        <h3>{title}</h3>
        {subtitle && <p>{subtitle}</p>}
      </header>
      {children}
    </section>
  )
}
function Bars({ values }) {
  const entries = Object.entries(values).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  const sum = total(values)
  if (!entries.length) return <p className="bi-empty">No records reported.</p>
  return (
    <ul className="bi-bars">
      {entries.map(([status, count]) => (
        <li key={status}>
          <div className="bi-bar-label"><span>{titleCase(status)}</span><strong>{format(count)}</strong></div>
          <div className="bi-bar-track" aria-hidden="true"><div className="bi-bar-fill" style={{ width: `${sum ? (count / sum) * 100 : 0}%` }} /></div>
        </li>
      ))}
    </ul>
  )
}
function StatusList({ values }) {
  const entries = Object.entries(values)
  if (!entries.length) return <p className="bi-empty">No records reported.</p>
  return <ul className="bi-status-list">{entries.map(([status, count]) => (
    <li key={status}><span>{titleCase(status)}</span><strong>{format(count)}</strong></li>
  ))}</ul>
}
function groupCounts(rows) {
  return Object.fromEntries([...rows.reduce((map, row) => map.set(row.status, (map.get(row.status) || 0) + row.count), new Map())])
}
function Snapshot({ metrics: m }) {
  const leadTotal = total(m.leads)
  const quotationTotal = sumRows(m.quotations)
  const openTickets = m.tickets.filter((t) => t.status.toLowerCase() === 'open').reduce((sum, t) => sum + t.count, 0)
  return (
    <>
      <div className="bi-scope"><span className="bi-scope-tag">Development data</span><span>{m.scope}</span></div>
      <div className="bi-kpis">
        <Metric icon={UserRound} label="Customers" value={m.customers} detail="Customer records" />
        <Metric icon={ChartColumn} label="Sales leads" value={leadTotal} detail="Across all statuses" />
        <Metric icon={FileText} label="Quotations" value={quotationTotal} detail="All quotation records" />
        <Metric icon={Package} label="Products" value={m.inventory.total_products} detail={`${format(m.inventory.active_products)} active`} />
        <Metric icon={Headset} label="Open tickets" value={openTickets} detail={`${format(sumRows(m.tickets))} tickets in snapshot`} tone={openTickets ? 'bi-warning' : ''} />
        <Metric icon={Clock} label="Overdue orders" value={m.overdueOrders} detail={`${format(total(m.orders))} total orders`} tone={m.overdueOrders ? 'bi-warning' : ''} />
      </div>
      <div className="bi-grid">
        <Panel title="Sales pipeline" subtitle={`${format(leadTotal)} leads by current status`}><Bars values={m.leads} /></Panel>
        <Panel title="Order status" subtitle={`${format(total(m.orders))} orders by current status`}><Bars values={m.orders} /></Panel>
        <Panel title="Inventory alerts" subtitle={`Low-stock threshold: ${format(m.inventory.low_stock_threshold)} units`} className="bi-wide">
          <div className="bi-alert-summary">
            <div className="bi-alert-stat bi-danger"><span>Out of stock</span><strong>{format(m.inventory.out_of_stock)}</strong></div>
            <div className="bi-alert-stat bi-warning"><span>Low stock</span><strong>{format(m.inventory.low_stock)}</strong></div>
          </div>
          {m.stockAlerts.length ? <div className="bi-table-wrap"><table className="bi-table">
            <thead><tr><th scope="col">Product</th><th scope="col">SKU</th><th scope="col">Stock</th><th scope="col">Status</th></tr></thead>
            <tbody>{m.stockAlerts.map((p, i) => <tr key={`${p.sku}-${i}`}>
              <td>{p.name}</td><td><code>{p.sku}</code></td><td>{format(p.quantity)}</td>
              <td><span className={`bi-status ${p.quantity === 0 ? 'bi-danger' : 'bi-warning'}`}>{p.quantity === 0 ? 'Out of stock' : 'Low stock'}</span></td>
            </tr>)}</tbody>
          </table></div> : <p className="bi-empty"><Check size={17} /> No stock alerts reported.</p>}
        </Panel>
        <Panel title="Quotation status" subtitle="Counts, not recognized revenue"><StatusList values={groupCounts(m.quotations)} /></Panel>
        <Panel title="Follow-up status" subtitle={`${format(total(m.followups))} follow-ups`}><StatusList values={m.followups} /></Panel>
        <Panel title="Support tickets" subtitle="Grouped by status, category and priority" className="bi-wide">
          {m.tickets.length ? <div className="bi-table-wrap"><table className="bi-table"><thead><tr>
            <th scope="col">Category</th><th scope="col">Priority</th><th scope="col">Status</th><th scope="col">Count</th>
          </tr></thead><tbody>{m.tickets.map((t, i) => <tr key={`${t.category}-${t.priority}-${t.status}-${i}`}>
            <td>{titleCase(t.category)}</td><td><span className={`bi-status ${priorityClass(t.priority)}`}>{titleCase(t.priority)}</span></td>
            <td>{titleCase(t.status)}</td><td>{format(t.count)}</td>
          </tr>)}</tbody></table></div> : <p className="bi-empty">No tickets reported.</p>}
        </Panel>
      </div>
      <div className="bi-footnote"><TriangleAlert size={16} aria-hidden="true" /> {m.revenueAvailable ? 'Revenue amounts are not included in this dashboard response.' : 'Revenue unavailable. Quotation counts are not sales revenue.'}</div>
    </>
  )
}
export default function BusinessDashboard({ onAuthFailure }) {
  const [requestId, setRequestId] = useState(0)
  const [state, setState] = useState({ kind: 'loading' })
  const authFailure = useRef(onAuthFailure)
  useEffect(() => { authFailure.current = onAuthFailure }, [onAuthFailure])
  useEffect(() => {
    const controller = new AbortController()
    setState({ kind: 'loading' })
    getDashboard({ signal: controller.signal }).then((metrics) => {
      if (!controller.signal.aborted) setState({ kind: 'ready', metrics })
    }).catch((error) => {
      if (controller.signal.aborted || error.kind === 'aborted') return
      if (error.kind === 'auth_required' || error.kind === 'forbidden') {
        setState({ kind: 'error', message: 'Your access has been rejected.' })
        authFailure.current?.()
      } else {
        setState({ kind: 'error', message: error.userMessage || 'Unable to load business metrics.' })
      }
    })
    return () => controller.abort()
  }, [requestId])
  const refresh = () => setRequestId((id) => id + 1)
  return (
    <div className="bi-page" aria-busy={state.kind === 'loading'}>
      <div className="bi-inner">
        <div className="bi-heading">
          <div>
            <h2>Business overview</h2>
            <p>{state.kind === 'ready' ? `Snapshot: ${new Date(state.metrics.asOf).toLocaleString()}` : 'Business metrics from Supabase'}</p>
          </div>
          <button className="btn btn--ghost bi-refresh" type="button" disabled={state.kind === 'loading'} onClick={refresh}>
            <RefreshCw size={16} className={state.kind === 'loading' ? 'spin' : ''} aria-hidden="true" /> Refresh
          </button>
        </div>
        {state.kind === 'loading' ? (
          <div className="bi-state" role="status"><RefreshCw size={24} className="spin" /><h3>Loading business metrics</h3><p>Retrieving the current snapshot.</p></div>
        ) : state.kind === 'error' ? (
          <div className="bi-state bi-error" role="alert"><TriangleAlert size={26} /><h3>Dashboard unavailable</h3><p>{state.message}</p><button type="button" className="btn btn--primary" onClick={refresh}>Try again</button></div>
        ) : <> <BusinessInsightsPanel key={state.metrics.asOf} onAuthFailure={onAuthFailure}/><Snapshot metrics={state.metrics} /></>}
      </div>
    </div>
  )
}
