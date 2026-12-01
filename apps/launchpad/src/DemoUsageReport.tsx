import {useEffect,useState} from 'react'
import catalog from './catalog.json'
import {USAGE_STATIONS,reportingDate,usageRows,demoTotal,dailyUsageCsv,totalUsageCsv,csvDownload,type UsageReport} from './usageReport'
export function DemoUsageReport(){
 const [scope,setScope]=useState<'all'|'day'>('all')
 const [selectedDay,setSelectedDay]=useState('')
 const [report,setReport]=useState<UsageReport|null>(null),[error,setError]=useState('')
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
 const today=reportingDate()
 const day=scope==='day'?(selectedDay||today):''
 const rows=report?usageRows(report,day):[]
 const total=rows.reduce((sum,row)=>sum+row.opens,0)
 const days=[...new Set([today,...report?.daily_counts?.map(row=>row.date)??[]])].sort().reverse()
 const count=(demo:string,station?:string)=>demoTotal(rows,demo,station)
 return <section className="control-card"><h3>Demo usage</h3><p>Counts demo opens, including repeat visits. These are not completed runs or unique visitors. Offline booths sync when they reconnect to this laptop.</p>
 {error&&<p role="alert">{error}{report?' Showing the last loaded totals.':''}</p>}
 {report?<>
  <div className="usage-scopes" role="group" aria-label="Usage reporting period">
   <button type="button" aria-pressed={scope==='all'} onClick={()=>setScope('all')}>All counts</button>
   <button type="button" aria-pressed={scope==='day'&&!selectedDay} onClick={()=>{setSelectedDay('');setScope('day')}}>Today's demos</button>
  </div>
  {scope==='day'&&<label>Reporting date (Las Vegas time)<select value={selectedDay||today} onChange={event=>setSelectedDay(event.target.value===today?'':event.target.value)}>{days.map(date=><option key={date} value={date}>{date}{date===today?' (today)':''}</option>)}</select></label>}
  <p><strong>{total.toLocaleString()} opens{day?' on '+day:' · all recorded dates'}</strong></p>
  <div className="usage-table-scroll"><table className="usage-table"><caption>Demo opens by booth station{day?' · '+day:' · all recorded dates'}</caption><thead><tr><th scope="col">Demo</th><th scope="col">Total</th>{USAGE_STATIONS.map(id=><th scope="col" key={id}>Booth {id}</th>)}</tr></thead><tbody>{catalog.map(demo=><tr key={demo.id}><th scope="row">{demo.title}</th><td>{count(demo.id)}</td>{USAGE_STATIONS.map(id=><td key={id}>{count(demo.id,id)}</td>)}</tr>)}</tbody><tfoot><tr><th scope="row">All demos</th><td>{total}</td>{USAGE_STATIONS.map(id=><td key={id}>{rows.filter(row=>row.station===id).reduce((sum,row)=>sum+row.opens,0)}</td>)}</tr></tfoot></table></div>
  <p><a href={csvDownload(dailyUsageCsv(report,catalog,day))} download={day?`demo-usage-${day}.csv`:'demo-usage-by-date.csv'}>{day?'Download this date as CSV':'Download all dates as CSV'}</a>{!day&&<> · <a href={csvDownload(totalUsageCsv(report,catalog))} download="demo-usage-totals.csv">All-time summary CSV</a></>}</p>
  <p>CSV downloads use the displayed snapshot. Dates use Las Vegas time. Each dated row is one demo's total for that day, with separate booth columns.</p>
  <p><a href="/control-api/usage-opens.csv" download>Timestamped opens CSV (latest data)</a></p>
  {report.first_open&&<p>First recorded open: {new Date(report.first_open).toLocaleString('en-US',{timeZone:report.timezone})} (Las Vegas time)</p>}
 </>:!error&&<p role="status">Loading usage totals…</p>}
 <p>Saved on this laptop in <code>~/riv/demo-usage/</code>: <code>demo-usage.csv</code> (totals), <code>demo-usage-daily.csv</code> (daily totals by demo and booth, Las Vegas time), <code>demo-opens.csv</code> (individual opens with UTC timestamps), and the permanent SQLite database. No automatic expiry. Recording begins after each booth is updated.</p></section>
}
