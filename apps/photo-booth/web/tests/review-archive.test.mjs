import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PhotoReviewArchive} from '../src/photobooth/reviewArchive.ts';
const photo='data:image/jpeg;base64,Y2FtZXJh';
const ok=(value={})=>new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}});
test('only an explicitly capable native station receives originals',async()=>{
 for(const capability of [()=>ok({managed:false,photo_archive:true}),()=>ok({managed:true}),()=>new Response('<html>SPA fallback</html>')]){
  const calls=[];const archive=new PhotoReviewArchive(async(path)=>{calls.push(path);return capability();});
  const id=archive.capture(photo);assert.equal(await archive.follow(id,'session'),false);assert.deepEqual(calls,['/station-photos/status']);
 }
});
test('copies exact original bytes, then links only the opaque session for background retrieval',async()=>{
 const calls=[];let release;const originalReady=new Promise(resolve=>release=resolve);const messages=[];
 const archive=new PhotoReviewArchive(async(path,options)=>{
  calls.push({path,options});
  if(path==='/station-photos/status')return ok({managed:true,photo_archive:true});
  if(path.endsWith('/original')){await originalReady;assert.equal(await options.body.text(),'camera');return ok({saved:true});}
  return ok({following:true});
 },m=>messages.push(m));
 await archive.available;
 assert.match(messages.at(-1),/keeps your original/);
 const id=archive.capture(photo,new Date(2026,10,29));const following=archive.follow(id,'session-123');
 await new Promise(resolve=>setImmediate(resolve));assert.equal(calls.length,2);
 release();assert.equal(await following,true);
 assert.match(id,/^2026-11-29-/);
 const {options}=calls.at(-1);assert.deepEqual(JSON.parse(options.body),{session_id:'session-123'});
 assert.equal(options.keepalive,true);assert.equal(options.headers['X-Station-Archive'],'1');
 assert.equal(messages.at(-1),'');
});
test('transient local failures retry without blocking generation or linking a lost original',async()=>{
 let uploads=0,linked=0;const messages=[];
 const archive=new PhotoReviewArchive(async(path)=>{
  if(path.endsWith('/status'))return ok({managed:true,photo_archive:true});
  if(path.endsWith('/original')){uploads++;return new Response('',{status:500});}
  linked++;return ok();
 },m=>messages.push(m));
 const id=archive.capture(photo);assert.equal(await archive.follow(id,'session'),false);
 assert.equal(uploads,3);assert.equal(linked,0);assert.match(messages.at(-1),/could not be saved/);
});
test('leaving result screen does not cancel a pending original and session association',async()=>{
 let release;const pending=new Promise(resolve=>release=resolve);const calls=[];const messages=[];
 const archive=new PhotoReviewArchive(async(path)=>{
  calls.push(path);if(path==='/station-photos/status')return ok({managed:true,photo_archive:true});
  if(path.endsWith('/original'))await pending;return ok();
 },m=>messages.push(m));
 const first=archive.capture(photo);const follow=archive.follow(first,'first-session');archive.reset();
 const second=archive.capture(photo);assert.notEqual(first,second);release();
 assert.equal(await follow,true);assert.ok(calls.includes(`/station-photos/${first}/session`));
 assert.ok(!messages.at(-1).includes('will also keep'));
});
test('default transport calls browser fetch without using the archive as its receiver',async()=>{
 const previous=globalThis.fetch;
 globalThis.fetch=function(){assert.ok(this===undefined||this===globalThis);return Promise.resolve(ok({managed:true,photo_archive:true}));};
 try{const archive=new PhotoReviewArchive();assert.equal(await archive.available,true);}finally{globalThis.fetch=previous;}
});
test('successful original copy does not show a saved-for-review message',async()=>{
 const messages=[];
 const archive=new PhotoReviewArchive(async(path)=>{
  if(path==='/station-photos/status')return ok({managed:true,photo_archive:true});
  return ok({saved:true});
 },m=>messages.push(m));
 await archive.available;
 archive.capture(photo);
 await new Promise(resolve=>setTimeout(resolve,20));
 assert.ok(!messages.some(message=>message==='Original photo saved locally for staff review.'));
});
