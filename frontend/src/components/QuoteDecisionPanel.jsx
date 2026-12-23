import { useEffect, useRef, useState } from 'react'
import { RefreshCw, ShieldCheck, TriangleAlert } from 'lucide-react'
import { getQuotationDecisions, decideQuotation } from '../services/api'
import { decisionPayload } from '../utils/quoteDecision'
import { displayDecimal } from '../utils/crm'

const makeLabel = (row) => [row.company || 'Unnamed company', row.product || 'Product not specified', displayDecimal(row.total), row.id.slice(0,8)].join(' · ')
const authError = e => ['auth_required','forbidden'].includes(e.kind)

export default function QuoteDecisionPanel({quotations, onDecisionStart, onDecisionSuccess, onAuthFailure}) {
  const [list,setList] = useState({kind:'loading', rows:[]})
  const [revision,setRevision] = useState(0)
  const [id,setId] = useState('')
  const [choice,setChoice] = useState('')
  const [reason,setReason] = useState('')
  const [confirmed,setConfirmed] = useState(false)
  const [busy,setBusy] = useState(false)
  const [notice,setNotice] = useState(null)
  const lock = useRef(false)
  const mounted = useRef(false)
  const currentAuthFailure = useRef(onAuthFailure)
  useEffect(()=>{ currentAuthFailure.current=onAuthFailure },[onAuthFailure])
  useEffect(()=>{ mounted.current=true; return ()=>{mounted.current=false} },[])
  useEffect(()=>{
    const controller=new AbortController()
    setList({kind:'loading',rows:[]})
    getQuotationDecisions({signal:controller.signal}).then(rows=>{
      if(!controller.signal.aborted) setList({kind:'ready',rows})
    }).catch(e=>{
      if(controller.signal.aborted) return
      if(authError(e)) currentAuthFailure.current?.()
      setList({kind:'error',rows:[]})
    })
    return ()=>controller.abort()
  },[revision])
  const byId=new Map(quotations.map(q=>[q.id,q]))
  const eligible=list.rows.filter(r=>r.status==='draft' && byId.get(r.id)?.status==='draft')
  const selected=eligible.find(r=>r.id===id)
  const history=list.rows.filter(r=>r.status!=='draft')
  let payload
  try { if(selected) payload=decisionPayload(id,choice,reason) } catch { /* invalid form */ }
  const reset=()=>{setId('');setChoice('');setReason('');setConfirmed(false)}
  const reload=()=>{reset();setRevision(n=>n+1)}
  async function submit(e) {
    e.preventDefault()
    if(lock.current || !confirmed || !payload || list.kind!=='ready') return
    lock.current=true
    setBusy(true)
    setNotice(null)
    onDecisionStart()
    try {
      const result=await decideQuotation(payload)
      if(!mounted.current) return
      reset()
      onDecisionSuccess(result.status==='already_decided'?'The identical decision was already recorded.':'Quotation decision recorded.')
    } catch(e) {
      if(!mounted.current) return
      if(authError(e)) currentAuthFailure.current?.()
      setNotice({text:e.status===409?'This quotation is unavailable or has already been decided differently. Reloading history.':'Decision not confirmed. Reloading history; check the recorded status before submitting again.'})
      reload()
    } finally {
      lock.current=false
      if(mounted.current) setBusy(false)
    }
  }
  return <section className="sales-panel crm-create-panel">
    <header className="sales-panel-heading">
      <div><h3><ShieldCheck size={20} aria-hidden="true" /> Human approval</h3><p>Decide CRM-created drafts only. A decision is final; no email is sent.</p></div>
      <button type="button" className="btn btn--ghost" onClick={reload} disabled={busy||list.kind==='loading'}><RefreshCw size={15}/> Reload</button>
    </header>
    {notice && <div role="status" className="crm-create-warning"><TriangleAlert size={18}/><span>{notice.text}</span></div>}
    {list.kind==='loading' ? <p role="status">Loading approval records…</p> : list.kind==='error' ? <div role="alert" className="crm-create-warning"><TriangleAlert size={18}/><span>Approval service unavailable. Check the quotation decision workflow, then reload.</span></div> : <>
      {eligible.length ? <form onSubmit={submit}>
        <div className="crm-create-fields">
          <label className="crm-create-field crm-quote-lead"><span>Draft quotation *</span><select required value={id} disabled={busy} onChange={e=>{setId(e.target.value);setChoice('');setReason('');setConfirmed(false)}}><option value="">Choose a draft</option>{eligible.map(r=><option key={r.id} value={r.id}>{makeLabel(byId.get(r.id))}</option>)}</select></label>
          <label className="crm-create-field"><span>Decision *</span><select required value={choice} disabled={!selected||busy} onChange={e=>{setChoice(e.target.value);setConfirmed(false)}}><option value="">Choose a decision</option><option value="approved">Approve</option><option value="rejected">Reject</option></select></label>
          <label className="crm-create-field crm-quote-lead"><span>Reason * (up to 500 characters)</span><textarea required rows={3} maxLength={500} value={reason} disabled={!selected||busy} onChange={e=>{setReason(e.target.value);setConfirmed(false)}} placeholder="Explain why you approve or reject this quotation"/></label>
        </div>
        {payload && <label className="crm-decision-confirm"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/><span>I reviewed this quotation and confirm the final {choice==='approved'?'approval':'rejection'}.</span></label>}
        <div className="crm-create-actions"><button type="submit" className="btn btn--primary" disabled={busy||!payload||!confirmed}>{busy?'Recording decision…':choice==='approved'?'Approve quotation':choice==='rejected'?'Reject quotation':'Record decision'}</button></div>
      </form> : <p className="sales-note">No eligible CRM draft is awaiting a decision. Create a draft above or refresh the CRM snapshot.</p>}
      <div className="crm-decision-history"><h4>Decision history</h4>
        {history.length ? <div className="crm-decision-history-list">{history.map(r=><article key={r.id} className="crm-decision-record">
          <div className="crm-decision-record-title"><strong>{byId.has(r.id)?makeLabel(byId.get(r.id)):r.id}</strong><span className={'crm-status '+(r.status==='approved'?'crm-good':'crm-bad')}>{r.status==='approved'?'Approved':'Rejected'}</span></div>
          <p>{r.decision_reason}</p><small>{new Date(r.decided_at).toLocaleString()} · CRM approval role</small>
        </article>)}</div> : <p className="sales-note">No recorded CRM decisions yet.</p>}
      </div>
    </>}
  </section>
}
