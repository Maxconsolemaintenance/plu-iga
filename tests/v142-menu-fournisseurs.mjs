// V13.6 — codes-barres de la tournée identiques à la fiche + spéciaux du catalogue complet.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('/usr/local/lib/pnpm/5/.pnpm/playwright-core@1.59.1/node_modules/playwright-core');
const REPO = '/workspace/v120-release/repo';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent((req.url || '/').split('?')[0]);
  const rel = u === '/' ? 'IGA_PLU.html' : u.replace(/^\/+/, '');
  const f = path.join(REPO, rel);
  if (!f.startsWith(REPO) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLU_CHROME || '/usr/bin/google-chrome' });
let passed = 0, writes = 0;
const ok = (m) => { passed++; console.log('OK ' + m); };

async function open(pagePath, width, catalogueOverride) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true });
  await ctx.route('**/*', async (route) => {
    const req = route.request(), url = new URL(req.url());
    if (!['GET', 'HEAD'].includes(req.method())) { writes++; return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }); }
    if (url.origin === origin) {
      if (catalogueOverride && url.pathname.endsWith('/sobeys/catalogue-complet.json')) {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(catalogueOverride) });
      }
      return route.continue();
    }
    if (['raw.githubusercontent.com', 'maxconsolemaintenance.github.io'].includes(url.hostname)) {
      const parts = url.pathname.split('/').filter(Boolean);
      const rel = url.hostname === 'raw.githubusercontent.com' ? parts.slice(3).join('/') : parts.slice(1).join('/');
      const f = path.join(REPO, rel);
      if (catalogueOverride && rel.endsWith('sobeys/catalogue-complet.json')) return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(catalogueOverride) });
      if (f.startsWith(REPO) && fs.existsSync(f) && fs.statSync(f).isFile()) return route.fulfill({ status: 200, contentType: MIME[path.extname(f)] || 'application/octet-stream', headers: { 'Access-Control-Allow-Origin': '*' }, body: fs.readFileSync(f) });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`${origin}/${pagePath}`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.SobeysUI && window.V12Tournee, null, { timeout: 20000 });
  await page.waitForTimeout(1500);
  return { ctx, page, errors };
}

