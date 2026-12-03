import {test,afterEach} from 'node:test'
import assert from 'node:assert/strict'
import {openCamera} from '../src/photobooth/camera.ts'
const originals=new Map()
function replace(key,value){if(!originals.has(key))originals.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,value,writable:true})}
afterEach(()=>{for(const [key,descriptor] of originals){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key]}originals.clear()})
function setup({search='',error,playError}={}){
 let requested,stopped=0,cancelled=0,calls=0,paused=0
 const track={stop:()=>stopped++,getSettings:()=>({deviceId:'camera-2'})}
 const stream={getTracks:()=>[track],getVideoTracks:()=>[track]}
 const context=new Proxy({createLinearGradient:()=>({addColorStop(){}})},{get:(target,key)=>key in target?target[key]:()=>{}})
 replace('location',{search})
 replace('navigator',{mediaDevices:{getUserMedia:async constraints=>{requested=constraints;calls++;if(error)throw error;return stream}}})
 replace('document',{createElement:tag=>tag==='video'?{pause:()=>paused++,play:async()=>{if(playError)throw playError},videoWidth:1920,videoHeight:1080}:{getContext:()=>context,toDataURL:()=> 'data:image/jpeg;base64,sample'}})
 replace('requestAnimationFrame',()=>42);replace('cancelAnimationFrame',id=>{assert.equal(id,42);cancelled++})
 return {requested:()=>requested,stopped:()=>stopped,cancelled:()=>cancelled,calls:()=>calls,paused:()=>paused}
}
test('default camera requests video only and releases its tracks',async()=>{const x=setup(),camera=await openCamera();assert.equal(camera.live,true);assert.equal(x.requested().audio,false);assert.equal(x.requested().video.facingMode,'user');assert.equal(camera.deviceId,'camera-2');camera.stop();assert.equal(x.stopped(),1);assert.equal(x.paused(),1);assert.equal(camera.el.srcObject,null)})
test('selected camera is requested by exact device ID',async()=>{const x=setup();await openCamera('usb-camera');assert.deepEqual(x.requested().video.deviceId,{exact:'usb-camera'});assert.equal(x.requested().video.facingMode,undefined)})
test('denied permission supplies an actionable retry message',async()=>{setup({error:new DOMException('denied','NotAllowedError')});const camera=await openCamera();assert.equal(camera.live,false);assert.match(camera.error,/Allow Camera/);camera.stop()})
test('busy cameras provide a different error',async()=>{setup({error:new DOMException('busy','NotReadableError')});assert.match((await openCamera()).error,/busy/)})
test('video playback failure releases the acquired camera',async()=>{const x=setup({playError:new Error('play failed')});assert.equal((await openCamera()).live,false);assert.equal(x.stopped(),1)})
test('explicit synthetic mode never opens hardware and stops its animation',async()=>{const x=setup({search:'?testcam=1'}),camera=await openCamera();assert.equal(x.calls(),0);assert.equal(camera.live,false);camera.stop();assert.equal(x.cancelled(),1)})
test('an unanswered permission request times out and stops a late stream',async()=>{
 const x=setup();let grant,calls=0
 replace('navigator',{mediaDevices:{getUserMedia:()=>{calls++;return new Promise(resolve=>{grant=resolve})}}})
 const camera=await openCamera(undefined,5)
 assert.equal(camera.live,false);assert.match(camera.error,/waiting for permission/)
 const retry=await openCamera(undefined,5);assert.equal(retry.live,false);assert.equal(calls,1);retry.stop()
 let stopped=0
 grant({getTracks:()=>[{stop:()=>stopped++}]})
 await new Promise(resolve=>setTimeout(resolve,0))
 assert.equal(stopped,1);camera.stop();assert.equal(x.cancelled(),2)
})
test('video that never becomes playable releases the acquired stream on timeout',async()=>{
 const x=setup();replace('document',{createElement:tag=>tag==='video'?{play:()=>new Promise(()=>{}),pause(){}}:{getContext:()=>new Proxy({createLinearGradient:()=>({addColorStop(){}})},{get:(target,key)=>key in target?target[key]:()=>{}})}})
 const camera=await openCamera(undefined,5)
 assert.equal(camera.live,false);assert.equal(x.stopped(),1);camera.stop()
})
test('group capture uses a wide frame to include people at the sides',async()=>{
 const x=setup(),camera=await openCamera();const draws=[];let canvas
 replace('document',{createElement:tag=>{assert.equal(tag,'canvas');return canvas={getContext:()=>({translate(){},scale(){},drawImage(...args){draws.push(args)}}),toDataURL:()=> 'wide-photo'}}})
 assert.equal(camera.capture(true),'wide-photo');assert.equal(canvas.width,1024);assert.equal(canvas.height,768)
 assert.ok(draws[0][3]>=1440);camera.stop();assert.equal(x.stopped(),1)
})
