import {test} from 'node:test'
import assert from 'node:assert/strict'
import {hideCursor,readCursorHidden,saveCursorHidden} from '../src/hiddenCursor.ts'
const at=(search,pathname='/')=>({pathname,search})
const empty={getItem:()=>null,setItem(){}}
test('station kiosks hide the pointer; other browsers keep it',()=>{
 assert.equal(readCursorHidden(at('?station=3&managed=1'),empty),true)
 assert.equal(readCursorHidden(at('?station=2'),empty),true)
 assert.equal(readCursorHidden(at(''),empty),false)
 assert.equal(readCursorHidden(at('?demo=tacos'),empty),false)
 assert.equal(readCursorHidden(at('?station=1','/config'),{getItem:()=>'true'}),false)
 assert.equal(readCursorHidden(at('?station=1&managed=1','/config'),empty),true)
})
test('a saved staff choice wins on that browser, and broken storage uses the URL',()=>{
 const values=new Map(),storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)}
 saveCursorHidden(storage,false);assert.equal(readCursorHidden(at('?station=1'),storage),false)
 saveCursorHidden(storage,true);assert.equal(readCursorHidden(at(''),storage),true)
 const broken={getItem(){throw Error()},setItem(){throw Error()}}
 assert.equal(readCursorHidden(at('?station=1'),broken),true)
 assert.doesNotThrow(()=>saveCursorHidden(broken,true))
})
function fakeDocument(){
 const nodes=[]
 return {frames:[],head:{append:node=>nodes.push(node)},nodes,
  createElement:()=>{const node={remove(){nodes.splice(nodes.indexOf(node),1)}};return node},
  getElementById:id=>nodes.find(node=>node.id===id)??null,
  querySelectorAll(){return this.frames}}
}
test('the pointer hides in nested and later-loaded frames, once each, and returns on stop',()=>{
 const root=fakeDocument(),app=fakeDocument(),nested=fakeDocument(),temporal=fakeDocument()
 app.frames=[{contentDocument:nested}];root.frames=[{contentDocument:app},{get contentDocument(){throw Error('cross-origin')}}]
 let scan,cancelled=0
 const stop=hideCursor(root,callback=>{scan=callback;return()=>cancelled++})
 for(const doc of [root,app,nested])assert.match(doc.nodes[0].textContent,/cursor:none!important;.*user-select:none!important/)
 for(const doc of [root,app,nested])assert.match(doc.nodes[0].textContent,/input,textarea,.*user-select:text!important/)
 root.frames.push({contentDocument:temporal});scan();scan()
 for(const doc of [root,app,nested,temporal])assert.equal(doc.nodes.length,1)
 stop();assert.equal(cancelled,1)
 for(const doc of [root,app,nested,temporal])assert.equal(doc.nodes.length,0)
})
