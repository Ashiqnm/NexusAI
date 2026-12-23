import {useEffect,useRef,useState} from 'react'
import {Network,ArrowRight,Sparkles,RefreshCw,BookOpen,Package,Headset,ChartPie} from 'lucide-react'
import {askSupervisor} from '../services/api'
import './SupervisorWorkspace.css'

const examples=[
  ['Sales','Which products are out of stock?',Package],
  ['Knowledge','What is the policy for damaged products?',BookOpen],
  ['Support','What is the status of order DEMO-ORD-1002?',Headset],
  ['Business intelligence','What are our current business priorities?',ChartPie],
]
const moduleIds={'Sales':'sales','Knowledge Base':'knowledge','Customer Support':'support','Business Intelligence':'bi'}
const notices={
  greeting:'Hello! Ask me about stock, product prices, a demo order, company policy or business priorities.',
  unsupported:'I could not select a supported read-only service. Try a specific business question. Use the business modules for creating, modifying or approving records.',
  model_unavailable:'The local Qwen3 router is unavailable or busy. Make sure Ollama is running and retry.',
  unverified:'The model returned an unverified routing decision. No service was contacted. Try rephrasing.',
}
export default function SupervisorWorkspace({onAuthFailure,onNavigate}){
  const [question,setQuestion]=useState(''),[state,setState]=useState(null),[busy,setBusy]=useState(false)
  const abort=useRef(null),lock=useRef(false),auth=useRef(onAuthFailure)
  useEffect(()=>{auth.current=onAuthFailure},[onAuthFailure])
  useEffect(()=>()=>abort.current?.abort(),[])
  async function submit(e){
    e.preventDefault()
    const q=question.trim()
    if(lock.current||!q)return
    const c=new AbortController();abort.current=c;lock.current=true;setBusy(true);setState({question:q,kind:'loading'})
    try{const data=await askSupervisor(q,{signal:c.signal});if(!c.signal.aborted)setState({question:q,kind:'ready',data})}
    catch(e){if(!c.signal.aborted){if(['auth_required','forbidden'].includes(e.kind))auth.current?.();setState({question:q,kind:'error'})}}
    finally{lock.current=false;if(!c.signal.aborted)setBusy(false)}
  }
  function reset(){if(busy)return;setQuestion('');setState(null)}
  return <div className="sv-page"><div className="sv-inner">
    <header className="sv-heading"><div><h1><Network size={30}/> Supervisor AI</h1><p>Ask one business question. Local Qwen3 selects the relevant read-only services.</p></div><span className="sv-badge">Local · Read-only</span></header>
    <section className="sv-panel">
      <form onSubmit={submit} className="sv-form"><label htmlFor="supervisor-question">Business question</label><textarea id="supervisor-question" required maxLength={500} rows={3} placeholder="What should we prioritize in our business?" value={question} disabled={busy} onChange={e=>setQuestion(e.target.value)}/>
        <div className="sv-actions"><button type="button" className="btn btn--ghost" onClick={reset} disabled={busy}><RefreshCw size={16}/> Clear</button><button type="submit" className="btn btn--primary" disabled={busy||!question.trim()}><Sparkles size={18}/>{busy?'Routing question…':'Ask Supervisor'}</button></div>
      </form>
      <div className="sv-examples">{examples.map(([name,text,Icon])=><button key={name} type="button" disabled={busy} onClick={()=>setQuestion(text)}><Icon size={18}/><span><strong>{name}</strong><small>{text}</small></span><ArrowRight size={17}/></button>)}</div>
      <p className="sv-note">Use demo data only. Each question is independent. The Supervisor does not send messages, approve quotations, change tickets or execute SQL.</p>
    </section>
    {state&&<section className="sv-results" aria-live="polite">
      <h2>{state.question}</h2>
      {state.kind==='loading'?<div className="sv-panel" role="status">Selecting services and retrieving verified results. This can take a few minutes for document questions.</div>:state.kind==='error'?<div className="sv-panel" role="alert">Unable to retrieve a verified Supervisor response. Check the backend connection and retry.</div>:state.data.status!=='routed'?<div className="sv-panel">{notices[state.data.status]}</div>:<>
        <div className="sv-route"><span>Route selected by Qwen3</span><div>{state.data.results.map(r=><span key={r.route}><Network size={15}/>{r.title}</span>)}</div></div>
        {state.data.results.map(r=><article className="sv-panel sv-result" key={r.route}>
          <header><div><span className="sv-service">{r.service}</span><h3>{r.title}</h3></div><button type="button" className="btn btn--ghost" onClick={()=>onNavigate(moduleIds[r.service])}>Open module <ArrowRight size={15}/></button></header>
          <div className="sv-source">Source: {r.source}{r.as_of&&' · '+new Date(r.as_of).toLocaleString()}</div>
          {r.items.map((row,i)=><div className="sv-row" key={i}><strong>{row.label}</strong><div><span>{row.value}</span>{row.detail&&<small>{row.detail}</small>}</div></div>)}
          {r.note&&<p className={r.status==='unavailable'?'sv-note sv-error':'sv-note'}>{r.note}</p>}
        </article>)}
      </>}
    </section>}
  </div></div>
}
