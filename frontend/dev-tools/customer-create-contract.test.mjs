import test from 'node:test'
import assert from 'node:assert/strict'
import { buildCustomerRequest, requestForAttempt, parseCreatedCustomer } from '../src/utils/customerCreate.js'

const id = '72bd32e8-f63c-4b59-b82d-26db7de66995'
const draft = {fullName:'Demo Customer', companyName:'Example Company'}
const payload = buildCustomerRequest(draft,id)
const confirmation = {status:'created',customer:{id,full_name:draft.fullName,company_name:draft.companyName}}

test('normalizes names and converts blank optional company to null', () => {
  assert.deepEqual(buildCustomerRequest({fullName:'  Demo Customer  ',companyName:'  '},id),
    {requestId:id,fullName:'Demo Customer',companyName:null})
  assert.equal(buildCustomerRequest({fullName:'  Demo Customer  ',companyName:'  Example Company '},id).companyName,'Example Company')
  assert.ok(Object.isFrozen(payload))
})
test('requires valid UUID v4 and bounded nonblank names', () => {
  for (const d of [{fullName:'   ',companyName:''},{fullName:'x'.repeat(121),companyName:''},
    {fullName:'Demo',companyName:'x'.repeat(161)},{fullName:12,companyName:''}]) {
    assert.throws(()=>buildCustomerRequest(d,id))
  }
  for (const bad of [null,'bad','72bd32e8-f63c-1b59-b82d-26db7de66995']) assert.throws(()=>buildCustomerRequest(draft,bad))
  assert.equal(buildCustomerRequest({fullName:'😀'.repeat(120),companyName:''},id).fullName.length,240)
})
test('retry retains the identical frozen payload and does not regenerate an ID', () => {
  let generated=0
  const generate=()=>{generated++;return id}
  const first=requestForAttempt(null,draft,generate)
  const retry=requestForAttempt(first,{fullName:'Different name',companyName:''},generate)
  assert.equal(generated,1)
  assert.equal(retry,first)
  assert.deepEqual(retry,payload)
})
test('accepts both creation and idempotent confirmation with the exact request', () => {
  for (const status of ['created','already_created']) {
    assert.deepEqual(parseCreatedCustomer({...confirmation,status},payload),
      {status,customer:{id,name:draft.fullName,company:draft.companyName}})
  }
})
test('accepts null optional company and omits unexpected fields', () => {
  const p=buildCustomerRequest({fullName:'Demo',companyName:''},id)
  assert.deepEqual(parseCreatedCustomer({status:'created',customer:{id,full_name:'Demo',company_name:null,email:'not retained'}},p),
    {status:'created',customer:{id,name:'Demo',company:null}})
})
test('rejects conflict, missing or mismatched customer results', () => {
  for (const response of [
    null,{status:'conflict',customer:null},{status:'created'},
    {...confirmation,customer:{...confirmation.customer,id:'different'}},
    {...confirmation,customer:{...confirmation.customer,full_name:'Different'}},
    {...confirmation,customer:{...confirmation.customer,company_name:null}},
  ]) assert.throws(()=>parseCreatedCustomer(response,payload))
})
