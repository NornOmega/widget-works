// Contact sheet for machine art: each machine held at 8 points of its work cycle, in several factions,
// plus how it reads at 40px tall. Usage: node sheet.js <machine indexes, e.g. 0,1,2> <out.png> [factions]
const {chromium}=require('playwright');const path=require('path'),fs=require('fs');
const WWW=process.env.WWW||path.resolve(__dirname,'../../www');
const IDX=(process.argv[2]||'0').split(',').map(Number),OUT=process.argv[3]||'sheet.png';
const FACS=(process.argv[4]||'brass,grove,frost,candy,neon,tide').split(',');
const PH=[[.05,0,'rest'],[.3,0,'wind-up'],[.5,0,'wind-up'],[.62,0,'strike'],[.7,1,'hit'],[.74,.8,'hit'],[.82,.5,'follow'],[.93,.15,'settle']];
(async()=>{const b=await chromium.launch();const tiles=[];
 for(const F of FACS){const q=await b.newPage({viewport:{width:1440,height:900},deviceScaleFactor:2});
  await q.route('http://ww.test/**',r=>{const p=new URL(r.request().url()).pathname;r.fulfill({path:WWW+(p=='/'?'/index.html':p)})});
  await q.route(/fonts\.g|mus\//,r=>r.abort());
  await q.addInitScript(F=>{const own=Array(50).fill(0);for(let k=0;k<8;k++)own[k]=12;localStorage.setItem('widgetworks',JSON.stringify({c:1e9,life:1e10,own,up:[],t:Date.now(),lvl:12,fac:F,facU:29,story:{ch:5,intro:1,tut:9,name:'Sheet Works'},seen:['start','fac','ord'],st:{play:900,moT:1},unlAt:900}))},F);
  await q.goto('http://ww.test/');await q.waitForTimeout(1800);
  await q.evaluate(()=>{document.getElementById('modal').hidden=true;const t=document.getElementById('tip');if(t)t.hidden=true;document.querySelectorAll('#toasts,.tst').forEach(e=>e.remove())});
  for(const i of IDX){const row=[];
   for(const [ph,sl,lab] of PH){await q.evaluate(([i,ph,sl])=>window.__mpose(i,ph,sl),[i,ph,sl]);await q.waitForTimeout(120);await q.evaluate(([i,ph,sl])=>window.__mpose(i,ph,sl),[i,ph,sl]);await q.waitForTimeout(60);
    const bx=await q.evaluate(i=>window.__mbox(i),i);const k=bx.sc;
    const clip={x:Math.max(0,bx.x-bx.w/2-36*k),y:Math.max(0,bx.y-bx.h-72*k),width:bx.w+72*k,height:bx.h+86*k};
    row.push({buf:(await q.screenshot({clip})).toString('base64'),lab})}
   await q.evaluate(i=>window.__mpose(i,null),i);tiles.push({F,i,row})}
  await q.close()}
 // lay it out in a page and screenshot that
 const pg=await b.newPage({viewport:{width:1700,height:400},deviceScaleFactor:1});
 const html=`<body style="margin:0;background:#1d140c;color:#f6e6c4;font:13px sans-serif">${tiles.map(T=>`<div style="display:flex;align-items:center;gap:4px;padding:4px 8px"><div style="width:90px">#${T.i+1}<br>${T.F}</div>${T.row.map(r=>`<figure style="margin:0;text-align:center"><img src="data:image/png;base64,${r.buf}" style="height:150px;display:block;border-radius:6px"><figcaption>${r.lab}</figcaption></figure>`).join('')}<figure style="margin:0 0 0 14px;text-align:center"><img src="data:image/png;base64,${T.row[0].buf}" style="height:40px;display:block"><figcaption>40px</figcaption></figure></div>`).join('')}</body>`;
 await pg.setContent(html);await pg.waitForTimeout(300);await pg.screenshot({path:OUT,fullPage:true});await b.close();console.log('wrote',OUT,tiles.length,'rows')})();
