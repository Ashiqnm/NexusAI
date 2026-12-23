import {useEffect,useRef,useState} from 'react'
import {Sparkles,ArrowUpRight} from 'lucide-react'
import {getBusinessInsights} from '../services/api'
import {INSIGHT_FOCUSES} from '../utils/businessInsights'
import './BusinessInsightsPanel.css'

export default function BusinessInsightsPanel({onAuthFailure}){
  const [focus,setFocus]=useState('overview')
  const [state,setState]=useState({kind:'idle'})
  const controller=useRef(null),lock=useRef(false),auth=useRef(onAuthFailure)
  useEffect(()=>{auth.current=onAuthFailure},[onAuthFailure])
  useEffect(()=>()=>controller.current?.abort(),[])
  async function generate(e){
    e.preventDefault()
    if(lock.current)return
    setState({kind:'loading'});lock.current=true
    const c=new AbortController();controller.current=c
    try{
      const data=await getBusinessInsights(focus,{signal:c.signal})
      if(!c.signal.aborted)setState({kind:'ready',data})
    }catch(e){
      if(c.signal.aborted)return
      if(['auth_required','forbidden'].includes(e.kind))auth.current?.()
      setState({kind:'error'})
    }finally{lock.current=false}
  }
  const busy=state.kind==='loading',data=state.data
  return <section className="bi-panel bi-insights">
    <header className="bi-insights-header"><div><h3><Sparkles size={21}/> AI business insights</h3><p>Review operational priorities from verified dashboard counts.</p></div><span className="bi-status">Read-only</span></header>
    <form className="bi-insights-form" onSubmit={generate}>
      <label><span>Analysis focus</span><select value={focus} disabled={busy} onChange={e=>{setFocus(e.target.value);setState({kind:'idle'})}}>{Object.entries(INSIGHT_FOCUSES).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      <button type="submit" className="btn btn--primary" disabled={busy}><Sparkles size={17}/>{busy?'Analyzing…':'Generate insights'}</button>
    </form>
    {busy&&<p className="bi-empty" role="status">Retrieving a fresh snapshot and prioritizing findings locally…</p>}
    {state.kind==='error'&&<p className="bi-insights-error" role="alert">Insights unavailable. Check the backend and dashboard workflow, then retry.</p>}
    {data&&<div aria-live="polite">
      <div className="bi-insights-meta"><strong>{data.source==='local_ai'?'Prioritized by local Qwen3':'Rule-based priorities — local AI unavailable or unverified'}</strong><span>Snapshot: {new Date(data.as_of).toLocaleString()}</span></div>
      <div className="bi-insights-grid">{data.cards.map(c=><article className="bi-insight-card" key={c.id}>
        <div className="bi-insight-label"><span>{c.label}</span><span className="bi-insight-count">{c.count.toLocaleString()}</span></div>
        <p><ArrowUpRight size={16}/><span>{c.action}</span></p>
      </article>)}</div>
      <p className="bi-insights-note">Counts are calculated from a fresh snapshot. Suggestions require human review. No revenue, forecasts or business records are changed.</p>
    </div>}
  </section>
}
