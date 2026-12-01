import {sameOriginDocuments} from './sameOriginDocuments.ts'

export function isGitHubLink(value:string,base:string):boolean {
  try {
    const url=new URL(value,base)
    return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password&&(url.hostname==='github.com'||url.hostname.endsWith('.github.com'))
  }catch{return false}
}

/** Keep SDLC GitHub links in the booth's existing recorded GitHub panel. */
export function guardGitHubLinks(frame:HTMLIFrameElement,onSelect:()=>void):()=>void {
  let root:Document|null=null
  try{root=frame.contentDocument}catch{return()=>{}}
  if(!root)return()=>{}
  const installed=new Map<Document,()=>void>()
  let stopped=false
  function scan(){
    if(stopped||!root)return
    const reachable=sameOriginDocuments(root)
    for(const [doc,remove] of installed)if(!reachable.has(doc)){remove();installed.delete(doc)}
    for(const doc of reachable){
      if(installed.has(doc)||!doc.defaultView)continue
      const owner=doc.defaultView
      const matches=(value:string)=>isGitHubLink(value,doc.baseURI)
      const anchorFor=(event:Event)=>{
        const anchor=(event.target as Element|null)?.closest?.('a[href]') as HTMLAnchorElement|null
        return anchor&&matches(anchor.href)?anchor:null
      }
      const select=(event:Event)=>{
        if(event.defaultPrevented||!anchorFor(event))return
        event.preventDefault();event.stopImmediatePropagation();onSelect()
      }
      const context=(event:Event)=>{if(anchorFor(event))event.preventDefault()}
      const stripTargets=()=>{
        for(const anchor of doc.querySelectorAll<HTMLAnchorElement>('a[href]'))if(matches(anchor.href)&&anchor.hasAttribute('target'))anchor.removeAttribute('target')
      }
      const originalOpen=owner.open
      const open:typeof owner.open=(url,target,features)=>{
        if(url!==undefined&&matches(String(url))){onSelect();return null}
        return originalOpen.call(owner,url,target,features)
      }
      owner.open=open
      // Bubble after the booth's drag-scroll click suppression has had its turn.
      owner.addEventListener('click',select);owner.addEventListener('auxclick',select);owner.addEventListener('contextmenu',context)
      doc.addEventListener('load',scan,true)
      const observer=new MutationObserver(()=>{stripTargets();scan()})
      observer.observe(doc.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['href','target']})
      installed.set(doc,()=>{
        observer.disconnect();doc.removeEventListener('load',scan,true)
        owner.removeEventListener('click',select);owner.removeEventListener('auxclick',select);owner.removeEventListener('contextmenu',context)
        if(owner.open===open)owner.open=originalOpen
      })
      stripTargets()
    }
  }
  scan()
  return()=>{stopped=true;for(const remove of installed.values())remove();installed.clear()}
}
