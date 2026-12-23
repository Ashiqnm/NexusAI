import {useEffect,useState,useRef} from 'react'
import {Headset,Package,Ticket,RefreshCw,Search,Sparkles,Plus} from 'lucide-react'
import {getSupportOrders,getSupportTickets,askKnowledge} from '../services/api'
import {ORDER_STATUSES,TICKET_STATUSES,CATEGORIES,PRIORITIES,searchOrders} from '../utils/customerSupport'
import './SupportWorkspace.css'
import TicketLifecyclePanel from './TicketLifecyclePanel'
const label=v=>v.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase())
const local=v=>new Date(v).toLocaleString()
const authError=e=>['auth_required','forbidden'].includes(e.kind)
const badge=v=>'sp-badge '+(['delivered','resolved','closed'].includes(v)?'sp-good':['cancelled','urgent','escalated'].includes(v)?'sp-bad':v==='shipped'||v==='confirmed'?'sp-blue':'sp-warn')

export default function SupportWorkspace({onAuthFailure,ticketState,lifecycleState}){
  const [orders,setOrders]=useState({state:'loading',rows:[]})
  const [tickets,setTickets]=useState({state:'loading',rows:[]})
  const [rev,setRev]=useState(0)
  const [query,setQuery]=useState('')
  const [orderStatus,setOrderStatus]=useState('')
  const [ticketStatus,setTicketStatus]=useState('')
  const [selected,setSelected]=useState('')
  const [category,setCategory]=useState('delivery')
  const [priority,setPriority]=useState('medium')
  const [description,setDescription]=useState('')
  const [discard,setDiscard]=useState(false)
  const auth=useRef(onAuthFailure)
  useEffect(()=>{auth.current=onAuthFailure},[onAuthFailure])
  useEffect(()=>{
    const controller=new AbortController()
    setOrders({state:'loading',rows:[]});setTickets({state:'loading',rows:[]})
    getSupportOrders({signal:controller.signal}).then(v=>{if(!controller.signal.aborted)setOrders({state:'ready',rows:v.orders})}).catch(e=>{
      if(controller.signal.aborted)return
      if(authError(e))auth.current?.()
      setOrders({state:'error',rows:[]})
    })
    getSupportTickets({signal:controller.signal}).then(v=>{if(!controller.signal.aborted)setTickets({state:'ready',rows:v.tickets})}).catch(e=>{
      if(controller.signal.aborted)return
      if(authError(e))auth.current?.()
      setTickets({state:'error',rows:[]})
    })
    return()=>controller.abort()
  },[rev])
  useEffect(()=>{
    if(ticketState.result){setDescription('');setDiscard(false);setRev(n=>n+1)}
  },[ticketState.result])
  useEffect(()=>{if(lifecycleState.result)setRev(n=>n+1)},[lifecycleState.result])
  const visible=searchOrders(orders.rows,query,orderStatus)
  const chosen=orders.rows.find(o=>o.id===selected)
  const names=new Map(orders.rows.map(o=>[o.id,o]))
  const visibleTickets=tickets.rows.filter(t=>!ticketStatus||t.status===ticketStatus)
  const creating=ticketState.busy||!!ticketState.pending
  function submit(e){e.preventDefault();if(chosen&&!creating)ticketState.submit({orderId:selected,category,priority,description})}
  return <div className="sp-workspace">
    <header className="sp-page-head"><div><h1>Customer Support</h1><p>Track orders, record support issues and find answers in company policies.</p></div><button type="button" className="btn btn--ghost" onClick={()=>setRev(n=>n+1)} disabled={ticketState.busy||orders.state==='loading'||tickets.state==='loading'}><RefreshCw size={17}/> Refresh</button></header>
    <div className="sp-info"><Headset size={21}/><div><strong>Development support workspace</strong><p>Demo orders only. Tickets are created manually; no messages, refunds, order updates or automatic escalations are performed.</p></div></div>
    <div className="sp-metrics">
      <article><span>Orders</span><strong>{orders.state==='ready'?orders.rows.length:'—'}</strong></article>
      <article><span>In transit</span><strong>{orders.state==='ready'?orders.rows.filter(o=>o.status==='shipped').length:'—'}</strong></article>
      <article><span>Delivered</span><strong>{orders.state==='ready'?orders.rows.filter(o=>o.status==='delivered').length:'—'}</strong></article>
      <article><span>Active tickets</span><strong>{tickets.state==='ready'?tickets.rows.filter(t=>['open','in_progress','escalated'].includes(t.status)).length:'—'}</strong></article>
    </div>
    <section className="sp-panel"><h2><Package size={22}/> Order lookup</h2>
      <div className="sp-filters"><label><span>Search orders</span><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Order number, customer or product…"/></label>
      <label><span>Status</span><select value={orderStatus} onChange={e=>setOrderStatus(e.target.value)}><option value="">All statuses</option>{ORDER_STATUSES.map(s=><option key={s} value={s}>{label(s)}</option>)}</select></label></div>
      {orders.state==='loading'?<p role="status">Loading orders…</p>:orders.state==='error'?<p className="sp-error" role="alert">Order lookup unavailable. Check the published support workflow and reader credential.</p>:visible.length?<div className="sp-scroll"><table><thead><tr><th>Order</th><th>Customer</th><th>Status</th><th>Estimated delivery</th><th/></tr></thead><tbody>{visible.map(o=><tr key={o.id}><td><strong>{o.order_number}</strong><small>{o.items.reduce((n,i)=>n+i.quantity,0)} items</small></td><td>{o.customer_name}<small>{o.company_name??'—'}</small></td><td><span className={badge(o.status)}>{label(o.status)}</span></td><td>{o.estimated_delivery??'—'}</td><td><button type="button" className="btn btn--ghost" disabled={creating} onClick={()=>setSelected(o.id)}>{selected===o.id?'Selected':'View'}</button></td></tr>)}</tbody></table></div>:<p>No matching orders.</p>}
      {chosen&&<article className="sp-detail"><div className="sp-detail-heading"><h3>{chosen.order_number}</h3><span className={badge(chosen.status)}>{label(chosen.status)}</span></div><dl className="sp-details"><div><dt>Customer</dt><dd>{chosen.customer_name}</dd></div><div><dt>Order placed</dt><dd>{local(chosen.ordered_at)}</dd></div><div><dt>Tracking number</dt><dd>{chosen.tracking_number??'Not recorded'}</dd></div><div><dt>Estimated delivery</dt><dd>{chosen.estimated_delivery??'Not recorded'}</dd></div><div><dt>Delivered at</dt><dd>{chosen.delivered_at?local(chosen.delivered_at):'Not recorded'}</dd></div></dl><h4>Order items</h4>{chosen.items.length?chosen.items.map(i=><div className="sp-item" key={i.product_id}><span>{i.name}<small>{i.sku}</small></span><strong>× {i.quantity}</strong></div>):<p>No visible order items.</p>}</article>}
    </section>
    <section className="sp-panel"><h2><Plus size={22}/> Create support ticket</h2><p>Record an issue against an existing demo order. The customer is derived from the selected order.</p>
      {ticketState.notice&&<p role={ticketState.notice.error?'alert':'status'} className={ticketState.notice.error?'sp-error':'sp-success'}>{ticketState.notice.text}</p>}
      {ticketState.pending?<div className="sp-detail"><strong>Pending request</strong><p>{names.get(ticketState.pending.orderId)?.order_number??ticketState.pending.orderId} · {label(ticketState.pending.category)} · {label(ticketState.pending.priority)}</p><p>{ticketState.pending.description}</p>{ticketState.busy?<p role="status">Recording ticket…</p>:<><button type="button" className="btn btn--primary" onClick={()=>ticketState.submit()}>Retry same request</button><label className="sp-confirm"><input type="checkbox" checked={discard} onChange={e=>setDiscard(e.target.checked)}/> I refreshed and checked the ticket list before discarding this request.</label><button type="button" className="btn btn--ghost" disabled={!discard} onClick={()=>{ticketState.discard();setDiscard(false)}}>Discard pending request</button></>}</div>:<form onSubmit={submit} className="sp-form">
        <label className="sp-wide"><span>Order *</span><select value={chosen?.id??''} required onChange={e=>setSelected(e.target.value)} disabled={orders.state!=='ready'}><option value="">Choose a demo order</option>{orders.rows.map(o=><option key={o.id} value={o.id}>{o.order_number} · {o.customer_name}</option>)}</select></label>
        <label><span>Category *</span><select value={category} onChange={e=>setCategory(e.target.value)}>{CATEGORIES.map(c=><option key={c} value={c}>{label(c)}</option>)}</select></label>
        <label><span>Priority *</span><select value={priority} onChange={e=>setPriority(e.target.value)}>{PRIORITIES.map(p=><option key={p} value={p}>{label(p)}</option>)}</select></label>
        <label className="sp-wide"><span>Issue description *</span><textarea value={description} onChange={e=>setDescription(e.target.value)} required maxLength={4000} rows={3} placeholder="Describe the issue using demo information only."/></label>
        <button type="submit" className="btn btn--primary sp-submit" disabled={!chosen||!description.trim()||ticketState.busy||tickets.state!=='ready'}><Plus size={17}/> Create ticket</button>
      </form>}
    </section>
    <section className="sp-panel"><div className="sp-detail-heading"><h2><Ticket size={22}/> Support tickets</h2><span>{tickets.state==='ready'?visibleTickets.length+' of '+tickets.rows.length:'—'}</span></div>
      <label className="sp-status-filter"><span>Status</span><select value={ticketStatus} onChange={e=>setTicketStatus(e.target.value)}><option value="">All statuses</option>{TICKET_STATUSES.map(s=><option key={s} value={s}>{label(s)}</option>)}</select></label>
      {tickets.state==='loading'?<p role="status">Loading tickets…</p>:tickets.state==='error'?<p role="alert" className="sp-error">Ticket list unavailable. Check the ticket writer credential.</p>:visibleTickets.length?visibleTickets.map(t=><article className="sp-ticket" key={t.id}><div className="sp-detail-heading"><div><strong>{names.get(t.order_id)?.order_number??t.order_id}</strong><small>{label(t.category)} · {local(t.created_at)}</small></div><div className="sp-badges"><span className={badge(t.priority)}>{label(t.priority)}</span><span className={badge(t.status)}>{label(t.status)}</span></div></div><p>{t.description}</p><small>Ticket {t.id.slice(0,8)}</small></article>):<p>No matching tickets.</p>}
      <p className="sp-muted">Use the ticket lifecycle panel to change a demo ticket status.</p>
    </section>
    <TicketLifecyclePanel lifecycleState={lifecycleState} tickets={tickets.rows} orders={orders.rows} refreshVersion={rev} onAuthFailure={onAuthFailure}/>
    <SupportPolicy onAuthFailure={onAuthFailure}/>
  </div>
}
function SupportPolicy({onAuthFailure}){
  const [question,setQuestion]=useState(''),[state,setState]=useState(null),[busy,setBusy]=useState(false)
  const controller=useRef(null),lock=useRef(false),auth=useRef(onAuthFailure)
  useEffect(()=>{auth.current=onAuthFailure},[onAuthFailure])
  useEffect(()=>()=>controller.current?.abort(),[])
  async function ask(e){
    e.preventDefault()
    if(lock.current||!question.trim())return
    lock.current=true;setBusy(true);setState(null)
    const c=new AbortController();controller.current=c
    try{const result=await askKnowledge(question.trim(),{signal:c.signal});if(!c.signal.aborted)setState(result)}
    catch(e){if(!c.signal.aborted){if(authError(e))auth.current?.();setState({error:true})}}
    finally{lock.current=false;if(!c.signal.aborted)setBusy(false)}
  }
  return <section className="sp-panel"><h2><Sparkles size={22}/> AI policy assistant</h2><p>Ask a general support-policy question. Local Qwen3 selects verified excerpts from the shared Knowledge Base. Do not include customer names or private information.</p>
    <form className="sp-policy-form" onSubmit={ask}><label><span>Policy question</span><input value={question} maxLength={500} onChange={e=>setQuestion(e.target.value)} required disabled={busy} placeholder="What is the return policy?"/></label><button className="btn btn--primary" disabled={busy||!question.trim()} type="submit"><Search size={17}/>{busy?'Finding answer…':'Ask AI'}</button></form>
    {busy&&<p role="status">Retrieving source passages and selecting evidence…</p>}
    {state&&<div className="sp-detail" aria-live="polite">{state.error?<p role="alert" className="sp-error">Policy question unavailable.</p>:<>
      {state.status==='answered'?state.evidence.map((e,i)=><div className="sp-policy-evidence" key={i}><p>{e.quote}</p><small>Source: {state.sources[e.source-1].title} · {state.sources[e.source-1].section}</small></div>):<p>{state.status==='insufficient_evidence'?"I couldn't find enough information in the available document passages.":state.status==='model_unavailable'?'Local answer model unavailable or busy.':'The answer could not be verified and was withheld.'}</p>}
      {state.sources.map((s,i)=><details className="sp-source" key={s.document_id+':'+s.chunk_index}><summary>{i+1}. {s.title} · {s.section}</summary><p>{s.content}</p></details>)}
    </>}</div>}
  </section>
}
