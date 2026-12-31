
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const candidate = path.resolve(here, '..');
const REPO = path.resolve(process.env.PLU_REPO || (fs.existsSync(path.join(candidate, 'IGA_PLU.html')) ? candidate : '/workspace/v120-release/repo'));
const OVERRIDE = process.env.PLU_OVERRIDE || '';
const OUT = process.env.PLU_QA_OUT || path.join(os.tmpdir(), 'plu-v135-qa');
fs.mkdirSync(OUT, { recursive: true });
const require = createRequire(import.meta.url);
let chromium;
for (const mod of [
  process.env.PLU_PLAYWRIGHT,
  'playwright',
  'playwright-core',
  '/usr/local/lib/pnpm/5/.pnpm/playwright-core@1.59.1/node_modules/playwright-core',
].filter(Boolean)) {
  try { ({ chromium } = require(mod)); break; } catch {}
}
assert.ok(chromium, 'Playwright est requis');

const MIME = { '.html':'text/html; charset=utf-8', '.js':'application/javascript; charset=utf-8', '.json':'application/json', '.css':'text/css', '.jpg':'image/jpeg', '.png':'image/png', '.svg':'image/svg+xml' };
function localFile(rel) {
  if (OVERRIDE && ['IGA_PLU.html','test-sobeys/index.html'].includes(rel)) return path.join(OVERRIDE, rel);
  return path.join(REPO, rel);
}
const server = http.createServer((req,res)=>{
  let rel = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/+/, '') || 'IGA_PLU.html';
  if (rel.endsWith('/')) rel += 'index.html';
  if (rel === 'favicon.ico') { res.writeHead(204); res.end(); return; }
  const full = localFile(rel);
  if (!full.startsWith(OVERRIDE && OVERRIDE !== '' && ['IGA_PLU.html','test-sobeys/index.html'].includes(rel) ? OVERRIDE : REPO) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404); res.end(); return;
  }
  res.writeHead(200, {'Content-Type':MIME[path.extname(full)] || 'application/octet-stream','Cache-Control':'no-store'});
  fs.createReadStream(full).pipe(res);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({headless:true, executablePath:process.env.PLU_CHROME || '/usr/bin/google-chrome'});
const errors = [];
let passed = 0, intercepted = 0;

