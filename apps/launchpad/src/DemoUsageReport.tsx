import {useEffect,useState} from 'react'
import catalog from './catalog.json'
import {STATION_IDS} from './stationControl'
type Report={total:number;first_open:string|null;last_open:string|null;counts:{demo:string;station:string;opens:number}[]}
export function DemoUsageReport(){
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
 const count=(demo:string,station?:string)=>report?.counts.filter(row=>row.demo===demo&&(!station||row.station===station)).reduce((total,row)=>total+row.opens,0)??0
 return <section className="control-card"><h3>Demo usage · all time</h3><p>Counts demo opens, including repeat visits. These are not completed runs or unique visitors. Offline booths sync when they reconnect to this laptop.</p>
 {error&&<p role="alert">{error}{report?' Showing the last loaded totals.':''}</p>}
 {report?<><p><strong>{report.total.toLocaleString()} total opens</strong></p><div className="usage-table-scroll"><table className="usage-table"><caption>Demo opens by booth station</caption><thead><tr><th scope="col">Demo</th><th scope="col">Total</th>{STATION_IDS.map(id=><th scope="col" key={id}>Booth {id}</th>)}</tr></thead><tbody>{catalog.map(demo=><tr key={demo.id}><th scope="row">{demo.title}</th><td>{count(demo.id)}</td>{STATION_IDS.map(id=><td key={id}>{count(demo.id,id)}</td>)}</tr>)}</tbody><tfoot><tr><th scope="row">All demos</th><td>{report.total}</td>{STATION_IDS.map(id=><td key={id}>{report.counts.filter(row=>row.station===id).reduce((total,row)=>total+row.opens,0)}</td>)}</tr></tfoot></table></div><p><a href="/control-api/usage.csv" download>Download totals as CSV</a></p>{report.first_open&&<p>First recorded open: {new Date(report.first_open).toLocaleString()}</p>}</>:!error&&<p role="status">Loading usage totals…</p>}
 <p>Saved on this laptop in <code>~/riv/demo-usage/</code>: <code>demo-usage.csv</code> (totals), <code>demo-opens.csv</code> (individual opens), and the permanent SQLite database. No automatic expiry. Recording begins after each booth is updated.</p></section>
}
