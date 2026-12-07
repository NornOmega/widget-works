// Dumps every story screen (intro, tutorial, letters, decisions, dispatches, guild welcomes, tips, quests) with word counts.
// Usage: node story.js save.json out.json   (a mid-game save, so screens that name rivals or relics can be built)
const {chromium}=require('playwright');const fs=require('fs'),path=require('path');
const WWW=process.env.WWW||path.resolve(__dirname,'../../www');
(async()=>{const b=await chromium.launch();const q=await b.newPage();
 await q.route('http://ww.test/**',r=>{const p=new URL(r.request().url()).pathname;r.fulfill({path:WWW+(p=='/'?'/index.html':p)})});
 await q.route(/fonts\.g|mus\/|firebase|gstatic|googlesyndication/,r=>r.abort());
 await q.addInitScript(sv=>{window.claude={hot:{snapshot:f=>{window.__S=f}}};if(sv&&!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('widgetworks',sv)}},process.argv[2]?fs.readFileSync(process.argv[2],'utf8'):null);
 await q.goto('http://ww.test/');await q.waitForTimeout(1500);
 const d=await q.evaluate(()=>window.__storyDump());fs.writeFileSync(process.argv[3]||'story.json',JSON.stringify(d,null,1));
 console.log(d.length,'screens');await b.close()})();