async function open(width=390, entry='IGA_PLU.html', mode='web', fake=true) {
  const context = await browser.newContext({viewport:{width,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true,serviceWorkers:'block'});
  await context.route('**/*', async route=>{
    const req=route.request(), url=new URL(req.url());
    if (url.origin===origin && ['GET','HEAD'].includes(req.method())) return route.continue();
    if (!['GET','HEAD'].includes(req.method())) {
      intercepted++;
      return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({content:{sha:'mock'},sha:'mock'})});
    }
    if (url.hostname==='api.github.com') {
      const m=/\/contents\/([^?]+)/.exec(url.pathname);
      const f=m ? localFile(decodeURIComponent(m[1])) : '';
      if(f && fs.existsSync(f) && fs.statSync(f).isFile())
        return route.fulfill({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify({sha:'mock',content:fs.readFileSync(f).toString('base64')})});
      return route.fulfill({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:'{}'});
    }
    if (['raw.githubusercontent.com','maxconsolemaintenance.github.io'].includes(url.hostname)) {
      const parts=url.pathname.split('/').filter(Boolean);
      const rel=url.hostname==='raw.githubusercontent.com' ? parts.slice(3).join('/') : parts.slice(1).join('/');
      const f=localFile(rel);
      if(rel && fs.existsSync(f) && fs.statSync(f).isFile())
        return route.fulfill({status:200,contentType:MIME[path.extname(f)]||'application/octet-stream',headers:{'Access-Control-Allow-Origin':'*'},body:fs.readFileSync(f)});
    }
    return route.abort();
  });
  await context.addInitScript(({mode})=>{
    localStorage.setItem('plu_user_name','Max');
    localStorage.setItem('plu_user_asked','1');
    for(const p of ['sobeystest_']){localStorage.setItem(p+'plu_user_name','Max');localStorage.setItem(p+'plu_user_asked','1');}
    window.__recs=[]; window.__messages=[]; window.__native=[];
    class MockSR {
      constructor(){if(window.__throwConstructor)throw new Error('constructor'); window.__recs.push(this);this.stops=0;this.aborts=0;}
      start(){if(window.__throwStart)throw new Error('start');this.started=true;}
      stop(){this.stops++;}
      abort(){this.aborts++;}
    }
    if(mode==='native'){
      window.AndroidVoice={start:l=>window.__native.push(['start',l]),cancel:()=>window.__native.push(['cancel'])};
    }else{
      const SR=mode==='missing'?undefined:MockSR;
      Object.defineProperty(window,'SpeechRecognition',{configurable:true,writable:true,value:mode==='safari'?undefined:SR});
      Object.defineProperty(window,'webkitSpeechRecognition',{configurable:true,writable:true,value:SR});
    }
    const realSet=window.setTimeout.bind(window), realClear=window.clearTimeout.bind(window);
    window.__voiceTimers=new Map();
    // Track only recognition timers by their callback names, when available.
    window.setTimeout=function(fn,delay,...args){
      const src=typeof fn==='function'?Function.prototype.toString.call(fn):'';
      const tracked=(delay===5000||delay===20000)&&src.includes('expire');
      let id;
      const cb=tracked?function(...a){window.__voiceTimers.delete(id);return fn.apply(this,a);}:fn;
      id=realSet(cb,delay,...args);
      if(tracked)window.__voiceTimers.set(id,delay);
      return id;
    };
    window.clearTimeout=function(id){window.__voiceTimers.delete(id);return realClear(id);};
    const observe=()=>{
      new MutationObserver(records=>{
        for(const r of records){
          const el=r.target.nodeType===1?r.target:r.target.parentElement;
          const toast=el&&el.closest&&el.closest('#voiceToast');
          if(toast&&!toast.hidden&&r.type==='childList'&&toast.textContent)window.__messages.push(toast.textContent);
        }
      }).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden']});
    };
    if(document.documentElement)observe();else document.addEventListener('readystatechange',observe,{once:true});
  },{mode});
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(entry+' '+width+': '+String(e)));
  page.on('dialog',async d=>{errors.push('Dialogue bloquant : '+d.message());await d.dismiss();});
  if(fake)await page.clock.install();
  await page.goto(origin+'/'+entry,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.SobeysUI&&window.V12Tournee&&document.querySelector('#v113Ver')?.textContent==='v13.5');
  await page.waitForTimeout(500);
  if(fake)await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now()+1000)));
  return {context,page};
}

async function state(page){
 return page.evaluate(()=>({
  active:!!voiceActive,
  listening:document.getElementById('micBar').classList.contains('listening'),
  timers:window.__voiceTimers.size,
  count:window.__recs.length,
  message:document.getElementById('voiceToast')&&!document.getElementById('voiceToast').hidden?document.getElementById('voiceToast').textContent:'',
  messages:[...window.__messages],
  focus:document.activeElement&&document.activeElement.id,
  screen:document.querySelector('.screen.active')?.id,
  q:document.getElementById('q').value,
  perte:document.getElementById('perteQ').value
 }));
}
async function check(page,label,fn){
 await fn(await state(page));
 passed++;
 console.log('OK '+label);
}
async function idle(page,label){
 await check(page,label,s=>{assert.equal(s.active,false,label);assert.equal(s.listening,false,label);});
}
async function listening(page,label){
 await check(page,label,s=>{assert.equal(s.active,true,label);assert.equal(s.listening,true,label);});
}
async function emit(page,event,value,index=-1){
 await page.evaluate(({event,value,index})=>{
   const r=index<0?window.__recs.at(-1):window.__recs[index];
   if(event==='result')r.onresult({results:[[{transcript:value||'citron',confidence:1}]]});
   else if(event==='error')r.onerror({error:value});
   else if(r['on'+event])r['on'+event]({type:event});
 },{event,value,index});
}
async function tap(page,id='micBar'){
 await page.locator('#'+id).click();
}
async function clearMessage(page){
 await page.evaluate(()=>{voiceMessage('');window.__messages=[];});
 await page.evaluate(()=>new Promise(r=>queueMicrotask(r)));
 await page.evaluate(()=>{window.__messages=[];});
}
async function home(page){
 await page.evaluate(()=>{
   nav=[{screen:'s'}];applyNav(nav[0]);
   const tab=document.querySelector('#s .mode-tab[data-mode="search"]');
   if(tab&&!tab.classList.contains('on'))tab.click();
   q='';document.getElementById('q').value='';renderMain();
   if(document.activeElement)document.activeElement.blur();
 });
}
async function perte(page){
 await page.evaluate(()=>{
   const entry={screen:'perte',level:'dept'};
   nav=[{screen:'s'},entry];showScreen('perte');renderPerte(entry);syncMicBar();
 });
}
async function detail(page){
 await page.evaluate(()=>{show(P.find(p=>p.p==='4053')||P[0]);});
 await page.locator('#v112FabMicro').waitFor({state:'visible'});
}
async function messageCount(page){
 return page.evaluate(()=>new Promise(resolve=>queueMicrotask(()=>resolve(window.__messages.length))));
}

