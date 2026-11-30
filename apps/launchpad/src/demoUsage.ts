// One durable browser receipt per admitted demo open. The native agent takes
// ownership only after saving it to disk, then syncs through its signed LAN poll.
export const USAGE_PREFIX='reinvent-demo-open-v1:'
export type DemoOpen={id:string;demo:string;opened_at:string}
export function queueDemoOpen(storage:Storage,event:DemoOpen){storage.setItem(USAGE_PREFIX+event.id,JSON.stringify(event))}
export async function flushDemoOpens(storage:Storage,send:(event:DemoOpen)=>Promise<boolean>){
 const keys=Array.from({length:storage.length},(_,i)=>storage.key(i)).filter((key):key is string=>key!==null&&key.startsWith(USAGE_PREFIX))
 for(const key of keys){
  const raw=storage.getItem(key);if(!raw)continue
  const event=JSON.parse(raw) as DemoOpen
  if(!await send(event))break
  if(storage.getItem(key)===raw)storage.removeItem(key)
 }
}
