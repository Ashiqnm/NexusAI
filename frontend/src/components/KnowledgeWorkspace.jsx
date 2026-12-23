import {useEffect,useRef,useState} from 'react'
import {BookOpen,FileText,RefreshCw,Search,Sparkles,UploadCloud} from 'lucide-react'
import {getKnowledgeDocuments,uploadKnowledgeDocument,searchKnowledge,askKnowledge} from '../services/api'
import {CATEGORIES,validateFile,makeUpload} from '../utils/knowledgeBase'
import './KnowledgeWorkspace.css'
const label=v=>v.charAt(0).toUpperCase()+v.slice(1)
const authError=e=>['auth_required','forbidden'].includes(e.kind)

export default function KnowledgeWorkspace({onAuthFailure}){
  const [library,setLibrary]=useState({state:'loading',docs:[]})
  const [reload,setReload]=useState(0)
  const [file,setFile]=useState(null)
  const [category,setCategory]=useState('other')
  const [busy,setBusy]=useState(false)
  const [notice,setNotice]=useState(null)
  const [question,setQuestion]=useState('')
  const [result,setResult]=useState(null)
  const [searching,setSearching]=useState(false)
  const [answering,setAnswering]=useState(false)
  const fileRef=useRef(null),uploadLock=useRef(false),searchLock=useRef(false),mounted=useRef(false),auth=useRef(onAuthFailure),searchAbort=useRef(null)
  useEffect(()=>{auth.current=onAuthFailure},[onAuthFailure])
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;searchAbort.current?.abort()}},[])
  useEffect(()=>{
    const controller=new AbortController()
    setLibrary({state:'loading',docs:[]})
    getKnowledgeDocuments({signal:controller.signal}).then(({documents})=>{
      if(!controller.signal.aborted)setLibrary({state:'ready',docs:documents})
    }).catch(e=>{
      if(controller.signal.aborted)return
      if(authError(e))auth.current?.()
      setLibrary({state:'error',docs:[]})
    })
    return()=>controller.abort()
  },[reload])
  function choose(e){
    setNotice(null);setFile(null)
    const selected=e.target.files?.[0]
    if(!selected)return
    try{validateFile(selected);setFile(selected)}
    catch(err){setNotice({error:true,text:err.message});e.target.value=''}
  }
  async function upload(e){
    e.preventDefault()
    if(uploadLock.current||searchLock.current||!file||library.state!=='ready')return
    uploadLock.current=true;setBusy(true);setNotice(null)
    try {
      const data=await uploadKnowledgeDocument(await makeUpload(file,category))
      if(!mounted.current)return
      setNotice({error:false,text:data.status==='already_indexed'?'This exact file is already indexed. No duplicate was created.':`Indexed ${data.document.chunk_count} passages successfully.`})
      setFile(null);if(fileRef.current)fileRef.current.value=''
      setReload(n=>n+1)
    }catch(err){
      if(!mounted.current)return
      if(authError(err))auth.current?.()
      setNotice({error:true,text:err.status===422?'File could not be indexed. Check the PDF text, page count and file limits.':err.status===503?'Local embedding service or knowledge configuration unavailable. Check Ollama and the workflow.':'Indexing could not be confirmed. Reload the library before retrying the same file.'})
      setReload(n=>n+1)
    }finally{uploadLock.current=false;if(mounted.current)setBusy(false)}
  }
  async function runSearch(e){
    e.preventDefault()
    if(searchLock.current||uploadLock.current||!question.trim())return
    const mode=e.nativeEvent.submitter?.value==='search'?'search':'answer'
    const query=question.trim(), controller=new AbortController()
    searchAbort.current=controller;searchLock.current=true;setSearching(true);setAnswering(mode==='answer');setResult(null)
    try{
      const data=await (mode==='answer'?askKnowledge:searchKnowledge)(query,{signal:controller.signal})
      if(!controller.signal.aborted)setResult({query,mode,...data})
    }catch(err){
      if(controller.signal.aborted)return
      if(authError(err))auth.current?.()
      setResult({query,mode,error:true})
    }finally{searchLock.current=false;if(!controller.signal.aborted)setSearching(false)}
  }
  return <div className="kb-workspace">
    <header className="kb-heading"><div><h1>Knowledge Base</h1><p>Index company documents, ask questions and inspect source passages.</p></div>
      <button className="btn btn--ghost" type="button" onClick={()=>setReload(n=>n+1)} disabled={busy||library.state==='loading'}><RefreshCw size={17}/> Refresh</button></header>
    <div className="kb-info"><BookOpen size={20} aria-hidden="true"/><div><strong>Private development library</strong><p>Embeddings run locally using Ollama. Extracted text and vectors are stored in the existing Supabase knowledge library, shared with the existing knowledge agent. Upload demo or approved non-sensitive documents only. Answers use locally selected exact excerpts. No automated messages.</p></div></div>
    <section className="kb-panel">
      <h2><UploadCloud size={21}/> Index a document</h2>
      <p>PDF (readable text only), TXT or Markdown. Maximum 1 MB, 20 PDF pages, 20,000 extracted characters and 40 passages. Indexed files cannot be removed here yet.</p>
      <form onSubmit={upload} className="kb-form">
        <label>Document<input ref={fileRef} type="file" accept=".pdf,.txt,.md" onChange={choose} disabled={busy} required/></label>
        <label>Category<select value={category} onChange={e=>setCategory(e.target.value)} disabled={busy}>{CATEGORIES.map(c=><option value={c} key={c}>{label(c)}</option>)}</select></label>
        <button type="submit" className="btn btn--primary" disabled={!file||busy||searching||library.state!=='ready'}><UploadCloud size={17}/>{busy?'Indexing…':'Index document'}</button>
      </form>
      {notice&&<p role={notice.error?'alert':'status'} className={notice.error?'kb-error':'kb-success'}>{notice.text}</p>}
    </section>
    <section className="kb-panel">
      <div className="kb-section-heading"><h2><FileText size={21}/> Document library</h2>{library.state==='ready'&&<span>{library.docs.length} documents · {library.docs.reduce((n,d)=>n+d.chunk_count,0)} passages</span>}</div>
      {library.state==='loading'?<p role="status">Loading documents…</p>:library.state==='error'?<p role="alert" className="kb-error">Knowledge library unavailable. Check the published knowledge workflow and its credentials, then refresh.</p>:library.docs.length?<div className="kb-table-scroll"><table><thead><tr><th>Document</th><th>Category</th><th>Passages</th><th>Indexed</th></tr></thead><tbody>{library.docs.map(d=><tr key={d.id}><td><strong>{d.title}</strong><small>{d.origin==='existing'?'Existing knowledge':'Uploaded document'}</small></td><td>{label(d.category)}</td><td>{d.chunk_count}</td><td>{new Date(d.created_at).toLocaleDateString()}</td></tr>)}</tbody></table></div>:<p>No documents indexed yet.</p>}
    </section>
    <section className="kb-panel">
      <h2><Sparkles size={21}/> Ask company knowledge</h2>
      <p>Qwen3 runs locally and selects exact source excerpts to answer questions. Search passages remains available without answer generation.</p>
      <form className="kb-search" onSubmit={runSearch}>
        <label className="kb-question">Question<input value={question} onChange={e=>setQuestion(e.target.value)} maxLength={500} placeholder="What is our return policy?" required disabled={searching||busy}/></label>
        <div className="kb-question-actions">
          <button type="submit" value="answer" className="btn btn--primary" disabled={searching||busy||!question.trim()}><Sparkles size={17}/>{searching&&answering?'Answering…':'Ask AI'}</button>
          <button type="submit" value="search" className="btn btn--ghost" disabled={searching||busy||!question.trim()}><Search size={17}/>{searching&&!answering?'Searching…':'Search passages'}</button>
        </div>
      </form>
      {searching&&<p role="status">{answering?'Retrieving sources and preparing a local AI answer…':'Finding relevant passages…'}</p>}
      {result&&<div className="kb-results" aria-live="polite">
        <h3>Results for “{result.query}”</h3>
        {result.error?<p role="alert" className="kb-error">Knowledge request unavailable. Check local Ollama, the backend and knowledge workflow.</p>:<>
          {result.mode==='answer'&&<section className="kb-answer">
            <div className="kb-answer-heading"><h4><Sparkles size={18}/> AI answer</h4><span>Local Qwen3 · Extractive</span></div>
            {result.status==='answered'?<>
              {result.evidence.map((e,i)=><p className="kb-answer-quote" key={i}>{e.quote} <a className="kb-citation" href={'#kb-source-'+e.source} aria-label={'View source '+e.source}>[{e.source}]</a></p>)}
              <small>Each displayed excerpt is checked against its source. Review context before relying on it.</small>
            </>:result.status==='insufficient_evidence'?<p>I couldn't find enough information in the available document passages to answer this question.</p>:result.status==='model_unavailable'?<p className="kb-error">The local answer model is unavailable or busy. Review the retrieved passages or try again.</p>:<p className="kb-error">The model's answer could not be verified against the passages, so it was withheld.</p>}
          </section>}
          {result.sources.length===0?<p>No passages met the similarity threshold. Try a different question.</p>:<>
            <h4 className="kb-sources-heading">Retrieved sources</h4>
            <p className="kb-source-note">Similarity measures semantic relevance, not answer certainty.</p>
            {result.sources.map((s,i)=><article id={'kb-source-'+(i+1)} className="kb-result" key={s.document_id+':'+s.chunk_index}><header><strong>{i+1}. {s.title}</strong><span>Similarity {s.similarity.toFixed(2)}</span></header><small>{s.section} · Passage {s.chunk_index+1} · {label(s.category)}</small><p>{s.content}</p></article>)}
          </>}
        </>}
      </div>}
    </section>
  </div>
}
