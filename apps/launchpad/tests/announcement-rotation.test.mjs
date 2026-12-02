import test from 'node:test'
import assert from 'node:assert/strict'
import {startAnnouncementRotation,ANNOUNCEMENT_INTERVAL,ANNOUNCEMENT_TRANSITION} from '../src/announcementRotation.ts'
function clock(){
 let now=0,id=0
 const timers=new Map()
 return {
  schedule(fn,ms){timers.set(++id,{at:now+ms,fn});return id},
  cancel(id){timers.delete(id)},
  advance(ms){const until=now+ms;for(;;){const next=[...timers].filter(([,t])=>t.at<=until).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;timers.delete(next[0]);now=next[1].at;next[1].fn()}now=until},
  get now(){return now},get size(){return timers.size},
 }
}
test('whole-bar swaps occur every 30 seconds and wrap around without drift',()=>{
 const time=clock(),frames=[]
 const stop=startAnnouncementRotation(3,frame=>frames.push({at:time.now,...frame}),time)
 time.advance(ANNOUNCEMENT_INTERVAL-1);assert.equal(frames.length,0)
 time.advance(1);assert.deepEqual(frames.at(-1),{at:30000,current:1,previous:0,serial:1})
 time.advance(ANNOUNCEMENT_TRANSITION);assert.equal(frames.at(-1).previous,null)
 time.advance(2*ANNOUNCEMENT_INTERVAL-ANNOUNCEMENT_TRANSITION)
 assert.deepEqual(frames.filter(f=>f.previous!==null).map(f=>[f.at,f.current,f.previous]),[[30000,1,0],[60000,2,1],[90000,0,2]])
 stop();assert.equal(time.size,0)
})
test('unmount cancels both transition cleanup and the next rotation',()=>{
 const time=clock(),frames=[]
 const stop=startAnnouncementRotation(2,frame=>frames.push(frame),time)
 time.advance(30000);assert.equal(time.size,2)
 stop();time.advance(60000)
 assert.equal(frames.length,1);assert.equal(time.size,0)
})
test('reduced motion changes instantly and follows the current preference each time',()=>{
 const time=clock(),frames=[];let reduced=true
 const stop=startAnnouncementRotation(2,frame=>frames.push(frame),{...time,reducedMotion:()=>reduced})
 time.advance(30000);assert.equal(frames.at(-1).previous,null);assert.equal(time.size,1)
 reduced=false;time.advance(30000);assert.equal(frames.at(-1).previous,1)
 stop()
})
test('a single message or no messages schedules no rotations',()=>{
 for(const count of [0,1]){const time=clock();const stop=startAnnouncementRotation(count,()=>assert.fail('unexpected rotation'),time);time.advance(90000);assert.equal(time.size,0);stop()}
})

test('whiteboard pause holds the current message and resumes the sequence',()=>{
 const time=clock(),frames=[];let paused=false
 const stop=startAnnouncementRotation(3,frame=>frames.push(frame),{...time,paused:()=>paused})
 time.advance(30450);assert.equal(frames.at(-1).current,1)
 paused=true;time.advance(90000);assert.equal(frames.length,2)
 paused=false;time.advance(30000);assert.equal(frames.at(-1).current,2)
 stop()
})
