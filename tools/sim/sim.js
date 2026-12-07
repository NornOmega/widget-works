// Widget Works player simulator.
// Runs the real game in headless Chromium on a fast-forwarded clock and plays it as one of three players.
// Usage: node sim.js <fast|avg|lazy> <minutes> [out.json] [save.json]
// Logs every unlock, level, chapter, window, mission, order and income sample against play time.
const {chromium}=require('playwright');const fs=require('fs'),path=require('path');
const kind=process.argv[2]||'avg',MIN=+(process.argv[3]||30),OUT=process.argv[4]||`sim_${kind}.json`,SAVE=process.argv[5];
const WWW=process.env.WWW||path.resolve(__dirname,'../../www');
// taps a second, seconds between shopping trips, seconds between checks of missions and orders, and whether they bother with orders
// try: how likely they are to follow 'Show me' and to answer the game's attention marks (a ! on a tab, the wiggling Rewards button)
const {step,PASSIVE:PAS0,PL:PLS}=require('./bot.js');const PL={...PLS[kind],ret:process.env.RET?1:0};
// how each mechanic shows it was used: a value in the save that changes when the player does it (or, for passive ones, when it delivers)
const PASSIVE=PAS0;
(async()=>{const b=await chromium.launch();const errs=[];
 const q=await b.newPage({viewport:{width:390,height:844}});q.on('pageerror',e=>errs.push(e.message));
 await q.emulateMedia({reducedMotion:'reduce'});
 await q.route('http://ww.test/**',r=>{const p=new URL(r.request().url()).pathname;r.fulfill({path:WWW+(p=='/'?'/index.html':p)})});
 await q.route(/fonts\.g|mus\/|firebase|gstatic|googlesyndication/,r=>r.abort());
 await q.addInitScript(sv=>{window.claude={hot:{snapshot:f=>{window.__S=f}}};window.__EB={};window.__ET=x=>{const l=(new Error().stack.split('\n')[3]||'').match(/:(\d+):\d+\)?$/);const k=l?l[1]:'?';window.__EB[k]=(window.__EB[k]||0)+x};Math.random=(s=>()=>((s=(s*1664525+1013904223)>>>0)/4294967296))(12345);
   if(sv&&!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('widgetworks',sv)}},SAVE?fs.readFileSync(SAVE,'utf8'):null);
 await q.clock.install({time:new Date('2026-12-07T10:00:00')});
 await q.goto('http://ww.test/');await q.clock.runFor(500);
 // RETOOL=1: start by retooling the loaded save, to measure the climb back
 if(process.env.RETOOL){await q.clock.runFor(1500);await q.evaluate(()=>{document.getElementById('modal').hidden=true;const r=document.getElementById('retool');r.click();r.click()});await q.clock.runFor(1500)}
 const ev=[],samp=[];let prev=null;
 const log=(t,k,v)=>{ev.push({t,k,v});};
 for(let s=0;s<MIN*60;s++){
  await q.clock.runFor(1000);
  const r=await q.evaluate(step,[PL,s]);
  if(!r)continue;
  if(prev){for(const u of r.seen)if(!prev.seen.includes(u))ev.push({t:s,k:'unlock',v:u,p:r.unlAt});
   if(r.lvl>prev.lvl)log(s,'level',r.lvl+1);if(r.ch>prev.ch)log(s,'chapter',r.ch);if(r.own>prev.own)log(s,'machine',r.own);
   if(r.fac&&!prev.fac)log(s,'faction',r.fac);if(r.mis>prev.mis)log(s,'mission',r.mis);if(r.ord>prev.ord)log(s,'order',r.ord);if(r.tut==9&&prev.tut!=9)log(s,'tutorial-done',1)}
  if(prev)for(const k in r.sig)if(r.sig[k]!==prev.sig[k]&&r.seen.includes(k))log(s,'use',k);
  if(r.ui.went)log(s,'went',r.ui.went);
  if(r.ui.modal&&(!prev||prev.ui.modal!==r.ui.modal)){log(s,'window',r.ui.modal);if(process.env.SHOTS){fs.mkdirSync(process.env.SHOTS,{recursive:true});await q.screenshot({path:path.join(process.env.SHOTS,String(s).padStart(5,'0')+'.png')})}}
  if(r.ui.stuck)log(s,'stuck',r.ui.modal);
  if(r.zleak&&(!prev||prev.zleak!==r.zleak))log(s,'zing-leak',r.zleak);
  if(s%10==0)samp.push({t:s,play:r.play,lvl:r.lvl,c:r.c,life:r.life,made:r.made,rwM:r.rwM,rwO:r.rwO,nx:r.nx,own:r.own});
  prev=r}
 const eb=await q.evaluate(()=>window.__EB);
 const st=await q.evaluate(()=>JSON.stringify(window.__S()));fs.writeFileSync(OUT.replace(/\.json$/,'_save.json'),st);
 fs.writeFileSync(OUT,JSON.stringify({kind,MIN,ev,samp,errs,eb,PASSIVE},null,0));
 console.log(kind,'done',ev.length,'events',errs.length,'errors');await b.close()})();
