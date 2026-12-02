import {AnnouncementScreensaver} from './AnnouncementScreensaver'
import {AnnouncementBanner} from './AnnouncementBanner'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {queueDemoOpen,flushDemoOpens} from './demoUsage'
import { createMissionArtwork } from './missionArt'
import { missionVisible } from './missionCatalog'
import { DemoStage } from './DemoStage'
import catalog from './catalog.json'
import './index.css'
import './missionArtwork.css'
import {ConnectionStatus} from './ConnectionStatus'
import { useStationControl } from './stationControl'
import { DisplayArea } from './DisplayArea'
import { launchRestriction, settingsForRuntime } from './stationPolicy'
import StationControl from './StationControlPanel'
import { initialLaunchScreen } from './launchNavigation'
import { readIdlePaused, saveIdlePaused } from './idlePreference'
import { missionMetadata } from './missionMetadata'
import { LogoMarquee } from './LogoMarquee'
import { CrewPicker, type Persona } from './CrewPicker'
import { BoothBackground } from './BoothBackground'
import { idleDelayForScreen, idleNavigationTarget, useIdleScreensaver } from './useIdleScreensaver'

const initialDemo = catalog.find(d=>d.id===new URLSearchParams(window.location.search).get('demo') || (d.kind==='video' && window.location.pathname===d.path)) || null

