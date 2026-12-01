import test from 'node:test'
import assert from 'node:assert/strict'
import {guardGitHubLinks,isGitHubLink} from '../src/githubNavigation.ts'

test('GitHub URL matching does not mistake other sites or unsafe protocols for GitHub',()=>{
 for(const url of ['https://github.com/org/repo','https://github.com/org/repo/pull/1#discussion','https://gist.github.com/example/id'])assert.equal(isGitHubLink(url,'http://booth/'),true)
 for(const url of ['https://github.com.evil.test/repo','https://evilgithub.com/','javascript:alert(1)','https://user:pass@github.com/repo','/agentic-sdlc/'])assert.equal(isGitHubLink(url,'http://booth/'),false)
})
function fixture(){
 const observers=[],events=new Map(),loads=new Map(),external=[]
 const original=globalThis.MutationObserver
 globalThis.MutationObserver=class{constructor(callback){this.callback=callback;observers.push(this)}observe(){}disconnect(){this.stopped=true}}
 const anchor={href:'https://github.com/example/repo',target:'_blank',hasAttribute:key=>key==='target'&&!!anchor.target,removeAttribute:()=>anchor.target=undefined}
 const originalOpen=(...args)=>{external.push(args);return 'external'}
 const owner={open:originalOpen,addEventListener:(type,fn)=>events.set(type,fn),removeEventListener:type=>events.delete(type)}
 const doc={baseURI:'http://booth/agentic-sdlc/',defaultView:owner,documentElement:{},querySelectorAll:selector=>selector==='iframe'?[]:[anchor],addEventListener:(type,fn)=>loads.set(type,fn),removeEventListener:type=>loads.delete(type)}
 let selected=0
 const remove=guardGitHubLinks({contentDocument:doc},()=>selected++)
 return {anchor,owner,events,external,observers,selected:()=>selected,event(type,prevented=false){const e={target:{closest:()=>anchor},defaultPrevented:prevented,preventDefault(){this.defaultPrevented=true},stopImmediatePropagation(){this.stopped=true}};events.get(type)?.(e);return e},close(){remove();globalThis.MutationObserver=original}}
}
test('tap, middle click, dynamic targets and window.open select the recorded panel without a popup',()=>{
 const f=fixture()
 try{
  assert.equal(f.anchor.target,undefined)
  assert.equal(f.event('click').defaultPrevented,true)
  assert.equal(f.event('auxclick').defaultPrevented,true)
  assert.equal(f.owner.open('https://github.com/example/repo/pull/1','_blank'),null)
  assert.equal(f.selected(),3);assert.equal(f.external.length,0)
  f.anchor.target='_blank';f.observers[0].callback();assert.equal(f.anchor.target,undefined)
  assert.equal(f.event('contextmenu').defaultPrevented,true)
  assert.equal(f.selected(),3)
 }finally{f.close()}
})
test('suppressed drag clicks stay suppressed and disposal restores the child window',()=>{
 const f=fixture()
 f.event('click',true);assert.equal(f.selected(),0)
 f.close();assert.equal(f.events.size,0);assert.equal(f.observers[0].stopped,true)
 assert.equal(f.owner.open('https://github.com/example/repo'), 'external')
 assert.equal(f.external.length,1)
})
