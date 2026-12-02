import type {IframeHTMLAttributes} from 'react'
import announcement from './announcement.json'
import {AnnouncementBanner,announcementVisible} from './AnnouncementBanner'
import {LogoMarquee} from './LogoMarquee'
import {BoothBackground} from './BoothBackground'

/** Let the parent own the logo rows and banner while the existing artwork fits below. */
export function AnnouncementScreensaver({src='/screensaver/index.html',...props}:IframeHTMLAttributes<HTMLIFrameElement>){
 if(!announcementVisible(announcement))return <iframe {...props} className="attract" src={src}/>
 const target=new URL(src,'http://booth.invalid')
 target.searchParams.set('outerLogos','1')
 return <div className="launchpad announced-screensaver">
  <BoothBackground/>
  <LogoMarquee side="top"/><LogoMarquee side="bottom"/>
  <AnnouncementBanner/>
  <iframe {...props} className="attract" src={target.pathname+target.search+target.hash}/>
 </div>
}
