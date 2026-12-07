// Widget Works player simulator.
// Runs the real game in headless Chromium on a fast-forwarded clock and plays it as one of three players.
// Usage: node sim.js <fast|avg|lazy> <minutes> [out.json] [save.json]
// Logs every unlock, level, chapter, window, mission, order and income sample against play time.
const {chromium}=require('playwright');const fs=require('fs'),path=require('path');
const kind=process.argv[2]||'avg',MIN=+(process.argv[3]||30),OUT=process.argv[4]||`sim_${kind}.json`,SAVE=process.argv[5];
const WWW=process.env.WWW||path.resolve(__dirname,'../../www');
// taps a second, seconds between shopping trips, seconds between checks of missions and orders, and whether they bother with orders
// try: how likely they are to follow 'Show me' and to answer the game's attention marks (a ! on a tab, the wiggling Rewards button)
const PL={fast:{tap:6,shop:1,look:3,ord:1,idle:0,try:1},avg:{tap:3,shop:4,look:8,ord:.7,idle:.25,try:.75},lazy:{tap:1,shop:15,look:30,ord:.2,idle:.6,try:.35}}[kind];
// how each mechanic shows it was used: a value in the save that changes when the player does it (or, for passive ones, when it delivers)
const PASSIVE=['lg','rar','stk'];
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
  const r=await q.evaluate(([P,s])=>{const S=window.__S&&window.__S();if(!S)return null;const out={};
   const vis=e=>e&&e.offsetParent!==null&&!e.disabled;const $=id=>document.getElementById(id);
   const clickFirst=sel=>{const e=[...document.querySelectorAll(sel)].find(vis);if(e){e.click();return e}return null};
   // anything on top of the game first: intro, naming, tips, tutorial, windows
   // a new-thing tip: a curious player presses 'Show me', then the obvious button where it lands
   if(vis($('tipgo'))&&Math.random()<P.try){$('tipgo').click();window.__go=s;out.ui='overlay'}
   else if(clickFirst('#iskip,.nmok,#tipok,#tutok')){out.ui='overlay'}
   else if(!$('modal').hidden){const mb=$('mbox'),h=(mb.querySelector('h2,h3,b')||{}).textContent||'';out.modal=h.trim().slice(0,50);
     // a decision or a choice: take the first offered; otherwise the main button; otherwise close
     let c=[...mb.querySelectorAll('.dec[data-inc],[data-dec],[data-opt],[data-pick],[data-fac],.dopt,.fcard,.icard,.rwc.on,#spin,#wspin,[data-card]')].find(vis);
     // any window it doesn't know: after a few seconds, press some enabled button in it
     if(!c&&(window.__stk=(window.__stk||0)+1)>4){const bs=[...mb.querySelectorAll('button')].filter(vis);c=bs[bs.length-1];window.__stk=0}
     if(c)c.click();else if(!clickFirst('#mbox .b.fill:not([disabled])')&&!clickFirst('#mbox [id$=close],#mbox [id=rtx]'))document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
     if(!$('modal').hidden&&window.closeModal&&out.modal===((mb.querySelector('h2,h3,b')||{}).textContent||'').trim().slice(0,50)){out.stuck=1}}
   else{
     const idle=Math.random()<P.idle;
     if(!idle){for(let i=0;i<P.tap;i++)$('make').click();
       if(s%P.shop==0){for(let n=0;n<4;n++){
         // upgrades first; then save for a new machine if the mission asks for one; otherwise the row the game marks best value
         const u=[...document.querySelectorAll('#ups .up')].find(e=>vis(e)&&!e.classList.contains('no'));if(u){u.click();continue}
         // an order to add machines of one kind: buy that kind
         if(S.ord&&S.ord.on&&S.ord.k=='buy'){const r=document.querySelector('#r'+S.ord.j+'.can .cost');if(r){r.click();continue}}
         const ms=S.mis;if(ms&&ms.k=='new'&&!ms.ready){const r=document.querySelector('#r'+ms.j+'.can .cost');if(r)r.click();break}
         const bv=document.querySelector('.row.can .bv');const c=bv?[bv.closest('.row').querySelector('.cost')]:[...document.querySelectorAll('.row.can .cost')].filter(vis);if(!c.length||!c[0])break;c[c.length-1].click()}}
       // followed 'Show me' to another tab: press its main button, then go back to building
       if(window.__go!=null&&s-window.__go>=1){const pn=[...document.querySelectorAll('[id^=t][role=tabpanel],#tr,#tl,#tt,#ts,#tc,#ta')].find(e=>!e.hidden&&e.id!='tm');
         if(pn){const bt=[...pn.querySelectorAll('.b.fill,button.go,.go')].find(e=>vis(e)&&!e.classList.contains('no'));if(bt)bt.click();out.went=pn.id+(bt?':'+(bt.textContent||'').trim().slice(0,20):':none')}
         window.__go=null;setTimeout(()=>{const m=document.querySelector('.tabs [data-g=m]');if(m)m.click()},0)}
       // 'Show me' lit up a button: press it
       {const h=document.querySelector('.tiphl');if(h&&vis(h)&&h.tagName=='BUTTON'){h.click();out.went='hl:'+h.id}}
       // the game's attention marks
       if(s%P.look==0&&Math.random()<P.try){if(vis($('rewb'))&&$('rewb').classList.contains('has'))$('rewb').click();
         else if(vis($('rushb'))&&!$('rushb').disabled&&Math.random()<.5)$('rushb').click();
         else{const g=[...document.querySelectorAll('.tabs .gdot')].find(e=>!e.hidden);if(g){g.closest('button').click();window.__go=s-1}}}
       if(s%P.look==0){clickFirst('#mclaim');clickFirst('#mswap');if(Math.random()<P.ord)clickFirst('#oacc');clickFirst('.crate');clickFirst('#chok')}}
   }
   const L=window.lvOf?0:0;
   return {play:Math.round(S.st.play||0),lvl:S.lvl,c:S.c,life:S.life,made:S.st.made||0,rwM:(S.st.rwM||0)+(S.st.rwC||0),rwO:S.st.rwO||0,zleak:(!(S.seen.includes('zing')&&S.zg&&S.zg.dec=='on'))&&(()=>{const m=document.body.innerText.match(/[^\n]{0,40}\bZing\b[^\n]{0,40}/);return m?m[0]:''})(),cps:0,seen:S.seen.slice(),ch:S.story&&S.story.ch,tut:S.story&&S.story.tut,fac:S.fac||'',mis:S.st.mis||0,ord:S.st.ord||0,own:S.own.filter(x=>x>0).length,nx:window.__econ?(e=>e.i<0?0:Math.max(0,(e.cost-e.c)/Math.max(e.cps,1e-9)))(window.__econ()):null,ret:S.st.ret||0,unlAt:S.unlAt,ui:out,
    sig:{fac:S.fac||'',ord:(S.st.ord||0)+'/'+(S.ord&&S.ord.on?1:0),crate:S.st.crate||0,fever:S.st.fevers||0,lg:S.passed||0,zing:(S.zg.dec||'')+(S.zg.n||0)+'/'+(S.zg.runs||0),
     res:(S.rs.done||[]).length+(S.rs.cur||''),rar:S.rar.reduce((a,r)=>a+r.slice(1).reduce((x,y)=>x+y,0),0),rush:S.rushAt||0,idea:S.st.ideas||0,
     chal:S.ch?JSON.stringify([S.ch.cur&&S.ch.cur.end,S.ch.won,S.ch.n]):'',stk:S.stk?JSON.stringify(S.stk).length:0,wheel:S.st.spin||0,daily:S.daily.n||0,
     syn:(S.links||[]).length,trade:JSON.stringify(S.tr.r||{}).length}}},[PL,s]);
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
