// V14.2 — scanneur : relance automatique si la caméra s'arrête, jeton d'ouverture, garde anti double ouverture.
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
const origin = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLU_CHROME || '/usr/bin/google-chrome', args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });

let passed = 0;
const ok = (m) => { passed++; console.log('OK ' + m); };
const jsErrors = [];

async function open(pagePath, width, height) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, permissions: ['camera'] });
  await ctx.addInitScript(() => {
    localStorage.setItem('plu_user_name', 'Max');
    const st = window.__cam = { calls: 0, streams: [], mode: 'blanc', code: '9999999999994', mod: 3, delay: 0, fail: null };
    const L = ['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
    const G = ['0100111','0110011','0011011','0100001','0011101','0111001','0000101','0010001','0001001','0010111'];
    const R = ['1110010','1100110','1101100','1000010','1011100','1001110','1010000','1000100','1001000','1110100'];
    const P = ['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];
    function bits(code) {
      let b = '101';
      for (let i = 1; i <= 6; i++) b += (P[+code[0]][i - 1] === 'L' ? L : G)[+code[i]];
      b += '01010';
      for (let i = 7; i < 13; i++) b += R[+code[i]];
      return b + '101';
    }
    const md = navigator.mediaDevices;
    md.getUserMedia = async () => {
      st.calls++;
      if (st.delay) await new Promise(r => setTimeout(r, st.delay));
      if (st.fail) throw new DOMException('caméra indisponible', st.fail);
      const cv = document.createElement('canvas'); cv.width = 1280; cv.height = 720;
      const cx = cv.getContext('2d');
      let n = 0;
      const draw = () => {
        n++;
        cx.fillStyle = st.mode === 'black' ? '#000' : '#fff';
        cx.fillRect(0, 0, 1280, 720);
        if (st.mode === 'barcode') {
          const b = bits(st.code); const mod = st.mod; const x0 = 640 - b.length * mod / 2;
          cx.fillStyle = '#000';
          for (let i = 0; i < b.length; i++) if (b[i] === '1') cx.fillRect(x0 + i * mod, 240, mod, 240);
        }
        if (st.mode !== 'black') { cx.fillStyle = '#888'; cx.fillRect((n * 7) % 1200, 20, 30, 10); }
      };
      draw();
      const iv = setInterval(draw, 66);
      const s = cv.captureStream(15);
      const t = s.getVideoTracks()[0];
      const os = t.stop.bind(t);
      t.stop = () => { clearInterval(iv); os(); };
      st.streams.push(s);
      return s;
    };
  });
  // Le catalogue complet est servi localement ; on bloque GitHub pour ne rien écrire ni dépendre du réseau.
  await ctx.route(/api\.github\.com|raw\.githubusercontent\.com/, r => r.fulfill({ status: 404, body: '' }));
  const page = await ctx.newPage();
  page.on('pageerror', e => jsErrors.push(pagePath + ' ' + String(e)));
  await page.goto(origin + '/' + pagePath, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.SobeysUI && typeof SobeysUI.ouvrirScanneur === 'function', null, { timeout: 20000 });
  await page.waitForTimeout(1500);
  return { ctx, page };
}

const info = (page) => page.evaluate(() => {
  const v = document.getElementById('sobScanVideo');
  const t = v.srcObject && v.srcObject.getVideoTracks ? v.srcObject.getVideoTracks()[0] : null;
  const rb = document.getElementById('sobScanRetryB');
  const m = document.getElementById('sobAssocModal');
  let lum = null;
  if (v.videoWidth && t) {
    const c = document.createElement('canvas'); c.width = 32; c.height = 18;
    const x = c.getContext('2d'); x.drawImage(v, 0, 0, 32, 18);
    const d = x.getImageData(0, 0, 32, 18).data; let s = 0;
    for (let i = 0; i < d.length; i += 4) s += (d[i] + d[i + 1] + d[i + 2]) / 3;
    lum = Math.round(s / (d.length / 4));
  }
  return {
    hidden: document.getElementById('sobScan').hidden,
    msg: document.getElementById('sobScanMsg').textContent,
    track: t ? t.readyState : null,
    lum,
    retry: rb ? !rb.hidden : false,
    photo: !document.getElementById('sobScanPhotoB').hidden,
    live: window.__cam.streams.filter(s => s.getVideoTracks()[0].readyState === 'live').length,
    gum: window.__cam.calls,
    assoc: !!m && !m.hidden,
    q: document.getElementById('q').value,
    screens: [...document.querySelectorAll('.screen.active')].map(e => e.id).join(','),
  };
});
const stopLive = (page) => page.evaluate(() => { window.__cam.streams.filter(s => s.getVideoTracks()[0].readyState === 'live').forEach(s => s.getVideoTracks().forEach(t => t.stop())); });
const wait = (page, ms) => page.waitForTimeout(ms);

async function suite(pagePath, width) {
  const label = pagePath + ' ' + width + 'px';
  const { ctx, page } = await open(pagePath, width, width < 500 ? 844 : 390);
  const title = await page.title();
  assert.match(title, /Version 14\.2/, label + ' titre ' + title);
  ok(label + ' version 14.2');

  // 1. piste coupée pendant le scan → relance automatique, aperçu vivant
  await page.click('#scanB'); await wait(page, 1500);
  let s = await info(page);
  assert.equal(s.hidden, false); assert.equal(s.track, 'live'); assert.equal(s.live, 1);
  await stopLive(page);
  await wait(page, 2500);
  s = await info(page);
  assert.equal(s.hidden, false, label + ' scanneur reste ouvert');
  assert.equal(s.track, 'live', label + ' piste relancée');
  assert.ok(s.lum > 200, label + ' aperçu vivant ' + s.lum);
  assert.equal(s.live, 1);
  assert.equal(s.gum, 2);
  assert.match(s.msg, /^Place le code-barres/);
  ok(label + ' piste coupée → caméra relancée, aperçu vivant');

  // 2. relances en échec → message + Réessayer
  await page.evaluate(() => { window.__cam.fail = 'NotReadableError'; });
  await stopLive(page);
  await wait(page, 5000);
  s = await info(page);
  assert.equal(s.msg, 'La caméra s\'est arrêtée.');
  assert.equal(s.retry, true);
  assert.equal(s.photo, true);
  assert.equal(s.live, 0);
  const gumFail = s.gum;
  await wait(page, 2500);
  s = await info(page);
  assert.equal(s.gum, gumFail, label + ' pas de relance infinie');
  await page.evaluate(() => { window.__cam.fail = null; });
  await page.click('#sobScanRetryB'); await wait(page, 1500);
  s = await info(page);
  assert.equal(s.track, 'live'); assert.equal(s.retry, false); assert.equal(s.photo, false); assert.equal(s.live, 1);
  assert.match(s.msg, /^Place le code-barres/);
  ok(label + ' échec des relances → « La caméra s\'est arrêtée. » + Réessayer fonctionne');

  await page.click('#sobScanAnnulerB'); await wait(page, 400);
  s = await info(page);
  assert.equal(s.hidden, true); assert.equal(s.live, 0, label + ' 0 piste après fermeture');
  ok(label + ' après Annuler : 0 piste active');

  // 3. Annuler pendant une demande getUserMedia en attente
  await page.evaluate(() => { window.__cam.delay = 2000; });
  await page.click('#scanB'); await wait(page, 400);
  await page.click('#sobScanAnnulerB'); await wait(page, 3000);
  s = await info(page);
  assert.equal(s.hidden, true); assert.equal(s.live, 0, label + ' flux tardif arrêté');
  await page.evaluate(() => { window.__cam.delay = 0; });
  ok(label + ' Annuler pendant l\'attente caméra → aucun flux actif');

  // 3b. Annuler pendant l'attente puis rouvrir avant la réponse : le flux tardif ne remplace pas le nouveau
  await page.evaluate(() => { window.__cam.delay = 2500; });
  await page.click('#scanB'); await wait(page, 300);
  await page.click('#sobScanAnnulerB'); await wait(page, 200);
  await page.evaluate(() => { window.__cam.delay = 200; });
  await page.click('#scanB'); await wait(page, 4000);
  s = await info(page);
  assert.equal(s.hidden, false); assert.equal(s.track, 'live'); assert.equal(s.live, 1, label + ' un seul flux après demande tardive');
  await page.evaluate(() => { window.__cam.delay = 0; });
  await page.click('#sobScanAnnulerB'); await wait(page, 300);
  assert.equal((await info(page)).live, 0);
  ok(label + ' demande tardive ignorée, un seul flux');

  // 4. double ouverture
  await page.evaluate(() => { const b = document.getElementById('scanB'); b.click(); b.click(); });
  await wait(page, 1200);
  s = await info(page);
  assert.equal(s.hidden, false); assert.equal(s.live, 1, label + ' double ouverture = un flux');
  await page.click('#sobScanAnnulerB'); await wait(page, 300);
  assert.equal((await info(page)).live, 0);
  ok(label + ' double ouverture → un seul flux actif, 0 après fermeture');

  // 5. arrière-plan / retour avec piste coupée
  await page.click('#scanB'); await wait(page, 1200);
  await stopLive(page);
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  await wait(page, 1500);
  s = await info(page);
  assert.equal(s.track, 'ended', label + ' pas de relance en arrière-plan');
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
  await wait(page, 2000);
  s = await info(page);
  assert.equal(s.track, 'live'); assert.equal(s.live, 1); assert.ok(s.lum > 200);
  // reprise APK
  await stopLive(page);
  await page.evaluate(() => { window.__v63Pause && window.__v63Pause(); });
  await wait(page, 300);
  await page.evaluate(() => { window.__v63Reprise && window.__v63Reprise(); });
  await wait(page, 2000);
  s = await info(page);
  assert.equal(s.track, 'live'); assert.equal(s.live, 1);
  await page.click('#sobScanAnnulerB'); await wait(page, 300);
  assert.equal((await info(page)).live, 0);
  ok(label + ' retour visible / reprise APK → caméra relancée');

  // 6. scène noire (obscurité) : pas de fausse relance
  await page.evaluate(() => { window.__cam.mode = 'black'; });
  await page.click('#scanB'); await wait(page, 6500);
  s = await info(page);
  assert.equal(s.gum > 0, true);
  const gumDark = s.gum;
  assert.equal(s.track, 'live'); assert.equal(s.live, 1);
  await page.click('#sobScanAnnulerB'); await wait(page, 300);
  await page.evaluate(() => { window.__cam.mode = 'blanc'; });
  ok(label + ' image noire mais piste active → aucune relance inutile (' + gumDark + ' demandes)');

  // 7. code connu → fiche produit
  await page.setViewportSize({ width: 844, height: 390 });
  await page.evaluate(() => { window.__cam.mode = 'barcode'; window.__cam.code = '0033383004471'; });
  await page.click('#scanB'); await wait(page, 3000);
  s = await info(page);
  assert.equal(s.hidden, true); assert.equal(s.screens, 'd'); assert.equal(s.q, '033383004471'); assert.equal(s.live, 0);
  ok(label + ' code connu → fiche produit');
  await ctx.close();
}

async function unknown(pagePath) {
  const { ctx, page } = await open(pagePath, 844, 390);
  await page.evaluate(() => { window.__cam.mode = 'barcode'; window.__cam.code = '9999999999994'; });
  await page.click('#scanB'); await wait(page, 3000);
  let s = await info(page);
  assert.equal(s.assoc, true, pagePath + ' fenêtre code non reconnu');
  await page.evaluate(() => { window.__cam.mode = 'blanc'; });
  await page.click('#sobAssocRescanB'); await wait(page, 800);
  s = await info(page);
  assert.equal(s.hidden, false); assert.equal(s.track, 'live'); assert.equal(s.live, 1);
  await page.evaluate(() => { window.__cam.mode = 'barcode'; });
  await wait(page, 2500);
  s = await info(page);
  assert.equal(s.assoc, true, pagePath + ' re-scan relit le code');
  assert.equal(s.live, 0);
  ok(pagePath + ' code inconnu → fenêtre d\'association → Re-scanner');
  await ctx.close();
}

async function photoFallback(pagePath) {
  const { ctx, page } = await open(pagePath, 390, 844);
  await page.evaluate(() => { navigator.mediaDevices.getUserMedia = undefined; });
  await page.click('#scanB'); await wait(page, 800);
  const s = await info(page);
  assert.equal(s.hidden, false);
  assert.equal(s.photo, true, pagePath + ' bouton photo proposé');
  assert.match(s.msg, /Impossible d'ouvrir la caméra/);
  assert.equal(s.retry, false);
  ok(pagePath + ' sans getUserMedia → choix photo toujours proposé');
  await ctx.close();
}

for (const pagePath of ['IGA_PLU.html', 'test-sobeys/index.html']) {
  for (const width of [390, 360, 412]) await suite(pagePath, width);
  await unknown(pagePath);
  await photoFallback(pagePath);
}
assert.equal(jsErrors.length, 0, 'erreurs JS : ' + jsErrors.join(' | '));
ok('0 erreur JS');
console.log('ALL V14.2 CHECKS PASSED (' + passed + ')');
await browser.close();
server.close();
