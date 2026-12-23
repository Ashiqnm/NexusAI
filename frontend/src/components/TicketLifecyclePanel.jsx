import {useEffect,useRef,useState} from 'react'
import {ShieldCheck,RefreshCw} from 'lucide-react'
import {getTicketLifecycle} from '../services/api'
import {allowedTransitions} from '../utils/ticketLifecycle'
const label=v=>v.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase())
const badge=v=>'sp-badge '+(['resolved','closed'].includes(v)?'sp-good':v==='escalated'?'sp-bad':v==='in_progress'?'sp-blue':'sp-warn')

export default function TicketLifecyclePanel({lifecycleState:state,tickets,orders,refreshVersion,onAuthFailure}){
  const [data,setData]=useState({status:'loading',tickets:[],events:[]})
  const [revision,setRevision]=useState(0),[selected,setSelected]=useState(''),[next,setNext]=useState(''),[reason,setReason]=useState(''),[confirmed,setConfirmed]=useState(false),[discard,setDiscard]=useState(false)
  const auth=useRef(onAuthFailure)
  useEffect(()=>{auth.current=onAuthFailure},[onAuthFailure])
  useEffect(()=>{
    const c=new AbortController()
    setData({status:'loading',tickets:[],events:[]});setConfirmed(false)
    getTicketLifecycle({signal:c.signal}).then(v=>{if(!c.signal.aborted)setData({status:'ready',...v})}).catch(e=>{
      if(c.signal.aborted)return
      if(['auth_required','forbidden'].includes(e.kind))auth.current?.()
      setData({status:'error',tickets:[],events:[]})
    })
    return()=>c.abort()
  },[refreshVersion,revision,state.result])
  useEffect(()=>{if(state.result){setNext('');setReason('');setConfirmed(false);setDiscard(false)}},[state.result])
  const ticketMap=new Map(tickets.map(t=>[t.id,t]))
  const orderMap=new Map(orders.map(o=>[o.id,o]))
  const display=id=>{
    const t=ticketMap.get(id)
    return [t&&orderMap.get(t.order_id)?.order_number,t&&label(t.category),id.slice(0,8)].filter(Boolean).join(' · ')
  }
  const chosen=data.tickets.find(t=>t.id===selected)
  const allowed=allowedTransitions(chosen?.status)
  const valid=data.status==='ready'&&chosen&&allowed.includes(next)&&reason.trim()&&confirmed
  function submit(e){e.preventDefault();if(valid&&!state.busy&&!state.pending)state.submit({ticketId:chosen.id,fromStatus:chosen.status,toStatus:next,reason})}
  return <section className="sp-panel">
    <div className="sp-detail-heading"><h2><ShieldCheck size={22}/> Ticket lifecycle</h2><button type="button" className="btn btn--ghost" onClick={()=>{setRevision(n=>n+1);setDiscard(false)}} disabled={data.status==='loading'||state.busy}><RefreshCw size={17}/> Reload</button></div>
    <p>Manually change a demo ticket status. Every change records a reason and timestamp. Closed tickets cannot be reopened here. No customer message is sent.</p>
    {state.notice&&<p role={state.notice.error?'alert':'status'} className={state.notice.error?'sp-error':'sp-success'}>{state.notice.text}</p>}
    {data.status==='loading'?<p role="status">Loading ticket lifecycle…</p>:data.status==='error'?<p role="alert" className="sp-error">Lifecycle unavailable. Check the published lifecycle workflow and manager credential.</p>:null}
    {state.pending?<div className="sp-detail"><strong>Pending status change</strong><p>{display(state.pending.ticketId)} · {label(state.pending.fromStatus)} → {label(state.pending.toStatus)}</p><p>{state.pending.reason}</p>{state.busy?<p role="status">Recording status change…</p>:<><button type="button" className="btn btn--primary" onClick={()=>state.submit()}>Retry same request</button><label className="sp-confirm"><input type="checkbox" checked={discard} onChange={e=>setDiscard(e.target.checked)}/> I checked the renewed ticket status and history before discarding.</label><button type="button" className="btn btn--ghost" disabled={!discard||data.status!=='ready'} onClick={()=>{state.discard();setDiscard(false);setNext('');setConfirmed(false)}}>Discard pending request</button></>}</div>:data.status==='ready'&&<form className="sp-form" onSubmit={submit}>
      <label className="sp-wide"><span>Ticket *</span><select required value={chosen?.id??''} onChange={e=>{setSelected(e.target.value);setNext('');setConfirmed(false)}}><option value="">Choose a demo ticket</option>{data.tickets.map(t=><option key={t.id} value={t.id}>{display(t.id)} · {label(t.status)}</option>)}</select></label>
      {chosen&&<div className="sp-wide">Current status: <span className={badge(chosen.status)}>{label(chosen.status)}</span></div>}
      {chosen?.status==='closed'?<p className="sp-wide">This ticket is closed. No further changes are available.</p>:<>
      <label className="sp-wide"><span>Next status *</span><select required value={allowed.includes(next)?next:''} disabled={!allowed.length} onChange={e=>{setNext(e.target.value);setConfirmed(false)}}><option value="">Choose a status</option>{allowed.map(s=><option key={s} value={s}>{label(s)}</option>)}</select></label>
      <label className="sp-wide"><span>Reason * (up to 500 characters)</span><textarea required maxLength={500} rows={3} value={reason} onChange={e=>{setReason(e.target.value);setConfirmed(false)}}/></label>
      <label className="sp-confirm sp-wide"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I confirm this manual status change.</label>
      <button type="submit" className="btn btn--primary sp-submit" disabled={!valid}>Record status change</button></>}
    </form>}
    <h3>Ticket status history</h3>
    {data.status==='ready'?(data.events.length?data.events.map(e=><article className="sp-ticket" key={e.request_id}><div className="sp-detail-heading"><strong>{display(e.ticket_id)}</strong><span className={badge(e.to_status)}>{label(e.to_status)}</span></div><small>{label(e.from_status)} → {label(e.to_status)}</small><p>{e.reason}</p><small>{new Date(e.changed_at).toLocaleString()} · Support manager role</small></article>):<p>No recorded status changes.</p>):null}
  </section>
}
