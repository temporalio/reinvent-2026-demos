import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import React from 'react'
import * as jsxRuntime from 'react/jsx-runtime'
import {renderToStaticMarkup} from 'react-dom/server'
import * as rotation from '../src/announcementRotation.ts'
const code=ts.transpileModule(readFileSync(new URL('../src/AnnouncementBanner.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText
const exports={}
vm.runInNewContext(code,{exports,require:name=>({'react/jsx-runtime':jsxRuntime,react:React,'./announcementRotation':rotation,'./announcement.json':{enabled:true,messages:[{line1:'Draft announcement',line2:'Second line'}]}})[name]})
const bannerVisibility=exports.announcementVisible
const current=html=>html.match(/<div class="announcement-banner announcement-current"[^>]*>([\s\S]*?)<\/div>/)?.[1]||''
const render=copy=>renderToStaticMarkup(React.createElement(exports.AnnouncementBanner,{copy}))
test('two explicit lines render as plain text without HTML or remote content',()=>{
 const html=current(render({enabled:true,messages:[{line1:'<script>bad()</script>',line2:'Demo at 4pm & 5pm'}]}))
 assert.equal((html.match(/<span>/g)||[]).length,2)
 assert.match(html,/&lt;script&gt;bad\(\)&lt;\/script&gt;/)
 assert.match(html,/Demo at 4pm &amp; 5pm/)
 assert.doesNotMatch(html,/<script|<iframe|<img|href=/)
})
test('disabled and empty copy leave no reserved banner space; second line is optional',()=>{
 for(const copy of [{enabled:false,messages:[{line1:'Saved text'}]},{enabled:true,messages:[{line1:'  ',line2:' '}]}]){
  assert.equal(render(copy),'');assert.equal(exports.announcementVisible(copy),false)
 }
 assert.equal((current(render({enabled:true,messages:[{line1:'One line'}]})).match(/<span>/g)||[]).length,1)
})

test('screensaver wrapper preserves its query and uses only the outer logos while enabled',()=>{
 const source=readFileSync(new URL('../src/AnnouncementScreensaver.tsx',import.meta.url),'utf8')
 function load(copy){
  const exports={}
  const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText
  vm.runInNewContext(code,{exports,URL,require:name=>({
   'react/jsx-runtime':jsxRuntime,
   './announcement.json':copy,
   './AnnouncementBanner':{announcementVisible:bannerVisibility,AnnouncementBanner:()=>React.createElement('aside',null,'Announcement')},
   './BoothBackground':{BoothBackground:()=>React.createElement('div',{'data-backdrop':'shared'})},
   './LogoMarquee':{LogoMarquee:({side})=>React.createElement('div',{'data-logo':side})},
  })[name]})
  return props=>renderToStaticMarkup(React.createElement(exports.AnnouncementScreensaver,props))
 }
 const render=load({enabled:true,messages:[{line1:'Draft'}]})
 const html=render({src:'/screensaver/index.html?hidden=loan',title:'Screensaver'})
 assert.match(html,/data-backdrop="shared"/);
 assert.match(html,/data-logo="top"/);assert.match(html,/data-logo="bottom"/)
 assert.match(html,/hidden=loan&amp;outerLogos=1/)
 assert.equal((html.match(/<iframe/g)||[]).length,1)
 const disabled=load({enabled:false,messages:[{line1:'Saved draft'}]})({src:'/screensaver/index.html?hidden=loan'})
 assert.doesNotMatch(disabled,/outerLogos|data-logo|<aside|launchpad/)
 assert.match(disabled,/src="\/screensaver\/index.html\?hidden=loan"/)
})


test('blank messages are skipped and each remaining message reserves its full copy',()=>{
 const copy={enabled:true,messages:[{line1:'Short'},{line1:'  '},{line1:'Another announcement',line2:'Second line'}]}
 assert.equal(exports.announcementMessages(copy).length,2)
 const html=render(copy)
 assert.equal((html.match(/announcement-measure/g)||[]).length,2)
 assert.equal((html.match(/aria-hidden="true"/g)||[]).length,2)
 assert.equal(current(html),'<span>Short</span>')
})
