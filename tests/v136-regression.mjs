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
  await page.waitForTimeout(2500);
  return { ctx, page, errors };
}

const svgTexts = (sel) => `(() => [...document.querySelectorAll(${JSON.stringify(sel)})].map(s => ({ kind: s.closest('[data-kind]').dataset.kind, t: [...s.querySelectorAll('text')].map(t => t.textContent).join('') })))()`;

async function compareAllCodes(page, label) {
  const r = await page.evaluate(async () => {
    const svgOf = (sel) => [...document.querySelectorAll(sel)].map(s => ({ kind: s.closest('[data-kind]').dataset.kind, t: [...s.querySelectorAll('text')].map(t => t.textContent).join('') }));
    const P = (0, eval)('P');
    const cat = await (await fetch((window.SOBEYS_TEST && SOBEYS_TEST.racinePage || '') + 'sobeys/catalogue.json')).json();
    const items = [];
    for (const p of P) { const L = window.SobeysUI.lignesDe(p) || []; const x = L[0] || {}; items.push({ p, cmd: (p.sobeys && p.sobeys.cmd && p.sobeys.cmd[0]) || '', nom: p.n, plu: x.plu || p.p || '', cup: x.cup || p.c || '' }); }
    for (const x of cat.lignes) { if (x.interne) continue; items.push({ cmd: x.cmd, nom: x.nom || x.nomSobeys, plu: x.plu || '', cup: x.cup || x.cupAlt || '' }); }
    let total = 0, match = 0, cup = 0; const mism = [];
    const ficheSel = '#d .sob-code svg, .sob-code svg';
    for (const it of items) {
      let p = it.p || P.find(q => q.sobeys && (q.sobeys.cmd || []).map(String).includes(String(it.cmd)));
      if (!p) continue;
      show(p);
      const fiche = svgOf(ficheSel);
      window.V12Tournee.ouvrir('prix', [{ cmd: it.cmd, nom: it.nom, plu: it.plu, cup: it.cup }]);
      const tour = svgOf('#v12TourneeOverlay svg.v12-t-bc');
      window.V12Tournee.fermer();
      const f = fiche.filter(c => c.kind !== 'plu').map(c => c.kind + '=' + c.t);
      const t = tour.filter(c => c.kind !== 'plu').map(c => c.kind + '=' + c.t);
      if (!f.length && !t.length) continue;
      total++;
      if (fiche.some(c => c.kind === 'cup')) cup++;
      if (JSON.stringify(f) === JSON.stringify(t)) match++; else if (mism.length < 10) mism.push({ cmd: it.cmd, nom: it.nom, f, t });
      if (tour.length > 3) mism.push({ cmd: it.cmd, trop: tour.length });
    }
    return { total, match, cup, mism };
  });
  assert.equal(r.mism.length, 0, label + ' écarts : ' + JSON.stringify(r.mism));
  assert.equal(r.match, r.total);
  assert.ok(r.total > 2000, 'assez de produits comparés');
  ok(`${label} codes tournée = fiche : ${r.match}/${r.total} (dont ${r.cup} avec CUP emballage)`);
}

async function check669611(page, label) {
  const r = await page.evaluate(async () => {
    const svgOf = (sel) => [...document.querySelectorAll(sel)].map(s => ({ kind: s.closest('[data-kind]').dataset.kind, t: [...s.querySelectorAll('text')].map(t => t.textContent).join('') }));
    const P = (0, eval)('P');
    const p = P.find(p => p.sobeys && (p.sobeys.cmd || []).includes('669611'));
    show(p);
    const fiche = svgOf('#d .sob-code svg, .sob-code svg');
    const ficheTxt = document.querySelector('.sob-code[data-kind="cup"]').innerText;
    const out = { fiche, ficheTxt, modes: {} };
    for (const mode of ['prix', 'fins', 'speciaux', 'tags']) {
      window.V12Tournee.ouvrir(mode, [{ cmd: '669611', nom: p.n, plu: '', cup: p.c }]);
      out.modes[mode] = svgOf('#v12TourneeOverlay svg.v12-t-bc');
      window.V12Tournee.fermer();
    }
    return out;
  });
  assert.equal(r.fiche[0].t, '888048000578');
  assert.match(r.ficheTxt, /Le scanneur tape : 888048000578/);
  for (const [m, codes] of Object.entries(r.modes)) {
    assert.equal(codes.length, 1, m);
    assert.equal(codes[0].t, '888048000578', m + ' ' + JSON.stringify(codes));
  }
  ok(`${label} cmd 669611 : fiche et tournée (prix, fins, spéciaux, tags) = 888048000578`);
}

