import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const source=fs.readFileSync(new URL('../public/booth/embed.js',import.meta.url),'utf8')
function fixture({existing=false,path='/travel-agent/'}={}){
 const navigations=[],buttons=[],observers=[]
 const nav={querySelector:()=>existing||buttons.length?{}:null,querySelectorAll:()=>[],append:button=>buttons.push(button)}
 const document={documentElement:{dataset:{}},head:{append(){}},body:{},readyState:'complete',querySelector:()=>nav,querySelectorAll:()=>[],createElement:()=>({setAttribute(){},addEventListener(kind,fn){this[kind]=fn}}),addEventListener(){}}
 const location={origin:'https://booth.example',pathname:path,href:'https://booth.example'+path+'?booth=1&sharedStage=1&station=4&s=trip-123',search:'?booth=1&sharedStage=1&station=4&s=trip-123',assign:url=>navigations.push(url)}
 vm.runInNewContext(source,{document,location,parent:{document:{querySelectorAll:()=>[]},location:{origin:location.origin}},window:{addEventListener(){}},URL,URLSearchParams,Element:class{},MutationObserver:class {constructor(fn){observers.push(fn)}observe(){}},fetch:async()=>({ok:true,json:async()=>({})}),requestAnimationFrame(){},setTimeout(){},ResizeObserver:class {observe(){}}})
 return {buttons,navigations,observers}
}
test('older travel app gets one same-frame console button retaining trip and booth context',()=>{
 const f=fixture()
 assert.equal(f.buttons.length,1)
 f.observers[0]([{type:'childList'}]);assert.equal(f.buttons.length,1)
 f.buttons[0].click()
 const url=new URL(f.navigations[0])
 assert.equal(url.pathname,'/travel-agent/console/')
 for(const [key,value] of Object.entries({s:'trip-123',booth:'1',sharedStage:'1',station:'4'}))assert.equal(url.searchParams.get(key),value)
 assert.equal(f.buttons[0].textContent,'Harness console')
})
test('updated travel app and harness console do not get duplicate controls',()=>{
 assert.equal(fixture({existing:true}).buttons.length,0)
 assert.equal(fixture({path:'/travel-agent/console/'}).buttons.length,0)
})
