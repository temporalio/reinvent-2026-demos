import announcement from './announcement.json'
export type Announcement={enabled:boolean;line1:string;line2?:string}
export function announcementVisible(copy:Announcement):boolean {
 return copy.enabled&&!!(copy.line1.trim()||copy.line2?.trim())
}
/** Static copy: no ticker, remote requests, or iframe navigation. */
export function AnnouncementBanner({copy=announcement}:{copy?:Announcement}){
 if(!announcementVisible(copy))return null
 return <aside className="announcement-banner" aria-label="Demo announcement">
  {[copy.line1,copy.line2].filter(line=>line?.trim()).map((line,index)=><span key={index}>{line}</span>)}
 </aside>
}
