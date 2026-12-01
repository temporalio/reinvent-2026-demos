import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const source=fs.readFileSync(new URL('../apps/agentcore-research/api/web/static/temporal-panel.js',import.meta.url),'utf8')
function fixture(base,{standalone=false}={}) {
 const origin='https://booth.example',messages=[],handlers=[]
 class Element {closest(){return link}}
 const opened=[],linkHandlers=[]
 const link=new Element();Object.assign(link,{dataset:{boothHref:'https://cloud.temporal.io/namespaces/source-ns/workflows/incident-1/run-2/timeline'},addEventListener(type,fn){linkHandlers.push({type,fn})}})
 const window={addEventListener(type,fn,capture){handlers.push({type,fn,capture})},open:(...args)=>opened.push(args)},parent=standalone?window:{postMessage:(...args)=>messages.push(args)}
 vm.runInNewContext(source,{window,parent,open:window.open,document:{getElementById:()=>link},location:{origin,href:origin+'/agentcore-oncall/'},fetch:async()=>({ok:true,json:async()=>({temporalUi:base})}),URL,Element})
 return {link,messages,handlers,linkHandlers,opened,async click(){let prevented=false,stopped=false;await handlers[0].fn({target:link,preventDefault(){prevented=true},stopImmediatePropagation(){stopped=true}});return {prevented,stopped}}}
}
test('AgentCore top button opens the exact run in the lower panel without a new tab',async()=>{
 const f=fixture('/_temporal/primary/')
 assert.equal(f.linkHandlers.length,0)
 assert.deepEqual(await f.click(),{prevented:true,stopped:true})
 assert.equal(f.handlers[0].capture,true)
 assert.equal(f.messages.length,1)
 const [message,origin]=f.messages[0]
 assert.equal(message.type,'booth:workflow');assert.equal(message.activate,true)
 assert.equal(message.url,'https://booth.example/_temporal/primary/namespaces/source-ns/workflows/incident-1/run-2/timeline')
 assert.equal(origin,'https://booth.example')
})
test('configured namespace is retained when runtime provides a workflow list',async()=>{
 const f=fixture('/_temporal/primary/namespaces/configured-ns/workflows')
 await f.click()
 assert.equal(f.messages[0][0].url,'https://booth.example/_temporal/primary/namespaces/configured-ns/workflows/incident-1/run-2/timeline')
})
test('external and missing runtime UI routes cannot escape the embedded panel',async()=>{
 for(const base of ['https://other.example/_temporal/primary/',null]){
  const f=fixture(base);assert.equal((await f.click()).prevented,true);assert.equal(f.messages.length,0)
 }
})
test('standalone demo opens the Temporal UI in a new tab',()=>{
 const f=fixture('/_temporal/primary/',{standalone:true})
 assert.equal(f.handlers.length,0)
 f.linkHandlers[0].fn()
 assert.deepEqual(f.opened,[['https://cloud.temporal.io/namespaces/source-ns/workflows/incident-1/run-2/timeline','_blank','noopener']])
})