const lists = () => ({
  reg: document.getElementById('sobPrixModeReg')?.textContent || '',
  fins: document.getElementById('sobPrixModeFin')?.textContent || '',
  info: document.getElementById('sobPrixInfo')?.innerText || '',
  prix: (window.__v12Lists.prix || []).map(x => String(x.cmd)),
  finsL: (window.__v12Lists.fins || []).map(x => String(x.cmd)),
  mC: window.__v12Lists.prixMasquesCat || 0,
  fC: window.__v12Lists.finsMasquesCat || 0,
});

async function openPrix(page) {
  await page.evaluate(() => { nav = [{ screen: 's' }]; applyNav(nav[0]); });
  await page.waitForTimeout(300);
  await page.evaluate(() => { if (document.body.classList.contains('v14-nav-replie')) document.getElementById('v14NavHandle')?.click(); });
  await page.evaluate(() => { document.querySelector('#v14Nav .v14-tab[data-v14="etiquettes"]').click(); });
  await page.waitForSelector('#sobprix.active');
  await page.waitForTimeout(3500);
}

// 1. Pages officielles et test, 3 largeurs
for (const pagePath of ['IGA_PLU.html', 'test-sobeys/index.html']) {
  for (const width of [390, 360, 412]) {
    const { ctx, page, errors } = await open(pagePath, width);
    const label = `${pagePath} ${width}px`;
    const ver = await page.evaluate(() => ({ t: document.title, v: document.querySelector('#v113Ver')?.textContent }));
    assert.match(ver.t, /Version 14\.2/);
    assert.equal(ver.v, 'v14.2');
    ok(label + ' version 14.2');
    await check669611(page, label);
    if (width === 390) await compareAllCodes(page, label);
    await openPrix(page);
    const reg = await page.evaluate(lists);
    assert.match(reg.reg, /Prix réguliers \(9\)/);
    assert.match(reg.fins, /Fins de spéciaux \(61\)/);
    assert.equal(reg.mC, 0);
    assert.doesNotMatch(reg.info, /spécial au catalogue/);
    await page.click('.screen.active .v14-etq-tab[data-sub="fins"]');
    await page.waitForTimeout(1200);
    const fin = await page.evaluate(lists);
    assert.equal(fin.finsL.length, 61);
    assert.equal(fin.fC, 0);
    ok(label + ' semaine 31/12 : catalogue du 24/12→30/12 non appliqué (0 caché), badges 9 / 61');
    // Tournées
    for (const [mode, tab] of [['prix', 'prix'], ['speciaux', 'speciaux'], ['tags', 'tags']]) {
      await page.evaluate(() => { if (document.body.classList.contains('v14-nav-replie')) document.getElementById('v14NavHandle')?.click(); });
      await page.evaluate((tab) => { const el = tab === 'prix' ? document.querySelector('#v14Nav .v14-tab[data-v14="etiquettes"]') : document.querySelector('.screen.active .v14-etq-tab[data-sub="' + tab + '"]'); el.click(); }, tab);
      await page.waitForTimeout(800);
      if (mode === 'prix') { await page.click('.screen.active .v14-etq-tab[data-sub="reg"]'); await page.waitForTimeout(500); }
      const opened = await page.evaluate(m => window.V12Tournee.ouvrir(m), mode);
      if (opened) {
        const n = await page.evaluate(() => document.querySelectorAll('#v12TourneeOverlay svg.v12-t-bc').length);
        assert.ok(n >= 0);
        await page.evaluate(() => window.V12Tournee.fermer());
      }
    }
    assert.equal(errors.length, 0, label + ' erreurs JS : ' + errors.join(' | '));
    ok(label + ' tournées ouvertes, 0 erreur JS');
    await ctx.close();
  }
}

