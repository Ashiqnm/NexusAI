import {test} from 'node:test'
import assert from 'node:assert/strict'
import {schedulePayload,resolvePayload,parseFollowupList,eligibleFollowupQuotes,parseScheduleConfirmation,parseResolveConfirmation} from '../src/utils/followupManagement.js'
const Q='72bd32e8-f63c-4b59-b82d-26db7de66995',L='ea2d3578-4d82-413b-bc90-7c1ba053633b',F='c501916d-a95a-4c25-9e4d-d644c3a622f3'
const local='2026-12-23T10:00',at=new Date(local).toISOString(),now=new Date('2026-12-22T10:00').getTime()
const row={id:F,lead_id:L,quotation_id:Q,scheduled_at:at,channel:'phone',status:'pending',completed_at:null,crm_resolved_at:null,crm_resolved_by:null}
const done={...row,status:'completed',completed_at:at,crm_resolved_at:at,crm_resolved_by:'nexus_crm_followup_writer'}
test('schedule converts local date/time to UTC, validates date and channel',()=>{
 assert.deepEqual(schedulePayload(Q,local,'phone',now),{quotationId:Q,scheduledAt:at,channel:'phone'})
 for(const args of [['bad',local,'phone'],[Q,'2026-12-21T10:00','phone'],[Q,'2027-12-24T10:00','phone'],[Q,'2027-02-30T10:00','phone'],[Q,local,'sms']])assert.throws(()=>schedulePayload(...args,now))
})
test('eligible quotations require approval, scope and no existing follow-up',()=>{
 const quote={id:Q,status:'approved'}
 assert.deepEqual(eligibleFollowupQuotes({quotations:[quote],followups:[]},{quote_ids:[Q],followups:[]}),[quote])
 for(const [snap,list] of [[{quotations:[{...quote,status:'rejected'}],followups:[]},{quote_ids:[Q],followups:[]}],[{quotations:[quote],followups:[{quotationId:Q}]},{quote_ids:[Q],followups:[]}],[{quotations:[quote],followups:[]},{quote_ids:[Q],followups:[row]}],[{quotations:[quote],followups:[]},{quote_ids:[],followups:[]}]])assert.deepEqual(eligibleFollowupQuotes(snap,list),[])
})
test('list rejects invalid scope, duplicates and incomplete timestamps',()=>{
 assert.deepEqual(parseFollowupList({quote_ids:[],followups:[]}),{quote_ids:[],followups:[]})
 assert.deepEqual(parseFollowupList({quote_ids:[Q],followups:[{...row,extra:1}]}),{quote_ids:[Q],followups:[row]})
 for(const d of [{quote_ids:[],followups:[row]},{quote_ids:[Q,Q],followups:[]},{quote_ids:[Q],followups:[row,row]},{quote_ids:[Q],followups:[{...done,crm_resolved_by:'admin'}]},{quote_ids:[Q],followups:[{...row,scheduled_at:'2026-12-22T10:00'}]}])assert.throws(()=>parseFollowupList(d))
})
test('schedule confirmation matches exact quote, schedule and channel',()=>{
 const req=schedulePayload(Q,local,'phone',now)
 assert.deepEqual(parseScheduleConfirmation({status:'scheduled',followup:row},req),{status:'scheduled',followup:row})
 assert.equal(parseScheduleConfirmation({status:'already_scheduled',followup:done},req).followup.status,'completed')
 for(const r of [{...row,channel:'email'},{...row,scheduled_at:'2026-12-25T10:00:00.000Z'},done])assert.throws(()=>parseScheduleConfirmation({status:'scheduled',followup:r},req))
})
test('resolution confirms immutable terminal state and rejects mismatches',()=>{
 const req=resolvePayload(F,'completed')
 assert(Object.isFrozen(req))
 assert.throws(()=>resolvePayload(F,'pending'))
 for(const status of ['resolved','already_resolved'])assert.deepEqual(parseResolveConfirmation({status,followup:done},req),{status,followup:done})
 assert.throws(()=>parseResolveConfirmation({status:'resolved',followup:row},req))
 assert.throws(()=>parseResolveConfirmation({status:'resolved',followup:{...done,completed_at:null}},req))
})
