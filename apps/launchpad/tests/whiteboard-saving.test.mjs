import test from 'node:test'
import assert from 'node:assert/strict'
import {createDrawingSaver} from '../src/whiteboard/drawingSaver.ts'
function fixture(){
 let writes=0,id=0
 const jobs=new Map()
 const saver=createDrawingSaver(()=>writes++,{schedule:fn=>{jobs.set(++id,fn);return id},cancel:id=>jobs.delete(id)})
 return {saver,jobs,writes:()=>writes,tick(){for(const [id,fn] of [...jobs]){jobs.delete(id);fn()}}}
}
test('serialization waits for all drawing pointers to release and a quiet gap',()=>{
 const f=fixture()
 f.saver.pointerDown(1);f.saver.pointerDown(2)
 for(let i=0;i<100;i++)f.saver.changed()
 assert.equal(f.jobs.size,0);assert.equal(f.writes(),0)
 f.saver.pointerUp(1);assert.equal(f.jobs.size,0)
 f.saver.pointerUp(2);assert.equal(f.jobs.size,1)
 f.saver.changed();assert.equal(f.jobs.size,1)
 f.saver.pointerDown(3);assert.equal(f.jobs.size,0)
 f.saver.pointerUp(3);f.tick();assert.equal(f.writes(),1)
})
test('closing flushes the latest pending scene exactly once and cancels scheduled work',()=>{
 const f=fixture();f.saver.changed();f.saver.flush();f.tick()
 assert.equal(f.writes(),1);assert.equal(f.jobs.size,0)
 f.saver.pointerDown(1);f.saver.changed();f.saver.flush()
 assert.equal(f.writes(),2)
 f.saver.release();f.tick();assert.equal(f.writes(),2)
})
