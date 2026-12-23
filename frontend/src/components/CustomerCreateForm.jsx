import { useState } from 'react'
import { Plus, RefreshCw, TriangleAlert } from 'lucide-react'

export default function CustomerCreateForm({action, onRefresh}) {
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const retry = action.phase === 'retry'
  const sending = action.phase === 'sending'
  const locked = retry || sending
  function submit(event) {
    event.preventDefault()
    setConfirmDiscard(false)
    action.submit()
  }
  return <section className="sales-panel crm-create-panel" aria-labelledby="crm-create-heading">
    <div className="sales-panel-heading">
      <div><h3 id="crm-create-heading">Add customer</h3>
        <p>Create a development customer. Contact details are not collected in this version.</p></div>
    </div>
    <form onSubmit={submit} aria-busy={sending}>
      <div className="crm-create-fields">
        <label className="crm-create-field">
          <span>Customer name <span className="crm-required">*</span></span>
          <input name="fullName" type="text" value={action.draft.fullName}
            required maxLength={120} autoComplete="off" readOnly={locked}
            placeholder="Enter full name" onChange={event => action.edit('fullName',event.target.value)} />
        </label>
        <label className="crm-create-field">
          <span>Company name <span className="crm-optional">(optional)</span></span>
          <input name="companyName" type="text" value={action.draft.companyName}
            maxLength={160} autoComplete="off" readOnly={locked}
            placeholder="Enter company name" onChange={event => action.edit('companyName',event.target.value)} />
        </label>
      </div>
      {action.message && !sending && <div className="crm-create-warning" role="alert">
        <TriangleAlert size={18} aria-hidden="true" />
        <div><strong>{action.message}</strong>{retry && <p>Retry uses the same request ID and details. If you leave or reload the app, check the customer list before starting a new request.</p>}</div>
      </div>}
      {retry && confirmDiscard ? <div className="crm-discard-confirm" role="group" aria-label="Confirm discarding request">
        <p>The customer may already exist. Discarding loses the retry ID. We will refresh the list, but you must verify before creating another customer.</p>
        <div className="crm-create-actions">
          <button className="btn btn--ghost" type="button" onClick={() => setConfirmDiscard(false)}>Keep request</button>
          <button className="btn btn--ghost" type="button" onClick={action.discardPending}>Discard request</button>
        </div>
      </div> : <div className="crm-create-actions">
        {retry ? <>
          <button type="button" className="btn btn--ghost" onClick={onRefresh}><RefreshCw size={16} aria-hidden="true" /> Check list</button>
          <button type="button" className="btn btn--ghost" onClick={() => setConfirmDiscard(true)}>Discard request</button>
        </> : <button type="button" className="btn btn--ghost" onClick={action.dismiss} disabled={sending}>Cancel</button>}
        <button type="submit" className="btn btn--primary" disabled={sending}>
          {sending ? <RefreshCw size={17} className="spin" aria-hidden="true" /> : <Plus size={17} aria-hidden="true" />}
          {sending ? 'Saving customer…' : retry ? 'Retry same request' : 'Create customer'}
        </button>
      </div>}
    </form>
  </section>
}
