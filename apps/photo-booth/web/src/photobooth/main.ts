import '../shared/theme.css';
import './photobooth.css';
import { h, mount, sleep } from '../shared/dom';
import { api, poll, withBase } from '../shared/api';
import { ApiError } from '../shared/httpError';
import { installChrome } from '../shared/chrome';
import { onScreenKeyboard } from '../shared/keyboard';
import { CONSENT_TEXT_VERSION, consentNote } from '../shared/consent';
import { openCamera, type CameraSource } from './camera';
import { shutter, tick } from './sound';
import { PhotoReviewArchive } from './reviewArchive';
import { createFaceReference, prominentFaceIndexes, validFaceBoxes, type FaceBox } from './groupFaces';

// Flow: camera → countdown → review → generation + email entry → finished strip.

// ---------- Types mirrored from backend/holodeck/photobooth ----------
interface Step {
  key: string;
  label: string;
  state: 'pending' | 'running' | 'retrying' | 'done' | 'failed' | 'skipped';
  attempts: number;
  detail: string;
  url: string | null;
  seconds: number;
}
interface Status {
  session_id: string;
  workflow_id: string;
  temporal_ui_url?: string | null;
  stage: 'spooled' | 'unreachable' | 'starting' | 'processing' | 'awaiting_email' | 'expired' | 'sending' | 'done';
  steps: Step[];
  strip_url?: string | null;
  animated_url?: string | null;
  email: string;
}
interface Started { session_id: string; workflow_id: string; spooled: boolean; provider: string; temporal_ui_url: string | null }

/** The workflow ID, linked when the server knows a Temporal UI (the booth's lower panel follows the link). */
function workflowRef(id: string, url: string | null | undefined): HTMLElement {
  if(url){const target=new URL(url,location.origin);if(target.pathname.startsWith('/_temporal/'))url=target.pathname+target.search+target.hash;}
  const label = h('b', {}, id);
  return url ? h('a', { 'data-booth-workflow':'true', href: url, onclick: (event: Event) => {
    if (window.parent !== window) {
      event.preventDefault();
      window.parent.postMessage({type:'booth:workflow', url, activate:true}, location.origin);
    }
  } }, label) : label;
}

const STALL_MS = 45_000; // Explain slow progress while continuing to check the session.

// ---------- State ----------
const root = document.getElementById('app')!;
let camera: CameraSource | null = null;
let retakesLeft = 2;
let photo = '';
let selectedPeople = 0;
let groupCapture = true;
let email = '';
let cleanups: (() => void)[] = [];
let disposed=false;
let captureID: string | null = null;
let detailsVisible = false;
const archiveNote = h('p', {class:'consent', role:'status'});
const archive = new PhotoReviewArchive(undefined, message => { archiveNote.textContent = message; });
window.addEventListener('pagehide',()=>{
  disposed=true;
  cleanups.splice(0).forEach(cleanup=>cleanup());
  camera?.stop();camera=null;photo='';email='';
},{once:true});

installChrome();

function screen(...children: (Node | null)[]): HTMLElement {
  cleanups.forEach((c) => c());
  cleanups = [];
  if(window.parent!==window)window.parent.postMessage({type:'booth:photobooth-stage',result:detailsVisible || children.some(child=>child instanceof HTMLElement && child.classList.contains('pb-result'))},location.origin);
  return mount(root, h('div', { class: 'screen fade-in', style: 'align-items:center' }, ...children, archiveNote));
}

function later(fn: () => void, ms: number): void {
  const t = window.setTimeout(fn, ms);
  cleanups.push(() => clearTimeout(t));
}

function reset(): void {
  detailsVisible = false;
  captureID = null;
  archive.reset();
  retakesLeft = 2;
  photo = '';
  selectedPeople = 0;
  groupCapture = true;
  email = '';
  askEmail();
}

function viewfinder(content: Node, overlay?: Node | null, wide = false): HTMLElement {
  // Re-attaching a <video> can pause it; nudge it back to playing.
  if (content instanceof HTMLVideoElement) queueMicrotask(() => void content.play().catch(() => undefined));
  return h('div', { class: wide ? 'pb-viewfinder pb-wide' : 'pb-viewfinder' }, content, h('div', { class: 'pb-brackets' }, h('i')), overlay ?? null);
}

