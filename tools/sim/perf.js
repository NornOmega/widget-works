// Frame budget: the factory on a phone with the CPU slowed 4x, every machine owned and animating.
// Reports frame times from requestAnimationFrame and whether the game had to lower its own quality to cope.
// Usage: node perf.js [faction] [seconds]   Exits 1 if p95 frame time is over 16.7 ms or quality was lowered.
const {chromium,devices}=require('playwright');const path=require('path');
const WWW=process.env.WWW||path.resolve(__dirname,'../../www');const F=process.argv[2]||'brass',SEC=+(process.argv[3]||10),SLOW=+(process.env.SLOW||4);
(async()=>{const b=await chromium.launch();const out={};
 for(const view of ['floor','show']){
  const c=await b.newContext({...devices['iPhone 13']});const q=await c.newPage();const errs=[];q.on('pageerror',e=>errs.push(e.message));
  await q.route('http://ww.test/**',r=>{const p=new URL(r.request().url()).pathname;r.fulfill({path:WWW+(p=='/'?'/index.html':p)})});
  await q.route(/fonts\.g|mus\//,r=>r.abort());
  await q.addInitScript(F=>{const own=Array(50).fill(30);localStorage.setItem('widgetworks',JSON.stringify({c:1e30,life:1e32,pat:40,own,up:[],t:Date.now(),lvl:40,fac:F,facU:29,story:{ch:9,intro:1,tut:9,name:'Perf Works'},seen:['start','fac','ord','crate','fever','lg','zing','res','rar','col','rush','wheel','daily','idea','chal','stk','syn','trade'],st:{play:5000,moT:1,ret:1},unlAt:5000}))},F);
  const cdp=await c.newCDPSession(q);await cdp.send('Emulation.setCPUThrottlingRate',{rate:SLOW});
  await q.goto('http://ww.test/');await q.waitForTimeout(2500);
  await q.evaluate(()=>{document.getElementById('modal').hidden=true;const t=document.getElementById('tip');if(t)t.hidden=true});
  if(view=='show')await q.click('#showb',{timeout:5000}).catch(()=>{});
  await q.waitForTimeout(3000);
  const r=await q.evaluate(sec=>new Promise(res=>{const d=[];let l=performance.now();const q0=window.__perfQ&&window.__perfQ();const st=performance.now();
   const f=t=>{d.push(t-l);l=t;if(t-st<sec*1000)requestAnimationFrame(f);else{d.sort((a,b)=>a-b);const pc=p=>+d[Math.floor(d.length*p)].toFixed(1);res({frames:d.length,fps:+(d.length/sec).toFixed(1),p50:pc(.5),p95:pc(.95),over:+(100*d.filter(x=>x>16.7*1.5).length/d.length).toFixed(1),q0,q1:window.__perfQ&&window.__perfQ()})}};requestAnimationFrame(f)}),SEC);
  r.errs=errs.length;out[view]=r;await c.close()}
 let bad=false;for(const [v,r] of Object.entries(out)){const lowered=r.q1&&(r.q1.spr>1||r.q1.q>0);const ok=r.p95<=16.7*1.05&&!lowered;bad=bad||!ok;
  console.log(`${ok?'PASS':'FAIL'}  ${F} ${v}: ${r.fps} fps, frame p50 ${r.p50} ms, p95 ${r.p95} ms, ${r.over}% frames over 25 ms, quality ${JSON.stringify(r.q1)}${r.errs?' errors '+r.errs:''}`)}
 await b.close();process.exit(bad?1:0)})();
