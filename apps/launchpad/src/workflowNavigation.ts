import {sameOriginDocuments} from './sameOriginDocuments.ts'

/** Normalize execution links onto the configured same-origin Temporal proxy. */
export function workflowTarget(value:string,configuredUi:string,origin:string):string|null {
  try {
    const url=new URL(value,origin),base=new URL(configuredUi,origin)
    if(base.origin!==origin || !base.pathname.startsWith('/_temporal/') || !['http:','https:'].includes(url.protocol) || url.username || url.password)return null
    const root=base.pathname.replace(/\/workflows(?:\/.*)?$/, '/workflows').replace(/\/$/,'')
    if(url.origin===origin && (url.pathname===root || url.pathname.startsWith(`${root}/`)))return url.href
    const route=url.pathname.match(/\/namespaces\/([^/]+)(?:\/workflows(\/.*)?)?\/?$/)
    if(!route)return null
    const target=new URL(base.href)
    if(/\/namespaces\/[^/]+\/workflows$/.test(root))target.pathname=root+(route[2]||'')
    else if(/^\/_temporal\/[^/]+$/.test(root))target.pathname=root+`/namespaces/${route[1]}/workflows`+(route[2]||'')
    else return null
    target.search=url.search;target.hash=url.hash
    return target.href
  } catch {return null}
}

/** Detect only Temporal UI links, including app-marked UI-root links. */
export function isWorkflowLink(value:string,marked:boolean,origin:string):boolean {
  try {
    const url=new URL(value,origin)
    return marked || (url.origin===origin && url.pathname.startsWith('/_temporal/')) ||
      /^\/(?:_temporal\/[^/]+\/)?namespaces\/[^/]+(?:\/workflows(?:\/|$)|\/?$)/.test(url.pathname) ||
      url.hostname==='temporal.io' || url.hostname.endsWith('.temporal.io')
  }catch{return marked}
}

/** Guard an owned demo iframe even if its own scripts request a new tab. */
export function guardWorkflowLinks(frame:HTMLIFrameElement,configuredUi:string|null,origin:string,onSelect:(url:string|null)=>void):()=>void {
  let root:Document|null
  try{root=frame.contentDocument}catch{return()=>{}}
  if(!root)return()=>{}
  const installed=new Map<Document,()=>void>()
  let stopped=false
  function scan(){
    if(stopped||!root)return
    const reachable=sameOriginDocuments(root)
    for(const [doc,remove] of installed)if(!reachable.has(doc)){remove();installed.delete(doc)}
    for(const doc of reachable){
      const owner=doc.defaultView||(doc===root?frame.contentWindow:null)
      if(installed.has(doc)||!owner)continue
      const remove=guardWorkflowDocument(doc,owner,configuredUi,origin,onSelect,scan)
      doc.addEventListener?.('load',scan,true)
      installed.set(doc,()=>{remove();doc.removeEventListener?.('load',scan,true)})
    }
  }
  scan()
  return()=>{stopped=true;for(const remove of installed.values())remove();installed.clear()}
}

function guardWorkflowDocument(doc:Document,owner:Window,configuredUi:string|null,origin:string,onSelect:(url:string|null)=>void,onChange:()=>void):()=>void {
  function marked(anchor:HTMLAnchorElement){return anchor.hasAttribute('data-booth-workflow') || /\b(?:Temporal UI|Open in Temporal|View workflow|Open execution|Event History)\b/i.test(anchor.textContent||'')}
  function target(event:Event):HTMLAnchorElement|null {
    const anchor=(event.target as Element|null)?.closest?.('a[href]') as HTMLAnchorElement|null
    return anchor && isWorkflowLink(anchor.href,marked(anchor),origin)?anchor:null
  }
  function open(event:Event){
    if(event.defaultPrevented)return
    const anchor=target(event)
    if(!anchor)return
    event.preventDefault();event.stopImmediatePropagation()
    const url=configuredUi?workflowTarget(anchor.href,configuredUi,origin):null
    onSelect(url || (configuredUi?workflowTarget(configuredUi,configuredUi,origin):null))
  }
  function context(event:Event){if(target(event))event.preventDefault()}
  function stripTargets(){
    for(const anchor of doc!.querySelectorAll<HTMLAnchorElement>('a[href]')){
      if(isWorkflowLink(anchor.href,marked(anchor),origin) && anchor.hasAttribute('target'))anchor.removeAttribute('target')
    }
  }
  stripTargets()
  const observer=new MutationObserver(()=>{stripTargets();onChange()})
  observer.observe(doc.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['href','target','data-booth-workflow']})
  owner.addEventListener('click',open);owner.addEventListener('auxclick',open);owner.addEventListener('contextmenu',context)
  return()=>{observer.disconnect();owner.removeEventListener('click',open);owner.removeEventListener('auxclick',open);owner.removeEventListener('contextmenu',context)}
}