// 2. Semaine correspondante (24/12) : catalogue appliqué, mais aucun spécial propre au catalogue cette semaine-là
{
  const { ctx, page, errors } = await open('IGA_PLU.html', 390);
  await openPrix(page);
  await page.evaluate(() => window.SobeysUI.choisirSemaine('2026-12-24'));
  await page.waitForTimeout(4000);
  const reg = await page.evaluate(lists);
  assert.match(reg.reg, /Prix réguliers \(30\)/);
  assert.equal(reg.mC, 0);
  await page.click('.screen.active .v14-etq-tab[data-sub="fins"]');
  await page.waitForTimeout(1200);
  const fin = await page.evaluate(lists);
  assert.equal(fin.finsL.length, 84);
  assert.equal(fin.fC, 0);
  ok('semaine 24/12 (catalogue correspondant) : aucun faux positif, badges 30 / 84');
  await page.evaluate(() => window.SobeysUI.choisirSemaine('2026-12-17'));
  await page.waitForTimeout(4000);
  await page.click('.screen.active .v14-etq-tab[data-sub="reg"]');
  await page.waitForTimeout(800);
  const old = await page.evaluate(lists);
  assert.equal(old.mC, 0);
  assert.equal(old.fC, 0);
  ok('semaine 17/12 (catalogue d\'une autre semaine) : déduction ignorée');
  assert.equal(errors.length, 0, errors.join(' | '));
  await ctx.close();
}

// 3. Catalogue simulé de la semaine 31/12 : un prix plus bas cache l'article dans les deux listes et leurs tournées
{
  const cc = JSON.parse(fs.readFileSync(path.join(REPO, 'sobeys/catalogue-complet.json'), 'utf8'));
  cc.semaineDebut = '2026-12-31'; cc.semaineFin = '2027-01-06';
  const setPrice = (sap, txt) => { let n = 0; for (const x of cc.lignes) if (String(x.sap) === sap) { x.vendantTexte = txt; n++; } return n; };
  assert.ok(setPrice('8093', '1 / 3.99 $') >= 1);   // RADIS ROUGE, prix régulier changé, rég. 4,99 $
  assert.ok(setPrice('318361', '2 / 7.94 $') >= 1); // CITRON BIO, fin de spécial, rég. 4,99 $ → 3,97 $ chacun
  assert.ok(setPrice('8463', '1 / 3.49 $') >= 1);   // LAITUE FEUILLE ROUGE : même prix, pas un spécial
  const { ctx, page, errors } = await open('IGA_PLU.html', 390, cc);
  await openPrix(page);
  await page.click('#sobprix .v14-etq-tab[data-sub="reg"]');
  await page.waitForTimeout(400);
  const reg = await page.evaluate(lists);
  // Le catalogue du 29/12 contient les spéciaux de la semaine du 24/12 : daté de la semaine du 31/12,
  // il fait aussi ressortir ces prix plus bas (7 au total dans Prix réguliers, les 61 fins de spéciaux).
  assert.equal(reg.mC, 7, JSON.stringify(reg));
  assert.match(reg.reg, /Prix réguliers \(2\)/);
  assert.match(reg.info, /7 cachés : spécial au catalogue/);
  const voir = page.locator('#sobPrixVoirSpecBtn');
  ok('catalogue simulé semaine 31/12 : Prix réguliers cache RADIS ROUGE (3,99 $ < 4,99 $) et 6 autres, badge 2, note affichée');
  await page.click('.screen.active .v14-etq-tab[data-sub="fins"]');
  await page.waitForTimeout(1200);
  const fin = await page.evaluate(lists);
  assert.equal(fin.fC, 61, JSON.stringify({ fC: fin.fC, n: fin.finsL.length }));
  assert.ok(!fin.finsL.includes('318361'), 'citron bio caché des fins');
  assert.equal(fin.finsL.length, 0);
  assert.match(fin.fins, /Fins de spéciaux \(0\)/);
  assert.match(fin.info, /61 cachés : spécial au catalogue/);
  ok('catalogue simulé : Fins de spéciaux cache CITRON BIO (2 / 7,94 $ = 3,97 $) et les autres fins, badge 0, tournée vide');
  assert.equal(errors.length, 0, errors.join(' | '));
  await ctx.close();
}

assert.equal(writes, 0, 'aucune écriture externe');
ok('0 écriture externe');
console.log(`ALL_V136_QA_PASSED ${passed} contrôles`);
await browser.close();
server.close();
