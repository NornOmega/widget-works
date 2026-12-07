// Lag check: a long-time player's save on a slow phone. Pass/fail against the targets in TARGETS.md (L1–L5).
//   L1 tap to feedback: p95 under 100 ms (Event Timing: from the tap to the next frame painted)
//   L2 hitches: no main-thread task or frame gap over 50 ms in normal play
//   L3 playable: the first tap (Collect on the welcome-back screen, or Stamp) is answered on screen within 2 s of opening the page
//   L4 saving: every save under 5 ms
//   L5 memory: no growth once warmed up (heap, DOM nodes and listeners after garbage collection, a third of the way in vs the end)
// The phone is an iPhone 13 viewport with the CPU slowed 4x (SLOW=4), the save comes back after 4 hours away.
// Usage: node lag.js save.json [minutes=30] [views=floor,show] [out.json]
//   PROFILE=60  also records a CPU profile for that many seconds of each view and lists the costliest functions
//   TRACE=10    also records a performance trace for that many seconds of each view: time on the main thread by kind
//               (style, layout, paint, script) and the scripts behind it
const {chromium,devices}=require('playwright');const fs=require('fs'),path=require('path');
const WWW=process.env.WWW||path.resolve(__dirname,'../../www'),SLOW=+(process.env.SLOW||4),PROF=+(process.env.PROFILE||0);
const TRACE=+(process.env.TRACE||0);
async function trace(cdp,sec){const ev=[];cdp.on('Tracing.dataCollected',d=>ev.push(...d.value));
  await cdp.send('Tracing.start',{categories:'devtools.timeline,disabled-by-default-devtools.timeline',transferMode:'ReportEvents'});
  await new Promise(r=>setTimeout(r,sec*1000));const done=new Promise(r=>cdp.once('Tracing.tracingComplete',r));await cdp.send('Tracing.end');await done;
  const main=new Set(ev.filter(e=>e.name=='thread_name'&&e.args&&e.args.name=='CrRendererMain').map(e=>e.pid+':'+e.tid));
  const by={},fn={};for(const e of ev){if(e.ph!='X'||!main.has(e.pid+':'+e.tid)||!e.dur)continue;by[e.name]=(by[e.name]||0)+e.dur;
   if(e.name=='FunctionCall'||e.name=='TimerFire'||e.name=='FireAnimationFrame'||e.name=='EventDispatch'){const d=e.args&&e.args.data||{};const k=e.name+' '+(d.functionName||d.type||'')+(d.lineNumber?':'+d.lineNumber:'');fn[k]=(fn[k]||0)+e.dur}}
  const top=o=>Object.entries(o).sort((a,b)=>b[1]-a[1]).slice(0,16).map(([k,v])=>[k,+(v/1000/sec).toFixed(1)]);return {msPerSec:top(by),scripts:top(fn)}}
const SAVE=process.argv[2],MIN=+(process.argv[3]||30),VIEWS=(process.argv[4]||'floor,show').split(','),OUT=process.argv[5];
const T={tap:100,hitch:50,ready:2000,save:5,heapMB:2,nodes:500,listeners:20};
// the simulator's clock runs ahead of the real one, so every timestamp in its saves (and the story's day count) is moved
// back by the same amount: the save reads as a player who last played 4 hours ago
function prep(){const S=JSON.parse(fs.readFileSync(SAVE,'utf8')),d=Date.now()-4*36e5-S.t;
  const mv=o=>{for(const k in o){const v=o[k];if(typeof v=='number'&&v>1.6e12&&v<2.2e12)o[k]=v+d;else if(v&&typeof v=='object')mv(v)}};mv(S);
  if(S.story&&S.story.d0!=null)S.story.d0+=Math.round(d/864e5);return JSON.stringify(S)}
