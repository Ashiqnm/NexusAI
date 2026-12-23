export const ORDER_STATUSES=['confirmed','processing','shipped','delivered','cancelled']
export const TICKET_STATUSES=['open','in_progress','escalated','resolved','closed']
export const CATEGORIES=['delivery','damaged_product','return','refund','billing','product_issue','other']
export const PRIORITIES=['low','medium','high','urgent']
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const uuid4=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
function need(ok){if(!ok)throw new Error('Invalid support response')}
function text(v,n,nullable=false){if(v===null&&nullable)return null;need(typeof v==='string'&&v.trim()&&[...v].length<=n);return v}
function id(v){need(typeof v==='string'&&uuid.test(v));return v.toLowerCase()}
function timestamp(v,nullable=false){if(v===null&&nullable)return null;need(typeof v==='string'&&Number.isFinite(Date.parse(v))&&/(Z|[+-]\d\d:\d\d)$/.test(v));return v}
function date(v){if(v===null)return null;need(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v);return v}
function oneOf(v,values){need(values.includes(v));return v}
export function parseOrders(v){
  need(v&&Array.isArray(v.orders))
  const orders=v.orders.map(o=>{
    need(o&&Array.isArray(o.items))
    const items=o.items.map(i=>{
      need(i&&Number.isSafeInteger(i.quantity)&&i.quantity>=1&&i.quantity<=10000)
      return {product_id:id(i.product_id),sku:text(i.sku,300),name:text(i.name,300),quantity:i.quantity}
    })
    need(new Set(items.map(i=>i.product_id)).size===items.length)
    const ordered_at=timestamp(o.ordered_at),delivered_at=timestamp(o.delivered_at,true)
    need(delivered_at===null||Date.parse(delivered_at)>=Date.parse(ordered_at))
    return {id:id(o.id),order_number:text(o.order_number,60),status:oneOf(o.status,ORDER_STATUSES),ordered_at,delivered_at,tracking_number:text(o.tracking_number,300,true),estimated_delivery:date(o.estimated_delivery),customer_id:id(o.customer_id),customer_name:text(o.customer_name,300),company_name:text(o.company_name,300,true),items}
  })
  need(new Set(orders.map(o=>o.id)).size===orders.length&&new Set(orders.map(o=>o.order_number)).size===orders.length)
  return {orders}
}
export function parseTicket(t){
  need(t&&typeof t==='object')
  return {id:id(t.id),order_id:id(t.order_id),customer_id:id(t.customer_id),category:oneOf(t.category,CATEGORIES),priority:oneOf(t.priority,PRIORITIES),description:text(t.description,4000),status:oneOf(t.status,TICKET_STATUSES),created_at:timestamp(t.created_at)}
}
export function parseTickets(v){
  need(v&&Array.isArray(v.tickets))
  const tickets=v.tickets.map(parseTicket)
  need(new Set(tickets.map(t=>t.id)).size===tickets.length)
  return {tickets}
}
export function ticketPayload(draft,requestId){
  const description=typeof draft?.description==='string'?draft.description.trim():''
  if(!description||[...description].length>4000||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(description))throw new Error('Enter a valid issue description (1–4000 characters).')
  if(!uuid4.test(requestId)||!uuid.test(draft.orderId)||!CATEGORIES.includes(draft.category)||!PRIORITIES.includes(draft.priority))throw new Error('Select a valid order, category and priority.')
  return Object.freeze({requestId:requestId.toLowerCase(),orderId:draft.orderId.toLowerCase(),category:draft.category,priority:draft.priority,description})
}
export function parseCreatedTicket(v,expected){
  need(v&&['created','already_created'].includes(v.status))
  const ticket=parseTicket(v.ticket)
  need(ticket.order_id===expected.orderId&&ticket.category===expected.category&&ticket.priority===expected.priority&&ticket.description===expected.description)
  if(v.status==='created')need(ticket.status==='open')
  return {status:v.status,ticket}
}
export function searchOrders(orders,query,status){
  const term=query.trim().toLowerCase()
  return orders.filter(o=>(!status||status===o.status)&&(!term||[o.order_number,o.customer_name,o.company_name,o.tracking_number,...o.items.map(i=>i.name),...o.items.map(i=>i.sku)].some(v=>typeof v==='string'&&v.toLowerCase().includes(term))))
}
