// Missions and journal: every mission type can be finished and claimed, and every journal chapter opens cleanly.
const {chromium}=require('playwright');const path=require('path');
const WWW=process.env.WWW||path.resolve(__dirname,'../../www');
(async()=>{const b=await chromium.launch();const errs=[];const q=await b.newPage({viewport:{width:390,height:844}});q.on('pageerror',e=>errs.push(e.message));
 await q.emulateMedia({reducedMotion:'reduce'});
 await q.route('http://ww.test/**',r=>{const p=new URL(r.request().url()).pathname;r.fulfill({path:WWW+(p=='/'?'/index.html':p)})});
 await q.route(/fonts\.g|mus\//,r=>r.abort());
 await q.addInitScript(()=>{window.claude={hot:{snapshot:f=>{window.__S=f}}};if(sessionStorage.x)return;sessionStorage.x=1;const own=Array(50).fill(0);[12,6,3,1].forEach((v,k)=>own[k]=v);
  localStorage.setItem('widgetworks',JSON.stringify({c:2e6,life:5e6,own,up:[],t:Date.now(),lvl:6,fac:'grove',story:{ch:3,intro:1,tut:9,name:'T'},seen:['start','fac','ord','fever','crate','wheel','daily','idea'],st:{play:3000,moT:1,mis:7},unlAt:0}))});
 await q.goto('http://ww.test/');await q.waitForTimeout(1500);
 const close=()=>q.evaluate(()=>{document.getElementById('modal').hidden=true;const t=document.getElementById('tip');if(t)t.hidden=true});await close();
 const res=[];
 const setMis=k=>q.evaluate(k=>{const S=__S();const n=(S.st.mis||0)+1;const own=S.own;
   const m={k,n,v:1,at:Date.now()};
   if(k=='ms'){m.j=0;m.goal=own[0]+1;m.t='test'}if(k=='new'){m.j=4;m.goal=1;m.t='test'}if(k=='stamp'){m.base=S.st.clk;m.goal=40;m.t='test'}
   if(k=='cps'){m.goal=1;m.t='test'}if(k=='up'){m.base=S.up.length;m.goal=1;m.t='test'}if(k=='mo'){m.base=S.st.mo||0;m.goal=1;m.t='test'}
   S.mis=m},k);
 const act={ms:()=>q.click('#r0 .cost'),new:()=>q.click('#r4 .cost'),stamp:async()=>{for(let i=0;i<41;i++)await q.click('#make')},cps:async()=>{},up:()=>q.evaluate(()=>{const u=[...document.querySelectorAll('#ups .up')].find(e=>e.offsetParent);if(u)u.click()}),
   mo:()=>q.evaluate(()=>{const S=__S();S.st.mo=(S.st.mo||0)+1})};
 for(const k of ['ms','new','stamp','cps','up','mo']){await setMis(k);await q.waitForTimeout(400);await act[k]();await q.waitForTimeout(900);
  const before=await q.evaluate(()=>({c:__S().c,n:__S().st.mis||0,ready:!!document.getElementById('mclaim')}));
  if(before.ready){await q.click('#mclaim');await q.waitForTimeout(1500)}
  const after=await q.evaluate(()=>({c:__S().c,n:__S().st.mis||0}));
  res.push([k,before.ready?'ready':'NOT READY',after.n>before.n?'claimed +'+Math.round(after.c-before.c):'NOT CLAIMED']);await close()}
 console.log('missions:');res.forEach(r=>console.log('  '+r.join(' · ')));
 // a stale mission offers a swap after 2 minutes
 await q.evaluate(()=>{__S().mis.at=Date.now()-130000});await q.waitForTimeout(600);console.log('swap button after 2 min:',await q.evaluate(()=>!!document.getElementById('mswap')));
 // journal: every chapter opens, shows text, closes
 const nCh=await q.evaluate(()=>{let n=0;for(let k=0;k<60;k++){try{openJournal(k);n=k+1}catch(e){break}}document.getElementById('modal').hidden=true;return n});
 const bad=[];for(let k=0;k<nCh;k++){const r=await q.evaluate(k=>{try{openJournal(k)}catch(e){return 'throws: '+e.message}const t=document.getElementById('mbox').innerText;const ok=t.length>80&&!/undefined|NaN|\[object/.test(t);document.getElementById('modal').hidden=true;return ok?'':'bad text: '+t.slice(0,80)},k);if(r)bad.push(k+': '+r)}
 console.log('journal chapters opened:',nCh,bad.length?'problems: '+bad.join(' | '):'all fine');
 console.log('page errors:',errs);await b.close()})();