function header(title: string, sub?: string): HTMLElement {
  return h('div', { style: 'text-align:center;display:flex;flex-direction:column;align-items:center;gap:calc(var(--u)*1)' },
    h('p', { class: 'temporal-badge' }, 'Holodeck · Holo-Booth'),
    h('h1', {}, title),
    sub ? h('p', { class: 'dim', style: 'margin:0;font-size:calc(var(--u)*2.2)' }, sub) : null);
}

// ---------- 1. Email, then camera ----------
function askEmail(): void {
  const kb = onScreenKeyboard({mode:'email', initial:email, placeholder:'you@company.com', submitLabel:'Continue',
    onSubmit:value => { email=value; void showCamera(); }});
  screen(header('Holo-Booth', 'Where should we send your photo strip?'),
    h('div', {class:'pb-side pb-recipient'}, kb.el, consentNote()));
  cleanups.push(kb.destroy);
}

async function showCamera(): Promise<void> {
  if (!camera) {
    screen(header('Starting camera', 'Allow camera access in Chrome and macOS if prompted.'),
      h('p', {class:'dim',role:'status'}, 'Connecting to your camera… Camera controls will appear if it cannot start.'));
    let preferred: string | undefined;
    try { preferred = localStorage.getItem('holodeck.camera') || undefined; } catch { /* Use the default camera. */ }
    camera = await openCamera(preferred);
    if(disposed){camera.stop();camera=null;return;}
    if (!camera.live && preferred) { camera.stop(); camera = await openCamera();if(disposed){camera.stop();camera=null;return;} }
  }
  screen(header('Look at the camera!', 'Get everyone in the frame, then start the countdown.'),
    h('div', {class:'pb-split'}, viewfinder(camera.el, camera.live ? h('div',{class:'pb-rec'},'Live') : null, true),
      h('div', {class:'pb-side'}, h('p',{class:'dim'},`Retakes left: ${retakesLeft}`),
        h('div', {class:'pb-camera-slot'}),
        h('button', {class:'btn mint big', onclick:() => void countdown()}, 'Start countdown'))));
  root.querySelector('.pb-camera-slot')?.append(cameraControls());
}

/** Camera choice is local to this browser; only the captured portrait is submitted. */
function cameraControls(): HTMLElement {
  const controls = h('div', { class:'pb-camera-controls' });
  if (new URLSearchParams(location.search).has('testcam')) return controls;
  const status = h('p', { class:'dim', role:'status' }, camera?.error ?? '');
  const select = h('select', { 'aria-label':'Camera' }, h('option', { value:'' }, 'Default camera'));
  const retry = h('button', { class:'btn ghost', onclick:() => void change(select.value) }, camera?.live ? 'Reconnect camera' : 'Enable camera');
  async function devices(): Promise<void> {
    try {
      const cameras = (await navigator.mediaDevices.enumerateDevices()).filter(device => device.kind==='videoinput' && device.deviceId);
      select.replaceChildren(h('option', {value:''}, 'Default camera'), ...cameras.map((device,index) => h('option', {value:device.deviceId}, device.label || `Camera ${index+1}`)));
      select.value = camera?.deviceId ?? '';
    } catch { status.textContent = 'Allow camera access to see available cameras.'; }
  }
  async function change(deviceId: string): Promise<void> {
    select.disabled = retry.disabled = true;
    camera?.stop();
    camera = await openCamera(deviceId || undefined);
    if(disposed){camera.stop();camera=null;return;}
    if (camera.live && camera.deviceId) { try { localStorage.setItem('holodeck.camera',camera.deviceId); } catch { /* Browser storage may be disabled. */ } }
    await showCamera();
  }
  select.addEventListener('change', () => void change(select.value));
  controls.append(h('label', {}, 'Camera', select), retry, status);
  const deviceChange = () => void devices();
  navigator.mediaDevices?.addEventListener('devicechange', deviceChange);
  cleanups.push(() => navigator.mediaDevices?.removeEventListener('devicechange', deviceChange));
  void devices();
  return controls;
}

