/** Crew selection takes precedence over a leftover demo deep link. */
export function initialLaunchScreen(search:string,hasDemo:boolean,_hostname=''):'crew'|'demo'|'screensaver'|'whiteboard' {
  const screen=new URLSearchParams(search).get('screen')
  return screen==='crew'?'crew':screen==='whiteboard'?'whiteboard':hasDemo?'demo':'screensaver'
}
