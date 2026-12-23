import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Plus, RefreshCw, Search, TriangleAlert, UserRound, X } from 'lucide-react'
import { getCRM } from '../services/api'
import CustomerCreateForm from './CustomerCreateForm'
import LeadCreateForm from './LeadCreateForm'
import QuoteCreateForm from './QuoteCreateForm'
import QuoteDecisionPanel from './QuoteDecisionPanel'
import FollowupManagementPanel from './FollowupManagementPanel'
import { customerActivity, displayDecimal, selectCRM, statusCounts, statusesOf } from '../utils/crm'

const labels = { customers: 'Customers', leads: 'Sales leads', quotations: 'Quotations', followups: 'Follow-ups' }
const names = { customers: 'customers', leads: 'leads', quotations: 'quotations', followups: 'follow-ups' }
const num = new Intl.NumberFormat()
const emptyFilters = { query: '', status: '' }
const show = value => value === null ? '—' : value
const count = value => value === null ? '—' : num.format(value)
const date = value => value === null ? '—' : new Date(value).toLocaleDateString()
const time = value => value === null ? '—' : new Date(value).toLocaleString()
const label = value => value.replace(/[_-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
const percentage = value => value === null ? '—' : displayDecimal(value) + '%'

function Badge({ value }) {
  const tone = ['approved','completed','qualified','sent'].includes(value) ? 'crm-good'
    : ['rejected','lost','cancelled','failed'].includes(value) ? 'crm-bad'
    : ['pending','interested','draft','drafted','new'].includes(value) ? 'crm-warn' : ''
  return <span className={'crm-status ' + tone}>{label(value)}</span>
}
function ID({ value }) {
  return value === null ? '—' : <code className="crm-id" title={value}>{value.length > 12 ? value.slice(0, 8) + '…' : value}</code>
}
function EntityName({ company, product }) {
  return <div className="crm-cell-stack"><strong>{show(company)}</strong>
    {product !== undefined && <span>{show(product)}</span>}</div>
}

function RecordsTable({ section, rows, activity }) {
  const heads = {
    customers: ['Customer', 'Company', 'Leads', 'Quotations', 'Follow-ups'],
    leads: ['Company / product', 'SKU', 'Quantity', 'Budget', 'Lead score', 'Status', 'Created'],
    quotations: ['Quotation', 'Company / product', 'Quantity', 'Discount', 'GST', 'Final total', 'Status', 'Created', 'Decided'],
    followups: ['Company', 'Channel', 'Scheduled', 'Status', 'Completed', 'Quotation'],
  }[section]
  return <div className="sales-table-wrap" role="region" aria-label={labels[section] + ' records'} tabIndex={0}>
    <table className="sales-table crm-table" aria-label={labels[section]}>
      <thead><tr>{heads.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>{rows.map(r => {
        if (section === 'customers') {
          const a = activity.get(r.id)
          return <tr key={r.id}><td><strong>{show(r.name)}</strong></td><td>{show(r.company)}</td>
            <td>{num.format(a.leads)}</td><td>{num.format(a.quotations)}</td><td>{num.format(a.followups)}</td></tr>
        }
        if (section === 'leads') return <tr key={r.id}><td><EntityName company={r.company} product={r.product} /></td>
          <td><code>{show(r.sku)}</code></td><td>{count(r.quantity)}</td><td className="crm-number">{displayDecimal(r.budget)}</td>
          <td>{r.score === null ? 'Not scored' : num.format(r.score)}</td><td><Badge value={r.status} /></td><td>{date(r.createdAt)}</td></tr>
        if (section === 'quotations') return <tr key={r.id}><td><ID value={r.id} /></td><td><EntityName company={r.company} product={r.product} /></td>
          <td>{count(r.quantity)}</td><td>{percentage(r.discount)}</td><td>{percentage(r.gst)}</td>
          <td className="crm-number">{displayDecimal(r.total)}</td><td><Badge value={r.status} /></td>
          <td>{date(r.createdAt)}</td><td>{date(r.decidedAt)}</td></tr>
        return <tr key={r.id}><td><EntityName company={r.company} /></td><td>{label(r.channel)}</td>
          <td>{time(r.scheduledAt)}</td><td><Badge value={r.status} /></td><td>{time(r.completedAt)}</td><td><ID value={r.quotationId} /></td></tr>
      })}</tbody>
    </table>
  </div>
}

function CRMRecords({ section, snapshot }) {
  const rows = snapshot[section]
  // Each section has its own filters. Switching sections does not fetch again.
  const [filtersBySection, setFiltersBySection] = useState({})
  const filters = filtersBySection[section] || emptyFilters
  const change = (key, value) => setFiltersBySection(current => ({
    ...current, [section]: { ...(current[section] || emptyFilters), [key]: value },
  }))
  const statuses = useMemo(() => statusesOf(rows), [rows])
  const counts = useMemo(() => statusCounts(rows), [rows])
  const visible = useMemo(() => selectCRM(rows, filters), [rows, filters])
  const activity = useMemo(() => customerActivity(snapshot), [snapshot])
  const cards = section === 'customers' ? [
    ['Customers', snapshot.customers.length], ['Related leads', snapshot.leads.length],
    ['Related quotations', snapshot.quotations.length], ['Related follow-ups', snapshot.followups.length],
  ] : [['All ' + names[section], rows.length], ...counts.map(([status, total]) => [label(status), total])]
  return <>
    <div className="sales-scope"><strong>{section === 'customers' ? 'Development data · Customer creation enabled' : section === 'leads' ? 'Development data · Lead creation enabled' : section === 'quotations' ? 'Development data · Draft creation and approval enabled' : 'Development data · Manual follow-up management enabled'}</strong><span>{snapshot.scope}</span></div>
    <div className="crm-metrics">
      {cards.map(([name, value], index) => <article className="sales-metric" key={index}>
        <div><span>{name}</span><strong>{num.format(value)}</strong></div>
      </article>)}
    </div>
    <section className="sales-panel">
      <header className="sales-panel-heading">
        <div><h3>{labels[section]}</h3>
          <p>{section === 'customers' ? 'Related activity within the current CRM snapshot' : 'Records from the current CRM snapshot'}</p></div>
        <span className="sales-count" role="status">{num.format(visible.length)} of {num.format(rows.length)} {names[section]}</span>
      </header>
      <div className="crm-filters">
        <label className="sales-search">
          <span className="sr-only">Search {names[section]}</span><Search size={18} aria-hidden="true" />
          <input type="search" value={filters.query} onChange={e => change('query', e.target.value)}
            placeholder={section === 'customers' ? 'Search name or company…' : section === 'followups' ? 'Search company, channel…' : 'Search company, product or ID…'} />
        </label>
        {section !== 'customers' && <label className="sales-control"><span>Status</span>
          <select value={filters.status} onChange={e => change('status', e.target.value)}>
            <option value="">All statuses</option>
            {filters.status && !statuses.includes(filters.status) && <option value={filters.status}>{label(filters.status)} (no longer listed)</option>}
            {statuses.map(s => <option key={s} value={s}>{label(s)}</option>)}
          </select></label>}
        {(filters.query || filters.status) && <button className="btn btn--ghost" type="button" onClick={() => setFiltersBySection(current => ({...current, [section]: emptyFilters}))}>
          <X size={16} aria-hidden="true" /> Reset
        </button>}
      </div>
      {visible.length ? <RecordsTable section={section} rows={visible} activity={activity} /> :
        <div className="sales-empty" role="status"><UserRound size={25} aria-hidden="true" />
          <h4>{rows.length ? 'No matching records' : 'No ' + names[section]}</h4>
          <p>{rows.length ? 'Change the search or status filter.' : 'The CRM returned an empty list.'}</p></div>}
      <p className="sales-note">{section === 'quotations' ? 'Final totals are quotation amounts, not recognized revenue. Currency is not specified in this response. Only CRM-created drafts can be decided in the approval panel.' :
        section === 'leads' ? 'Budget currency is not specified. Missing scores are not treated as zero.' :
        section === 'customers' ? 'Only scoped customer records and their related activity are shown.' : 'Scheduled and completed times use your browser’s local timezone. No follow-up messages are sent from this page.'}</p>
    </section>
  </>
}

export default function CRMPanel({ section, onAuthFailure, customerCreate, leadCreate, quoteCreate }) {
  const [requestId, setRequestId] = useState(0)
  const [decisionMessage, setDecisionMessage] = useState('')
  const [followupMessage, setFollowupMessage] = useState('')
  const [state, setState] = useState({kind:'loading'})
  const authFailure = useRef(onAuthFailure)
  const page = useRef(null)
  useEffect(() => { authFailure.current = onAuthFailure }, [onAuthFailure])
  useEffect(() => { if (page.current) page.current.scrollTop = 0 }, [section])
  useEffect(() => {
    const controller = new AbortController()
    setState({kind:'loading'})
    getCRM({signal:controller.signal}).then(snapshot => {
      if (!controller.signal.aborted) setState({kind:'ready', snapshot})
    }).catch(error => {
      if (controller.signal.aborted || error.kind === 'aborted') return
      if (error.kind === 'auth_required' || error.kind === 'forbidden') {
        setState({kind:'error', message:'Your access has been rejected.'})
        authFailure.current?.()
      } else setState({kind:'error', message:error.userMessage || 'Unable to load CRM records.'})
    })
    return () => controller.abort()
  }, [requestId, customerCreate.revision, leadCreate.revision, quoteCreate.revision])
  const refresh = () => setRequestId(id => id + 1)
  return <div ref={page} className="sales-page" aria-busy={state.kind === 'loading'}>
    <div className="sales-inner">
      <div className="sales-heading"><div><h2>{labels[section]}</h2>
        <p>{state.kind === 'ready' ? 'Snapshot: ' + time(state.snapshot.asOf) : 'CRM records from Supabase'}</p></div>
        <div className="crm-heading-actions">
          <button type="button" className="btn btn--ghost sales-refresh" onClick={refresh} disabled={state.kind === 'loading'}>
            <RefreshCw size={16} className={state.kind === 'loading' ? 'spin' : ''} aria-hidden="true" /> Refresh</button>
          {section === 'customers' && !customerCreate.open && <button type="button" className="btn btn--primary" onClick={customerCreate.start} disabled={state.kind !== 'ready'}>
            <Plus size={17} aria-hidden="true" /> Add customer</button>}
          {section === 'leads' && !leadCreate.open && <button type="button" className="btn btn--primary" onClick={leadCreate.start} disabled={state.kind !== 'ready'}><Plus size={17} aria-hidden="true" /> Add lead</button>}
          {section === 'quotations' && !quoteCreate.open && <button type="button" className="btn btn--primary" onClick={quoteCreate.start} disabled={state.kind !== 'ready'}><Plus size={17} aria-hidden="true" /> Create quotation</button>}
        </div>
      </div>
      {section === 'quotations' && quoteCreate.open && <QuoteCreateForm action={quoteCreate} onRefresh={refresh} leads={state.kind === 'ready' ? state.snapshot.leads : []} onAuthFailure={onAuthFailure} />}
      {section === 'quotations' && !quoteCreate.open && quoteCreate.message && <div className={quoteCreate.phase === 'success' ? 'crm-create-success' : 'crm-create-warning'} role="status">{quoteCreate.phase === 'success' ? <Check size={19} aria-hidden="true" /> : <TriangleAlert size={19} aria-hidden="true" />}<span>{quoteCreate.message}</span></div>}
      {section === 'leads' && leadCreate.open && <LeadCreateForm action={leadCreate} onRefresh={refresh} customers={state.kind === 'ready' ? state.snapshot.customers : []} onAuthFailure={onAuthFailure} />}
      {section === 'leads' && !leadCreate.open && leadCreate.message && <div className={leadCreate.phase === 'success' ? 'crm-create-success' : 'crm-create-warning'} role="status">{leadCreate.phase === 'success' ? <Check size={19} aria-hidden="true" /> : <TriangleAlert size={19} aria-hidden="true" />}<span>{leadCreate.message}</span></div>}
      {section === 'customers' && customerCreate.open && <CustomerCreateForm action={customerCreate} onRefresh={refresh} />}
      {section === 'customers' && !customerCreate.open && customerCreate.message && <div className={customerCreate.phase === 'success' ? 'crm-create-success' : 'crm-create-warning'} role="status">
        {customerCreate.phase === 'success' ? <Check size={19} aria-hidden="true" /> : <TriangleAlert size={19} aria-hidden="true" />}
        <span>{customerCreate.message}</span>
      </div>}
      {section === 'quotations' && decisionMessage && <div className="crm-create-success" role="status"><Check size={19} aria-hidden="true"/><span>{decisionMessage}</span></div>}
      {section === 'quotations' && state.kind === 'ready' && <QuoteDecisionPanel quotations={state.snapshot.quotations} onDecisionStart={()=>setDecisionMessage('')} onDecisionSuccess={message=>{setDecisionMessage(message);refresh()}} onAuthFailure={onAuthFailure} />}
      {section === 'followups' && followupMessage && <div className="crm-create-success" role="status"><Check size={19} aria-hidden="true"/><span>{followupMessage}</span></div>}
      {section === 'followups' && state.kind === 'ready' && <FollowupManagementPanel snapshot={state.snapshot} onStart={()=>setFollowupMessage('')} onSuccess={message=>{setFollowupMessage(message);refresh()}} onAuthFailure={onAuthFailure} />}
      {state.kind === 'loading' ? <div className="sales-state" role="status"><RefreshCw size={23} className="spin" aria-hidden="true" /><h3>Loading CRM</h3><p>Retrieving customer and sales records.</p></div> :
        state.kind === 'error' ? <div className="sales-state sales-error" role="alert"><TriangleAlert size={25} aria-hidden="true" /><h3>CRM unavailable</h3><p>{state.message}</p><button type="button" className="btn btn--primary" onClick={refresh}>Try again</button></div> :
        <CRMRecords section={section} snapshot={state.snapshot} />}
    </div>
  </div>
}