async function full(width,entry){
 const {context,page}=await open(width,entry);
 const prefix=entry+' '+width+'px : ';
 try{
   await home(page);
   await tap(page);
   await page.clock.runFor(3000);
   await listening(page,prefix+'attente autorisation après 3 s');
   
   await page.clock.runFor(2500);
   assert.equal((await state(page)).active,true);
   await emit(page,'start');await emit(page,'audiostart');
   await page.clock.runFor(3000);
   await emit(page,'result','citron');await emit(page,'end');
   await idle(page,prefix+'résultat tardif accepté après autorisation');
   assert.equal((await state(page)).q,'citron');
   assert.ok(await page.locator('#res .item').count()>0);

   await home(page);
   await tap(page);
   await page.clock.runFor(3000);
   await emit(page,'audiostart');
   await page.clock.runFor(3000);
   await emit(page,'result','banane');await emit(page,'end');
   await idle(page,prefix+'délai de 3 s puis résultat à 6 s');
   assert.equal((await state(page)).q,'banane');

   await home(page);
   await page.evaluate(()=>{window.__messages=[];});
   await tap(page);
   const n=(await state(page)).count;
   await tap(page);
   await page.evaluate(()=>{document.getElementById('v112FabMicro').click();handleMicClick(null);});
   assert.equal((await state(page)).count,n);
   await listening(page,prefix+'clics supplémentaires ignorés');
   assert.deepEqual(await page.evaluate(()=>{const r=window.__recs.at(-1);return [r.continuous,r.lang,r.interimResults];}),[false,'fr-CA',false]);
   await emit(page,'start');
   await page.clock.runFor(1200);
   await emit(page,'result','citron');await emit(page,'end');
   await idle(page,prefix+'résultat normal');
   assert.equal(await messageCount(page),0);

   await tap(page);await emit(page,'start');
   await page.clock.runFor(4999);
   assert.equal((await state(page)).active,true);
   await page.clock.runFor(1);
   await idle(page,prefix+'onstart seul : arrêt à 5 s');
   assert.equal(await page.evaluate(()=>window.__recs.at(-1).stops),1);
   await emit(page,'end');

   await tap(page);await emit(page,'start');
   await page.clock.runFor(1000);await emit(page,'audiostart');
   await page.clock.runFor(4999);
   assert.equal((await state(page)).active,true);
   await emit(page,'audiostart');await emit(page,'start');
   await page.clock.runFor(1);
   await idle(page,prefix+'audiostart : limite fixe de 5 s');
   await emit(page,'end');

   const cases={
     'not-allowed':/Autorisez le microphone.*Safari/,
     'service-not-allowed':/Réglages > Général > Clavier > Dictée/,
     'network':/Internet/,
     'no-speech':/Rien n’a été entendu/,
     'audio-capture':/autre application/,
     'aborted':null,
     'bad-grammar':/La recherche vocale a échoué/
   };
   for(const [code,pattern] of Object.entries(cases)){
     await clearMessage(page);
     await tap(page);await emit(page,'start');
     await emit(page,'error',code);await emit(page,'end');
     await idle(page,prefix+'erreur '+code);
     const msg=(await state(page)).message;
     if(pattern)assert.match(msg,pattern);else assert.equal(msg,'');
     assert.equal(await messageCount(page),pattern?1:0,'nombre de messages '+code);
   }

   await clearMessage(page);
   await tap(page);await emit(page,'start');await emit(page,'end');
   await idle(page,prefix+'fin sans résultat');
   assert.equal(await messageCount(page),1);

   await clearMessage(page);
   await tap(page);
   await page.clock.runFor(19999);
   assert.equal((await state(page)).active,true);
   await page.clock.runFor(1);
   await idle(page,prefix+'sécurité après 20 s sans démarrage');
   assert.match((await state(page)).message,/micro n’a pas démarré/);
   const old=(await state(page)).count-1;

   for(const flag of ['__throwStart','__throwConstructor']){
     await clearMessage(page);
     await page.evaluate(f=>window[f]=true,flag);
     await tap(page);
     await idle(page,prefix+'exception '+flag);
     assert.ok((await state(page)).message);
     await page.evaluate(f=>window[f]=false,flag);
   }

   await home(page);
   await tap(page);
   await emit(page,'result','ancien',old);
   await emit(page,'error','network',old);
   await emit(page,'end',null,old);
   await listening(page,prefix+'ancienne session sans effet sur la nouvelle');
   assert.equal((await state(page)).q,'');
   await emit(page,'start');
   await page.clock.runFor(5000);
   await emit(page,'result','citron');await emit(page,'end');
   assert.equal((await state(page)).q,'citron');
   await idle(page,prefix+'résultat final après arrêt automatique conservé');

   await perte(page);
   await tap(page);await emit(page,'start');await emit(page,'audiostart');
   await emit(page,'result','gala');await emit(page,'end');
   await idle(page,prefix+'recherche vocale Perte');
   assert.equal((await state(page)).perte,'gala');
   assert.equal((await state(page)).screen,'perte');

   await perte(page);
   await tap(page);await emit(page,'start');
   await detail(page);
   await tap(page,'v112FabMicro');
   await check(page,prefix+'micro flottant ignoré pendant écoute',s=>{assert.equal(s.screen,'d');assert.equal(s.active,true);});
   await emit(page,'error','aborted');await emit(page,'end');

   await home(page);await detail(page);
   await tap(page,'v112FabMicro');
   await listening(page,prefix+'micro flottant démarre');
   await emit(page,'start');await emit(page,'result','citron');await emit(page,'end');
   await idle(page,prefix+'micro flottant termine');
   assert.equal((await state(page)).q,'citron');

   await clearMessage(page);
   await tap(page);await emit(page,'error','not-allowed');await emit(page,'end');
   const bounds=await page.locator('#voiceToast').boundingBox();
   assert.ok(bounds&&bounds.x>=0&&bounds.x+bounds.width<=width+1&&bounds.y>=0&&bounds.y+bounds.height<=844);
   await page.screenshot({path:path.join(OUT,(entry.includes('test')?'test-':'officiel-')+width+'-erreur.png')});
   await clearMessage(page);

   // Main usage paths
   await home(page);
   await page.locator('#q').fill('4053');
   await page.locator('#q').dispatchEvent('input');
   if(await page.evaluate(()=>true)) {
     await page.waitForFunction(()=>document.querySelectorAll('#res .item').length>0);
   }
   await page.locator('#res .item').first().click();
   await page.locator('#d').waitFor({state:'visible'});
   assert.match(await page.locator('#d').innerText(),/4053/);
   passed++;console.log('OK '+prefix+'recherche et fiche produit');

   await home(page);
   await page.click('.screen.active .mode-tab[data-mode="tags"]');
   await page.waitForSelector('#sobtags.active');
   await page.click('#v12TourneeTagsBtn');
   await page.waitForSelector('#v12TourneeOverlay:not([hidden])');
   await page.click('#v12TourneeOverlay #v12TourneeClose, #v12TClose');
   await page.waitForSelector('#v12TourneeOverlay',{state:'hidden'});
   await page.click('.screen.active .mode-tab[data-mode="prix"]');
   await page.waitForSelector('#sobprix.active');
   await page.click('#v12TourneePrixBtn');
   await page.waitForSelector('#v12TourneeOverlay:not([hidden])');
   await page.click('#v12TClose');
   passed++;console.log('OK '+prefix+'Tags, Prix changés et Tournée');

   await page.evaluate(()=>openSettings());
   assert.match(await page.title(),/13\.5/);
   assert.match(await page.locator('#v112VersionLigne').textContent(),/13\.5/);
   assert.equal(await page.locator('#v113Ver').textContent(),'v13.5');
   passed++;console.log('OK '+prefix+'versions affichées');
 }catch(e){
   await page.screenshot({path:path.join(OUT,'failure.png')}).catch(()=>{});
   throw e;
 }finally{await context.close();}
}

