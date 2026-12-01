import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const source=fs.readFileSync(new URL('../public/booth/embed.js',import.meta.url),'utf8')
const origin='https://booth.example'
const settle=()=>new Promise(resolve=>setImmediate(resolve))
async function fixture(base,href,{marked=false,hostname='booth.example',button=false}={}){
 const messages=[],listeners={}
 class Element {closest(){return anchor}}
 const attrs=new Map(marked?[['data-booth-workflow','true']]:[])
 attrs.set('target','_blank')
 if(button)attrs.set('data-booth-href',href)
 // A button carries its destination in data-booth-href and has no href property.
 const anchor=Object.assign(new Element(),button?{}:{href},{textContent:'View workflow ↗',hasAttribute:k=>attrs.has(k),getAttribute:k=>attrs.get(k)??null,setAttribute:(k,v)=>attrs.set(k,v),removeAttribute:k=>attrs.delete(k)})
 const parent={postMessage:message=>messages.push(message)}
 const location={origin,hostname,href:origin+'/no-roads/?booth=1',pathname:'/no-roads/',search:'?booth=1'}
 const document={documentElement:{dataset:{}},head:{append(){}},body:{},readyState:'complete',querySelectorAll:()=>[anchor],createElement:()=>({addEventListener(){}}),addEventListener:(name,fn)=>{listeners[name]=fn}}
 const window={addEventListener(){}}
 vm.runInNewContext(source,{window,parent,location,document,URL,URLSearchParams,Element,MutationObserver:class {observe(){}},fetch:async path=>({ok:true,json:async()=>path==='/runtime-config.json'?{temporalUi:base}:{}})})
 await settle()
 return {messages,attrs,async click(){let prevented=false;listeners.click({target:anchor,preventDefault(){prevented=true},stopPropagation(){}});await settle();return prevented}}
}
test('cloud workflow links map through a configured proxy root and activate the panel',async()=>{
 const f=await fixture('/_temporal/primary/','https://cloud.temporal.io/namespaces/demo/workflows/job-1/run-2/timeline')
 assert.equal(f.attrs.has('target'),false)
 assert.equal(await f.click(),true)
 const event=f.messages.at(-1)
 assert.equal(event.type,'booth:workflow');assert.equal(event.activate,true)
 assert.equal(event.url,origin+'/_temporal/primary/namespaces/demo/workflows/job-1/run-2/timeline')
})
test('marked No Roads links use exact runs even when their API returns an internal UI host',async()=>{
 for(const workflow of ['single-job','burst-job']){
  const f=await fixture('/_temporal/primary/','http://ui.internal:8080/namespaces/demo/workflows/'+workflow+'/exact-run/timeline',{marked:true})
  assert.equal(await f.click(),true)
  assert.equal(f.messages.at(-1).url,origin+'/_temporal/primary/namespaces/demo/workflows/'+workflow+'/exact-run/timeline')
 }
})
test('configured namespace wins and query and hash are retained',async()=>{
 const f=await fixture('/_temporal/primary/namespaces/configured/workflows','https://cloud.temporal.io/namespaces/source/workflows/job/run/timeline?event=4#history')
 await f.click()
 assert.equal(f.messages.at(-1).url,origin+'/_temporal/primary/namespaces/configured/workflows/job/run/timeline?event=4#history')
})
test('unmarked external pages and marked credential URLs do not become panel messages',async()=>{
 for(const [href,marked] of [['https://other.example/namespaces/demo/workflows/job',false],['https://user:pass@ui.internal/namespaces/demo/workflows/job',true],['javascript:alert(1)',true]]){
  const f=await fixture('/_temporal/primary/',href,{marked});assert.equal(await f.click(),false);assert.equal(f.messages.length,0)
 }
})
test('same-origin exact runs stay exact and a mismatched proxy maps to the configured root',async()=>{
 for(const prefix of ['/primary','/other']){
  const f=await fixture('/_temporal/primary/',origin+'/_temporal'+prefix+'/namespaces/demo/workflows/job/run/timeline',{marked:true})
  await f.click();assert.equal(f.messages.at(-1).url,origin+'/_temporal/primary/namespaces/demo/workflows/job/run/timeline')
 }
})
test('buttons carrying data-booth-href route like links, so kiosk controls need no href',async()=>{
 const f=await fixture('/_temporal/primary/','https://cloud.temporal.io/namespaces/demo/workflows/job-1/run-2/timeline',{marked:true,button:true})
 assert.equal(f.messages.at(-1).url,origin+'/_temporal/primary/namespaces/demo/workflows/job-1/run-2/timeline')
 assert.equal(await f.click(),true)
 assert.equal(f.messages.at(-1).activate,true)
})
