import test from 'node:test'
import assert from 'node:assert/strict'
import {parseBusinessInsights} from '../src/utils/businessInsights.js'
const card={id:'overdue_orders',category:'orders',label:'Overdue orders',count:2,action:'Review overdue orders.'}
const fixture={source:'local_ai',focus:'orders',as_of:'2026-12-23T10:00:00+00:00',cards:[card]}
test('validates local AI and deterministic fallback',()=>{assert.deepEqual(parseBusinessInsights(fixture,'orders'),fixture);assert.equal(parseBusinessInsights({...fixture,source:'rules_fallback'},'orders').source,'rules_fallback')})
test('rejects unverified or conflicting metrics',()=>{for(const invalid of [{...fixture,source:'unknown'},{...fixture,cards:[{...card,count:-1}]},{...fixture,cards:[{...card,id:'fake'}]},{...fixture,cards:[card,card]},{...fixture,cards:[{...card,count:'2'}]},{...fixture,focus:'support'},{...fixture,as_of:'not a date'}])assert.throws(()=>parseBusinessInsights(invalid,'orders'))})
