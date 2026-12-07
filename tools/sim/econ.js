// Reads every price and rate straight from the game (window.__tables) into a JSON file for econ.py.
// Usage: node econ.js out.json
const {chromium}=require('playwright');const fs=require('fs'),path=require('path');
const WWW=process.env.WWW||path.resolve(__dirname,'../../www');
(async()=>{const b=await chromium.launch();const q=await b.newPage();
 await q.route('http://ww.test/**',r=>{const p=new URL(r.request().url()).pathname;r.fulfill({path:WWW+(p=='/'?'/index.html':p)})});
 await q.route(/fonts\.g|mus\/|firebase|gstatic|googlesyndication/,r=>r.abort());
 await q.goto('http://ww.test/');await q.waitForTimeout(800);
 fs.writeFileSync(process.argv[2]||'econ.json',JSON.stringify(await q.evaluate(()=>window.__tables())));await b.close()})();
