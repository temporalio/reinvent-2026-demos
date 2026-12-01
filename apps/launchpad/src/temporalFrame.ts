import {isWorkflowLink,workflowTarget} from './workflowNavigation.ts'

/**
 * The lower Temporal UI panel is a same-origin /_temporal/ iframe. It loads once;
 * later workflow selections navigate inside it so Temporal UI's own router swaps
 * the page instead of the whole app rebooting.
 */

const CHROME_STYLE_ID = 'booth-temporal-chrome'
// Selectors from Temporal UI's rendered DOM: the left sidebar's wrapper and the
// top bar holding the namespace selector (which becomes a bottom bar below `md`).
// On a workflow page, the header above the Timeline / Event History tabs (status,
// actions, ID, start/end details and alerts) pushes the timeline below the fold, so
// only the tabs stay. "Back to Workflows" stays: it is the panel's only way to the list.
const CHROME_CSS = `
div:has(> nav[data-testid="navigation-header"]), nav[data-testid="top-nav"] { display: none !important; }
main#content { padding-bottom: 0 !important; }
main#content header:has(> .tabs > [role="tablist"]) > :not(.tabs) { display: none !important; }
`

function loadedDocument(frame: HTMLIFrameElement): Document | null {
  try {
    const doc = frame.contentDocument
    return doc && doc.readyState === 'complete' && doc.location.href !== 'about:blank' ? doc : null
  } catch {
    return null
  }
}

// Temporal UI reads its theme when it boots from this same-origin localStorage key
// (a JSON boolean, or "system"). Its persistStore also listens on a BroadcastChannel
// named after the key, so an app that has already loaded switches too.
const DARK_MODE_KEY = 'dark mode'

/** Show the panel's Temporal UI in dark mode. Call before the iframe loads. */
export function preferDarkTemporalUi() {
  try {
    window.localStorage.setItem(DARK_MODE_KEY, 'true')
    const channel = new BroadcastChannel(`persist-store-${DARK_MODE_KEY}`)
    channel.postMessage(true)
    channel.close()
  } catch {
    // Without storage the UI follows the system theme.
  }
}

/** A kiosk has no tab bar: Temporal UI's own new-tab links to itself stay in the panel. */
function keepInPanel(event: Event) {
  const link = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
  if (!link || !URL.canParse(link.href)) return
  const url = new URL(link.href)
  if (url.origin === window.location.origin && url.pathname.startsWith('/_temporal/')) {link.removeAttribute('target');return}
  if(isWorkflowLink(link.href,link.hasAttribute('data-booth-workflow'),window.location.origin)){
    event.preventDefault();event.stopImmediatePropagation()
    const doc=link.ownerDocument
    const destination=workflowTarget(link.href,doc.location.href,window.location.origin)
    if(destination&&destination!==doc.location.href)doc.defaultView?.location.assign(destination)
  }
}

/** Hide Temporal UI's navigation chrome. Call on every iframe load. */
export function styleTemporalFrame(frame: HTMLIFrameElement) {
  const doc = loadedDocument(frame)
  if (!doc) return
  // Capture runs before Temporal UI's router, which leaves targeted links to the browser.
  doc.addEventListener('click', keepInPanel, true)
  if (!doc.getElementById(CHROME_STYLE_ID)) {
    const style = doc.createElement('style')
    style.id = CHROME_STYLE_ID
    style.textContent = CHROME_CSS
    doc.head.append(style)
  }
  if (!doc.getElementById('booth-temporal-drag-scroll')) {
    const script = doc.createElement('script')
    script.id = 'booth-temporal-drag-scroll'
    script.src = '/booth/drag-scroll.js'
    doc.head.append(script)
  }
  // Input assistance belongs to the booth; Temporal UI keeps its own layout/theme.
  if (!doc.getElementById('booth-temporal-keyboard')) {
    const style = doc.createElement('link')
    style.rel = 'stylesheet'
    style.href = '/booth/keyboard.css'
    const script = doc.createElement('script')
    script.id = 'booth-temporal-keyboard'
    script.src = '/booth/touch-keyboard.js'
    doc.head.append(style, script)
  }
}

/**
 * Show a same-origin Temporal UI URL. Clicking a link inside the loaded app lets
 * its client router handle it; before the app has loaded, replace the src.
 */
export function showInTemporalFrame(frame: HTMLIFrameElement, url: string, options: { resetScroll?: boolean } = {}) {
  const doc = loadedDocument(frame)
  if (!doc) {
    frame.src = url
    return
  }
  function resetScroll() {
    if (!options.resetScroll) return
    if (doc!.scrollingElement) doc!.scrollingElement.scrollTop = 0
    // Temporal UI has nested scrolling regions. An explicit attendee selection
    // should reveal the workflow header even when the router keeps the same URL.
    for (const element of doc!.querySelectorAll<HTMLElement>('*')) {
      if (element.scrollTop) element.scrollTop = 0
    }
  }
  resetScroll()
  const link = doc.createElement('a')
  link.href = url
  link.hidden = true
  doc.body.append(link)
  link.click()
  link.remove()
  if (options.resetScroll) frame.contentWindow?.requestAnimationFrame(resetScroll)
}
