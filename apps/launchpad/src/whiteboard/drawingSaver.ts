/** Persist only after a quiet gap with no pointer held down. */
export function createDrawingSaver(write:()=>void,{schedule=(fn:()=>void,ms:number)=>setTimeout(fn,ms),cancel=(id:ReturnType<typeof setTimeout>)=>clearTimeout(id),delay=1000}={}){
  let timer:ReturnType<typeof setTimeout>|null=null,dirty=false
  const pointers=new Set<number>()
  function stop(){if(timer!==null)cancel(timer);timer=null}
  function flush(){stop();if(dirty){write();dirty=false}}
  function queue(){stop();if(dirty&&!pointers.size)timer=schedule(()=>{timer=null;if(!pointers.size)flush()},delay)}
  return {
    changed(){dirty=true;queue()},
    pointerDown(id:number){pointers.add(id);stop()},
    pointerUp(id:number){pointers.delete(id);queue()},
    release(){pointers.clear();queue()},
    flush,
  }
}
