import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
const source=readFileSync(new URL('../public/booth/drag-scroll.js',import.meta.url),'utf8')

class Pane {
 constructor(parent=null,options={}){Object.assign(this,{nodeType:1,parentElement:parent,dataset:{},scrollTop:0,scrollLeft:0,clientHeight:100,scrollHeight:100,clientWidth:100,scrollWidth:100,overflowX:'visible',overflowY:'visible',editable:false},options)}
 closest(){return this.editable?this:null}
 scrollBy(delta){this.scrollTop=Math.max(0,Math.min(this.scrollHeight-this.clientHeight,this.scrollTop+(delta.top||0)));this.scrollLeft=Math.max(0,Math.min(this.scrollWidth-this.clientWidth,this.scrollLeft+(delta.left||0)))}
 setPointerCapture(){}
 releasePointerCapture(){}
}
function fixture(){
 const doc=new EventTarget(),win=new EventTarget(),root=new Pane();let cleared=0
 doc.documentElement=root;doc.scrollingElement=root;doc.defaultView=win;doc.getSelection=()=>({removeAllRanges(){cleared++}})
 win.getComputedStyle=e=>e
 vm.runInNewContext(source,{document:doc,Date,Math})
 function fire(type,target,extra={}){
  const event=new Event(type,{cancelable:true});Object.assign(event,{pointerId:1,pointerType:'mouse',button:0,buttons:1,isPrimary:true,clientX:100,clientY:100,detail:type==='click'?1:0,...extra});Object.defineProperty(event,'target',{value:target});doc.dispatchEvent(event);return event
 }
 return {doc,win,root,fire,get cleared(){return cleared}}
}
test('mouse-emulated finger scrolls nearest pane, then its parent at the boundary',()=>{
 const f=fixture(),outer=new Pane(f.root,{overflowY:'auto',scrollHeight:500}),inner=new Pane(outer,{overflowY:'auto',scrollHeight:150,scrollTop:10}),text=new Pane(inner)
 f.fire('pointerdown',text)
 assert.equal(f.fire('selectstart',text).defaultPrevented,true)
 assert.equal(f.fire('pointermove',text,{clientY:0}).defaultPrevented,true)
 assert.equal(inner.scrollTop,50);assert.equal(outer.scrollTop,60);assert.equal(f.cleared,1)
 f.fire('pointerup',text,{clientY:0,buttons:0})
 assert.equal(f.fire('click',text).defaultPrevented,true)
})
test('ordinary link taps still click, while a completed drag never activates the link',()=>{
 const f=fixture(),pane=new Pane(f.root,{overflowY:'auto',scrollHeight:500}),link=new Pane(pane)
 f.fire('pointerdown',link);f.fire('pointermove',link,{clientY:96});f.fire('pointerup',link,{buttons:0})
 assert.equal(f.fire('click',link).defaultPrevented,false);assert.equal(pane.scrollTop,0)
 f.fire('pointerdown',link);f.fire('pointermove',link,{clientY:40});f.fire('pointerup',link,{buttons:0})
 assert.equal(f.fire('click',link).defaultPrevented,true);assert.equal(pane.scrollTop,60)
 f.fire('pointerdown',link);f.fire('pointerup',link,{buttons:0})
 assert.equal(f.fire('click',link).defaultPrevented,false)
})
test('horizontal payload panes scroll without moving their vertical parent',()=>{
 const f=fixture(),outer=new Pane(f.root,{overflowY:'auto',scrollHeight:500}),payload=new Pane(outer,{overflowX:'auto',scrollWidth:800}),text=new Pane(payload)
 f.fire('pointerdown',text,{pointerType:'pen'});f.fire('pointermove',text,{pointerType:'pen',clientX:25})
 assert.equal(payload.scrollLeft,75);assert.equal(outer.scrollTop,0)
})
test('native touch, editable fields, secondary buttons and modified selections stay native',()=>{
 for(const extra of [{pointerType:'touch'},{button:2},{isPrimary:false},{ctrlKey:true},{metaKey:true},{shiftKey:true},{editable:true}]){
  const f=fixture(),pane=new Pane(f.root,{overflowY:'auto',scrollHeight:500}),target=new Pane(pane,{editable:extra.editable||false})
  f.fire('pointerdown',target,extra);assert.equal(f.fire('selectstart',target).defaultPrevented,false)
  assert.equal(f.fire('pointermove',target,{clientY:0,...extra}).defaultPrevented,false);assert.equal(pane.scrollTop,0)
 }
})
test('cancel, focus loss and a new pointer clear old gestures; script installs once',()=>{
 const f=fixture(),pane=new Pane(f.root,{overflowY:'auto',scrollHeight:500}),text=new Pane(pane)
 vm.runInNewContext(source,{document:f.doc,Date,Math})
 f.fire('pointerdown',text);f.fire('pointermove',text,{clientY:50});assert.equal(pane.scrollTop,50)
 f.fire('pointercancel',text);f.fire('pointermove',text,{clientY:0});assert.equal(pane.scrollTop,50)
 assert.equal(f.fire('click',text,{detail:0}).defaultPrevented,false)
 f.fire('pointerdown',text);f.win.dispatchEvent(new Event('blur'));f.fire('pointermove',text,{clientY:0});assert.equal(pane.scrollTop,50)
 f.fire('pointerdown',text);f.fire('pointerup',text,{buttons:0});assert.equal(f.fire('click',text).defaultPrevented,false)
})
