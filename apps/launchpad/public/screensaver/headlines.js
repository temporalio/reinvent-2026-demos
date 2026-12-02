/* Local exploration: choose one headline per screensaver visit, never on a timer. */
(function(){
 const headlines=[
  {id:'crash-course',label:'Crash Course',lines:['CRASH','COURSE']},
  {id:'code',label:'Code',lines:['WHAT IF YOUR','CODE NEVER FAILED']},
  {id:'pipelines',label:'Data pipelines',lines:['WHAT IF YOUR DATA','PIPELINES NEVER FAILED']},
  {id:'payments',label:'Payments',lines:['WHAT IF YOUR','PAYMENTS NEVER FAILED']},
  {id:'agents',label:'Agents',lines:['WHAT IF YOUR','AGENTS NEVER FAILED']},
  {id:'harnesses',label:'Harnesses',lines:['WHAT IF YOUR','HARNESSES NEVER FAILED']},
  {id:'orders',label:'Orders',lines:['WHAT IF YOUR','ORDERS NEVER GOT LOST']},
  {id:'reviews',label:'Code reviews',lines:['WHAT IF YOUR CODE','REVIEWS NEVER FAILED']},
  {id:'loans',label:'Loan workflows',lines:['WHAT IF YOUR LOAN','WORKFLOWS NEVER FAILED']},
  {id:'hiring',label:'Hiring',lines:["WE’RE HIRING",'ASK FOR MORE DETAILS']},
 ];
 window.headlineExploration=headlines;
 let requested=new URLSearchParams(location.search).get('headline');
 try{requested ||= new URLSearchParams(parent.location.search).get('headline')}catch{/* Standalone preview also works. */}
 let chosen=headlines.find(item=>item.id===requested);
 if(!chosen){
  let index=0;
  try{
   const saved=Number(sessionStorage.getItem('booth-headline-exploration-next'));
   if(Number.isInteger(saved)&&saved>=0)index=saved%headlines.length;
   sessionStorage.setItem('booth-headline-exploration-next',String((index+1)%headlines.length));
  }catch{/* Storage restrictions use the original headline. */}
  chosen=headlines[index];
 }
 const title=document.querySelector('.title');
 title.dataset.headline=chosen.id;
 title.setAttribute('aria-label',chosen.lines.join(' '));
 for(const layer of title.children){
  layer.replaceChildren(...chosen.lines.map(text=>{
   const line=document.createElement('span');line.className='title-line';
   line.textContent=text;
   return line;
  }));
 }
 document.querySelector('.screensaver').setAttribute('aria-label',chosen.lines.join(' '));
 function fitHeadline(){
  const measure=document.createElement('canvas').getContext('2d');
  if(!measure)return;
  const style=getComputedStyle(title);
  const lines=[...title.querySelector('.fill').querySelectorAll('.title-line')];
  measure.font=`400 100px ${style.fontFamily}`;
  const widest=Math.max(...lines.map(line=>measure.measureText(line.textContent).width));
  const pixels=Math.min(chosen.id==='crash-course'?175:124,878/widest*100);
  for(const line of title.querySelectorAll('.title-line')){
   line.style.fontSize=`${pixels}px`;
   line.style.letterSpacing='0';
  }
 }
 fitHeadline();
 document.fonts.ready.then(fitHeadline);
})();
