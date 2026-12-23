import {useEffect,useRef,useState,useMemo} from 'react'
import {FileText,RefreshCw,TriangleAlert} from 'lucide-react'
import {getSalesCatalog} from '../services/api'
import {calculateAmounts,eligibleQuoteLeads} from '../utils/quoteCreate'
import {displayDecimal} from '../utils/crm'

const amountLabels={base_amount:'Base amount',discount_amount:'Discount',subtotal:'Subtotal',gst_amount:'GST',final_total:'Final total'}

export default function QuoteCreateForm({action,leads,onRefresh,onAuthFailure}) {
  const [catalog,setCatalog]=useState({kind:'loading'})
  const [loadId,setLoadId]=useState(0)
  const [confirmDiscard,setConfirmDiscard]=useState(false)
  const auth=useRef(onAuthFailure)
  useEffect(()=>{auth.current=onAuthFailure},[onAuthFailure])
  useEffect(()=>{
    const controller=new AbortController()
    setCatalog({kind:'loading'})
    getSalesCatalog({signal:controller.signal}).then(data=>{
      if(!controller.signal.aborted)setCatalog({kind:'ready',products:data.products})
    }).catch(error=>{
      if(controller.signal.aborted)return
      setCatalog({kind:'error',message:error.userMessage||'Unable to load prices.'})
      if(['auth_required','forbidden'].includes(error.kind))auth.current?.()
    })
    return()=>controller.abort()
  },[loadId])
  const choices=useMemo(()=>eligibleQuoteLeads(leads,catalog.products||[]),[leads,catalog.products])
  const selected=action.draft.selection
  const matching=choices.find(c=>c.leadId===selected?.leadId&&c.quantity===selected.quantity&&c.unitPrice===selected.unitPrice)
  const retry=action.phase==='retry'
  const sending=action.phase==='sending'
  const locked=retry||sending
  let preview=null
  try{if(selected) preview=calculateAmounts(selected.quantity,selected.unitPrice,action.draft.discountPercent,action.draft.gstPercent)}catch{/* Form validation handles invalid amounts. */}
  const canSubmit=!sending&&(retry||(catalog.kind==='ready'&&!!matching&&!!preview))
  function submit(event){event.preventDefault();if(!canSubmit)return;setConfirmDiscard(false);action.submit()}
  return <section className="sales-panel crm-create-panel" aria-labelledby="quote-create-heading">
    <div className="sales-panel-heading"><div><h3 id="quote-create-heading">Create draft quotation</h3><p>Pending human approval. Quantity and price come from the selected lead and active catalog.</p></div></div>
    <form onSubmit={submit} aria-busy={sending}>
      <div className="crm-create-fields">
        <label className="crm-create-field crm-quote-lead"><span>Sales lead <span className="crm-required">*</span></span>
          <select required value={selected?.leadId||''} disabled={locked||catalog.kind!=='ready'} onChange={e=>action.edit('selection',choices.find(c=>c.leadId===e.target.value)||null)}>
            <option value="">{catalog.kind==='loading'?'Loading catalog…':'Choose an eligible sales lead'}</option>
            {selected&&!choices.some(c=>c.leadId===selected.leadId)&&<option value={selected.leadId}>{selected.label} (previous selection)</option>}
            {choices.map(c=><option value={c.leadId} key={c.leadId}>{c.label}</option>)}
          </select>
        </label>
        <label className="crm-create-field"><span>Quantity</span><input readOnly value={selected?.quantity??''} placeholder="From lead"/></label>
        <label className="crm-create-field"><span>Unit price</span><input readOnly value={selected?displayDecimal(selected.unitPrice):''} placeholder="From active catalog"/></label>
        <label className="crm-create-field"><span>Discount (%) <span className="crm-required">*</span></span><input type="text" inputMode="decimal" required maxLength={6} value={action.draft.discountPercent} readOnly={locked} placeholder="0" onChange={e=>action.edit('discountPercent',e.target.value)}/></label>
        <label className="crm-create-field"><span>GST (%) <span className="crm-required">*</span></span><input type="text" inputMode="decimal" required maxLength={6} value={action.draft.gstPercent} readOnly={locked} placeholder="Enter applicable rate" onChange={e=>action.edit('gstPercent',e.target.value)}/></label>
      </div>
      {!retry&&catalog.kind==='error'&&<div className="crm-create-warning" role="alert"><TriangleAlert size={18}/><div>{catalog.message}<p><button className="btn btn--ghost" type="button" onClick={()=>setLoadId(n=>n+1)}>Reload catalog</button></p></div></div>}
      {!retry&&catalog.kind==='ready'&&!choices.length&&<p className="sales-note">No eligible lead with an active product is available. Create a sales lead first.</p>}
      {!retry&&selected&&catalog.kind==='ready'&&!matching&&<div className="crm-create-warning" role="alert"><TriangleAlert size={18}/><div>The lead or price has changed. Clear the selection and choose the lead again.</div><button className="btn btn--ghost" type="button" onClick={()=>action.edit('selection',null)}>Clear selection</button></div>}
      {!retry&&selected&&!preview&&<p className="sales-note">Enter discount and GST between 0 and 100, with at most two decimal places.</p>}
      {preview&&<div className="crm-quote-preview" aria-label="Quotation preview">{Object.entries(amountLabels).map(([key,label])=><div key={key} className={key==='final_total'?'crm-quote-total':''}><span>{label}</span><strong>{displayDecimal(preview[key])}</strong></div>)}<p className="sales-note">Preview only. The database independently checks current price and calculates totals. Currency is not specified.</p></div>}
      {action.message&&!sending&&<div className="crm-create-warning" role="alert"><TriangleAlert size={18}/><div><strong>{action.message}</strong>{retry&&<p>Retry uses the identical request. Check the quotation list before discarding or reloading.</p>}</div></div>}
      {retry&&confirmDiscard?<div className="crm-discard-confirm" role="group" aria-label="Confirm discarding request"><p>The draft may already exist. Discarding loses its request ID. Verify the refreshed quotation list before starting another draft.</p><div className="crm-create-actions"><button type="button" className="btn btn--ghost" onClick={()=>setConfirmDiscard(false)}>Keep request</button><button type="button" className="btn btn--ghost" onClick={action.discardPending}>Discard request</button></div></div>:<div className="crm-create-actions">
      {retry?<><button type="button" className="btn btn--ghost" onClick={onRefresh}><RefreshCw size={16}/> Check list</button><button type="button" className="btn btn--ghost" onClick={()=>setConfirmDiscard(true)}>Discard request</button></>:<button type="button" className="btn btn--ghost" onClick={action.dismiss} disabled={sending}>Cancel</button>}
      <button type="submit" className="btn btn--primary" disabled={!canSubmit}>{sending?<RefreshCw size={17} className="spin"/>:<FileText size={17}/>} {sending?'Saving draft…':retry?'Retry same request':'Create draft'}</button>
      </div>}
    </form>
  </section>
}