const failures = [];
function check(name, cond, detail='') {
  console.log((cond ? 'OK ' : 'FAIL ') + name + (detail ? ' ' + JSON.stringify(detail) : ''));
  if (!cond) failures.push(name);
}
const cat142 = JSON.parse(fs.readFileSync(path.join(REPO,'sobeys/catalogue-complet.json'),'utf8'));
const jobs=[];
for (const width of [360,390,412]) jobs.push(async()=>{
 const label=width+'px';
 const {ctx,page:p,errors}=await open(width===412?'test-sobeys/index.html':'IGA_PLU.html',width);
 p.setDefaultTimeout(8000);
 const state=()=>p.evaluate(()=>{
   const n=document.getElementById('v14Nav'), h=document.getElementById('v14NavHandle');
   const r=n.getBoundingClientRect(), hr=h.getBoundingClientRect();
   return {title:document.title, visible:r.top<innerHeight-20 && getComputedStyle(n).opacity!=='0', collapsed:document.body.classList.contains('v14-nav-replie'), kbd:document.body.classList.contains('v14-kbd-open'), handle:getComputedStyle(h).display!=='none', center:Math.round(hr.left+hr.width/2), width:innerWidth, focus:document.activeElement?.id||'', screen:document.querySelector('.screen.active')?.id, overflow:document.documentElement.scrollWidth>innerWidth};
 });
 const shot=async(name)=>{if(width===390) await p.screenshot({path:'/workspace/v142-captures/'+name+'.png'});};
 const blur=()=>p.evaluate(()=>document.activeElement?.blur());
 const collapse=async()=>{
   await p.evaluate(()=>{document.activeElement?.blur();});
   await p.waitForTimeout(150);
   await p.waitForFunction(()=>document.body.classList.contains('v14-nav-replie'),null,{timeout:7500});
   await p.waitForTimeout(450);
 };
 try {
  await p.evaluate(()=>V14UI.ouvrir('today'));
  await p.waitForTimeout(300);
  await p.locator('#v14Nav .v14-tab[data-v14="search"]').tap();
  await p.waitForTimeout(500);
  let s=await state();
  check(label+' version',/14\.2/.test(s.title),s.title);
  check(label+' recherche focus automatique',s.focus==='q',s);

  for(const [tab,id] of [['search','q'],['today','v14TodayQ'],['inventaire','sobInvQ'],['etiquettes','sobPrixQ']]){
    await blur();
    await p.evaluate(t=>V14UI.ouvrir(t),tab);
    await p.waitForTimeout(350);
    await p.evaluate(id=>document.getElementById(id).focus(),id);
    // Simulate keyboard through visualViewport, as Android does, for half of the cases.
    if(width===360){
      await p.evaluate(()=>{Object.defineProperty(window.visualViewport,'height',{configurable:true,get:()=>460});window.visualViewport.dispatchEvent(new Event('resize'));});
    }else{
      await p.setViewportSize({width,height:460});
    }
    await p.waitForTimeout(450);
    const during=await state();
    if(width===360){
      await p.evaluate(()=>{delete window.visualViewport.height;window.visualViewport.dispatchEvent(new Event('resize'));});
    }else{
      await p.setViewportSize({width,height:844});
    }
    await p.waitForTimeout(450);
    s=await state();
    check(label+' clavier '+tab,during.kbd&&!during.visible&&!s.kbd&&s.visible&&s.focus===id,{during:during.kbd,after:s});
    if(tab==='search') await shot('clavier-ferme-menu');
    await blur();
  }

  await p.evaluate(()=>{V14UI.ouvrir('search');window.scrollTo(0,0);});
  await p.waitForTimeout(400); await blur();
  await p.waitForTimeout(3200);
  await p.evaluate(()=>document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true})));
  await p.waitForTimeout(3200);
  s=await state();
  check(label+' interaction relance 5 secondes',s.visible&&!s.collapsed,s);
  await collapse();
  s=await state();
  check(label+' repli et chevron centré',s.collapsed&&!s.visible&&s.handle&&Math.abs(s.center-width/2)<=2&&!s.overflow,s);
  await p.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
  await p.waitForTimeout(450);
  const bottom=await p.evaluate(()=>{
    const items=[...document.querySelectorAll('#res .item')];
    const last=items[items.length-1].getBoundingClientRect();
    const h=document.getElementById('v14NavHandle').getBoundingClientRect();
    return {lastTop:last.top,lastBottom:last.bottom,handleTop:h.top,pad:getComputedStyle(document.body).paddingBottom};
  });
  check(label+' dernier produit au-dessus du chevron',bottom.lastBottom<=bottom.handleTop+2,bottom);
  await shot('menu-replie-bas');
  await p.evaluate(()=>window.scrollTo(0,0));
  await p.waitForTimeout(250);
  await shot('menu-replie');
  await p.locator('#v14NavHandle').tap();
  await p.waitForTimeout(450);
  s=await state();
  check(label+' chevron ouvre sans changer écran',s.visible&&!s.collapsed&&!s.handle&&s.screen==='s',s);
  await shot('menu-ouvert');

  await collapse();
  await p.locator('#v14NavHandle').tap();
  await p.waitForTimeout(400);
  await p.evaluate(()=>{V14UI.ouvrir('search');const b=document.querySelector('#s .v63-filtres-b');if(b&&b.getAttribute('aria-expanded')!=='true')b.click();});
  await p.waitForTimeout(300);
  await p.selectOption('#v12FournF','Robert Charbonneau');
  await p.waitForTimeout(250);
  await blur();
  await p.waitForTimeout(150);
  const supplier=await p.evaluate(()=>{
    const s=document.getElementById('v12FournF');
    return {value:s.value,label:s.selectedOptions[0]?.textContent,n:document.querySelectorAll('#res .item').length,overflow:document.documentElement.scrollWidth>innerWidth};
  });
  check(label+' Robert Charbonneau',supplier.value==='Robert Charbonneau'&&supplier.n===41&&/\(41\)/.test(supplier.label)&&!supplier.overflow,supplier);
  await shot('charbonneau');

  // Collapsed menu -> product sheet
  await collapse();
  await p.evaluate(()=>{const P=(0,eval)('P');show(P[0]);});
  await p.waitForTimeout(400);
  s=await state();
  const detailBefore=s;
  await p.evaluate(()=>{nav=[{screen:'s'}];applyNav(nav[0]);});
  await p.waitForTimeout(400);await blur();
  s=await state();
  check(label+' retour depuis fiche',detailBefore.visible&&!detailBefore.collapsed&&s.visible&&!s.collapsed,{detail:detailBefore,back:s});
  console.log('INFO '+label+' fiche '+JSON.stringify({detail:detailBefore,back:s}));

  // Collapsed -> scanner
  await p.evaluate(()=>V14UI.ouvrir('today'));
  await p.waitForTimeout(300);
  await collapse();
  await p.evaluate(()=>{document.getElementById('sobScan').hidden=false;});
  await p.waitForTimeout(300);
  const scanHit=await p.evaluate(()=>{const e=document.elementFromPoint(innerWidth/2,innerHeight-14);return !!e?.closest('#sobScan');});
  check(label+' scanneur couvre la poignée',scanHit);
  await p.evaluate(()=>{document.getElementById('sobScan').hidden=true;});
  await p.waitForTimeout(300);
  s=await state();
  check(label+' fermeture scanneur menu récupérable',s.visible&&!s.collapsed,s);
  console.log('INFO '+label+' scan retour '+JSON.stringify(s));

  await p.evaluate(()=>V14UI.ouvrir('etiquettes'));
  await p.waitForTimeout(450);
  s=await state();
  check(label+' changement onglet réaffiche menu',s.visible&&!s.collapsed,s);

  // keyboard while collapsed
  await p.evaluate(()=>V14UI.ouvrir('search'));
  await p.waitForTimeout(350);
  await collapse();
  await p.evaluate(()=>document.getElementById('q').focus());
  await p.setViewportSize({width,height:460});
  await p.waitForTimeout(400);
  const h1=await state();
  await p.setViewportSize({width,height:844});
  await p.waitForTimeout(450);
  s=await state();
  check(label+' replié puis clavier puis fermé',h1.kbd&&!h1.handle&&s.visible&&!s.collapsed,s);
  check(label+' aucune erreur JS',errors.length===0,errors);
 } catch(e) {
   check(label+' exception',false,String(e).slice(0,1000));
 } finally {await ctx.close();}
});
await Promise.all(jobs.map(j=>j()));
await browser.close();server.close();
console.log('SUMMARY',passed,'base checks; failures',failures.length);
process.exit(failures.length?1:0);