async function page(b){const c=await b.newContext({...devices['iPhone 13']});const q=await c.newPage();const errs=[];q.on('pageerror',e=>errs.push(e.message));
  await q.route('http://ww.test/**',r=>{const p=new URL(r.request().url()).pathname;r.fulfill({path:WWW+(p=='/'?'/index.html':p)})});
  await q.route(/fonts\.g|mus\/|firebase|gstatic|googlesyndication/,r=>r.abort());
  await q.addInitScript(sv=>{if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('widgetworks',sv)}
    // what the player feels: every interaction's input-to-paint time, every long task, every slow frame
    window.__lag={ev:[],lt:[],gap:[],first:null};
    try{new PerformanceObserver(l=>{for(const e of l.getEntries())if(e.interactionId)__lag.ev.push([e.name,Math.round(e.duration),Math.round(e.startTime)])}).observe({type:'event',buffered:true,durationThreshold:16})}catch(e){}
    try{new PerformanceObserver(l=>{for(const e of l.getEntries())__lag.lt.push([Math.round(e.startTime),Math.round(e.duration)])}).observe({type:'longtask',buffered:true})}catch(e){}
    let lf=0;const f=t=>{if(lf&&t-lf>50)__lag.gap.push([Math.round(lf),Math.round(t-lf)]);lf=t;requestAnimationFrame(f)};requestAnimationFrame(f);
    // playable: the first tap of any kind (Collect on the welcome-back screen counts) answered on screen
    addEventListener('pointerdown',e=>{if(__lag.any)return;__lag.any=-1;requestAnimationFrame(()=>requestAnimationFrame(()=>{__lag.any=performance.now()}))},true);
    // and the first tap on Stamp that changes the widget count on screen, once the welcome windows are closed
    addEventListener('pointerdown',e=>{if(__lag.first||!e.target.closest||!e.target.closest('#make'))return;const c=document.getElementById('coins'),v=c&&c.textContent,t0=e.timeStamp;
      const chk=()=>{if(c.textContent!==v){__lag.first=performance.now();__lag.firstTap=t0}else requestAnimationFrame(chk)};requestAnimationFrame(chk)},true)},prep());
  const cdp=await c.newCDPSession(q);await cdp.send('Emulation.setCPUThrottlingRate',{rate:SLOW});return {c,q,cdp,errs}}
const center=async(q,sel)=>{const e=await q.$(sel);if(!e)return null;const b=await e.boundingBox();return b&&b.width?{x:b.x+b.width/2,y:b.y+b.height/2}:null};
const clearTop=async q=>q.evaluate(()=>{const m=document.getElementById('modal');if(m&&!m.hidden){const b=[...document.querySelectorAll('#mbox .dec,#mbox [data-inc],#mbox [data-dec],#mbox #jclose,#mbox .b.fill')].find(x=>x.offsetParent&&!x.disabled);if(b){b.click();return 1}if(window.closeModal)closeModal();return 1}
  const t=document.querySelector('#tipok,.nmok,#tutok,#iskip');if(t&&t.offsetParent){t.click();return 1}return 0});
// where a finger would tap to close what's on top (the same buttons clearTop presses), for the playable check
const topBtn=async q=>q.evaluate(()=>{const m=document.getElementById('modal');if(!m||m.hidden)return null;const b=[...document.querySelectorAll('#mbox .dec,#mbox [data-inc],#mbox [data-dec],#mbox #jclose,#mbox .b.fill')].find(x=>x.offsetParent&&!x.disabled);
  if(!b)return null;const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,e=document.elementFromPoint(x,y);return e&&(e===b||b.contains(e))?{x,y}:null});