async function fallback(width,entry){
 const {context,page}=await open(width,entry,'missing');
 try{
   for(const screen of ['s','perte','detail','dVoiceB']){
     await home(page);
     if(screen==='perte')await perte(page);
     if(screen==='detail'||screen==='dVoiceB')await detail(page);
     const id=screen==='dVoiceB'?'dVoiceB':screen==='detail'?'v112FabMicro':'micBar';
     if(screen==='dVoiceB'&&!(await page.locator('#dVoiceB').count()))continue;
     const focused=await page.evaluate(id=>{
       document.getElementById(id).click();
       return document.activeElement&&document.activeElement.id;
     },id);
     const perteVisible=await page.locator('#perteQ').isVisible();
     const expected=screen==='perte'&&perteVisible?'perteQ':'q';
     await check(page,entry+' '+width+'px : repli clavier '+screen,s=>{
       assert.equal(focused,expected,'focus synchrone');
       assert.equal(s.focus,expected);
       assert.equal(s.active,false);
       assert.equal(s.message,'Recherche vocale non offerte par ce navigateur — utilisez le 🎤 du clavier ou Safari/Chrome');
     });
     assert.ok(await page.locator('#'+expected).isVisible());
     await page.keyboard.type('citron');
     assert.equal(await page.locator('#'+expected).inputValue(),'citron');

     await home(page);
     if(screen==='perte')await perte(page);
     if(screen==='detail')await detail(page);
     if(screen!=='dVoiceB'){
       await tap(page,id);
       assert.equal((await state(page)).focus,expected);
     }
   }
   await perte(page);
   await page.evaluate(()=>{
     const style=document.createElement('style');style.id='testVisiblePerte';
     style.textContent='#perte.screen.active{display:block!important}';
     document.head.appendChild(style);
     document.getElementById('micBar').click();
   });
   await check(page,entry+' '+width+'px : repli clavier Perte visible',s=>{
     assert.equal(s.focus,'perteQ');assert.equal(s.screen,'perte');
   });
   await page.evaluate(()=>document.getElementById('testVisiblePerte').remove());
   await home(page);await tap(page);
   await page.screenshot({path:path.join(OUT,(entry.includes('test')?'test-':'officiel-')+width+'-repli.png')});
 }catch(e){
   console.error('État au moment de l’échec',JSON.stringify(await state(page).catch(()=>null)));
   await page.screenshot({path:path.join(OUT,'failure.png')}).catch(()=>{});
   throw e;
 }finally{await context.close();}
}

