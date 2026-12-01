import {test} from 'node:test'
import assert from 'node:assert/strict'
import {workflowTarget,guardWorkflowLinks,isWorkflowLink} from '../src/workflowNavigation.ts'
import {showInTemporalFrame,styleTemporalFrame} from '../src/temporalFrame.ts'
const origin='http://booth.local'
const base='/_temporal/namespaces/default/workflows'
test('workflow list, trailing slash and detail routes are accepted',()=>{
  for(const path of [base,`${base}/`,`${base}/order/run/history`,`${base}?query=Running`])assert.equal(workflowTarget(path,base,origin),`${origin}${path}`)
})
test('near-prefix, unrelated route and unsafe URLs cannot replace embedded Temporal',()=>{
  for(const path of [`${base}-other`, '/banking/', 'javascript:alert(1)', 'https://user:pass@ui.test/namespaces/demo/workflows/job'])assert.equal(workflowTarget(path,base,origin),null)
})

test('photo strip workflow and run links stay under the configured Temporal proxy',()=>{
  const host='https://reinvent-booth.tmprl-demo.cloud'
  const ui='/_temporal/primary/namespaces/fieldkit-reinvent-2026.a2dd6/workflows'
  const workflow=`${ui}/holodeck-laptop-photobooth-a0b69032bf`
  assert.equal(workflowTarget(workflow,ui,host),host+workflow)
  assert.equal(workflowTarget(`${workflow}/exact-run/timeline`,ui,host),`${host}${workflow}/exact-run/timeline`)
  assert.equal(workflowTarget(workflow.replace('/primary/','/other/'),ui,host),host+workflow)
})

test('explicit workflow selections reset nested scroll even for the current route',()=>{
 const outer={scrollTop:240},wrapper={scrollTop:300},content={scrollTop:510},timeline={scrollTop:65}
 let clicks=0,removed=0
 const doc={readyState:'complete',location:{href:'http://booth.local/workflow/run'},scrollingElement:outer,querySelectorAll:selector=>selector==='*'?[wrapper,content,timeline]:[content,timeline],body:{append:()=>{}},createElement:()=>({click(){clicks++},remove(){removed++}})}
 const frame={contentDocument:doc,contentWindow:{requestAnimationFrame:callback=>callback()}}
 showInTemporalFrame(frame,doc.location.href)
 assert.deepEqual([outer.scrollTop,wrapper.scrollTop,content.scrollTop,timeline.scrollTop],[240,300,510,65])
 showInTemporalFrame(frame,doc.location.href,{resetScroll:true})
 assert.deepEqual([outer.scrollTop,wrapper.scrollTop,content.scrollTop,timeline.scrollTop],[0,0,0,0])
 assert.equal(clicks,2);assert.equal(removed,2)
})


