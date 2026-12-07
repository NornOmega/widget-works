// T8: every visible piece of text, in every faction, on a phone: contrast against what is behind it, and size.
// Usage: node contrast.js [faction,faction,...]   (no list = all 40). Exits 1 on failures.
const {chromium}=require('playwright');const path=require('path');
const WWW=process.env.WWW||path.resolve(__dirname,'../../www');
(async()=>{const b=await chromium.launch();let bad=0;const rep={};
 const q0=await b.newPage();await q0.route('http://ww.test/**',r=>{const p=new URL(r.request().url()).pathname;r.fulfill({path:WWW+(p=='/'?'/index.html':p)})});
 await q0.goto('http://ww.test/');const all=await q0.evaluate(()=>{const s=document.body.innerHTML;return null});await q0.close();
 const ids=process.argv[2]?process.argv[2].split(','):['brass','neon','grove','frost','ember','tide','void','aurum','hazard','scrap','candy','bit','reef','smug','porc','storm','dune','crys','paper','bloom','iron','lux','cog','sky','mag','myth','mirror','star','heart','abyss','sol','quant','spore','jade','circus','alch','hive','ghost','atom','omni'];
 for(const F of ids){const q=await b.newPage({viewport:{width:390,height:844},reducedMotion:'reduce',deviceScaleFactor:2});
  await q.route('http://ww.test/**',r=>{const p=new URL(r.request().url()).pathname;r.fulfill({path:WWW+(p=='/'?'/index.html':p)})});
  await q.addInitScript(F=>{const own=Array(50).fill(0);[30,26,22,14,9,6,3,1].forEach((v,k)=>own[k]=v);
   localStorage.setItem('widgetworks',JSON.stringify({c:5e7,life:5e9,pat:2,own,up:[],t:Date.now(),lvl:14,spins:1,fac:F,facU:29,story:{ch:5,intro:1,tut:9,name:'Moonlit Magpie Manufactory'},ach:[],econ:2,econ3:1,econ4:1,seen:['start','ord','fac','crate','wheel','daily','res','rar','rush','lg','stk','fever','idea'],st:{play:0,moT:1},unlAt:0}))},F);
  await q.goto('http://ww.test/');await q.waitForTimeout(1500);
  await q.evaluate(()=>{document.getElementById('modal').hidden=true;const t=document.getElementById('tip');if(t)t.hidden=true;const ts=document.getElementById('toasts');if(ts)ts.style.display='none';
   const st=document.createElement('style');st.textContent='*,*::before,*::after{animation-play-state:paused!important;transition:none!important}';document.head.appendChild(st)});
  await q.waitForTimeout(100);
  // Measured as rendered: shot A, the same page with every letter made invisible (B), and A again (A2).
  // Pixels that change between A and B are the letters (fill, outline and shadow); B gives what is behind each one.
  // Pixels that change between A and A2 are moving (the factory canvas) and are ignored.
  const A=(await q.screenshot()).toString('base64');
  const hid=await q.addStyleTag({content:'*,*::before,*::after{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;-webkit-text-stroke:0!important}'});
  await q.waitForTimeout(50);const B=(await q.screenshot()).toString('base64');
  await hid.evaluate(e=>e.remove());await q.waitForTimeout(50);const A2=(await q.screenshot()).toString('base64');
  const fails=await q.evaluate(async([A,B,A2])=>{
   const load=async s=>{const img=new Image();img.src='data:image/png;base64,'+s;await img.decode();const cv=document.createElement('canvas');cv.width=img.width;cv.height=img.height;const g=cv.getContext('2d');g.drawImage(img,0,0);return g.getImageData(0,0,cv.width,cv.height)};
   const a=await load(A),bb=await load(B),a2=await load(A2),W=a.width,H=a.height;
   const lin=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4};const lum=(d,i)=>.2126*lin(d[i])+.7152*lin(d[i+1])+.0722*lin(d[i+2]);
   const out=[];const seen=new Set();
   const walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;
   while(n=walk.nextNode()){const t=n.textContent.trim();if(t.length<2)continue;const el=n.parentElement;if(!el||seen.has(el))continue;seen.add(el);
    const r=el.getBoundingClientRect();if(!r.width||!r.height||r.bottom<0||r.top>innerHeight||el.closest('[hidden],[aria-hidden=true],svg,canvas'))continue;
    {const h=document.elementFromPoint(Math.min(innerWidth-1,Math.max(0,r.left+Math.min(r.width/2,20))),Math.min(innerHeight-1,Math.max(0,r.top+r.height/2)));if(!h||!(el.contains(h)||h.contains(el)||h.closest('button,label')===el.closest('button,label')))continue}
    const cs=getComputedStyle(el);if(cs.visibility=='hidden'||+cs.opacity<.2)continue;
    // text a scroller has pushed partly out of view (faded on purpose) is not checked
    {let clip=false;for(let p=el.parentElement;p&&p!=document.body;p=p.parentElement){const o=getComputedStyle(p);if(/(auto|scroll|hidden)/.test(o.overflowX+o.overflowY)){const pr=p.getBoundingClientRect();if(r.left<pr.left-1||r.right>pr.right+1){clip=true;break}}}if(clip)continue}
    // only this element's own text boxes, not icons or children
    const rg=document.createRange();const crs=[];for(const c of el.childNodes)if(c.nodeType==3&&c.textContent.trim()){rg.selectNodeContents(c);crs.push(...rg.getClientRects())}
    const sc=devicePixelRatio||1,vals=[],ls=[];
    for(const rc of crs){const x0=Math.max(0,Math.floor((rc.left-1)*sc)),y0=Math.max(0,Math.floor((rc.top-1)*sc)),x1=Math.min(W,Math.ceil((rc.right+1)*sc)),y1=Math.min(H,Math.ceil((rc.bottom+1)*sc));
     for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const i=(y*W+x)*4,d=a.data,e=bb.data,f=a2.data;
      if(Math.abs(d[i]-f[i])+Math.abs(d[i+1]-f[i+1])+Math.abs(d[i+2]-f[i+2])>12)continue;
      if(Math.abs(d[i]-e[i])+Math.abs(d[i+1]-e[i+1])+Math.abs(d[i+2]-e[i+2])<40)continue;
      const L1=lum(d,i),L2=lum(e,i);ls.push(L1);vals.push((Math.max(L1,L2)+.05)/(Math.min(L1,L2)+.05))}}
    if(vals.length<30)continue;vals.sort((x,y)=>x-y);let cr=vals[Math.floor(vals.length*.95)];
    // outlined text: the letter is read against its own outline, so also measure letter core against outline
    if(cs.textShadow!='none'){ls.sort((x,y)=>x-y);const hi=ls[Math.floor(ls.length*.95)],lo=ls[Math.floor(ls.length*.05)];cr=Math.max(cr,(hi+.05)/(lo+.05))}
    const px=parseFloat(cs.fontSize),bold=+cs.fontWeight>=600,large=px>=18||(px>=14&&bold);
    const need=large?3:4.5,minpx=t.length<=12?10:11;
    if(cr<need||px<minpx)out.push({t:t.slice(0,40),px,cr:+cr.toFixed(2),need,sel:el.tagName.toLowerCase()+(el.id?'#'+el.id:'')+(el.className&&typeof el.className=='string'?'.'+el.className.split(' ')[0]:'')})}
   return out},[A,B,A2]);
  rep[F]=fails;bad+=fails.length;await q.close()}
 const agg={};for(const [F,fs] of Object.entries(rep))for(const f of fs){const k=f.sel+' «'+f.t+'»';(agg[k]=agg[k]||{n:0,ex:f,facs:[]}).n++;agg[k].facs.push(F+':'+f.cr+'/'+f.px+'px')}
 for(const [k,v] of Object.entries(agg).sort((a,b)=>b[1].n-a[1].n))console.log(String(v.n).padStart(3),k,'need',v.ex.need,'·',v.facs.slice(0,4).join(' '));
 console.log('TOTAL',bad,'failures across',ids.length,'factions');await b.close();process.exit(bad?1:0)})();
