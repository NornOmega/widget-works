// What is on each screen, counted from the live page on a phone: the raw numbers behind the tells audit and the screen budgets.
// For each view: words and numbers you can see, things you can press, and how the surfaces are made
// (drawn images and SVG vs CSS gradients, pills, shadows, decorative borders).
// Usage: node audit.js [www dir] [save.json]   prints a table and writes audit.json next to this file
const {chromium,devices}=require('playwright');const fs=require('fs'),path=require('path');
const WWW=process.argv[2]||path.resolve(__dirname,'../../www'),SAVE=process.argv[3];
(async()=>{const b=await chromium.launch();const c=await b.newContext({...devices['iPhone 13']});const q=await c.newPage();
 await q.route('http://ww.test/**',r=>{const p=new URL(r.request().url()).pathname;r.fulfill({path:WWW+(p=='/'?'/index.html':p)})});
 await q.route(/firebase|googlesyndication/,r=>r.abort());
 let S;if(SAVE){S=JSON.parse(fs.readFileSync(SAVE));const d=Date.now()-60e3-S.t;const mv=o=>{for(const k in o){const v=o[k];if(typeof v=='number'&&v>1.6e12&&v<2.2e12)o[k]=v+d;else if(v&&typeof v=='object')mv(v)}};mv(S)}
 else{const own=Array(50).fill(0);[30,26,22,14,9,6,3,1].forEach((v,k)=>own[k]=v);const d=new Date(),tk=d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate();
  S={c:5e7,life:5e9,pat:2,own,up:[],t:Date.now(),lvl:14,spins:1,fac:'brass',facU:29,story:{ch:5,intro:1,tut:9,name:'Moonlit Magpie Manufactory'},econ:2,econ3:1,econ4:1,dist:2,
   seen:['start','ord','fac','crate','wheel','daily','res','rar','rush','lg','stk','fever','syn','zing','trade','col','idea'],disc:5,daily:{last:tk,n:3,shown:tk},st:{play:4000}}}
 await q.addInitScript(sv=>{if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('widgetworks',sv)}},JSON.stringify(S));
 await q.goto('http://ww.test/');await q.waitForTimeout(2500);
 const calm=()=>q.evaluate(()=>{document.getElementById('modal').hidden=true;const t=document.getElementById('tip');if(t)t.hidden=true;document.querySelectorAll('#toasts>*').forEach(e=>e.remove())});
 const count=name=>q.evaluate(name=>{const W=innerWidth,H=innerHeight;
  const onScreen=e=>{const r=e.getBoundingClientRect();if(r.width<2||r.height<2||r.bottom<0||r.top>H||r.right<0||r.left>W)return false;const s=getComputedStyle(e);return s.visibility!='hidden'&&s.display!='none'&&+s.opacity>.05};
  const scope=document.getElementById('modal')&&!document.getElementById('modal').hidden?document.getElementById('modal'):document.body;
  const els=[...scope.querySelectorAll('*')].filter(onScreen);
  let words=0,nums=0;const tw=document.createTreeWalker(scope,NodeFilter.SHOW_TEXT);let n;
  while(n=tw.nextNode()){const p=n.parentElement;if(!p||!onScreen(p))continue;const t=n.textContent.trim();if(!t)continue;
   for(const w of t.split(/\s+/)){if(/\d/.test(w))nums++;else if(/[A-Za-z]/.test(w))words++}}
  const press=els.filter(e=>e.matches('button,a,[role=button],input,select,.row,.sw,[data-t],[data-g]')).length;
  let grad=0,pill=0,shadow=0,deco=0,ring=0;
  for(const e of els){const s=getComputedStyle(e);if(/gradient/.test(s.backgroundImage))grad++;
   const r=parseFloat(s.borderTopLeftRadius);if(r>=e.getBoundingClientRect().height/2-1&&r>6)pill++;
   if(s.boxShadow!='none')shadow++;if(/inset/.test(s.boxShadow))ring++;
   for(const ps of ['::before','::after']){const p=getComputedStyle(e,ps);if(p.content&&p.content!='none'&&p.content!='normal'&&(/gradient|url/.test(p.backgroundImage)||p.content.length<=3))deco++}}
  const svg=els.filter(e=>e.tagName=='svg').length,img=els.filter(e=>e.tagName=='IMG').length,cv=els.filter(e=>e.tagName=='CANVAS').length;
  const fonts=new Set(els.map(e=>getComputedStyle(e).fontSize+' '+getComputedStyle(e).fontWeight));
  return {view:name,words,numbers:nums,press,elements:els.length,gradients:grad,pills:pill,shadows:shadow,rings:ring,decorations:deco,svg,img,canvas:cv,textStyles:fonts.size}},name);
 const R=[];await calm();await q.waitForTimeout(400);R.push(await count('main (Build)'));
 for(const [t,nm] of [['r','Boost'],['l','Rivals'],['c','Collection'],['a','Districts']]){await q.evaluate(t=>{const b=document.querySelector(`.tabs [data-g] , .subnav [data-t="${t}"]`);if(typeof goTab=='function')goTab(t)},t);await q.waitForTimeout(700);await calm();R.push(await count(nm))}
 await q.evaluate(()=>goTab('m'));await q.waitForTimeout(500);
 await q.evaluate(()=>{const r=document.querySelector('#shop .row .sw');r&&r.click()});await q.waitForTimeout(800);R.push(await count('machine card (window)'));
 await calm();await q.evaluate(()=>{const s=document.getElementById('storyb');s&&s.click()});await q.waitForTimeout(1000);R.push(await count('journal (window)'));
 console.table(R);fs.writeFileSync(path.join(__dirname,'audit.json'),JSON.stringify(R,null,1));await b.close()})();
