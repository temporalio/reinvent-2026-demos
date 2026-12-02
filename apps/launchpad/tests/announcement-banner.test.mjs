import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import React from 'react'
import * as jsxRuntime from 'react/jsx-runtime'
import {renderToStaticMarkup} from 'react-dom/server'
const code=ts.transpileModule(readFileSync(new URL('../src/AnnouncementBanner.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText
const exports={}
vm.runInNewContext(code,{exports,require:name=>name==='react/jsx-runtime'?jsxRuntime:{enabled:true,line1:'Draft announcement',line2:'Second line'}})
const render=copy=>renderToStaticMarkup(React.createElement(exports.AnnouncementBanner,{copy}))
test('two explicit lines render as plain text without HTML or remote content',()=>{
 const html=render({enabled:true,line1:'<script>bad()</script>',line2:'Demo at 4pm & 5pm'})
 assert.equal((html.match(/<span>/g)||[]).length,2)
 assert.match(html,/&lt;script&gt;bad\(\)&lt;\/script&gt;/)
 assert.match(html,/Demo at 4pm &amp; 5pm/)
 assert.doesNotMatch(html,/<script|<iframe|<img|href=/)
})
test('disabled and empty copy leave no reserved banner space; second line is optional',()=>{
 for(const copy of [{enabled:false,line1:'Saved text'},{enabled:true,line1:'  ',line2:' '}]){
  assert.equal(render(copy),'');assert.equal(exports.announcementVisible(copy),false)
 }
 assert.equal((render({enabled:true,line1:'One line'}).match(/<span>/g)||[]).length,1)
})

test('screensaver wrapper preserves its query and uses only the outer logos while enabled',()=>{
 const source=readFileSync(new URL('../src/AnnouncementScreensaver.tsx',import.meta.url),'utf8')
 function load(copy){
  const exports={}
  const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText
  vm.runInNewContext(code,{exports,URL,require:name=>({
   'react/jsx-runtime':jsxRuntime,
   './announcement.json':copy,
   './AnnouncementBanner':{announcementVisible:other=>other.enabled&&!!other.line1.trim(),AnnouncementBanner:()=>React.createElement('aside',null,'Announcement')},
   './LogoMarquee':{LogoMarquee:({side})=>React.createElement('div',{'data-logo':side})},
  })[name]})
  return props=>renderToStaticMarkup(React.createElement(exports.AnnouncementScreensaver,props))
 }
 const render=load({enabled:true,line1:'Draft'})
 const html=render({src:'/screensaver/index.html?hidden=loan',title:'Screensaver'})
 assert.match(html,/data-logo="top"/);assert.match(html,/data-logo="bottom"/)
 assert.match(html,/hidden=loan&amp;outerLogos=1/)
 assert.equal((html.match(/<iframe/g)||[]).length,1)
 const disabled=load({enabled:false,line1:'Saved draft'})({src:'/screensaver/index.html?hidden=loan'})
 assert.doesNotMatch(disabled,/outerLogos|data-logo|<aside|launchpad/)
 assert.match(disabled,/src="\/screensaver\/index.html\?hidden=loan"/)
})
