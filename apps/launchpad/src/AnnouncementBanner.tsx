import {useEffect,useMemo,useRef,useState} from 'react'
import announcement from './announcement.json'
import {startAnnouncementRotation,type AnnouncementFrame} from './announcementRotation'
export type AnnouncementMessage={line1:string;line2?:string}
export type Announcement={enabled:boolean;messages:AnnouncementMessage[]}
export function announcementMessages(copy:Announcement):AnnouncementMessage[]{
 return copy.enabled?copy.messages.filter(message=>message.line1.trim()||message.line2?.trim()):[]
}
export function announcementVisible(copy:Announcement):boolean {
 return announcementMessages(copy).length>0
}
function Lines({message}:{message:AnnouncementMessage}){
 return <>{[message.line1,message.line2].filter(line=>line?.trim()).map((line,index)=><span key={index}>{line}</span>)}</>
}
/** Reserve the tallest message's space; only the bar itself moves during rotation. */
export function AnnouncementBanner({copy=announcement,paused=false}:{copy?:Announcement;paused?:boolean}){
 const pause=useRef(paused);pause.current=paused
 const messages=useMemo(()=>announcementMessages(copy),[copy])
 const [frame,setFrame]=useState<AnnouncementFrame>({current:0,previous:null,serial:0})
 useEffect(()=>{
  setFrame({current:0,previous:null,serial:0})
  return startAnnouncementRotation(messages.length,setFrame,{
   paused:()=>pause.current,
   reducedMotion:()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  })
 },[messages])
 if(!messages.length)return null
 const current=messages[frame.current]||messages[0]
 const previous=frame.previous===null?null:messages[frame.previous]
 return <aside className="announcement-slot" aria-label="Demo announcement">
  {messages.map((message,index)=><div key={index} className="announcement-banner announcement-measure" aria-hidden="true"><Lines message={message}/></div>)}
  {previous&&<div key={`out-${frame.serial}`} className="announcement-banner announcement-leave" aria-hidden="true"><Lines message={previous}/></div>}
  <div key={`current-${frame.serial}`} className={`announcement-banner announcement-current${previous?' announcement-enter':''}`} data-announcement-index={frame.current}><Lines message={current}/></div>
 </aside>
}
