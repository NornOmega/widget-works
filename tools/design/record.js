// Raw material: a new player's first minutes, recorded as video on a phone-sized screen at real speed.
// A plain newcomer bot: answers whatever the game puts in front of it (tips, windows), taps Stamp, buys what it can afford.
// Usage: node record.js <out dir> [minutes=10] [www dir]   -> <out dir>/first.webm and events.json (what the bot did, when)
// Video has no sound: Playwright cannot capture audio. The sound map in docs/redesign/FEEL.md covers sound separately.
const {chromium,devices}=require('playwright');const fs=require('fs'),path=require('path');
const OUT=process.argv[2]||'rec',MIN=+(process.argv[3]||10),WWW=process.argv[4]||path.resolve(__dirname,'../../www');
fs.mkdirSync(OUT,{recursive:true});
(async()=>{const b=await chromium.launch();const dev=devices['iPhone 13'];
 const c=await b.newContext({...dev,recordVideo:{dir:OUT,size:{width:390,height:844}}});const q=await c.newPage();
 await q.route('http://ww.test/**',r=>{const p=new URL(r.request().url()).pathname;r.fulfill({path:WWW+(p=='/'?'/index.html':p)})});
 await q.route(/firebase|googlesyndication/,r=>r.abort());
 const ev=[];const t0=Date.now();const log=(k,v)=>ev.push([+((Date.now()-t0)/1000).toFixed(1),k,v||'']);
 await q.goto('http://ww.test/');
 const vis=async s=>{const e=await q.$(s);if(!e)return null;const bb=await e.boundingBox();return bb&&bb.width>0&&bb.height>0?bb:null};
 const tap=async(s,k)=>{const bb=await vis(s);if(!bb)return false;await q.mouse.click(bb.x+bb.width/2,bb.y+bb.height/2);log(k||'tap',s);return true};
 let k=0;const end=t0+MIN*60e3;
 while(Date.now()<end){k++;
  try{
   // whatever is in front of the player first
   const modal=await q.evaluate(()=>{const m=document.getElementById('modal');if(document.getElementById('intro')||document.getElementById('nmw'))return null;if(!m||m.hidden)return null;const h=m.querySelector('h2,h3,.eyebrow');return h?h.textContent.trim().slice(0,40):'window'});
   if(modal){await q.waitForTimeout(1800);log('read',modal);
     const id=await q.evaluate(()=>{const m=document.getElementById('modal');const bs=[...m.querySelectorAll('button')].filter(b=>b.offsetParent&&!b.disabled);const f=bs.find(b=>b.classList.contains('fill'))||bs[0];if(!f)return null;f.id=f.id||'recbtn';return f.id});
     if(id)await tap('#'+id,'answer');await q.waitForTimeout(500);continue}
   const tip=await q.evaluate(()=>{const t=document.getElementById('tip');return t&&!t.hidden?t.textContent.trim().slice(0,50):null});
   if(tip){await q.waitForTimeout(1200);log('tip',tip);if(!await tap('#tipok','answer')){const hl=await q.$('.tuthl,.pulse');if(hl)await hl.click().catch(()=>{});}await q.waitForTimeout(400);continue}
   // the opening story: a newcomer reads each card, then taps to go on; then names the Works
   if(await vis('#intro')){await q.waitForTimeout(2500);const bb=await vis('#intro');if(bb){await q.mouse.click(bb.x+bb.width/2,bb.y+bb.height*.45);log('intro','next card')}continue}
   if(await vis('#nmw .nmok')){await q.waitForTimeout(2500);await tap('#nmw .nmok','name');continue}
   // Pip's guided tour: press "Got it" after reading; steps that need an action are done by the normal play below
   if(await vis('#tutok')){await q.waitForTimeout(2200);await tap('#tutok','tour');continue}
   await tap('#make','stamp');
   if(k%6==0&&await tap('#shop .row.can .cost','buy'))await q.waitForTimeout(250);
   if(k%40==20)await tap('.up:not(.no)','upgrade');
  }catch(e){log('err',e.message.slice(0,80))}
  await q.waitForTimeout(380)}
 fs.writeFileSync(OUT+'/events.json',JSON.stringify(ev));
 const v=q.video();await c.close();if(v){fs.renameSync(await v.path(),OUT+'/first.webm')}await b.close();console.log(ev.length,'events')})();
