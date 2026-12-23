export const TRANSITIONS=Object.freeze({open:['in_progress','escalated'],in_progress:['escalated','resolved'],escalated:['in_progress','resolved'],resolved:['in_progress','closed'],closed:[]})
export const allowedTransitions=status=>TRANSITIONS[status]??[]
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const uuid4=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const role='nexus_support_ticket_manager'
function need(ok){if(!ok)throw new Error('Invalid ticket lifecycle response')}
function id(v){need(typeof v==='string'&&uuid.test(v));return v.toLowerCase()}
function validReason(v){return typeof v==='string'&&v.trim()&&[...v].length<=500&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v)}
export function transitionPayload(draft,requestId){
  const reason=draft?.reason?.trim()
  if(!validReason(reason))throw new Error('Enter a valid reason (1–500 characters).')
  if(!uuid4.test(requestId)||!uuid.test(draft.ticketId)||!allowedTransitions(draft.fromStatus).includes(draft.toStatus))throw new Error('Select a valid ticket and next status.')
  return Object.freeze({requestId:requestId.toLowerCase(),ticketId:draft.ticketId.toLowerCase(),fromStatus:draft.fromStatus,toStatus:draft.toStatus,reason})
}
function parseEvent(e){
  need(e&&uuid4.test(e.request_id)&&allowedTransitions(e.from_status).includes(e.to_status)&&validReason(e.reason)&&e.reason===e.reason.trim()&&e.changed_by===role)
  need(typeof e.changed_at==='string'&&Number.isFinite(Date.parse(e.changed_at))&&/(Z|[+-]\d\d:\d\d)$/.test(e.changed_at))
  return {request_id:id(e.request_id),ticket_id:id(e.ticket_id),from_status:e.from_status,to_status:e.to_status,reason:e.reason,changed_at:e.changed_at,changed_by:role}
}
export function parseLifecycle(v){
  need(v&&Array.isArray(v.tickets)&&Array.isArray(v.events))
  const tickets=v.tickets.map(t=>{need(t&&Object.hasOwn(TRANSITIONS,t.status));return {id:id(t.id),status:t.status}})
  const events=v.events.map(parseEvent),ids=new Set(tickets.map(t=>t.id))
  need(ids.size===tickets.length&&new Set(events.map(e=>e.request_id)).size===events.length&&events.every(e=>ids.has(e.ticket_id)))
  return {tickets,events}
}
export function parseTransition(v,expected){
  need(v&&['changed','already_changed'].includes(v.status))
  const event=parseEvent(v.event)
  need(event.request_id===expected.requestId&&event.ticket_id===expected.ticketId&&event.from_status===expected.fromStatus&&event.to_status===expected.toStatus&&event.reason===expected.reason)
  return {status:v.status,event}
}