async function nativeTest(entry){
 const {context,page}=await open(390,entry,'native');
 try{
   await home(page);await tap(page);
   await listening(page,entry+' APK : démarrage natif');
   assert.deepEqual(await page.evaluate(()=>window.__native),[['start','fr-CA']]);
   await page.clock.runFor(1000);
   await page.evaluate(()=>window.__voiceResult('citron'));
   await idle(page,entry+' APK : résultat natif');
   assert.equal((await state(page)).q,'citron');

   await tap(page);
   await page.clock.runFor(5000);
   await idle(page,entry+' APK : limite de 5 s');
   await page.evaluate(()=>window.__voiceResult('banane'));
   assert.equal((await state(page)).q,'banane');

   await clearMessage(page);
   await tap(page);
   await page.evaluate(()=>window.__voiceError('not-allowed'));
   await idle(page,entry+' APK : erreur native');
   assert.match((await state(page)).message,/Applications > PLU IGA/);

   await perte(page);await tap(page);
   await page.evaluate(()=>window.__voiceResult('gala'));
   await idle(page,entry+' APK : Perte');
   assert.equal((await state(page)).perte,'gala');
 }finally{await context.close();}
}

try{
 await full(390,'IGA_PLU.html');
 await full(360,'test-sobeys/index.html');
 await full(412,'IGA_PLU.html');
 await fallback(390,'IGA_PLU.html');
 await fallback(360,'test-sobeys/index.html');
 await nativeTest('IGA_PLU.html');
 await nativeTest('test-sobeys/index.html');

 // Real elapsed time, with Safari's prefixed API.
 const {context,page}=await open(390,'IGA_PLU.html','safari',false);
 try{
   await home(page);await tap(page);
   await page.waitForTimeout(3000);
   await emit(page,'start');await emit(page,'audiostart');
   await page.waitForTimeout(3000);
   await emit(page,'result','citron');await emit(page,'end');
   await idle(page,'temps réel Safari simulé : autorisation 3 s, résultat 6 s');
   assert.equal((await state(page)).q,'citron');
 }finally{await context.close();}
 assert.deepEqual(errors,[],'Erreurs JavaScript ou dialogues inattendus');
 console.log('ALL_V135_QA_PASSED',passed,'contrôles;',intercepted,'écritures externes interceptées');
}finally{
 await browser.close();
 server.close();
}
