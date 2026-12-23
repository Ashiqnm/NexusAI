import test from 'node:test'
import assert from 'node:assert/strict'
import {allowedTransitions,transitionPayload,parseLifecycle,parseTransition} from '../src/utils/ticketLifecycle.js'
const ticketId='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',requestId='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const draft={ticketId,fromStatus:'open',toStatus:'in_progress',reason:' Reviewed '}
const payload=transitionPayload(draft,requestId)
const event={request_id:requestId,ticket_id:ticketId,from_status:'open',to_status:'in_progress',reason:'Reviewed',changed_at:'2026-12-23T10:00:00+00:00',changed_by:'nexus_support_ticket_manager'}
test('allowed graph and closed terminal',()=>{assert.deepEqual(allowedTransitions('open'),['in_progress','escalated']);assert.deepEqual(allowedTransitions('closed'),[]);assert.deepEqual(allowedTransitions('resolved'),['in_progress','closed']);assert.throws(()=>transitionPayload({...draft,toStatus:'closed'},requestId))})
test('frozen normalized request',()=>{assert.ok(Object.isFrozen(payload));assert.equal(payload.reason,'Reviewed');assert.throws(()=>transitionPayload({...draft,reason:' '},requestId));assert.throws(()=>transitionPayload(draft,ticketId))})
test('validated list and event history',()=>{const data={tickets:[{id:ticketId,status:'in_progress'}],events:[event]};assert.deepEqual(parseLifecycle(data),data);assert.throws(()=>parseLifecycle({...data,tickets:[]}));assert.throws(()=>parseLifecycle({...data,events:[event,event]}));assert.throws(()=>parseLifecycle({...data,events:[{...event,changed_by:'other'}]}))})
test('match exact confirmed change and retry',()=>{for(const status of ['changed','already_changed'])assert.deepEqual(parseTransition({status,event},payload),{status,event});assert.throws(()=>parseTransition({status:'changed',event:{...event,reason:'different'}},payload));assert.throws(()=>parseTransition({status:'conflict'},payload))})
