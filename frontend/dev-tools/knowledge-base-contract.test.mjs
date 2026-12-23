import test from 'node:test'
import assert from 'node:assert/strict'
import {parseKnowledgeList,parseIndexResult,parseKnowledgeSearch,makeUpload,validateFile} from '../src/utils/knowledgeBase.js'
const doc={id:'8a5f39a1-4eba-46d0-9f88-ee52717cfe32',title:'Guide',category:'manual',created_at:'2026-12-22T01:00:00+00:00',chunk_count:3,origin:'upload'}
test('document list preserves real counts and omits unknown fields',()=>{
  assert.deepEqual(parseKnowledgeList({documents:[{...doc,ignored:123}]}),{documents:[doc]})
  assert.deepEqual(parseKnowledgeList({documents:[]}),{documents:[]})
  assert.throws(()=>parseKnowledgeList({documents:[doc,doc]}))
  assert.throws(()=>parseKnowledgeList({documents:[{...doc,chunk_count:'3'}]}))
})
test('index confirmation requires an actual uploaded document with passages',()=>{
  assert.equal(parseIndexResult({status:'already_indexed',document:doc}).status,'already_indexed')
  assert.throws(()=>parseIndexResult({status:'indexed',document:{...doc,chunk_count:0}}))
  assert.throws(()=>parseIndexResult({status:'conflict',document:doc}))
})
test('source retrieval never invents passages and validates score',()=>{
  const source={document_id:doc.id,title:'Guide',category:'manual',section:'Page 1',chunk_index:0,content:'Exact source passage',similarity:0.8}
  assert.deepEqual(parseKnowledgeSearch({sources:[{...source,extra:'discard'}]}).sources,[source])
  assert.deepEqual(parseKnowledgeSearch({sources:[]}).sources,[])
  assert.throws(()=>parseKnowledgeSearch({sources:[{...source,similarity:0.1}]}))
  assert.throws(()=>parseKnowledgeSearch({sources:[source,source]}))
})
test('upload encodes real bytes and rejects unsupported files',async()=>{
  const f=new File(['test file'],'guide.txt')
  assert.deepEqual(await makeUpload(f,'other'),{filename:'guide.txt',category:'other',fileBase64:'dGVzdCBmaWxl'})
  assert.throws(()=>validateFile({name:'guide.zip',size:10}))
  assert.throws(()=>validateFile({name:'guide.pdf',size:1048577}))
})
