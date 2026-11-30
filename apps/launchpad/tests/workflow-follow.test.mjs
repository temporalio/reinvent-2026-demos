import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const source=fs.readFileSync(new URL('../public/booth/embed.js',import.meta.url),'utf8')
const origin='http://127.0.0.1:15103',hosted='https://reinvent-booth.tmprl-demo.cloud'
const settle=()=>new Promise(resolve=>setImmediate(resolve))
const run=id=>`${hosted}/_temporal/primary/namespaces/ns.acct/workflows/${id}/run/timeline`
const shown=id=>`${origin}/_temporal/primary/namespaces/ns.acct/workflows/${id}/run/timeline`
/** A paired Mini: the page is on the station gateway, the demo links to the hosted host. */
async function station({config=true}={}){
 const messages=[];let changed,anchors=[]
 class Element {}
 const document={documentElement:{dataset:{}},head:{append(){}},body:{},readyState:'complete',querySelectorAll:()=>anchors,createElement:()=>({addEventListener(){}}),addEventListener(){}}
 const location={origin,hostname:'127.0.0.1',href:origin+'/loans/?booth=1',pathname:'/loans/',search:'?booth=1'}
 vm.runInNewContext(source,{window:{addEventListener(){}},parent:{postMessage:m=>messages.push(m)},location,document,URL,URLSearchParams,Element,requestAnimationFrame(){},
  MutationObserver:class{constructor(fn){changed=fn}observe(){}},
  fetch:async path=>{if(path!=='/runtime-config.json'||!config)throw Error('offline');return {ok:true,json:async()=>({temporalUi:'/_temporal/primary/'})}}})
 await settle()
 return {messages,show(...links){
  anchors=links.map(link=>{const {href,inspect=false}=typeof link==='string'?{href:link}:link,attrs=new Set(['target',...(inspect?['data-booth-inspect']:[])])
   return {href,textContent:'View workflow',hasAttribute:k=>attrs.has(k),setAttribute:k=>attrs.add(k),removeAttribute:k=>attrs.delete(k)}})
  changed([{type:'childList'}]);return messages.at(-1)?.url
 }}
}
test('a hosted link on a Mini is followed without any app markup',async()=>{
 const s=await station();assert.equal(s.show(run('tacos-1')),shown('tacos-1'))
 assert.equal(s.messages.at(-1).activate,undefined)
})
test('a new run is followed even when a finished run stays later in the page',async()=>{
 const s=await station()
 s.show(run('loan-1'));s.show(run('loan-1'),run('loan-1'))
 assert.equal(s.show(run('loan-2'),run('loan-1')),shown('loan-2'))
 const count=s.messages.length;s.show(run('loan-2'),run('loan-1'));assert.equal(s.messages.length,count)
})
test('returning to an earlier run follows it again',async()=>{
 const s=await station();s.show(run('trip-a'));s.show(run('trip-b'));assert.equal(s.show(run('trip-a')),shown('trip-a'))
})
test('inspection links never take over the panel',async()=>{
 const s=await station()
 s.show({href:run('old-run'),inspect:true});assert.equal(s.messages.length,0)
 assert.equal(s.show(run('issue-1'),{href:run('agent-child'),inspect:true}),shown('issue-1'))
})
test('an invalid href elsewhere in the page does not stop following',async()=>{
 const s=await station();assert.equal(s.show('http://[bad',run('tacos-2')),shown('tacos-2'))
})
test('a failed runtime-config request still reports the run for the launchpad to map',async()=>{
 const s=await station({config:false});assert.equal(s.show(run('tacos-3')),run('tacos-3'))
})
