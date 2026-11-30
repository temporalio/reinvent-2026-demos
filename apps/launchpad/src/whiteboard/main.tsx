import {createRoot} from 'react-dom/client'
import './whiteboard.css'

// Set before importing Excalidraw so fonts never depend on a public CDN.
;(window as unknown as {EXCALIDRAW_ASSET_PATH:string}).EXCALIDRAW_ASSET_PATH='/assets/excalidraw/'
void import('./Whiteboard').then(({Whiteboard})=>{
  createRoot(document.getElementById('root')!).render(<Whiteboard />)
}).catch(()=>{document.getElementById('root')!.textContent='Whiteboard could not load. Return to Screensaver and try again.'})
