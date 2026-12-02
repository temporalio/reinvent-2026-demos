export type AnnouncementFrame={current:number;previous:number|null;serial:number}
export const ANNOUNCEMENT_INTERVAL=30_000
export const ANNOUNCEMENT_TRANSITION=450

/** Rotate on a fixed cadence; dispose both timers when the banner unmounts. */
export function startAnnouncementRotation(count:number,publish:(frame:AnnouncementFrame)=>void,{
 schedule=(fn:()=>void,ms:number)=>setTimeout(fn,ms),
 cancel=(timer:ReturnType<typeof setTimeout>)=>clearTimeout(timer),
 paused=():boolean=>false,
 reducedMotion=():boolean=>false,
}={}){
 if(count<2)return()=>{}
 let current=0,serial=0,stopped=false
 let transition:ReturnType<typeof setTimeout>|undefined
 let tick:ReturnType<typeof setTimeout>
 function rotate(){
  if(stopped)return
  if(paused()){tick=schedule(rotate,ANNOUNCEMENT_INTERVAL);return}
  const previous=current
  current=(current+1)%count;serial++
  const instant=reducedMotion()
  publish({current,previous:instant?null:previous,serial})
  if(!instant)transition=schedule(()=>{if(!stopped)publish({current,previous:null,serial})},ANNOUNCEMENT_TRANSITION)
  tick=schedule(rotate,ANNOUNCEMENT_INTERVAL)
 }
 tick=schedule(rotate,ANNOUNCEMENT_INTERVAL)
 return()=>{stopped=true;cancel(tick);if(transition!==undefined)cancel(transition)}
}