// ---------- 2. Capture ----------
async function countdown(): Promise<void> {
  const count = h('div', { class: 'pb-count' });
  screen(header('Get ready!', 'Look at the camera'), h('div', { class: 'pb-split', style: 'justify-items:center' }, viewfinder(camera!.el, count, groupCapture)));
  for (const n of [3, 2, 1]) {
    count.replaceChildren(h('span', {}, String(n)));
    tick(n === 1 ? 1320 : 880);
    await sleep(1000);
    if(disposed)return;
  }
  count.replaceChildren();
  shutter();
  photo = camera!.capture(groupCapture);
  captureID = archive.capture(photo);
  const flash = h('div', { class: 'pb-flash' });
  document.body.append(flash);
  setTimeout(() => flash.remove(), 650);
  review();
}

// ---------- 4. Review (+ quick best-effort photo check) ----------
interface QuickCheck { checked: boolean; usable?: boolean; reason?: string; face_count?: number; face_bboxes?: unknown; face_directions?: string[]; source?: string }

function hintFor(reason = ''): string {
  const r = reason.toLowerCase();
  if (r.includes('dark')) return 'It\u2019s a little dark over there. Step into the light!';
  if (r.includes('blur')) return 'A bit blurry! Hold still for the countdown and try again.';
  return 'We can\u2019t see your face. Step into the frame and into the light!';
}

async function quickCheck(image: string): Promise<QuickCheck | null> {
  try {
    return await api<QuickCheck>('/photobooth/analyze',{image},undefined,AbortSignal.timeout(50000),50000);
  }catch{return null;}

}

function review(): void {
  const shot = photo;
  selectedPeople = 0;
  const hint = h('div', {role:'status'}, 'Finding faces…');
  const retakeSlot = h('div', {});
  const image = h('img', { src: shot, alt: 'Your captured photo' });
  const overlay = h('div', {class:'pb-face-overlay'});
  const go = h('button', {class:'btn mint big', disabled:true}, 'Create our adventures ✨');
  const renderRetake = () => {
    retakeSlot.replaceChildren(retakesLeft > 0
      ? h('button', {class:'btn ghost', onclick: () => { retakesLeft--; void showCamera(); }}, `Retake (${retakesLeft} left)`)
      : h('span', {}, 'No retakes left'));
  };
  renderRetake();
  screen(header('Choose your crew', 'Tap each face to include or remove them.'),
    h('div', {class:'pb-split'}, viewfinder(image, overlay, groupCapture),
      h('div', {class:'pb-side'}, hint, go, retakeSlot,
        h('p', {class:'consent'}, 'Only selected face crops are sent for AI generation. Make sure everyone selected agrees. Enter your email while the images render.'))));
  const fallback = () => {
    hint.textContent = 'Face detection is unavailable. Retake, or send the whole photo for AI generation.';
    go.disabled = false;
    go.textContent = 'Continue with whole photo';
    go.onclick = () => { selectedPeople = 0; void submit(); };
  };
  void quickCheck(shot).then(result => {
    if (disposed || !hint.isConnected || photo !== shot) return;
    const boxes: FaceBox[] = validFaceBoxes(result?.face_bboxes);
    if (!result?.checked || result.source !== 'openai' || !boxes.length || boxes.length !== result.face_count || boxes.length > 64) {
      if (result?.checked && result.usable === false) { hint.textContent = hintFor(result.reason); renderRetake(); }
      else fallback();
      return;
    }
    const chosen = prominentFaceIndexes(boxes, result.face_directions);
    const refresh = () => {
      go.disabled = chosen.size === 0;
      hint.textContent = `Selected ${chosen.size} of ${boxes.length}. If a face is missing or a box is wrong, retake the photo.`;
      overlay.replaceChildren(...boxes.map(([x0,y0,x1,y1], index) => {
        const button = h('button', {type:'button', class:'pb-face-choice', 'aria-label':`Person ${index + 1}`, 'aria-pressed':String(chosen.has(index)),
          style:`left:${x0*100}%;top:${y0*100}%;width:${(x1-x0)*100}%;height:${(y1-y0)*100}%`,
          onclick:() => { if (chosen.has(index)) chosen.delete(index); else chosen.add(index); refresh(); }}, String(index+1));
        return button;
      }));
    };
    const includeAll = h('button', {type:'button', class:'btn ghost', onclick:() => {
      boxes.forEach((_, index) => chosen.add(index)); refresh();
    }}, 'Include all faces');
    go.before(includeAll);
    go.onclick = () => {
      try {
        photo = createFaceReference(image, boxes, chosen);
        selectedPeople = chosen.size;
        void submit();
      } catch { hint.textContent = 'Could not prepare the selected faces. Please retake the photo.'; }
    };
    refresh();
  });
}

