import {useEffect,useState} from 'react'
import catalog from './catalog.json'
import {STATION_IDS} from './stationControl'
type DailyCount={date:string;demo:string;station:string;opens:number}
type Report={timezone:string;daily_counts:DailyCount[];total:number;first_open:string|null;last_open:string|null;counts:{demo:string;station:string;opens:number}[]}
export function DemoUsageReport(){
 const [day,setDay]=useState('')
 const [report,setReport]=useState<Report|null>(null),[error,setError]=useState('')
 useEffect(()=>{
  const abort=new AbortController()
  async function load(){try{
   const response=await fetch('/control-api/usage',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.any([abort.signal,AbortSignal.timeout(5000)])})
   if(!response.ok)throw Error('Usage report unavailable. Check the local control hub and unlock controls again if needed.')
   const data=await response.json();if(!abort.signal.aborted){setReport(data);setError('')}
  }catch(e){if(!abort.signal.aborted)setError(e instanceof Error?e.message:'Usage report unavailable.')}}
  void load();const timer=setInterval(()=>void load(),15000)
  return()=>{abort.abort();clearInterval(timer)}
 },[])
 const rows=day?report?.daily_counts?.filter(row=>row.date===day)??[]:report?.counts??[]
 const total=rows.reduce((sum,row)=>sum+row.opens,0)
 const days=[...new Set(report?.daily_counts?.map(row=>row.date)??[])].sort().reverse()
 const count=(demo:string,station?:string)=>rows.filter(row=>row.demo===demo&&(!station||row.station===station)).reduce((total,row)=>total+row.opens,0)??0
 return <section className="control-card"><h3>Demo usage</h3><p>Counts demo opens, including repeat visits. These are not completed runs or unique visitors. Offline booths sync when they reconnect to this laptop.</p>
 {error&&<p role="alert">{error}{report?' Showing the last loaded totals.':''}</p>}
 {report?<><label>Reporting day (Las Vegas time)<select value={day} onChange={event=>setDay(event.target.value)}><option value="">All time</option>{days.map(date=><option key={date} value={date}>{date}</option>)}</select></label><p><strong>{total.toLocaleString()} opens{day?' on '+day:' · all time'}</strong></p><div className="usage-table-scroll"><table className="usage-table"><caption>Demo opens by booth station</caption><thead><tr><th scope="col">Demo</th><th scope="col">Total</th>{STATION_IDS.map(id=><th scope="col" key={id}>Booth {id}</th>)}</tr></thead><tbody>{catalog.map(demo=><tr key={demo.id}><th scope="row">{demo.title}</th><td>{count(demo.id)}</td>{STATION_IDS.map(id=><td key={id}>{count(demo.id,id)}</td>)}</tr>)}</tbody><tfoot><tr><th scope="row">All demos</th><td>{total}</td>{STATION_IDS.map(id=><td key={id}>{rows.filter(row=>row.station===id).reduce((total,row)=>total+row.opens,0)}</td>)}</tr></tfoot></table></div><p><a href="/control-api/usage.csv" download>All-time totals CSV</a> · <a href="/control-api/usage-daily.csv" download>Daily totals CSV</a> · <a href="/control-api/usage-opens.csv" download>Timestamped opens CSV</a></p>{report.first_open&&<p>First recorded open: {new Date(report.first_open).toLocaleString()}</p>}</>:!error&&<p role="status">Loading usage totals…</p>}
 <p>Saved on this laptop in <code>~/riv/demo-usage/</code>: <code>demo-usage.csv</code> (totals), <code>demo-usage-daily.csv</code> (daily totals by demo and booth, Las Vegas time), <code>demo-opens.csv</code> (individual opens with UTC timestamps), and the permanent SQLite database. No automatic expiry. Recording begins after each booth is updated.</p></section>
}
