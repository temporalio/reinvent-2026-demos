import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import React from 'react'
import * as jsxRuntime from 'react/jsx-runtime'
import {renderToStaticMarkup} from 'react-dom/server'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {markdownPanel} from '../src/panelLinks.ts'
import {CRITERIA} from '../src/story.ts'
// Load a component the way Vite would: transpile its TSX and resolve its imports from the map.
function load(file,modules){
 const code=ts.transpileModule(readFileSync(new URL(file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText
 const exports={}
 vm.runInNewContext(code,{exports,require(name){return {'react/jsx-runtime':jsxRuntime,...modules}[name]}})
 return exports
}
const {LinkButton}=load('../src/components/LinkButton.tsx',{})
const exports=load('../src/components/Markdown.tsx',{'react-markdown':{default:ReactMarkdown,__esModule:true},'remark-gfm':{default:remarkGfm,__esModule:true},'../panelLinks':{markdownPanel},'./LinkButton':{LinkButton}})
const render=text=>renderToStaticMarkup(React.createElement(exports.Markdown,{text}))
test('only bottom-panel destinations remain tappable buttons, including automatic URLs',()=>{
 const html=render('[PR](https://github.com/org/repo/pull/1) [workflow](/_temporal/primary/namespaces/ns/workflows/job/run) [help](https://docs.temporal.io/) [article](https://example.com/article) https://example.org/ [email](mailto:staff@example.com)')
 assert.doesNotMatch(html,/<a /)
 assert.equal((html.match(/<button [^>]*data-booth-href=/g)||[]).length,3)
 assert.equal((html.match(/data-booth-workflow="true"/g)||[]).length,2)
 assert.doesNotMatch(html,/target=|href="https:\/\/example|href="mailto:/)
 assert.match(html,/<span>article<\/span>/)
 assert.match(html,/<span>https:\/\/example.org\/<\/span>/)
})
test('lookalike hosts, relative files and unsafe protocols are not allowed',()=>{
 for(const href of ['https://evilgithub.com/repo','https://github.com.evil.test/','https://temporal.io.evil.test/','javascript:alert(1)','https://user:pass@github.com/repo','src/main.py','#notes'])assert.equal(markdownPanel(href),null)
 assert.equal(markdownPanel('https://temporal.io'),'temporal')
 assert.equal(markdownPanel('https://ui.internal/namespaces/ns/workflows/job'),'temporal')
})
test('removing citations retains every live demonstration criterion',()=>{
 assert.equal(CRITERIA.length,7)
 for(const criterion of CRITERIA)assert.equal('quote' in criterion,false)
 const copy=readFileSync(new URL('../src/story.ts',import.meta.url),'utf8')
 assert.doesNotMatch(copy,/SOURCES|STATS|github\.blog|forrester|cloud\.google|duolingo|port\.io/i)
})
