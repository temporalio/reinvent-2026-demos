import {test} from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {existsSync} from 'node:fs'
registerHooks({resolve(specifier,context,next){if(specifier.startsWith('.')){const url=new URL(specifier+'.ts',context.parentURL);if(existsSync(url))return next(url.href,context)}return next(specifier,context)}})
const {FlightNet}=await import('../src/flight/net.ts')
function storage(){const rows=new Map();return {getItem:key=>rows.get(key)??null,setItem:(key,value)=>rows.set(key,value),removeItem:key=>rows.delete(key)}}
function reset(){globalThis.localStorage=storage();globalThis.sessionStorage=storage()}
const empty={entries:[],champions:[],day_label:'Today',total_games:0}
test('a failed submission stays visible after a successful empty shared read and reload',async()=>{
 reset();let fail=true
 const request=async()=>{if(fail)throw Error('submission unavailable');return empty}
 const net=new FlightNet(request);net.sessionId='score-1';net.name='Pilot one'
 const result=await net.finish({score:12345,deploys:2});assert.equal(result.shared,false)
 fail=false;const board=await new FlightNet(request).leaderboard()
 assert.deepEqual(board.entries,[]);assert.equal(board.local_entries[0].score,12345);assert.equal(board.local_entries[0].session_id,'score-1')
})
test('successful submissions are shared, and late shared results do not duplicate local rows',async()=>{
 reset();const entry={session_id:'score-2',name:'Pilot two',score:5000,station:'2',deploys:1,at:new Date().toISOString()}
 const net=new FlightNet(async()=>({rank:1,score:5000,name:entry.name,top:[entry]}));net.sessionId=entry.session_id;net.name=entry.name
 assert.equal((await net.finish({score:5000,deploys:1})).shared,true)
 assert.deepEqual((await new FlightNet(async()=>empty).leaderboard()).local_entries,[])
 const late=new FlightNet(async()=>{throw Error('timeout')});late.sessionId='score-3';late.name='Late pilot';await late.finish({score:6000,deploys:1})
 const board=await new FlightNet(async()=>({...empty,entries:[{...entry,session_id:'score-3',name:'Late pilot'}]})).leaderboard()
 assert.deepEqual(board.local_entries,[])
})
test('failed session startup remains diagnosable after a healthy leaderboard read',async()=>{
 reset();let fail=true;const net=new FlightNet(async()=>{if(fail)throw Error('422 invalid request');return empty})
 assert.equal(await net.createSession('Pilot three'),false);fail=false
 await net.finish({score:7000,deploys:1});await net.leaderboard()
 assert.deepEqual(net.scoreFailure,{stage:'Session start',status:422})
})
test('failed new flights cannot display a previous flight workflow or state',async()=>{
 reset();let fail=false;const net=new FlightNet(async()=>{if(fail)throw Error('503 unavailable');return {session_id:'old',workflow_id:'flightsim-old',temporal_ui_url:'/old-workflow',name:'Old pilot'}})
 assert.equal(await net.createSession('Old pilot'),true);net.lastState={score:1000};fail=true
 assert.equal(await net.createSession('New pilot'),false)
 assert.equal(net.sessionId,null);assert.equal(net.workflowId,null);assert.equal(net.workflowUrl,null);assert.equal(net.lastState,null)
})
test('explicit browser-only play clears prior flight identity and keeps the connection failure',()=>{
 reset();const net=new FlightNet(async()=>empty);net.sessionId='old';net.workflowId='old-workflow';net.lastState={score:1};net.scoreFailure={stage:'Session start',status:503}
 net.useBrowserOnly('Browser pilot');assert.equal(net.sessionId,null);assert.equal(net.workflowId,null);assert.equal(net.lastState,null);assert.equal(net.name,'Browser pilot');assert.equal(net.online,false);assert.equal(net.scoreFailure.status,503)
})
