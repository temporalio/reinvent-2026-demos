import {useEffect,useState} from 'react'
import {sameOriginDocuments} from './sameOriginDocuments.ts'

const KEY='reinvent-cursor-hidden-v1'
const STYLE_ID='booth-hidden-cursor'
// Dragging a finger or stylus must not select page text; fields still need a caret and selection.
const CSS=`*,*::before,*::after{cursor:none!important;-webkit-user-select:none!important;user-select:none!important}
input,textarea,[contenteditable]:not([contenteditable=false]),[contenteditable]:not([contenteditable=false]) *{-webkit-user-select:text!important;user-select:text!important}`
type StorageAccess=Pick<Storage,'getItem'|'setItem'>

/**
 * Kiosk URLs name their station, so they hide the pointer until staff choose otherwise on that browser.
 * The laptop's /config is driven with a mouse and can carry a station too; only a managed booth hides it there.
 */
export function readCursorHidden({pathname,search}:{pathname:string;search:string},storage?:StorageAccess):boolean {
  const query=new URLSearchParams(search)
  if(pathname==='/config' && query.get('managed')!=='1')return false
  let saved:string|null=null
  try{saved=(storage??window.localStorage).getItem(KEY)}catch{/* Use the URL's default. */}
  if(saved==='true'||saved==='false')return saved==='true'
  return query.get('managed')==='1' || query.has('station')
}
export function saveCursorHidden(storage:StorageAccess|undefined,hidden:boolean):void {
  try{(storage??window.localStorage).setItem(KEY,String(hidden))}catch{/* The in-memory choice still works. */}
}

/** Hide the pointer and stop text selection in the host and every reachable same-origin iframe document. */
export function hideCursor(rootDocument:Document,schedule=(scan:()=>void)=>{const timer=window.setInterval(scan,250);return ()=>window.clearInterval(timer)}):()=>void {
  function scan() {
    for(const doc of sameOriginDocuments(rootDocument)) {
      if(!doc.head || doc.getElementById(STYLE_ID))continue
      const style=doc.createElement('style')
      style.id=STYLE_ID
      style.textContent=CSS
      doc.head.append(style)
    }
  }
  scan()
  // Frames navigate inside the stage, and each new document starts without the style.
  const cancel=schedule(scan)
  return ()=>{
    cancel()
    for(const doc of sameOriginDocuments(rootDocument))doc.getElementById(STYLE_ID)?.remove()
  }
}

/** This browser's pointer choice, applied to every panel and iframe. */
export function useHiddenCursor() {
  const [cursorHidden,setHidden]=useState(()=>readCursorHidden(window.location))
  useEffect(()=>cursorHidden?hideCursor(document):undefined,[cursorHidden])
  function setCursorHidden(hidden:boolean){setHidden(hidden);saveCursorHidden(undefined,hidden)}
  return {cursorHidden,setCursorHidden}
}
