import test from 'node:test'
import assert from 'node:assert/strict'
import {parseOrders,parseTickets,ticketPayload,parseCreatedTicket,searchOrders} from '../src/utils/customerSupport.js'
const order={id:'01234567-89ab-4abc-8def-0123456789ab',order_number:'DEMO-1',status:'shipped',ordered_at:'2026-12-01T10:00:00+00:00',delivered_at:null,tracking_number:null,estimated_delivery:'2026-12-25',customer_id:'11234567-89ab-4abc-8def-0123456789ab',customer_name:'Demo Customer',company_name:null,items:[{product_id:'21234567-89ab-4abc-8def-0123456789ab',sku:'LAP-001',name:'Laptop',quantity:2}]}
const reqId='31234567-89ab-4abc-8def-0123456789ab'
const draft={orderId:order.id,category:'delivery',priority:'medium',description:' Demo inquiry. '}
const ticket={id:'41234567-89ab-4abc-8def-0123456789ab',order_id:order.id,customer_id:order.customer_id,category:draft.category,priority:draft.priority,description:'Demo inquiry.',status:'open',created_at:'2026-12-23T10:00:00+00:00'}
test('actual orders, nulls, items and filters',()=>{
  assert.deepEqual(parseOrders({orders:[{...order,secret:'omit'}]}),{orders:[order]})
  assert.deepEqual(searchOrders([order],'lap-001','shipped'),[order])
  assert.deepEqual(searchOrders([order],'not found',''),[])
  assert.deepEqual(parseOrders({orders:[]}),{orders:[]})
  assert.throws(()=>parseOrders({orders:[order,order]}))
  assert.throws(()=>parseOrders({orders:[{...order,estimated_delivery:'2026-02-31'}]}))
})
test('frozen ticket request normalized and validated',()=>{
  const payload=ticketPayload(draft,reqId)
  assert.equal(payload.description,'Demo inquiry.')
  assert(Object.isFrozen(payload))
  assert.throws(()=>ticketPayload({...draft,description:' '},reqId))
  assert.throws(()=>ticketPayload({...draft,priority:'critical'},reqId))
  assert.throws(()=>ticketPayload(draft,'bad'))
})
test('confirm matching ticket only, no substitute data',()=>{
  const payload=ticketPayload(draft,reqId)
  for(const status of ['created','already_created'])assert.deepEqual(parseCreatedTicket({status,ticket},payload),{status,ticket})
  assert.throws(()=>parseCreatedTicket({status:'created',ticket:{...ticket,description:'changed'}},payload))
  assert.throws(()=>parseCreatedTicket({status:'created',ticket:{...ticket,status:'closed'}},payload))
  assert.throws(()=>parseTickets({tickets:[ticket,ticket]}))
  assert.deepEqual(parseTickets({tickets:[{...ticket,request_key:reqId}]}),{tickets:[ticket]})
})
