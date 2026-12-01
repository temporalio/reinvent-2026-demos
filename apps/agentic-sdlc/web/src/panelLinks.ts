/** Only destinations the booth can route into one of its lower panels. */
export function markdownPanel(href:string|undefined):'github'|'temporal'|null {
  if(!href)return null
  try {
    const url=new URL(href,'http://booth.invalid/')
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password)return null
    if(url.hostname==='github.com'||url.hostname.endsWith('.github.com'))return 'github'
    if(url.hostname==='temporal.io'||url.hostname.endsWith('.temporal.io')||url.pathname.startsWith('/_temporal/')||/^\/namespaces\/[^/]+\/workflows(?:\/|$)/.test(url.pathname))return 'temporal'
  }catch{/* Invalid destinations render as ordinary text. */}
  return null
}
