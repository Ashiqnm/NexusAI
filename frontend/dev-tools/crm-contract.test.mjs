import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCRM, statusesOf, statusCounts, selectCRM, customerActivity, displayDecimal } from '../src/utils/crm.js'

const stamp = '2026-12-21T06:25:17.123456+00:00'
function fixture() {
  return {status:'success',crm:{
    as_of:stamp,scope:'Test-only synthetic development CRM',
    customers:[
      {customer_id:'customer-1',full_name:'Demo Person A',company_name:'Example Company',contact_email:'not retained'},
      {customer_id:'customer-2',full_name:'Demo Person B',company_name:'Other Company'},
    ],
    leads:[
      {lead_id:'lead-1',customer_id:'customer-1',company_name:'Example Company',sku:'SKU-1',product_name:'Demo item',quantity:2,budget:'12345.00',lead_score:null,status:'qualified',created_at:stamp},
      {lead_id:'lead-2',customer_id:'customer-2',company_name:'Other Company',sku:null,product_name:null,quantity:null,budget:null,lead_score:0,status:'new',created_at:stamp},
    ],
    quotations:[{quotation_id:'quote-1',lead_id:'lead-1',company_name:'Example Company',product_name:'Demo item',quantity:2,discount_percent:'0.00',gst_percent:'18.00',final_total:'1000.50',status:'draft',created_at:stamp,decided_at:null}],
    followups:[{followup_id:'follow-1',lead_id:'lead-1',quotation_id:null,company_name:'Example Company',channel:'email',status:'pending',scheduled_at:stamp,completed_at:null,created_at:stamp}],
  }}
}
test('CRM snapshot retains only allowed fields and preserves null versus zero', () => {
  const c = parseCRM(fixture())
  assert.equal(c.customers.length,2)
  assert.equal(c.leads.length,2)
  assert.equal(c.quotations.length,1)
  assert.equal(c.followups.length,1)
  assert.equal(c.leads[0].score,null)
  assert.equal(c.leads[1].score,0)
  assert.equal(c.leads[1].budget,null)
  assert.equal(c.quotations[0].total,'1000.50')
  assert.equal(c.followups[0].quotationId,null)
  assert.equal(c.followups[0].completedAt,null)
  assert.equal('contact_email' in c.customers[0],false)
})
test('CRM search, statuses and counts are data-derived and non-mutating', () => {
  const {leads,customers,followups} = parseCRM(fixture())
  const saved = structuredClone(leads)
  assert.deepEqual(statusesOf(leads),['new','qualified'])
  assert.deepEqual(statusCounts(leads),[['new',1],['qualified',1]])
  assert.deepEqual(selectCRM(leads,{query:' demo ITEM ',status:'qualified'}).map(r=>r.id),['lead-1'])
  assert.equal(selectCRM(leads,{query:'sku-1',status:'new'}).length,0)
  assert.equal(selectCRM(customers,{query:'person b'})[0].id,'customer-2')
  assert.equal(selectCRM(followups,{query:'EMAIL'})[0].id,'follow-1')
  assert.deepEqual(leads,saved)
})
test('related record counts use IDs rather than company names', () => {
  const data = fixture()
  data.crm.customers[1].company_name = data.crm.customers[0].company_name
  const activity = customerActivity(parseCRM(data))
  assert.deepEqual(activity.get('customer-1'),{leads:1,quotations:1,followups:1})
  assert.deepEqual(activity.get('customer-2'),{leads:1,quotations:0,followups:0})
})
test('decimal values display without floating-point rounding or invented currency', () => {
  assert.equal(displayDecimal('900719925474099312345.120001','en-US'),'900,719,925,474,099,312,345.120001')
  assert.equal(displayDecimal('0.00','en-US'),'0.00')
  assert.equal(displayDecimal(null,'en-US'),'—')
})
test('empty CRM lists are valid and do not generate substitute records', () => {
  const data = fixture()
  for (const key of ['customers','leads','quotations','followups']) data.crm[key]=[]
  const c = parseCRM(data)
  assert.equal(c.customers.length,0)
  assert.equal(customerActivity(c).size,0)
  assert.deepEqual(statusCounts(c.quotations),[])
  assert.deepEqual(selectCRM(c.leads),[])
})
test('invalid records, absent fields, duplicates, and timestamps are rejected', () => {
  assert.throws(()=>parseCRM({status:'error',crm:fixture().crm}))
  for (const mutate of [
    c=>delete c.customers,
    c=>c.as_of='bad timestamp',
    c=>c.customers[0].customer_id='',
    c=>c.leads[0].budget=42,
    c=>c.leads[0].lead_score=-1,
    c=>delete c.leads[0].lead_score,
    c=>c.leads[1].lead_id=c.leads[0].lead_id,
    c=>c.quotations[0].final_total='estimated',
    c=>c.quotations[0].decided_at='bad date',
    c=>c.followups[0].completed_at='bad date',
    c=>c.followups[0].status=null,
  ]) {
    const data = fixture()
    mutate(data.crm)
    assert.throws(()=>parseCRM(data))
  }
})