test('external execution addresses normalize to the configured origin and namespace',()=>{
 assert.equal(workflowTarget('http://ui.internal/namespaces/source/workflows/job/run/timeline', '/_temporal/primary/namespaces/target/workflows', origin),origin+'/_temporal/primary/namespaces/target/workflows/job/run/timeline')
 assert.equal(workflowTarget('https://cloud.temporal.io/namespaces/source/workflows/job/run/timeline','/_temporal/primary/',origin),origin+'/_temporal/primary/namespaces/source/workflows/job/run/timeline')
})
test('owned iframe guard cancels new-tab, same-frame and middle-click navigation',()=>{
 const previous=globalThis.MutationObserver
 let observer,disconnected=false
 globalThis.MutationObserver=class {constructor(fn){observer=fn}observe(){}disconnect(){disconnected=true}}
 try{
  const handlers={},selection=[],attrs=new Set(['target','data-booth-workflow'])
  const anchor={href:'http://ui.internal/namespaces/default/workflows/job/run/timeline',hasAttribute:k=>attrs.has(k),removeAttribute:k=>attrs.delete(k)}
  const frame={contentDocument:{documentElement:{},querySelectorAll:()=>[anchor]},contentWindow:{addEventListener:(type,fn)=>{handlers[type]=fn},removeEventListener:type=>delete handlers[type]}}
  const remove=guardWorkflowLinks(frame,'/_temporal/primary/',origin,value=>selection.push(value))
  assert.equal(attrs.has('target'),false)
  attrs.add('target');observer();assert.equal(attrs.has('target'),false)
  for(const kind of ['click','auxclick']){
   let prevented=false,stopped=false
   handlers[kind]({target:{closest:()=>anchor},preventDefault(){prevented=true},stopImmediatePropagation(){stopped=true}})
   assert.equal(prevented,true);assert.equal(stopped,true)
   assert.equal(selection.at(-1),origin+'/_temporal/primary/namespaces/default/workflows/job/run/timeline')
  }
  let contextPrevented=false;handlers.contextmenu({target:{closest:()=>anchor},preventDefault(){contextPrevented=true}});assert.equal(contextPrevented,true)
  remove();assert.equal(disconnected,true);assert.deepEqual(handlers,{})
 }finally{globalThis.MutationObserver=previous}
})
test('Temporal UI links stay internal and Temporal help cannot open a new tab',()=>{
 const previous=globalThis.window;globalThis.window={location:{origin}}
 try{
  let onClick
  const doc={readyState:'complete',location:{href:origin+base},getElementById:()=>({}),addEventListener:(type,fn,capture)=>{assert.equal(type,'click');assert.equal(capture,true);onClick=fn}}
  styleTemporalFrame({contentDocument:doc})
  const click=href=>{let target=true,prevented=false;const link={href,ownerDocument:doc,hasAttribute:()=>false,removeAttribute:()=>{target=false}};onClick({target:{closest:()=>link},preventDefault(){prevented=true},stopImmediatePropagation(){}});return {target,prevented}}
  assert.deepEqual(click(origin+'/_temporal/primary/namespaces/ns/workflows/child/run/history'),{target:false,prevented:false})
  assert.deepEqual(click('https://docs.temporal.io/workflows'),{target:true,prevented:true})
  assert.deepEqual(click('http://[bad'),{target:true,prevented:false})
 }finally{globalThis.window=previous}
})


test('nested preview Temporal links select the bottom panel and detach cleanly',()=>{
 const previous=globalThis.MutationObserver
 const observers=[]
 globalThis.MutationObserver=class {constructor(fn){this.fn=fn;observers.push(this)}observe(){}disconnect(){this.disconnected=true}}
 try{
  const selection=[]
  function fixture(anchors=[]){const handlers={};return {handlers,documentElement:{},querySelectorAll:selector=>selector==='iframe'?[]:anchors,defaultView:{addEventListener:(kind,fn)=>{handlers[kind]=fn},removeEventListener:kind=>delete handlers[kind]}}}
  const link={href:'https://docs.temporal.io/workflows',hasAttribute:()=>false,textContent:'Temporal documentation'}
  const child=fixture([link]),root=fixture()
  root.querySelectorAll=selector=>selector==='iframe'?[{contentDocument:child}]:[]
  const dispose=guardWorkflowLinks({contentDocument:root},'/_temporal/primary/',origin,value=>selection.push(value))
  let prevented=false
  child.handlers.click({target:{closest:()=>link},preventDefault(){prevented=true},stopImmediatePropagation(){}})
  assert.equal(prevented,true)
  assert.deepEqual(selection,[origin+'/_temporal/primary/'])
  link.href='https://cloud.temporal.io/namespaces/default/workflows/job/run/timeline'
  child.handlers.click({target:{closest:()=>link},preventDefault(){},stopImmediatePropagation(){}})
  assert.equal(selection.at(-1),origin+'/_temporal/primary/namespaces/default/workflows/job/run/timeline')
  assert.equal(isWorkflowLink('https://temporal.io/product',false,origin),true)
  assert.equal(isWorkflowLink('https://temporal.io.evil.test/',false,origin),false)
  root.querySelectorAll=()=>[]
  observers[0].fn()
  assert.deepEqual(child.handlers,{})
  dispose();assert.deepEqual(root.handlers,{})
 }finally{globalThis.MutationObserver=previous}
})
