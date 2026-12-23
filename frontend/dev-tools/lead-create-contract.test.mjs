import test from 'node:test'
import assert from 'node:assert/strict'
import {buildLeadRequest,normalizeBudget,requestForAttempt,parseCreatedLead} from '../src/utils/leadCreate.js'
const id='72bd32e8-f63c-4b59-b82d-26db7de66995'
const customerId='ea2d3578-4d82-413b-bc90-7c1ba053633b'
const draft={customerId,sku:'LAP-001',quantity:'2',budget:'00100.5'}
test('canonical decimal budget, UUID and integer quantity',()=>{
 assert.deepEqual(buildLeadRequest(draft,id),{requestId:id,customerId,sku:'LAP-001',quantity:2,budget:'100.50'})
 assert.equal(normalizeBudget('999999999999.99'),'999999999999.99')
 assert.equal(normalizeBudget('0'),'0.00')
 assert.equal(normalizeBudget(''),null)
})
test('rejects invalid quantities, invalid IDs and budget values',()=>{
 for(const qty of ['0','-1','1.2','1e2','10001','']) assert.throws(()=>buildLeadRequest({...draft,quantity:qty},id))
 for(const budget of ['-1','1e2','0.001','1000000000000','1,000','NaN',' 5']) assert.throws(()=>buildLeadRequest({...draft,budget},id))
 assert.throws(()=>buildLeadRequest({...draft,customerId:'random'},id))
 assert.throws(()=>buildLeadRequest({...draft,sku:''},id))
 assert.throws(()=>buildLeadRequest(draft,'bad'))
})
test('retry keeps exact frozen request',()=>{
 const pending=buildLeadRequest(draft,id)
 assert.ok(Object.isFrozen(pending))
 assert.equal(requestForAttempt(pending,{...draft,quantity:'3'},()=>{throw Error('new id')}),pending)
})
test('accepts matching created and already_created confirmations',()=>{
 const expected=buildLeadRequest(draft,id)
 const lead={id,customer_id:customerId,sku:draft.sku,quantity:2,budget:'100.50',unexpected:'ignored'}
 for(const status of ['created','already_created']){
  const result=parseCreatedLead({status,lead},expected)
  assert.equal(result.status,status)
  assert.equal(result.lead.budget,'100.50')
  assert.equal(Object.hasOwn(result.lead,'unexpected'),false)
 }
})
test('null budget stays null, not zero or blank string',()=>{
 const expected=buildLeadRequest({...draft,budget:''},id)
 const lead={id,customer_id:customerId,sku:draft.sku,quantity:2,budget:null}
 assert.equal(parseCreatedLead({status:'created',lead},expected).lead.budget,null)
 for(const budget of ['','0.00',undefined]) assert.throws(()=>parseCreatedLead({status:'created',lead:{...lead,budget}},expected))
})
test('rejects conflict, missing lead and mismatched payload',()=>{
 const expected=buildLeadRequest(draft,id)
 const lead={id,customer_id:customerId,sku:draft.sku,quantity:2,budget:'100.50'}
 assert.throws(()=>parseCreatedLead({status:'conflict',lead},expected))
 assert.throws(()=>parseCreatedLead({status:'created'},expected))
 for(const delta of [{id:'other'},{customer_id:'other'},{sku:'other'},{quantity:3},{budget:'101.00'}]) assert.throws(()=>parseCreatedLead({status:'created',lead:{...lead,...delta}},expected))
})
