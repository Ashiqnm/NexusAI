import test from 'node:test'
import assert from 'node:assert/strict'
import {parseSupervisor} from '../src/utils/supervisor.js'
const result={route:'out_of_stock',service:'Sales',title:'Out-of-stock products',source:'Sales catalog',status:'ok',as_of:'2026-12-23T10:00:00+00:00',note:'Demo data',items:[{label:'USB Hub',value:'0',detail:'ACC-002 · units'}]}
const fixture={status:'routed',routes:['out_of_stock'],results:[result]}
test('valid result with explicit route and source',()=>assert.deepEqual(parseSupervisor(fixture),fixture))
test('unsupported and model unavailable contain no tool output',()=>{for(const status of ['greeting','unsupported','model_unavailable','unverified'])assert.equal(parseSupervisor({status,routes:[],results:[]}).status,status)})
test('reject unexpected, duplicate and mismatched routes',()=>{for(const v of [{...fixture,routes:['delete']},{...fixture,results:[{...result,service:'Customer Support'}]},{...fixture,routes:['out_of_stock','out_of_stock'],results:[result,result]},{...fixture,results:[{...result,items:[]}]},{...fixture,status:'unsupported'}])assert.throws(()=>parseSupervisor(v))})
