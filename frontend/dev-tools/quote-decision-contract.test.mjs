import {test} from 'node:test'
import assert from 'node:assert/strict'
import {decisionPayload,parseDecisionList,parseDecisionConfirmation} from '../src/utils/quoteDecision.js'
const id='72bd32e8-f63c-4b59-b82d-26db7de66995'
const draft={id,status:'draft',decision_reason:null,decided_at:null,decided_by:null}
const approved={...draft,status:'approved',decision_reason:"Reviewed, customer's terms checked",decided_at:'2026-12-22T10:00:00+00:00',decided_by:'nexus_crm_quote_approver'}
test('decision requires a known ID, terminal status, reason, and preserves punctuation',()=>{
 const p=decisionPayload(id,'approved','  '+approved.decision_reason+'  ')
 assert.deepEqual(p,{quotationId:id,decision:'approved',reason:approved.decision_reason})
 assert(Object.isFrozen(p))
 for(const args of [['bad','approved','yes'],[id,'draft','yes'],[id,'approved','  '],[id,'rejected','a'.repeat(501)],[id,'rejected','a\0b']])assert.throws(()=>decisionPayload(...args))
})
test('server-derived list separates drafts and recorded decisions without inventing data',()=>{
 assert.deepEqual(parseDecisionList({quotations:[]}),[])
 assert.deepEqual(parseDecisionList({quotations:[{...draft,unexpected:true}]}),[draft])
 assert.deepEqual(parseDecisionList({quotations:[approved]}),[approved])
})
test('reject malformed, duplicate, and incorrectly attributed decisions',()=>{
 for(const rows of [[draft,draft],[{...draft,decision_reason:'x'}],[{...approved,decided_at:'2026-12-22T10:00:00'}],[{...approved,decided_at:'bad'}],[{...approved,decided_by:'wrong'}],[{...approved,status:'new'}]])assert.throws(()=>parseDecisionList({quotations:rows}))
})
test('confirmation must match the exact decision and reason, including replay',()=>{
 const req=decisionPayload(id,'approved',approved.decision_reason)
 for(const status of ['decided','already_decided'])assert.deepEqual(parseDecisionConfirmation({status,quotation:approved},req),{status,quotation:approved})
 for(const res of [{status:'conflict',quotation:approved},{status:'decided',quotation:{...approved,status:'rejected'}},{status:'decided',quotation:{...approved,decision_reason:'different'}},{status:'decided',quotation:{...approved,id:'ea2d3578-4d82-413b-bc90-7c1ba053633b'}}])assert.throws(()=>parseDecisionConfirmation(res,req))
})