export default function App({cursorHidden,setCursorHidden}:{cursorHidden:boolean;setCursorHidden:(hidden:boolean)=>void}) {
  const control = useStationControl()
  const [idlePaused,setIdlePaused] = useState(()=>readIdlePaused())
  const [mediaPlaying,setMediaPlaying] = useState(false)
  const [configurationOpen,setConfigurationOpen] = useState(false)
  const [admitted,setAdmitted] = useState<string | null>(null)
  const [screen, setScreen] = useState<'screensaver' | 'crew' | 'missions' | 'demo' | 'whiteboard'>(initialLaunchScreen(window.location.search,!!initialDemo,window.location.hostname))
  const [persona, setPersona] = useState<Persona>('Captain')
  const [filter, setFilter] = useState<'all' | 'aws-ai' | 'holodeck'>('all')
  const [selected, setSelected] = useState<(typeof catalog)[number] | null>(initialDemo)
  const [runtime,setRuntime] = useState<{mode:string;availableDemos?:string[];temporalUi:string|null;notice?:string;demoNotices?:Record<string,string>}>({mode:'hosted',temporalUi:null})
  const [runtimeLoaded,setRuntimeLoaded] = useState(false)
  useEffect(()=>{
    const controller=new AbortController()
    let retry:ReturnType<typeof setTimeout>|undefined
    function load(){void fetch('/runtime-config.json',{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(5000)]),cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(config=>{
      if(!config || !['local','hosted'].includes(config.mode) || (config.availableDemos!==undefined && (!Array.isArray(config.availableDemos) || !config.availableDemos.every((value:unknown)=>typeof value==='string'))))throw Error('Invalid station configuration')
      if(config.temporalUi){const url=new URL(config.temporalUi,window.location.origin); if(url.origin!==window.location.origin || !url.pathname.startsWith('/_temporal/'))throw Error('Invalid Temporal UI route')}
      setRuntime(config); setRuntimeLoaded(true)
    }).catch(()=>{if(!controller.signal.aborted){setRuntimeLoaded(false);retry=setTimeout(load,5000)}})}
    load()
    return ()=>{controller.abort();clearTimeout(retry)}
  },[])
  useEffect(()=>{
    function navigateFromDemo(event:MessageEvent) {
      const frame=document.querySelector<HTMLIFrameElement>('.native-stage, .app-viewport iframe')
      if(event.origin!==window.location.origin || event.source!==frame?.contentWindow || event.data?.type!=='booth:navigate')return
      if(event.data.screen==='missions' || event.data.screen==='crew')setScreen(event.data.screen)
    }
    window.addEventListener('message',navigateFromDemo)
    return ()=>window.removeEventListener('message',navigateFromDemo)
  },[])
  function unavailable(demo: (typeof catalog)[number]): string | null {
    const settings=settingsForRuntime(control.effective,runtime,new URLSearchParams(window.location.search).get('managed')==='1')
    return launchRestriction(demo,runtime,settings,runtimeLoaded && control.ready)
  }
  // Admission is recorded once, so later policy changes never unmount an active demo.
  const blocked = selected ? unavailable(selected) : null
  useEffect(() => {
    if (screen !== 'demo') setAdmitted(null)
    else if (selected && !blocked) setAdmitted(selected.id)
  }, [screen, selected, blocked])
  const mayRun = selected && (admitted === selected.id || !blocked)
  const usageOpen=useRef<string|null>(null)
  useEffect(()=>{
    if(screen!=='demo'){usageOpen.current=null;return}
    if(!mayRun||!selected||usageOpen.current===selected.id||new URLSearchParams(location.search).get('managed')!=='1')return
    const event={id:crypto.randomUUID().replaceAll('-',''),demo:selected.id,opened_at:new Date().toISOString()}
    try{queueDemoOpen(localStorage,event);usageOpen.current=selected.id;window.dispatchEvent(new Event('booth:usage-pending'))}catch{console.error('Demo usage could not be saved on this browser.')}
  },[screen,mayRun,selected?.id])
  useEffect(()=>{
    if(new URLSearchParams(location.search).get('managed')!=='1')return
    let sending=false
    const abort=new AbortController()
    async function flush(){
      if(sending)return;sending=true
      try{await flushDemoOpens(localStorage,async event=>{
        const response=await fetch('/station-usage',{method:'POST',headers:{'Content-Type':'application/json','X-Station-Usage':'1'},body:JSON.stringify(event),signal:AbortSignal.any([abort.signal,AbortSignal.timeout(5000)])})
        return response.ok&&(await response.json()).saved===true
      })}catch{/* Keep receipts until the local agent can save them. */}finally{sending=false}
    }
    const send=()=>void flush();send()
    const timer=setInterval(send,10000);window.addEventListener('booth:usage-pending',send)
    return()=>{abort.abort();clearInterval(timer);window.removeEventListener('booth:usage-pending',send)}
  },[])
  const missions = catalog.filter(d => missionVisible(d,filter,control.effective.demo_hidden))
  const mainArtwork=useMemo(()=>createMissionArtwork(catalog.filter(d=>missionVisible(d,'all',control.effective.demo_hidden)).map(d=>d.id)),[screen,filter,JSON.stringify(control.effective.demo_hidden)])
  const hiddenIds=Object.entries(control.effective.demo_hidden??{}).filter(([,hidden])=>hidden).map(([id])=>id)
  const hiddenMissions=hiddenIds.join(',')
  function syncScreensaverVisibility(){
    const frame=document.querySelector<HTMLIFrameElement>('.attract')
    frame?.contentDocument?.dispatchEvent(new CustomEvent('screensaver:visibility',{detail:{hiddenIds}}))
  }
  useEffect(()=>{if(screen==='screensaver')syncScreensaverVisibility()},[screen,hiddenMissions])
  function showCrew() {
    setMediaPlaying(false);setSelected(null);setAdmitted(null);setFilter('all');setPersona('Captain');setScreen('crew')
    const url=new URL(window.location.href);url.pathname='/';url.searchParams.delete('demo');url.searchParams.set('screen','crew');window.history.replaceState(null,'',url)
  }
  function showScreensaver() {
    setMediaPlaying(false);setSelected(null);setAdmitted(null);setScreen('screensaver')
    const url=new URL(window.location.href)
    url.pathname='/'
    url.searchParams.delete('demo');url.searchParams.delete('screen')
    window.history.replaceState(null,'',url)
  }
  function showWhiteboard() {
    setMediaPlaying(false);setSelected(null);setAdmitted(null);setScreen('whiteboard')
    const url=new URL(window.location.href);url.pathname='/';url.searchParams.delete('demo');url.searchParams.set('screen','whiteboard');window.history.replaceState(null,'',url)
  }
  function showMissions() {
    setMediaPlaying(false);setSelected(null);setAdmitted(null);setScreen('missions')
    const url=new URL(window.location.href)
    url.pathname='/'
    url.searchParams.delete('demo');url.searchParams.delete('screen')
    window.history.replaceState(null,'',url)
  }
  const idleTarget=idleNavigationTarget(screen,selected?.id,!!mayRun,configurationOpen,filter)
  const idleCountdown=useIdleScreensaver({enabled:!idlePaused && idleTarget!==null && !(screen==='demo' && selected?.kind==='video' && mediaPlaying),onTimeout:idleTarget==='missions'?showMissions:showScreensaver,idleMs:idleDelayForScreen(screen),countdownMs:5_000,scope:`${screen}:${filter}:${selected?.id || ''}`})
  const navigation=<footer><button onClick={showCrew}>Crew</button><button onClick={()=>{setFilter('all');showMissions()}}>All missions</button><button onClick={()=>{setFilter('aws-ai');showMissions()}}>AI / AWS missions</button><button type="button" onClick={showWhiteboard}>Whiteboard</button>{<div className="screensaver-control"><span className="idle-countdown" role="status" aria-live="polite">{idleCountdown !== null ? `${idleTarget==='missions'?'Missions':'Screensaver'} in ${idleCountdown}s` : ''}</span><button onClick={showScreensaver}>Screensaver</button><button className="idle-toggle" aria-label={idlePaused?"Resume automatic return timers":"Pause automatic return timers"} aria-pressed={idlePaused} title={idlePaused?"Timers paused — return to Screensaver manually":"Pause all 60-second return timers on this machine"} onClick={()=>{const next=!idlePaused;setIdlePaused(next);saveIdlePaused(undefined,next)}}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h14M5 21h14M7 3v4c0 2 3 4 5 5-2 1-5 3-5 5v4M17 3v4c0 2-3 4-5 5 2 1 5 3 5 5v4M9 7h6M9 18h6"/>{idlePaused&&<path d="M3 3l18 18"/>}</svg>{idlePaused&&<span>Paused</span>}</button></div>}<ConnectionStatus local={runtime.mode==='local'}/><button type="button" className="ziggy-settings" draggable={false} onDragStart={event=>event.preventDefault()} onClick={()=>setConfigurationOpen(true)} aria-label="Open station configuration"><img src="/assets/frame/ziggy-astronaut.png" alt="Ziggy station settings" draggable={false} /></button></footer>
  if(screen==='screensaver'&&!control.ready)return <p role="status">Loading station settings…</p>
  if (screen === 'screensaver') return <AnnouncementScreensaver title="Temporal Crash Course interactive screensaver" src={`/screensaver/index.html?hidden=${encodeURIComponent(hiddenMissions)}`} onLoad={event => {
    syncScreensaverVisibility()
    const doc = event.currentTarget.contentDocument
    doc?.addEventListener('screensaver:next', showCrew, { once: true })
    // The embedded template emits an explicit event so planet taps stay interactive.
    doc?.addEventListener('reinvent:exit', showCrew, { once: true })
    doc?.addEventListener('reinvent:launch', event=>{
      const id=(event as CustomEvent<{demoId?:string}>).detail?.demoId
      const demo=catalog.find(item=>item.id===id)
      if(!demo)return
      setMediaPlaying(false);setAdmitted(null);setSelected(demo);setPersona('Captain')
      setFilter(demo.kind==='video'?'aws-ai':['flight-simulator','photo-booth'].includes(demo.id)?'holodeck':'all')
      setScreen('demo')
      const url=new URL(window.location.href);url.pathname='/';url.searchParams.delete('screen');url.searchParams.set('demo',demo.id);window.history.replaceState(null,'',url)
    })
  }} />
  return <div data-navigation-position={control.effective.navigation_position} className={`launchpad${screen === 'crew' ? ' launchpad-crew' : ''}${screen === 'whiteboard' ? ' launchpad-whiteboard' : ''}`}>
    <BoothBackground />
    <LogoMarquee side="top" /><LogoMarquee side="bottom" />
    <AnnouncementBanner paused={screen==='whiteboard'} />
    {control.effective.navigation_position==='top'&&navigation}
    <header><img src="/assets/brand/temporal-logo.svg" alt="Temporal" />{screen === 'whiteboard' && <h1 className="demo-title">Whiteboard</h1>}{screen === 'demo' && selected && <h1 className="demo-title">{selected.title}</h1>}</header>
    <DisplayArea display={control.effective.display} mode={screen === 'whiteboard' ? 'demo' : screen === 'demo' ? (selected?.kind==='video'?'video':'demo') : screen === 'crew' ? 'crew' : 'missions'}>
      {screen === 'whiteboard' && <iframe className="whiteboard-frame native-stage" title="Excalidraw whiteboard" src="/booth/whiteboard.html" />}
      {screen === 'crew' && <><p className="eyebrow">SECTOR 01 / CHOOSE YOUR CREW</p><h1>CREW</h1><CrewPicker onPersona={name => {setPersona(name);setFilter('all');setScreen('missions')}} onWizard={() => {setFilter('aws-ai');setScreen('missions')}} onHolodeck={() => {setFilter('holodeck');setScreen('missions')}} /></>}
      {screen === 'missions' && <><p className="eyebrow">SECTOR 02 / {filter === 'all' ? persona : filter === 'holodeck' ? 'HOLODECK' : 'SPACE WIZARD'}</p><h1>MISSION</h1><div className={`missions${filter==='holodeck'?' missions-holodeck':filter==='aws-ai'?' missions-aws-ai':' missions-main'}`} style={{'--mission-rows':Math.ceil(missions.length/2),'--mission-wide-columns':Math.min(4,missions.length),'--mission-wide-rows':Math.ceil(missions.length/4)} as CSSProperties}>{missions.map(d => {
        const metadata=missionMetadata[d.id]
        const restriction=unavailable(d)
        return <article key={d.id} className="mission-card" style={filter==='all'?mainArtwork[d.id] as CSSProperties:undefined} aria-disabled={!!restriction}>
          <div className="mission-card-heading"><span className="mission-icon"><img src={`/assets/brand/icons/${metadata.icon}.svg`} alt="" /></span><h2>{metadata.title}</h2></div>
          <p className="mission-description">{metadata.description}</p>
          {filter!=='all' && metadata.previewImage && <div className="mission-preview"><img src={metadata.previewImage} alt={metadata.previewAlt} /></div>}
          <ul className="mission-tags" aria-label={`${metadata.title} capabilities`}>{metadata.tags.map(tag=><li key={tag}>{tag}</li>)}</ul>
          {d.tentative && runtime.mode!=='local' && <p className="pending">Requires booth GitHub setup</p>}
          {restriction && <p className="pending">{restriction}</p>}
          <button disabled={!!restriction} aria-label={`Launch ${metadata.title}`} onClick={() => {setMediaPlaying(false);setAdmitted(d.id);setSelected(d);setScreen('demo')}}><span>{d.kind==='coming-soon'?'Coming soon':d.kind==='video'?'Watch video':'Launch'}</span><span aria-hidden="true">↗</span></button>
        </article>
      })}</div></>}
      {screen === 'demo' && selected && <>{!mayRun ? <p role="status">{blocked || 'Choose another mission.'}</p> : <><DemoStage key={`${selected.id}-${persona}`} demo={selected} persona={persona} temporalUi={runtime.temporalUi} temporalZoom={control.effective.display.temporal_ui_zoom} stationId={control.stationId} onPlaybackChange={setMediaPlaying} /></>}</>}
    </DisplayArea>
    {control.effective.navigation_position!=='top'&&navigation}
    {configurationOpen && <div className="station-settings-overlay" role="dialog" aria-modal="true" aria-label="Station configuration"><StationControl onExit={()=>setConfigurationOpen(false)} cursorHidden={cursorHidden} onCursorHidden={setCursorHidden} /></div>}
  </div>
}