// ---------- 5. Submit (local-first on the server) ----------
async function submit(): Promise<void> {
  const localCapture = captureID;
  screen(header('Beaming…', 'Saving your photo and email'));
  try {
    const s = await api<Started>('/photobooth/sessions', {image:photo, email, consent_text_version:CONSENT_TEXT_VERSION, selected_people:selectedPeople});
    if (localCapture) void archive.follow(localCapture, s.session_id);
    camera?.stop(); camera=null; photo='';
    processing(s, true);
  } catch (e) { failure(e); }
}

// ---------- 6b. Live progress ----------
function fillThumbs(thumbs: HTMLElement, st: Status): void {
  st.steps.filter((s) => s.key.startsWith('render-')).forEach((r, i) => {
    const slot = thumbs.children[i] as HTMLElement | undefined;
    if (slot && r.url && !slot.querySelector('img')) {
      slot.replaceChildren(h('img', { src: withBase(r.url), alt: r.label })); // /media/... from the backend
      slot.style.animation = 'none';
    }
  });
}

function stepRow(s: Step): HTMLElement {
  const meta =
    s.state === 'retrying' ? `retry #${s.attempts}` :
    s.state === 'done' ? (s.detail || (s.seconds >= 1 ? `${s.seconds.toFixed(0)}s` : 'done')) :
    s.state === 'running' ? 'working…' : '';
  return h('div', { class: `wf-step ${s.state}` },
    h('span', { class: 'dot' }),
    h('span', {}, s.label),
    h('span', { class: 'meta' }, meta),
    s.state === 'retrying' && s.detail ? h('span', { class: 'why' }, `⚠ ${s.detail.replace(/^[\w[\]-]+: /, '').slice(0, 120)}`) : null);
}

function processing(s: Started, recipientAccepted=false): void {
  const steps = h('div', { class: 'wf-steps pb-steps' });
  const thumbs = h('div', { class: 'pb-thumbs' }, ...[0, 1, 2, 3].map(() => h('div', { class: 'pb-thumb' })));
  const recipient = h('div', { class:'pb-side pb-recipient' });
  const network = h('p', {class:'dim',role:'status'});
  const error = h('p', {class:'dim',role:'alert'});
  let accepted=recipientAccepted, saving=false, active=true;
  let latest:Status|null=null;
  screen(
    header('Your adventures are developing', recipientAccepted ? 'We’re creating your four-picture strip. Your email is saved.' : 'Add your email while we create your four-picture strip.'),
    h('div', { class: 'pb-split even' },
      h('div', { class: 'pb-side' }, thumbs, network,
        h('div', { class: 'panel' }, h('span', { class: 'panel-tab' }, 'Live workflow'), steps)),
      recipient),
  );
  cleanups.push(()=>{active=false;});
  let kb:ReturnType<typeof onScreenKeyboard>|null=null;
  function exploreSession():void {
    detailsVisible = true;
    if(window.parent!==window)window.parent.postMessage({type:'booth:photobooth-stage',result:true},location.origin);
    recipient.replaceChildren(h('h2',{},'Temporal is on it'),
      h('p',{},`We’ll send your strip to ${email}.`),
      h('p',{class:'dim'},'Explore how it works below while your adventures finish. Your strip will appear here when it’s ready.'),
      h('button',{class:'btn ghost',onclick:reset},'Take another photo'));
  }
  function recipientSaved():void {
    recipient.replaceChildren(h('h2',{},'You’re on the crew list!'),h('p',{},`We’ll send your strip to ${email}.`),
      h('p',{class:'dim'},'Stay to see your finished adventures, or let Temporal finish and email them.'),
      h('button',{class:'btn mint big',onclick:exploreSession},'Done — we’ll email it'));
  }
  if(accepted)exploreSession();
  else {
    kb=onScreenKeyboard({mode:'email',initial:email,placeholder:'you@company.com',submitLabel:'Send my strip',
      onSubmit:value=>{void saveRecipient(value);}});
    recipient.append(h('h2',{},'Where should we send your strip?'),kb.el,consentNote(),error,
      h('button',{class:'btn ghost',onclick:reset},'Cancel'));
    cleanups.push(kb.destroy);
  }
  async function saveRecipient(value:string):Promise<void> {
    if(saving||accepted)return;
    saving=true; error.textContent='Saving your email…';
    try {
      await api(`/photobooth/sessions/${s.session_id}/recipient`,{email:value});
      if(!active)return;
      email=value;accepted=true;kb?.destroy();
      recipientSaved();
      if(latest)update(latest);
    }catch{if(active)error.textContent='We couldn’t save your email yet. Please try again; your photos are still processing.';}
    finally{saving=false;}
  }
  let fingerprint = '';
  let lastChange = Date.now();
  function update(st:Status):boolean|void {
    latest=st;
    if(st.stage==='spooled'||st.stage==='unreachable') {
      network.textContent='Your photo is saved. Waiting for the processing connection to return.';
      return;
    }
    network.textContent=st.stage==='awaiting_email'?'Your pictures are ready. Add your email to finish.':'';
    const fp=st.steps.map(x=>`${x.state}${x.attempts}`).join();
    if(fp!==fingerprint){fingerprint=fp;lastChange=Date.now();}
    steps.replaceChildren(...st.steps.map(stepRow));
    if(accepted)fillThumbs(thumbs,st);
    if(accepted && (st.strip_url || st.stage==='done')){later(()=>result(st),900);return true;}
    if(st.stage==='expired'){failure('This photo session expired. Please start a new portrait.');return true;}
    if(accepted&&Date.now()-lastChange>STALL_MS)network.textContent='Your adventures are taking longer than usual. We’re still checking, and we’ll email your strip when it’s ready.';
  }
  cleanups.push(poll(signal=>api<Status>(`/photobooth/sessions/${s.session_id}`,undefined,undefined,signal),update,800));
}

