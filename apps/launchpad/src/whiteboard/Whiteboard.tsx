import {useEffect,useRef,useState} from 'react'
import {Excalidraw,MainMenu,serializeAsJSON} from '@excalidraw/excalidraw'
import type {AppState,BinaryFiles,ExcalidrawInitialDataState} from '@excalidraw/excalidraw/types'
import type {ExcalidrawElement} from '@excalidraw/excalidraw/element/types'
import '@excalidraw/excalidraw/index.css'

const storageKey='booth-whiteboard-v1'
const penTool={type:'freedraw',locked:true,lastActiveTool:null,customType:null} as const
function loadDrawing():ExcalidrawInitialDataState {
  try {
    const saved=JSON.parse(localStorage.getItem(storageKey)||'null')
    if(saved?.type==='excalidraw' && Array.isArray(saved.elements))return {...saved,appState:{...saved.appState,activeTool:penTool}}
  }catch{/* An unreadable sketch must not prevent opening a new canvas. */}
  return {appState:{theme:'dark',activeTool:penTool}}
}
export function Whiteboard(){
  const [initialData]=useState(loadDrawing)
  const [notice,setNotice]=useState('')
  const pending=useRef<{elements:readonly ExcalidrawElement[];appState:AppState;files:BinaryFiles}|null>(null)
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null)
  function save(){
    if(timer.current!==null)clearTimeout(timer.current)
    timer.current=null
    if(!pending.current)return
    const {elements,appState,files}=pending.current
    try{localStorage.setItem(storageKey,serializeAsJSON(elements,appState,files,'local'));setNotice('')}
    catch{setNotice('This sketch is not being kept on this Mini. Keep the whiteboard open until you are finished.')}
  }
  useEffect(()=>{
    window.addEventListener('pagehide',save)
    return()=>{window.removeEventListener('pagehide',save);save()}
  },[])
  return <div className="whiteboard">
    <Excalidraw initialData={initialData} name="Booth whiteboard" UIOptions={{canvasActions:{loadScene:false,saveToActiveFile:false,export:false,saveAsImage:false},tools:{image:false}}} onChange={(elements,appState,files)=>{
      pending.current={elements,appState,files}
      if(timer.current===null)timer.current=setTimeout(save,200)
    }}>
      <MainMenu>
        <MainMenu.DefaultItems.ClearCanvas />
        <MainMenu.DefaultItems.ToggleTheme />
        <MainMenu.DefaultItems.ChangeCanvasBackground />
      </MainMenu>
    </Excalidraw>
    {notice&&<p className="whiteboard-notice" role="status">{notice}</p>}
  </div>
}
