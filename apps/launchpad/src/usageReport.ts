export const USAGE_TIMEZONE='America/Los_Angeles'
export type UsageCount={demo:string;station:string;opens:number}
export type DailyCount=UsageCount&{date:string}
export type UsageReport={timezone:string;daily_counts:DailyCount[];total:number;first_open:string|null;last_open:string|null;counts:UsageCount[]}
type Demo={id:string;title:string}
export const USAGE_STATIONS=['1','2','3','4'] as const

/** Match the original open's calendar day in Las Vegas, including DST. */
export function reportingDate(now=new Date()):string {
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:USAGE_TIMEZONE,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now)
 const part=(type:string)=>parts.find(item=>item.type===type)!.value
 return `${part('year')}-${part('month')}-${part('day')}`
}

/** Both the visible totals and downloads use this loaded receipt snapshot. */
export function usageRows(report:UsageReport,day=''):UsageCount[]{
 return day?report.daily_counts.filter(row=>row.date===day):report.counts
}
export function demoTotal(rows:UsageCount[],demo:string,station?:string):number {
 return rows.filter(row=>row.demo===demo&&(!station||row.station===station)).reduce((sum,row)=>sum+row.opens,0)
}
function csv(rows:(string|number)[][]):string {
 return rows.map(row=>row.map(cell=>`"${String(cell).replaceAll('"','""')}"`).join(',')).join('\r\n')+'\r\n'
}

/** One row per day and demo; no subtotal rows that would double spreadsheet sums. */
export function dailyUsageCsv(report:UsageReport,demos:Demo[],day=''):string {
 const days=day?[day]:[...new Set(report.daily_counts.map(row=>row.date))].sort()
 const rows:(string|number)[][]=[['date','timezone','demo','demo_name','total',...USAGE_STATIONS.map(id=>`station_${id}`)]]
 for(const date of days){
  const counts=usageRows(report,date)
  for(const demo of demos){
   const values=USAGE_STATIONS.map(id=>demoTotal(counts,demo.id,id))
   rows.push([date,report.timezone,demo.id,demo.title,values.reduce((sum,value)=>sum+value,0),...values])
  }
 }
 return csv(rows)
}

export function totalUsageCsv(report:UsageReport,demos:Demo[]):string {
 const days=report.daily_counts.map(row=>row.date).sort()
 return csv([
  ['date_from','date_to','timezone','demo','demo_name','total',...USAGE_STATIONS.map(id=>`station_${id}`)],
  ...demos.map(demo=>{
   const values=USAGE_STATIONS.map(id=>demoTotal(report.counts,demo.id,id))
   return [days[0]??'',days.at(-1)??'',report.timezone,demo.id,demo.title,values.reduce((sum,value)=>sum+value,0),...values]
  }),
 ])
}
export function csvDownload(contents:string):string {
 return 'data:text/csv;charset=utf-8,'+encodeURIComponent('\uFEFF'+contents)
}
