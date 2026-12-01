import test from 'node:test'
import assert from 'node:assert/strict'
import {reportingDate,usageRows,demoTotal,dailyUsageCsv,totalUsageCsv,csvDownload} from '../src/usageReport.ts'
const demos=[{id:'loan',title:'Loan Underwriting'},{id:'tacos',title:'Ziggy Space Taqueria'}]
const report={timezone:'America/Los_Angeles',counts:[{demo:'loan',station:'1',opens:3},{demo:'loan',station:'4',opens:1},{demo:'tacos',station:'2',opens:5}],daily_counts:[{date:'2026-11-30',demo:'loan',station:'1',opens:2},{date:'2026-11-30',demo:'tacos',station:'2',opens:5},{date:'2026-12-01',demo:'loan',station:'1',opens:1},{date:'2026-12-01',demo:'loan',station:'4',opens:1}]}
// This fixture has no quotes in its names; JSON parses these quoted CSV fields.
const rows=contents=>contents.trim().split('\r\n').slice(1).map(line=>JSON.parse('['+line+']'))
test('dated CSV and visible totals reconcile across dates and booths',()=>{
 const exported=rows(dailyUsageCsv(report,demos))
 assert.equal(exported.length,4)
 assert.equal(exported.reduce((sum,row)=>sum+Number(row[4]),0),9)
 for(const demo of demos){
  const values=exported.filter(row=>row[2]===demo.id)
  assert.equal(values.reduce((sum,row)=>sum+Number(row[4]),0),demoTotal(usageRows(report),demo.id))
  for(let station=1;station<=4;station++)assert.equal(values.reduce((sum,row)=>sum+Number(row[4+station]),0),demoTotal(usageRows(report),demo.id,String(station)))
 }
 assert.deepEqual(exported.at(-1),['2026-12-01','America/Los_Angeles','tacos','Ziggy Space Taqueria','0','0','0','0','0'])
 const selected=rows(dailyUsageCsv(report,demos,'2026-12-01'))
 assert.equal(selected.reduce((sum,row)=>sum+Number(row[4]),0),usageRows(report,'2026-12-01').reduce((sum,row)=>sum+row.opens,0))
 assert.equal(selected.length,2)
 assert.ok(selected.every(row=>row[0]==='2026-12-01'))
})
test('today without opens exports a dated zero row for every demo',()=>{
 const exported=rows(dailyUsageCsv(report,demos,'2026-12-02'))
 assert.equal(exported.length,demos.length)
 assert.ok(exported.every(row=>row[0]==='2026-12-02'&&row.slice(4).every(value=>value==='0')))
})
test('summary CSV labels its date range and exports the displayed snapshot',()=>{
 const exported=rows(totalUsageCsv(report,demos))
 assert.deepEqual(exported[0],['2026-11-30','2026-12-01','America/Los_Angeles','loan','Loan Underwriting','4','3','0','0','1'])
 assert.equal(exported.reduce((sum,row)=>sum+Number(row[5]),0),9)
 assert.equal(decodeURIComponent(csvDownload('hello').split(',')[1]),'\uFEFFhello')
 assert.match(dailyUsageCsv(report,[{id:'loan',title:'Loan, "review"'}]),/"Loan, ""review"""/)
 assert.equal(rows(totalUsageCsv({...report,counts:[],daily_counts:[]},demos))[0][0],'')
})
test('reporting date uses Las Vegas midnight and daylight saving time',()=>{
 assert.equal(reportingDate(new Date('2026-12-01T07:59:59Z')),'2026-11-30')
 assert.equal(reportingDate(new Date('2026-12-01T08:00:00Z')),'2026-12-01')
 assert.equal(reportingDate(new Date('2026-07-01T06:59:59Z')),'2026-06-30')
 assert.equal(reportingDate(new Date('2026-07-01T07:00:00Z')),'2026-07-01')
})