async function heap(cdp){await cdp.send('HeapProfiler.collectGarbage');await cdp.send('HeapProfiler.collectGarbage');const h=await cdp.send('Runtime.getHeapUsage');const d=await cdp.send('Memory.getDOMCounters');return {mb:+(h.usedSize/1048576).toFixed(2),nodes:d.nodes,listeners:d.jsEventListeners}}
function topFns(p,n=14){const self={},tot=p.endTime-p.startTime,dt=p.timeDeltas||[],cnt={};(p.samples||[]).forEach((id,i)=>{cnt[id]=(cnt[id]||0)+(dt[i]||0)});
  for(const nd of p.nodes){const cf=nd.callFrame,k=(cf.functionName||'(anonymous)')+(cf.url&&cf.url.includes('ww.test')?':'+(cf.lineNumber+1):cf.url?'':' ['+(cf.functionName?'native':'vm')+']');self[k]=(self[k]||0)+(cnt[nd.id]||0)}
  // inclusive time too: what each game function costs with everything it calls
  const byId={};p.nodes.forEach(nd=>byId[nd.id]=nd);const inc={};const walk=(nd,stack)=>{const cf=nd.callFrame,k=(cf.functionName||'(anonymous)')+':'+(cf.lineNumber+1);
   let t=cnt[nd.id]||0;for(const c of nd.children||[])t+=walk(byId[c],stack.concat(k));if(cf.url&&cf.url.includes('ww.test')&&!stack.includes(k))inc[k]=(inc[k]||0)+t;return t};walk(p.nodes[0],[]);
  const f=o=>Object.entries(o).sort((a,b)=>b[1]-a[1]).slice(0,n).map(([k,v])=>[k,+(v/1000).toFixed(0),+(100*v/tot).toFixed(1)]);
  return {self:f(self),inclusive:f(inc)}}