// ---------- 7. Result ----------
function result(st: Status, animatedChoice?: boolean): void {
  if (captureID) void archive.refresh(captureID);
  let animated = !!st.animated_url && (animatedChoice ?? true);
  // The backend returns /media/... URLs, relative to the app's own prefix.
  const img = h('img', { class: 'pb-strip', src: withBase((animated ? st.animated_url : st.strip_url) ?? ''), alt: 'Your photo strip' });
  const toggle = st.animated_url
    ? h('button', { class: 'btn ghost', onclick: () => {
        animated = !animated;
        img.src = withBase((animated ? st.animated_url : st.strip_url)!);
        toggle!.textContent = animated ? 'Show still' : 'Show animated';
      } }, animated ? 'Show still' : 'Show animated')
    : null;
  screen(
    header('Greetings, space traveler!', st.stage==='done' ? `Your strip has been emailed to ${st.email || email}` : `Your strip is ready. We’ll email it to ${st.email || email}.`),
    h('div', { class: 'pb-split pb-result' },
      img,
      h('div', { class: 'pb-side' },
        h('div', { class: 'panel' },
          h('span', { class: 'panel-tab' }, 'What just happened'),
          h('p', { style: 'margin:0' },
            'A Temporal workflow ran four AI image generations in parallel, retried the ones that failed, and composed the strip. ' + (st.stage==='done' ? 'It also emailed your strip. ' : 'Email delivery continues in the background. ') + 'If the network drops, it picks up where it left off.')),
        h('p', { class: 'pb-wfid' }, 'workflow ', workflowRef(st.workflow_id, st.temporal_ui_url)),
        h('div', { class: 'row', style: 'flex-wrap:nowrap' },
          toggle,
          h('button', { class: 'btn mint big', style: 'flex:1', onclick: reset }, 'Done')),
      ),
    ),
  );
  if(st.stage!=='done')cleanups.push(poll(signal=>api<Status>(`/photobooth/sessions/${st.session_id}`,undefined,undefined,signal),latest=>{
    if((latest.animated_url && latest.animated_url!==st.animated_url) || latest.stage==='done'){
      result(latest,animated);return true;
    }
  },2000));
}

function failure(e: unknown): void {
  console.error(e);
  screen(
    header('Transporter malfunction', 'We couldn’t save your photo. Please ask a crew member for help.'),
    h('p', { class: 'pb-error', role:'alert' }, e instanceof ApiError ? e.message : 'The photo service could not be reached. Please try again.'),
    photo ? h('button',{class:'btn mint big',onclick:()=>void submit()},'Try again') : null,
    h('button', { class: 'btn amber big', onclick: reset }, 'Start over'),
  );
}

askEmail();
