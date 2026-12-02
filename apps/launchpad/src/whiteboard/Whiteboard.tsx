import {useEffect,useRef,useState} from 'react'
import {Excalidraw,MainMenu,serializeAsJSON} from '@excalidraw/excalidraw'
import type {AppState,BinaryFiles,ExcalidrawInitialDataState} from '@excalidraw/excalidraw/types'
import type {ExcalidrawElement} from '@excalidraw/excalidraw/element/types'
import '@excalidraw/excalidraw/index.css'
import {createDrawingSaver} from './drawingSaver'

const storageKey='booth-whiteboard-v1'
const penTool={type:'freedraw',locked:true,lastActiveTool:null,customType:null} as const
function loadDrawing():ExcalidrawInitialDataState {
  try {
    const saved=JSON.parse(localStorage.getItem(storageKey)||'null')
    if(saved?.type==='excalidraw' && Array.isArray(saved.elements))return {...saved,appState:{...saved.appState,theme:'dark',activeTool:penTool,currentItemStrokeWidth:1}}
  }catch{/* An unreadable sketch must not prevent opening a new canvas. */}
  return {appState:{theme:'dark',activeTool:penTool,currentItemStrokeWidth:1}}
}
export function Whiteboard(){
  const [initialData]=useState(loadDrawing)
  const [notice,setNotice]=useState('')
  const [theme,setTheme]=useState<'dark'|'light'>('dark')
  const pending=useRef<{elements:readonly ExcalidrawElement[];appState:AppState;files:BinaryFiles}|null>(null)
  function save(){
    if(!pending.current)return
    const {elements,appState,files}=pending.current
    try{localStorage.setItem(storageKey,serializeAsJSON(elements,appState,files,'local'));setNotice('')}
    catch{setNotice('This sketch is not being kept on this Mini. Keep the whiteboard open until you are finished.')}
  }
  const [saver]=useState(()=>createDrawingSaver(save))
  useEffect(()=>{
    const down=(event:PointerEvent)=>saver.pointerDown(event.pointerId)
    const up=(event:PointerEvent)=>saver.pointerUp(event.pointerId)
    const hide=()=>{if(document.visibilityState==='hidden')saver.flush()}
    document.addEventListener('pointerdown',down,true)
    window.addEventListener('pointerup',up,true)
    window.addEventListener('pointercancel',up,true)
    window.addEventListener('blur',saver.release)
    window.addEventListener('pagehide',saver.flush)
    document.addEventListener('visibilitychange',hide)
    return()=>{
      document.removeEventListener('pointerdown',down,true)
      window.removeEventListener('pointerup',up,true)
      window.removeEventListener('pointercancel',up,true)
      window.removeEventListener('blur',saver.release)
      window.removeEventListener('pagehide',saver.flush)
      document.removeEventListener('visibilitychange',hide)
      saver.flush()
    }
  },[saver])
  return <div className="whiteboard">
    <Excalidraw theme={theme} initialData={initialData} name="Booth whiteboard" UIOptions={{canvasActions:{toggleTheme:true,loadScene:false,saveToActiveFile:false,export:false,saveAsImage:false},tools:{image:false}}} onChange={(elements,appState,files)=>{
      pending.current={elements,appState,files}
      if(appState.theme!==theme)setTheme(appState.theme)
      saver.changed()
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