(async()=>{const b=await chromium.launch();const R={slow:SLOW,minutes:MIN,save:path.basename(SAVE),views:{}};
 // L3: open the page and tap Stamp until something happens on screen
 {const {c,q,cdp,errs}=await page(b);const LP=process.env.LOADPROF;if(LP){await cdp.send('Profiler.enable');await cdp.send('Profiler.setSamplingInterval',{interval:200});await cdp.send('Profiler.start')}
  const t0=Date.now();await q.goto('http://ww.test/',{waitUntil:'commit'});let first=null,tries=0;
  if(LP){await q.waitForTimeout(+LP*1000);const {profile}=await cdp.send('Profiler.stop');R.loadProfile=topFns(profile,20)}
  while(Date.now()-t0<15000){const p=await center(q,'#make').catch(()=>null);
   if(p){const top=await q.evaluate(([x,y])=>{const e=document.elementFromPoint(x,y);return !!(e&&e.closest('#make'))},[p.x,p.y]).catch(()=>false);
    if(top){await q.mouse.click(p.x,p.y);tries++}else{const bp=await topBtn(q).catch(()=>null);if(bp){await q.mouse.click(bp.x,bp.y);await q.waitForTimeout(250);continue}const c=await clearTop(q).catch(e=>'err '+e.message);if(process.env.DEBUG)console.log('cover',c)}}
   if(process.env.DEBUG)console.log(Date.now()-t0,'make',!!p,'tries',tries);
   first=await q.evaluate(()=>__lag.first).catch(()=>null);if(first)break;await q.waitForTimeout(50)}
  const nav=await q.evaluate(()=>{const n=performance.getEntriesByType('navigation')[0];return n?{dcl:Math.round(n.domContentLoadedEventEnd),load:Math.round(n.loadEventEnd)}:{}});
  const any=await q.evaluate(()=>__lag.any).catch(()=>null);
  R.ready={ms:any>0?Math.round(any):null,stamp:first?Math.round(first):null,taps:tries,...nav,errs:errs.length};await c.close()}
 for(const view of VIEWS){const {c,q,cdp,errs}=await page(b);await q.goto('http://ww.test/');await q.waitForTimeout(3000);
  for(let i=0;i<6;i++){if(!await clearTop(q))break;await q.waitForTimeout(400)}
  if(view=='show'){await q.click('#showb',{timeout:5000}).catch(()=>{});await q.waitForTimeout(1000)}
  await q.evaluate(()=>{__lag.ev=[];__lag.lt=[];__lag.gap=[]});
  // L4: saving, measured on the real save at its 14-day size
  const sv=await q.evaluate(()=>{const t=[];for(let i=0;i<40;i++){const a=performance.now();save();t.push(performance.now()-a)}t.sort((x,y)=>x-y);return {p50:+t[20].toFixed(2),max:+t[39].toFixed(2),bytes:localStorage.getItem('widgetworks').length}});
  const m0=await heap(cdp);const end=Date.now()+MIN*6e4,st=Date.now();let k=0,taps=0,prof=null,pdone=false;
  if(PROF){await cdp.send('Profiler.enable');await cdp.send('Profiler.setSamplingInterval',{interval:500})}
  // the player: stamps a couple of times a second, buys every few seconds, looks round the tabs, reads the journal now and then
  let mW=null;
  while(Date.now()<end){k++;
   if(!mW&&Date.now()-st>Math.max(2e4,MIN*2e4))mW=await heap(cdp);
   if(PROF&&!prof&&Date.now()-st>60000){await cdp.send('Profiler.start');prof=Date.now()}
   if(PROF&&prof&&!pdone&&Date.now()-prof>PROF*1000){const {profile}=await cdp.send('Profiler.stop');R.views[view+'_profile']=topFns(profile);pdone=true}
   if(TRACE&&!R.views[view+'_trace']&&Date.now()-st>30000){R.views[view+'_trace']='…';trace(cdp,TRACE).then(t=>R.views[view+'_trace']=t)}
   if(await clearTop(q).catch(()=>0)){await q.waitForTimeout(300);continue}
   if(view=='floor'){
    const p=await center(q,'#make');if(p){await q.mouse.click(p.x,p.y);taps++}
    if(k%12==0){const r=await center(q,'#shop .row.can .cost');if(r){await q.mouse.click(r.x,r.y);taps++}}
    if(k%120==60){const t=await center(q,'.tabs [data-g]:not([data-g=m])');if(t){await q.mouse.click(t.x,t.y);taps++;await q.waitForTimeout(1500);const m=await center(q,'.tabs [data-g=m]');if(m){await q.mouse.click(m.x,m.y);taps++}}}
    if(k%400==200){const s=await center(q,'#storyb');if(s){await q.mouse.click(s.x,s.y);taps++;await q.waitForTimeout(2500);await clearTop(q)}}
   }else{const s=await center(q,'#stage canvas, #stage');if(s){await q.mouse.click(s.x+(k%5-2)*40,s.y+(k%3-1)*60);taps++}}
   await q.waitForTimeout(450)}
  while(R.views[view+'_trace']=='…')await q.waitForTimeout(500);
  const m1=await heap(cdp);const L=await q.evaluate(()=>__lag);const per={};
  for(const [n,d,t] of L.ev){const id=n+'@'+t;per[id]=Math.max(per[id]||0,d)}
  const ds=Object.values(per).sort((a,b)=>a-b),nI=Math.max(taps,ds.length),pct=p=>{const i=Math.floor(nI*p)-(nI-ds.length);return i<0?'<16':ds[Math.min(ds.length-1,i)]};
  const hit=L.lt.map(x=>x[1]).concat(L.gap.map(x=>x[1])).sort((a,b)=>b-a);
  R.views[view]={taps,slowTaps:ds.length,tapP95:pct(.95),tapP99:pct(.99),tapMax:ds.length?ds[ds.length-1]:'<16',longTasks:L.lt.length,longTaskMax:L.lt.length?Math.max(...L.lt.map(x=>x[1])):0,
   frameGaps:L.gap.length,frameGapMax:L.gap.length?Math.max(...L.gap.map(x=>x[1])):0,hitchesPerMin:+(hit.length/MIN).toFixed(2),worst:hit.slice(0,8),save:sv,mem0:m0,memW:mW||m0,mem1:m1,errs:errs.length,errSample:errs.slice(0,3)};
  await c.close()}
 await b.close();
 // verdicts
 const V=[];const add=(id,name,ok,val)=>V.push([id,name,ok,val]);
 add('L3','playable within 2 s',R.ready.ms!=null&&R.ready.ms<=T.ready,`first tap answered ${R.ready.ms} ms after opening (DOM ready ${R.ready.dcl} ms, load ${R.ready.load} ms); Stamp working at ${R.ready.stamp} ms, after the welcome windows`);
 for(const v of VIEWS){const r=R.views[v];if(!r)continue;const p=typeof r.tapP95=='number'?r.tapP95:0;
  add('L1',`${v}: tap to feedback p95 under ${T.tap} ms`,p<T.tap,`p95 ${r.tapP95} ms, p99 ${r.tapP99} ms, worst ${r.tapMax} ms over ${r.taps} taps`);
  add('L2',`${v}: no hitch over ${T.hitch} ms`,r.longTasks==0&&r.frameGaps==0,`${r.longTasks} long tasks (worst ${r.longTaskMax} ms), ${r.frameGaps} frame gaps (worst ${r.frameGapMax} ms) in ${MIN} min`);
  add('L4',`${v}: each save under ${T.save} ms`,r.save.max<T.save,`median ${r.save.p50} ms, worst ${r.save.max} ms, ${(r.save.bytes/1024).toFixed(1)} KB`);
  add('L5',`${v}: no memory growth once warmed up`,r.mem1.mb-r.memW.mb<T.heapMB&&r.mem1.nodes-r.memW.nodes<T.nodes&&r.mem1.listeners-r.memW.listeners<T.listeners,`from the first third to the end: heap ${r.memW.mb}→${r.mem1.mb} MB, DOM nodes ${r.memW.nodes}→${r.mem1.nodes}, listeners ${r.memW.listeners}→${r.mem1.listeners} (at the start: ${r.mem0.mb} MB, ${r.mem0.nodes} nodes, ${r.mem0.listeners} listeners)`);
  if(r.errs)add('E',`${v}: script errors`,false,r.errSample.join(' | '))}
 R.verdicts=V;if(OUT)fs.writeFileSync(OUT,JSON.stringify(R,null,1));
 for(const [id,n,ok,val] of V)console.log(`${ok?'PASS':'FAIL'}  ${id} ${n}: ${val}`);
 if(R.loadProfile){console.log(`\nopening the page, first ${process.env.LOADPROF} s (self, then inclusive):`);for(const [f,ms,pc] of R.loadProfile.self)console.log(`  ${String(ms).padStart(6)} ms ${String(pc).padStart(5)}%  ${f}`);console.log('  ---');for(const [f,ms,pc] of R.loadProfile.inclusive)console.log(`  ${String(ms).padStart(6)} ms ${String(pc).padStart(5)}%  ${f}`)}
 for(const v of VIEWS)if(R.views[v+'_profile']){console.log(`\ncostliest functions, ${v} view (ms of CPU in ${PROF} s, share):`);for(const [f,ms,pc] of R.views[v+'_profile'].self)console.log(`  ${String(ms).padStart(6)} ms ${String(pc).padStart(5)}%  ${f}`);console.log('  game functions, with what they call:');for(const [f,ms,pc] of R.views[v+'_profile'].inclusive)console.log(`  ${String(ms).padStart(6)} ms ${String(pc).padStart(5)}%  ${f}`)}
 for(const v of VIEWS){const t=R.views[v+'_trace'];if(t&&t.msPerSec){console.log(`\nmain thread, ${v} view (ms per second):`);t.msPerSec.forEach(([k,v])=>console.log(`  ${String(v).padStart(6)}  ${k}`));console.log('  scripts:');t.scripts.forEach(([k,v])=>console.log(`  ${String(v).padStart(6)}  ${k}`))}}
 process.exit(V.every(x=>x[2])?0:1)})();
