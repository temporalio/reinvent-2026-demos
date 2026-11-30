import test from 'node:test'
import assert from 'node:assert/strict'
import {queueDemoOpen,flushDemoOpens,USAGE_PREFIX} from '../src/demoUsage.ts'
function storage(){const rows=new Map();return {get length(){return rows.size},key:i=>[...rows.keys()][i]??null,setItem:(k,v)=>rows.set(k,v),getItem:k=>rows.get(k)??null,removeItem:k=>rows.delete(k)}}
const event={id:'a'.repeat(32),demo:'loan',opened_at:'2026-11-30T15:00:00.000Z'}
test('receipts survive a failed delivery and a fresh sender, remove only after durable acknowledgement',async()=>{
 const disk=storage();queueDemoOpen(disk,event)
 await assert.rejects(flushDemoOpens(disk,async()=>{throw Error('offline')}))
 assert.equal(disk.length,1)
 await flushDemoOpens(disk,async()=>false);assert.equal(disk.length,1)
 await flushDemoOpens(disk,async e=>{assert.deepEqual(e,event);return true})
 assert.equal(disk.length,0)
})
test('parallel tabs and newly queued receipts do not overwrite each other',async()=>{
 const disk=storage();disk.setItem('other-setting','keep');queueDemoOpen(disk,event)
 const second={...event,id:'b'.repeat(32)}
 await flushDemoOpens(disk,async()=>{queueDemoOpen(disk,second);return true})
 assert.equal(disk.getItem(USAGE_PREFIX+event.id),null)
 assert.deepEqual(JSON.parse(disk.getItem(USAGE_PREFIX+second.id)),second)
 assert.equal(disk.getItem('other-setting'),'keep')
})
