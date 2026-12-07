// Widget Works: 14 days of real-life play.
// The same simulated player as sim.js, but in short sessions spread over two weeks. Between sessions the page is
// closed and the clock jumps forward, so the game sees a player coming back after hours away, exactly as on a phone.
// Usage: node days.js <fast|avg|lazy> [days=14] [out.json]
// DAYS_SCALE=0.2 shortens every session (for a quick check of the script itself).
const {chromium}=require('playwright');const fs=require('fs'),path=require('path');
const {step,PL:PLS}=require('./bot.js');
const kind=process.argv[2]||'avg',DAYS=+(process.argv[3]||14),OUT=process.argv[4]||`days_${kind}.json`;
const WWW=process.env.WWW||path.resolve(__dirname,'../../www'),SCALE=+(process.env.DAYS_SCALE||1);
// sessions a day, minutes per session, hours between sessions, days skipped entirely
const SCH={fast:{n:4,len:[12,15],gap:[3,5],skip:[]},avg:{n:3,len:[8,12],gap:[4,7],skip:[]},lazy:{n:2,len:[5,8],gap:[8,10],skip:[4,9]}}[kind];
const PL={...PLS[kind],ret:1};
let seed={fast:11,avg:22,lazy:33}[kind];const rnd=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296),between=([a,b])=>a+(b-a)*rnd();
// the plan: when each session starts and how long it lasts
const DAY0=new Date('2026-12-07T08:00:00').getTime(),plan=[];
for(let d=0;d<DAYS;d++){if(SCH.skip.includes(d))continue;let t=DAY0+d*864e5+rnd()*36e5;
 for(let k=0;k<SCH.n;k++){const len=Math.round(between(SCH.len)*60*SCALE);plan.push({d,k,at:t,len});t+=len*1000+between(SCH.gap)*36e5}}
// Each session gets a fresh browser, and the save is carried over, as a phone keeps its storage.
// (One browser for all 14 days slowed down session by session.)
async function open(at,sv){const b=await chromium.launch();
 const ctx=await b.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 await ctx.route('http://ww.test/**',r=>{const p=new URL(r.request().url()).pathname;r.fulfill({path:WWW+(p=='/'?'/index.html':p)})});
 await ctx.route(/fonts\.g|mus\/|firebase|gstatic|googlesyndication/,r=>r.abort());
 await ctx.addInitScript(sv=>{window.claude={hot:{snapshot:f=>{window.__S=f}}};
   // a different but repeatable dice roll each session
   Math.random=(s=>()=>((s=(s*1664525+1013904223)>>>0)/4294967296))(Date.now()%1e9);
   if(sv&&!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('widgetworks',sv)}},sv);
 await ctx.clock.install({time:at});await ctx.clock.pauseAt(at);
 const q=await ctx.newPage();await q.goto('http://ww.test/');await q.clock.runFor(500);return {b,q}}
(async()=>{const errs=[];
 const ev=[],samp=[],ses=[];let g=0,prev=null,endEc=null,best=0,sv=null;
 const log=(si,ss,k,v)=>ev.push({g,si,ss,d:plan[si].d,k,v});
 for(let si=0;si<plan.length;si++){const P0=plan[si];
  const {b,q}=await open(P0.at,sv);q.on('pageerror',e=>errs.push(`day ${P0.d+1}: ${e.message}`));
  const gapH=si?(P0.at-plan[si-1].at-plan[si-1].len*1000)/36e5:0;
  const start=await q.evaluate(()=>window.__econ&&window.__econ());
  ses.push({si,d:P0.d,k:P0.k,len:P0.len,gapH:+gapH.toFixed(2),g0:g,before:endEc,start});
  let mark=start?start.st:0;
  for(let ss=0;ss<P0.len;ss++,g++){
   // one second in ten jumps: each jump runs every timer that falls due once, so the game sees 10 frames a second
   for(let j=0;j<10;j++)await q.clock.fastForward(100);
   // back from a break, a player spends what piled up straight away, then settles into their usual pace
   const r=await q.evaluate(step,[ss<20?{...PL,shop:1}:PL,g]);if(!r||!r.ec)continue;const e=r.ec;
   // a meaningful gain: steady output up 5% since the last one (a purchase, an upgrade, research landing)
   if(e.st<mark)mark=e.st;if(e.st>=mark*1.05&&e.st>0){log(si,ss,'gain',+(e.st/Math.max(mark,1e-9)).toFixed(3));mark=e.st}
   if(prev){for(const u of r.seen)if(!prev.seen.includes(u))log(si,ss,'unlock',u);
    if(r.lvl>prev.lvl)log(si,ss,'level',r.lvl+1);if(r.ch>prev.ch)log(si,ss,'chapter',r.ch);if(e.kinds>prev.ec.kinds)log(si,ss,'rebuy',e.kinds);if(e.kinds>best){if(best)log(si,ss,'machine',e.kinds);best=e.kinds}
    if(r.rsd>prev.rsd)log(si,ss,'research',r.rsd);
    if(r.fac!=prev.fac&&r.fac)log(si,ss,'faction',r.fac);if(r.claims>prev.claims)log(si,ss,'claim',r.claims);
    if(r.ret>prev.ret)log(si,ss,'retool',r.ret);
    for(const k in r.sig)if(r.sig[k]!==prev.sig[k]&&r.seen.includes(k))log(si,ss,'use',k)}
   // every window the player sees (letters, incidents, choices), for the story audit
   if(r.ui.modal&&(!prev||prev.ui.modal!==r.ui.modal))log(si,ss,'window',r.ui.modal);
   if(r.ui.dec)log(si,ss,'decision',r.ui.dec);
   if(r.ui.stuck)log(si,ss,'stuck',r.ui.modal);
   if(r.zleak&&(!prev||prev.zleak!==r.zleak))log(si,ss,'zing-leak',r.zleak);
   if(ss%10==0)samp.push({g,si,d:P0.d,ss,st:e.st,c:e.c,kinds:e.kinds,lvl:e.lvl,ch:e.ch,ret:e.ret,pat:r.pat,nx:r.nx,own:e.own});
   prev=r}
  await q.evaluate(()=>save());endEc=await q.evaluate(()=>window.__econ());sv=await q.evaluate(()=>localStorage.getItem('widgetworks'));await b.close();
  // written after every session, so a long run can be read before it ends
  fs.writeFileSync(OUT.replace(/\.json$/,'_part.json'),JSON.stringify({kind,DAYS,SCH,ses,ev,samp,errs},null,0));
  if(si%3==2)console.log(kind,'day',P0.d+1,'session',P0.k+1,'play',Math.round(g/60),'min')}
 fs.writeFileSync(OUT.replace(/\.json$/,'_save.json'),sv);
 fs.writeFileSync(OUT,JSON.stringify({kind,DAYS,SCH,ses,ev,samp,errs},null,0));
 console.log(kind,'done',ses.length,'sessions',Math.round(g/60),'min played',errs.length,'errors')})();
