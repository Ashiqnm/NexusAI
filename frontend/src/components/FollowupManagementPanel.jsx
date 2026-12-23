import {useEffect,useRef,useState} from 'react'
import {Clock,RefreshCw,TriangleAlert} from 'lucide-react'
import {getFollowupManagement,scheduleFollowup,resolveFollowup} from '../services/api'
import {eligibleFollowupQuotes,schedulePayload,resolvePayload} from '../utils/followupManagement'
import {displayDecimal} from '../utils/crm'
const localTime=v=>new Date(v).toLocaleString()
const label=v=>v.charAt(0).toUpperCase()+v.slice(1)
const quoteLabel=q=>[q.company||'Company not specified',q.product||'Product not specified',displayDecimal(q.total),q.id.slice(0,8)].join(' · ')
const authError=e=>['auth_required','forbidden'].includes(e.kind)

export default function FollowupManagementPanel({snapshot,onStart,onSuccess,onAuthFailure}) {
  const [state,setState]=useState({kind:'loading'})
  const [revision,setRevision]=useState(0)
  const [quote,setQuote]=useState('')
  const [date,setDate]=useState('')
  const [channel,setChannel]=useState('phone')
  const [target,setTarget]=useState('')
  const [outcome,setOutcome]=useState('')
  const [confirmed,setConfirmed]=useState(false)
  const [busy,setBusy]=useState(false)
  const [notice,setNotice]=useState('')
  const lock=useRef(false),mounted=useRef(false),auth=useRef(onAuthFailure)
  useEffect(()=>{auth.current=onAuthFailure},[onAuthFailure])
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[])
  useEffect(()=>{
    const controller=new AbortController()
    setState({kind:'loading'})
    getFollowupManagement({signal:controller.signal}).then(data=>{
      if(!controller.signal.aborted)setState({kind:'ready',data})
    }).catch(e=>{
      if(controller.signal.aborted)return
      if(authError(e))auth.current?.()
      setState({kind:'error'})
    })
    return()=>controller.abort()
  },[revision])
  const ready=state.kind==='ready'
  const options=ready?eligibleFollowupQuotes(snapshot,state.data):[]
  const rows=ready?state.data.followups:[]
  const pending=rows.filter(r=>r.status==='pending')
  const byQuote=new Map(snapshot.quotations.map(q=>[q.id,q]))
  const title=r=>byQuote.has(r.quotation_id)?quoteLabel(byQuote.get(r.quotation_id)):r.quotation_id
  let schedule,resolve,dateError=''
  try{if(options.some(q=>q.id===quote)&&date)schedule=schedulePayload(quote,date,channel)}
  catch(e){dateError=e.message}
  try{if(pending.some(r=>r.id===target)&&outcome)resolve=resolvePayload(target,outcome)}catch{}
  function reset(){setQuote('');setDate('');setTarget('');setOutcome('');setConfirmed(false)}
  function reload(){reset();setRevision(n=>n+1)}
  async function submit(e,mode){
    e.preventDefault()
    if(lock.current||!ready||(mode==='schedule'?!schedule:!resolve||!confirmed))return
    lock.current=true;setBusy(true);setNotice('');onStart()
    try{
      const result=mode==='schedule'?await scheduleFollowup(schedule):await resolveFollowup(resolve)
      if(!mounted.current)return
      reset()
      onSuccess(result.status==='already_scheduled'||result.status==='already_resolved'?'The identical follow-up request was already recorded.':mode==='schedule'?'Follow-up scheduled. No message was sent.':'Follow-up '+result.followup.status+'.')
    }catch(e){
      if(!mounted.current)return
      if(authError(e))auth.current?.()
      setNotice(e.status===409?'Follow-up unavailable or already recorded differently. Reloading records.':'Action could not be confirmed. Reloading records; check the actual status before resubmitting.')
      reload()
    }finally{lock.current=false;if(mounted.current)setBusy(false)}
  }
  return <section className="sales-panel crm-create-panel">
    <header className="sales-panel-heading"><div><h3><Clock size={20} aria-hidden="true"/> Manage follow-ups</h3><p>Manual tasks for approved CRM quotations. No messages or reminders are sent automatically.</p></div><button className="btn btn--ghost" type="button" onClick={reload} disabled={busy||state.kind==='loading'}><RefreshCw size={15}/> Reload</button></header>
    {notice&&<div className="crm-create-warning" role="alert"><TriangleAlert size={18}/><span>{notice}</span></div>}
    {state.kind==='loading'?<p role="status">Loading follow-up management…</p>:state.kind==='error'?<div role="alert" className="crm-create-warning">Follow-up management unavailable. Check the new n8n workflow and reload.</div>:<>
      <div className="crm-followup-metrics"><div><span>Pending</span><strong>{pending.length}</strong></div><div><span>Overdue</span><strong>{pending.filter(f=>Date.parse(f.scheduled_at)<Date.now()).length}</strong></div><div><span>Completed</span><strong>{rows.filter(f=>f.status==='completed').length}</strong></div></div>
      <h4 className="crm-followup-subheading">Schedule follow-up</h4>
      {options.length?<form onSubmit={e=>submit(e,'schedule')}>
        <div className="crm-create-fields">
          <label className="crm-create-field crm-quote-lead"><span>Approved quotation *</span><select required value={quote} disabled={busy} onChange={e=>setQuote(e.target.value)}><option value="">Choose an approved quotation</option>{options.map(q=><option key={q.id} value={q.id}>{quoteLabel(q)}</option>)}</select></label>
          <label className="crm-create-field"><span>Scheduled date and time (local) *</span><input type="datetime-local" required value={date} disabled={busy} onChange={e=>setDate(e.target.value)}/></label>
          <label className="crm-create-field"><span>Contact method *</span><select value={channel} disabled={busy} onChange={e=>setChannel(e.target.value)}><option value="phone">Phone</option><option value="email">Email (manual)</option><option value="other">Other</option></select></label>
        </div>
        {dateError&&<p className="sales-note" role="status">{dateError}</p>}
        <div className="crm-create-actions"><button className="btn btn--primary" type="submit" disabled={busy||!schedule}>Schedule follow-up</button></div>
      </form>:<p className="sales-note">No approved CRM quotation without a follow-up. Only one follow-up can be scheduled per quotation.</p>}
      <div className="crm-decision-history"><h4>Complete or cancel a task</h4>
        {pending.length?<form onSubmit={e=>submit(e,'resolve')}>
          <div className="crm-create-fields">
            <label className="crm-create-field crm-quote-lead"><span>Pending follow-up *</span><select required value={target} disabled={busy} onChange={e=>{setTarget(e.target.value);setOutcome('');setConfirmed(false)}}><option value="">Choose a follow-up</option>{pending.map(r=><option key={r.id} value={r.id}>{title(r)} · {localTime(r.scheduled_at)}</option>)}</select></label>
            <label className="crm-create-field"><span>Action *</span><select required value={outcome} disabled={!target||busy} onChange={e=>{setOutcome(e.target.value);setConfirmed(false)}}><option value="">Choose an action</option><option value="completed">Mark completed</option><option value="cancelled">Cancel task</option></select></label>
          </div>
          {resolve&&<label className="crm-decision-confirm"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/><span>{outcome==='completed'?'I confirm this follow-up has been completed manually.':'I confirm that this follow-up should be cancelled permanently.'}</span></label>}
          <div className="crm-create-actions"><button type="submit" className="btn btn--primary" disabled={busy||!resolve||!confirmed}>{outcome==='completed'?'Mark completed':outcome==='cancelled'?'Cancel follow-up':'Record action'}</button></div>
        </form>:<p className="sales-note">No pending CRM follow-ups.</p>}
      </div>
      <div className="crm-decision-history"><h4>CRM follow-up activity</h4>
        {rows.length?<div className="crm-decision-history-list">{rows.map(r=><article className="crm-decision-record" key={r.id}>
          <div className="crm-decision-record-title"><strong>{title(r)}</strong><span className={'crm-status '+(r.status==='completed'?'crm-good':r.status==='cancelled'?'crm-bad':'crm-warn')}>{r.status==='pending'&&Date.parse(r.scheduled_at)<Date.now()?'Overdue':label(r.status)}</span></div>
          <p>{label(r.channel)} · Scheduled {localTime(r.scheduled_at)}</p>{r.crm_resolved_at&&<small>{label(r.status)} {localTime(r.crm_resolved_at)} · CRM follow-up role</small>}
        </article>)}</div>:<p className="sales-note">No CRM-created follow-up tasks yet.</p>}
      </div>
    </>}
  </section>
}
