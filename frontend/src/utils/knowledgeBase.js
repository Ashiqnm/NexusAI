export const MAX_KNOWLEDGE_BYTES=1024*1024
export const CATEGORIES=['policy','manual','faq','sop','other']
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function need(ok){if(!ok)throw new Error('Invalid knowledge response')}
function str(x,n){need(typeof x==='string'&&x.trim()&&x.length<=n);return x}
function id(x){need(typeof x==='string'&&uuid.test(x));return x}
function category(x){need(CATEGORIES.includes(x));return x}
function count(x){need(Number.isSafeInteger(x)&&x>=0);return x}
export function parseDocument(d){
  need(d&&typeof d==='object')
  need(['upload','existing'].includes(d.origin))
  need(typeof d.created_at==='string'&&Number.isFinite(Date.parse(d.created_at))&&/(Z|[+-]\d\d:\d\d)$/.test(d.created_at))
  return {id:id(d.id),title:str(d.title,300),category:category(d.category),created_at:d.created_at,chunk_count:count(d.chunk_count),origin:d.origin}
}
export function parseKnowledgeList(v){
  need(v&&Array.isArray(v.documents))
  const documents=v.documents.map(parseDocument)
  need(new Set(documents.map(d=>d.id)).size===documents.length)
  return {documents}
}
export function parseIndexResult(v){
  need(v&&['indexed','already_indexed'].includes(v.status))
  const document=parseDocument(v.document)
  need(document.origin==='upload'&&document.chunk_count>0)
  return {status:v.status,document}
}
export function parseKnowledgeSearch(v){
  need(v&&Array.isArray(v.sources)&&v.sources.length<=5)
  const sources=v.sources.map(s=>{
    need(s&&typeof s==='object')
    need(Number.isFinite(s.similarity)&&s.similarity>=0.35-1e-9&&s.similarity<=1+1e-9)
    return {document_id:id(s.document_id),title:str(s.title,300),category:category(s.category),section:str(s.section,300),chunk_index:count(s.chunk_index),content:str(s.content,4000),similarity:s.similarity}
  })
  need(new Set(sources.map(s=>s.document_id+':'+s.chunk_index)).size===sources.length)
  return {sources}
}
export function validateFile(file){
  if(!file||typeof file.name!=='string'||file.name.length>150||!/\.(pdf|txt|md)$/i.test(file.name)||!Number.isSafeInteger(file.size)||file.size<1||file.size>MAX_KNOWLEDGE_BYTES)
    throw new Error('Choose a PDF, TXT or MD file of 1 MB or less.')
}
export async function makeUpload(file,category){
  validateFile(file)
  if(!CATEGORIES.includes(category))throw new Error('Choose a category.')
  const bytes=new Uint8Array(await file.arrayBuffer())
  if(bytes.length!==file.size)throw new Error('File could not be read.')
  let binary=''
  for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return {filename:file.name,category,fileBase64:btoa(binary)}
}

export function parseKnowledgeAnswer(v){
  need(v&&['answered','insufficient_evidence','unverified','model_unavailable'].includes(v.status))
  const {sources}=parseKnowledgeSearch(v)
  need(Array.isArray(v.evidence))
  if(v.status==='answered'){
    need(v.evidence.length>=1&&v.evidence.length<=3)
    const seen=new Set()
    const evidence=v.evidence.map(e=>{
      need(e&&Number.isInteger(e.source)&&e.source>=1&&e.source<=sources.length)
      need(typeof e.quote==='string'&&[...e.quote].length>=12&&[...e.quote].length<=400&&e.quote.trim()===e.quote)
      need(sources[e.source-1].content.includes(e.quote)&&!seen.has(e.quote))
      seen.add(e.quote)
      return {source:e.source,quote:e.quote}
    })
    return {status:v.status,evidence,sources}
  }
  need(v.evidence.length===0)
  return {status:v.status,evidence:[],sources}
}
