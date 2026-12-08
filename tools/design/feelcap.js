// Frame-by-frame capture of one moment: every frame the page paints (Chrome screencast), with its time.
// Usage: node feelcap.js <out dir> [www dir]   -> <out dir>/<moment>_NN_<ms>.jpg for tap, buy and landmark, plus strips with ffmpeg
const {chromium,devices}=require('playwright');const fs=require('fs'),path=require('path');
const OUT=process.argv[2]||'feel',WWW=process.argv[3]||path.resolve(__dirname,'../../www');fs.mkdirSync(OUT,{recursive:true});
(async()=>{const b=await chromium.launch();
for(const [C0,moments] of [[1e6,["tap","buy"]],[2e16,['landmark']]]){const c=await b.newContext({...devices['iPhone 13'],deviceScaleFactor:1});const q=await c.newPage();
 await q.route('http://ww.test/**',r=>{const p=new URL(r.request().url()).pathname;r.fulfill({path:WWW+(p=='/'?'/index.html':p)})});
 await q.route(/firebase|googlesyndication/,r=>r.abort());
 await q.addInitScript(C0=>{if(sessionStorage.x)return;sessionStorage.x=1;const own=Array(50).fill(0);[30,26,22,14,9,6,3,1].forEach((v,k)=>own[k]=v);const d=new Date(),tk=d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate();
  localStorage.setItem('widgetworks',JSON.stringify({c:C0,life:5e16,pat:2,own,up:[],t:Date.now(),lvl:14,spins:1,fac:'brass',facU:29,story:{ch:5,intro:1,tut:9,name:'Brass & Bramble'},econ:2,econ3:1,econ4:1,dist:0,
   seen:['start','ord','fac','crate','wheel','daily','res','rar','rush','lg','stk','fever','syn','zing','trade','col','idea'],disc:5,daily:{last:tk,n:3,shown:tk},st:{play:4000}}))},C0);
 await q.goto('http://ww.test/');await q.waitForTimeout(3000);
 await q.evaluate(()=>{document.getElementById('modal').hidden=true;const t=document.getElementById('tip');if(t)t.hidden=true;document.querySelectorAll('#toasts>*').forEach(e=>e.remove())});await q.waitForTimeout(600);
 const cdp=await c.newCDPSession(q);let frames=[],on=false;
 cdp.on('Page.screencastFrame',async f=>{if(on)frames.push({t:f.metadata.timestamp,d:f.data});await cdp.send('Page.screencastFrameAck',{sessionId:f.sessionId}).catch(()=>{})});
 await cdp.send('Page.startScreencast',{format:'jpeg',quality:70,everyNthFrame:1});
 const moment=async(name,act,ms)=>{frames=[];on=true;await q.waitForTimeout(150);const t0=Date.now()/1000;await act();await q.waitForTimeout(ms);on=false;
  const fs0=frames.filter(f=>f.t>=t0-.15);fs0.forEach((f,i)=>fs.writeFileSync(`${OUT}/${name}_${String(i).padStart(2,'0')}_${Math.round((f.t-t0)*1000)}.jpg`,Buffer.from(f.d,'base64')));
  console.log(name,fs0.length,'frames over',ms,'ms; gaps',fs0.slice(1).map((f,i)=>Math.round((f.t-fs0[i].t)*1000)).join(' '))};
 const at=async s=>{const e=await q.$(s);const bb=e&&await e.boundingBox();return bb?[bb.x+bb.width/2,bb.y+bb.height/2]:null};
 if(moments.includes('tap')){const mk=await at('#make');await moment('tap',()=>q.mouse.click(...mk),700);
 const by=await at('#shop .row.can .cost');if(by)await moment('buy',()=>q.mouse.click(...by),900)}
 if(moments.includes('landmark')){await q.evaluate(()=>{if(typeof lmReady=='function'&&typeof goTab=='function')goTab('a')});await q.waitForTimeout(800);
 const rt=await at('#retool');if(rt){await q.mouse.click(...rt);await q.waitForTimeout(200);await moment('landmark',()=>q.mouse.click(...rt),2500)}}
 await cdp.send('Page.stopScreencast');await c.close()}
 await b.close()})();
