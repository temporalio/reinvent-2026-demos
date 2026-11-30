import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import StationControl from './StationControlPanel'
import { useHiddenCursor } from './hiddenCursor'

function Root() {
  const pointer = useHiddenCursor()
  return window.location.pathname === '/config' ? <StationControl /> : <App {...pointer} />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><Root /></StrictMode>,
)
