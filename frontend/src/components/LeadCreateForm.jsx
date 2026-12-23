import {useEffect, useRef, useState} from 'react'
import {Plus, RefreshCw, TriangleAlert} from 'lucide-react'
import {getSalesCatalog} from '../services/api'

export default function LeadCreateForm({action, customers, onRefresh, onAuthFailure}) {
  const [catalog, setCatalog] = useState({kind:'loading'})
  const [loadId, setLoadId] = useState(0)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const auth = useRef(onAuthFailure)
  useEffect(() => {auth.current=onAuthFailure},[onAuthFailure])
  useEffect(() => {
    const controller=new AbortController()
    setCatalog({kind:'loading'})
    getSalesCatalog({signal:controller.signal}).then(data => {
      if (!controller.signal.aborted) setCatalog({kind:'ready',products:data.products})
    }).catch(error => {
      if (controller.signal.aborted) return
      setCatalog({kind:'error',message:error.userMessage || 'Unable to load products.'})
      if (['auth_required','forbidden'].includes(error.kind)) auth.current?.()
    })
    return () => controller.abort()
  },[loadId])
  const products = catalog.products || []
  const retry = action.phase === 'retry'
  const sending = action.phase === 'sending'
  const locked = retry || sending
  const customerAvailable = customers.some(c => c.id === action.draft.customerId)
  const productAvailable = products.some(p => p.sku === action.draft.sku)
  const canSubmit = !sending && (retry || (catalog.kind === 'ready' && customerAvailable && productAvailable))
  function submit(event) {
    event.preventDefault()
    if (!canSubmit) return
    setConfirmDiscard(false)
    action.submit()
  }
  return <section className="sales-panel crm-create-panel" aria-labelledby="lead-create-heading">
    <div className="sales-panel-heading"><div><h3 id="lead-create-heading">Add lead</h3><p>New development lead. Stock is not reserved and no quotation is created.</p></div></div>
    <form onSubmit={submit} aria-busy={sending}>
      <div className="crm-create-fields">
        <label className="crm-create-field"><span>Customer <span className="crm-required">*</span></span>
          <select required value={action.draft.customerId} disabled={locked || !customers.length} onChange={e=>action.edit('customerId',e.target.value)}>
            <option value="">Choose customer</option>
            {action.draft.customerId && !customerAvailable && <option value={action.draft.customerId}>Previously selected customer</option>}
            {customers.map(c=><option value={c.id} key={c.id}>{[c.name,c.company].filter(Boolean).join(' · ') || c.id}</option>)}
          </select>
        </label>
        <label className="crm-create-field"><span>Product <span className="crm-required">*</span></span>
          <select required value={action.draft.sku} disabled={locked || catalog.kind !== 'ready'} onChange={e=>action.edit('sku',e.target.value)}>
            <option value="">{catalog.kind === 'loading' ? 'Loading products…' : 'Choose product'}</option>
            {action.draft.sku && !productAvailable && <option value={action.draft.sku}>{action.draft.sku} (previous selection)</option>}
            {products.map(p=><option value={p.sku} key={p.sku}>{p.name} · {p.sku}</option>)}
          </select>
        </label>
        <label className="crm-create-field"><span>Quantity <span className="crm-required">*</span></span>
          <input type="number" required min="1" max="10000" step="1" value={action.draft.quantity} readOnly={locked} onChange={e=>action.edit('quantity',e.target.value)} />
        </label>
        <label className="crm-create-field"><span>Budget <span className="crm-optional">(optional)</span></span>
          <input type="text" inputMode="decimal" maxLength={15} value={action.draft.budget} readOnly={locked} placeholder="Enter amount" onChange={e=>action.edit('budget',e.target.value)} />
        </label>
      </div>
      {!retry && catalog.kind === 'error' && <div className="crm-create-warning" role="alert"><TriangleAlert size={18}/><div>{catalog.message}<p><button className="btn btn--ghost" type="button" onClick={()=>setLoadId(n=>n+1)}>Reload products</button></p></div></div>}
      {!retry && catalog.kind === 'ready' && (!products.length || !customers.length) && <p className="sales-note">An active product and a visible customer are required.</p>}
      {action.message && !sending && <div className="crm-create-warning" role="alert"><TriangleAlert size={18} aria-hidden="true"/><div><strong>{action.message}</strong>{retry && <p>Retry uses the same request ID and details. If you reload or sign out, check the lead list before starting a new request.</p>}</div></div>}
      {retry && confirmDiscard ? <div className="crm-discard-confirm" role="group" aria-label="Confirm discarding request">
        <p>The lead may already exist. Discarding loses its request ID; check the refreshed list before creating another lead.</p>
        <div className="crm-create-actions"><button type="button" className="btn btn--ghost" onClick={()=>setConfirmDiscard(false)}>Keep request</button><button type="button" className="btn btn--ghost" onClick={action.discardPending}>Discard request</button></div>
      </div> : <div className="crm-create-actions">
        {retry ? <><button type="button" className="btn btn--ghost" onClick={onRefresh}><RefreshCw size={16}/> Check list</button><button type="button" className="btn btn--ghost" onClick={()=>setConfirmDiscard(true)}>Discard request</button></> : <button type="button" className="btn btn--ghost" onClick={action.dismiss} disabled={sending}>Cancel</button>}
        <button type="submit" className="btn btn--primary" disabled={!canSubmit}>{sending ? <RefreshCw size={17} className="spin"/> : <Plus size={17}/>} {sending ? 'Saving lead…' : retry ? 'Retry same request' : 'Create lead'}</button>
      </div>}
    </form>
  </section>
}
