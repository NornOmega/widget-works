// Component sheet: each part named in docs/redesign/ART_BIBLE.md, cut out of the running game on a phone, one PNG per part.
// Usage: node sheet.js [www dir] [out dir]   then python3 sheet.py <out dir> lays them out on one page (component_sheet.png)
const {chromium}=require('playwright');const path=require('path');const fs=require('fs');
const WWW=process.argv[2]||path.resolve(__dirname,'../../www'),OUT=process.argv[3]||'sheet';fs.mkdirSync(OUT,{recursive:true});
(async()=>{const b=await chromium.launch();const q=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,reducedMotion:'reduce'});
 await q.route('http://ww.test/**',r=>{const p=new URL(r.request().url()).pathname;r.fulfill({path:WWW+(p=='/'?'/index.html':p)})});
 await q.route(/mus\/|firebase|googlesyndication/,r=>r.abort());
 await q.addInitScript(()=>{if(sessionStorage.x)return;sessionStorage.x=1;const own=Array(50).fill(0);[30,26,22,14,9,6,3,1].forEach((v,k)=>own[k]=v);const d=new Date(),tk=d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate();
  localStorage.setItem('widgetworks',JSON.stringify({c:5e7,life:5e9,pat:2,own,up:[],t:Date.now(),lvl:14,spins:1,fac:'brass',facU:29,story:{ch:5,intro:1,tut:9,name:'Moonlit Magpie Manufactory'},ach:[],econ:2,econ3:1,econ4:1,
   seen:['start','ord','fac','crate','wheel','daily','res','rar','rush','lg','stk','fever','syn','zing','trade','col','idea'],disc:5,daily:{last:tk,n:3,shown:tk},st:{play:0},unlAt:0}))});
 await q.goto('http://ww.test/');await q.waitForTimeout(2500);
 const calm=()=>q.evaluate(()=>{document.getElementById('modal').hidden=true;const t=document.getElementById('tip');if(t&&!t.hidden)t.hidden=true;document.querySelectorAll('#toasts>*').forEach(e=>e.remove())});
 await calm();await q.waitForTimeout(400);
 const parts=[];
 const cut=async(name,sel,pad=6)=>{const el=await q.$(sel);if(!el){console.log('missing',name,sel);return}
  const bb=await el.boundingBox();if(!bb||!bb.width){console.log('hidden',name);return}
  const clip={x:Math.max(0,bb.x-pad),y:Math.max(0,bb.y-pad),width:Math.min(390,bb.width+2*pad),height:bb.height+2*pad};
  await q.screenshot({path:`${OUT}/${parts.length}.png`,clip});parts.push(name)};
 await cut('Stamp button (circle)','#make',4);
 await cut('Top bar: counts in Alfa Slab, labels in Barlow','header.hud',0);
 await cut('Goal card beside Stamp','#goal',4);
 await cut('Tab bar, brass tab on','nav.tabs',0);
 await cut('Shop row (card, raised)','#shop .row',4);
 await cut('Brass Buy button (press recipe)','#shop .row .cost',4);
 await cut('Upgrade chip','.up',4);
 await q.evaluate(()=>{document.querySelector('#subnav [data-t="l"]').click()});await q.waitForTimeout(600);
 await cut('Rivals race bar','#race',4);
 await q.evaluate(()=>{toast('A small note, one at a time','Toast')});
 await q.waitForFunction(()=>[...document.querySelectorAll('#toasts .tst')].some(t=>t.textContent.includes('A small note')),null,{timeout:15000}).catch(()=>{});await q.waitForTimeout(500);
 await cut('Toast (wood)','#toasts .tst',4);await calm();
 await q.evaluate(()=>{document.querySelector('#subnav [data-t="m"]').click()});await q.waitForTimeout(400);
 await q.evaluate(()=>{const r=document.querySelector('#shop .row .sw');r&&r.click()});await q.waitForTimeout(900);
 await cut('Window (parchment, radius 16, lifted)','#mbox',2);
 await q.evaluate(()=>{const d=[...document.querySelectorAll('#mbox button')].find(b=>b.textContent.trim()=='Done');if(d)d.id='sheetdone'});
 await cut('Main button (pill, press recipe)','#sheetdone',4);
 await cut('Quiet button','#mbox .b:not(.fill)',4);
 fs.writeFileSync(`${OUT}/parts.json`,JSON.stringify(parts));console.log(parts.length,'parts');await b.close()})();
