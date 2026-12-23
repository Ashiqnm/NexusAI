import test from 'node:test'
import assert from 'node:assert/strict'
import {decimalCents,centsText,calculateAmounts,eligibleQuoteLeads,buildQuoteRequest,requestForAttempt,parseCreatedQuote} from '../src/utils/quoteCreate.js'
const id='72bd32e8-f63c-4b59-b82d-26db7de66995'
const leadId='ea2d3578-4d82-413b-bc90-7c1ba053633b'
const draft={selection:{leadId,quantity:37,unitPrice:'1249.00'},discountPercent:'12',gstPercent:'18'}
const amounts={base_amount:'46213.00',discount_amount:'5545.56',subtotal:'40667.44',gst_amount:'7320.14',final_total:'47987.58'}
test('exact money, percent arithmetic and half-up rounding',()=>{
 assert.deepEqual(calculateAmounts(37,'1249','12','18'),amounts)
 assert.equal(calculateAmounts(1,'0.05','10','10').final_total,'0.04')
 assert.equal(calculateAmounts(10000,'100000','0','100').final_total,'2000000000.00')
 assert.equal(calculateAmounts(2,'55000','10','18').final_total,'116820.00')
})
test('zero preserved and canonical decimal strings',()=>{
 assert.equal(centsText(decimalCents('00005.1')),'5.10')
 assert.equal(calculateAmounts(1,'0','100','100').final_total,'0.00')
})
test('invalid decimals, quantity and ranges rejected',()=>{
 for(const bad of ['NaN','1e3','-1','0.001','',null,' 1'])assert.throws(()=>decimalCents(bad))
 for(const q of [0,10001,1.1,'2'])assert.throws(()=>calculateAmounts(q,'10','0','0'))
 for(const [p,d,g] of [['100001','0','0'],['1','100.01','0'],['1','0','100.01']])assert.throws(()=>calculateAmounts(1,p,d,g))
})
test('only eligible leads with current active product in catalog are selectable',()=>{
 const l={id:leadId,company:'Demo',sku:'LAP-001',quantity:37,status:'new'}
 const p={sku:'LAP-001',name:'Demo laptop',price:'1249.00'}
 assert.equal(eligibleQuoteLeads([l],[p])[0].unitPrice,'1249.00')
 assert.equal(eligibleQuoteLeads([{...l,status:'lost'}],[p]).length,0)
 assert.equal(eligibleQuoteLeads([l],[]).length,0)
})
test('request validation and stable retry use immutable scalar payload',()=>{
 const request=buildQuoteRequest(draft,id)
 assert.deepEqual(request,{requestId:id,leadId,quantity:37,unitPrice:'1249.00',discountPercent:'12.00',gstPercent:'18.00'})
 assert.ok(Object.isFrozen(request))
 assert.equal(requestForAttempt(request,{...draft,gstPercent:'0'},()=>{throw Error('no new id')}),request)
 assert.throws(()=>buildQuoteRequest({...draft,gstPercent:''},id))
})
test('created and already-created responses must match exact amounts and draft status',()=>{
 const request=buildQuoteRequest(draft,id)
 const quote={id,lead_id:leadId,quantity:37,unit_price:'1249.00',discount_percent:'12.00',gst_percent:'18.00',status:'draft',...amounts}
 for(const status of ['created','already_created'])assert.equal(parseCreatedQuote({status,quotation:quote},request).quotation.final_total,'47987.58')
 for(const mismatch of [{final_total:'47987.57'},{status:'approved'},{quantity:3},{id:'wrong'},{gst_amount:null}])assert.throws(()=>parseCreatedQuote({status:'created',quotation:{...quote,...mismatch}},request))
 assert.throws(()=>parseCreatedQuote({status:'conflict',quotation:quote},request))
})
