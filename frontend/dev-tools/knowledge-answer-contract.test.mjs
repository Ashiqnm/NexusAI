import test from 'node:test'
import assert from 'node:assert/strict'
import {parseKnowledgeAnswer} from '../src/utils/knowledgeBase.js'
const source={document_id:'01234567-89ab-4abc-8def-0123456789ab',title:'Policy',category:'policy',section:'Page 1',chunk_index:0,content:'Orientation is held on Tuesday at 10 AM.',similarity:0.42}
const quote=source.content
const good={status:'answered',evidence:[{source:1,quote}],sources:[source]}
test('answer includes exact evidence and actual source',()=>{
  assert.deepEqual(parseKnowledgeAnswer({...good,ignored:'discard'}),good)
})
test('invalid, invented, mismatched and repeated evidence rejected',()=>{
  for(const evidence of [[],[{source:2,quote}],[{source:true,quote}],[{source:1,quote:'Orientation is held on Monday.'}],[{source:1,quote},{source:1,quote}]])
    assert.throws(()=>parseKnowledgeAnswer({...good,evidence}))
})
test('abstention or model failure must contain no evidence',()=>{
  for(const status of ['insufficient_evidence','unverified','model_unavailable']){
    const v={status,evidence:[],sources:[source]}
    assert.deepEqual(parseKnowledgeAnswer(v),v)
    assert.throws(()=>parseKnowledgeAnswer({...v,evidence:good.evidence}))
  }
  assert.deepEqual(parseKnowledgeAnswer({status:'insufficient_evidence',sources:[],evidence:[]}),{status:'insufficient_evidence',sources:[],evidence:[]})
})
