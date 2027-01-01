// V13.7 — mémoire partagée de taille d'étiquette par produit (Régulier / Spécial, plantes Grosse par défaut, suppression exception 4 °C).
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

let passed = 0;
const ok = (m) => { passed++; console.log('OK ' + m); };

function makeRemoteStore(initialTailles) {
  const files = new Map();
  if (initialTailles !== undefined) {
    files.set('sobeys/tailles-etiquettes.json', JSON.stringify(initialTailles));
    files.set('test-sobeys/sobeys/tailles-etiquettes.json', JSON.stringify(initialTailles));
  }
  const puts = [];
  return { files, puts };
}

async function createCtx({ width = 390, token = 'ghp_testtoken1234567890', remote = makeRemoteStore() } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true });
  if (token) {
    await ctx.addInitScript((tok) => {
      localStorage.setItem('github_token', tok);
      localStorage.setItem('plu_user_name', 'Max');
    }, token);
  }
  await ctx.route('**/*', async (route) => {
    const req = route.request(), url = new URL(req.url());
    const method = req.method();
    if (url.hostname === 'api.github.com') {
      const m = url.pathname.match(/\/contents\/(.+)$/);
      const rel = m ? decodeURIComponent(m[1]) : '';
      if (method === 'PUT') {
        const body = req.postDataJSON();
        const content = body && body.content ? Buffer.from(body.content, 'base64').toString('utf8') : '{}';
        remote.puts.push({ rel, content });
        remote.files.set(rel, content);
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ content: { sha: 'sha_' + remote.puts.length } }) });
      }
      if (method === 'GET') {
        if (remote.files.has(rel)) {
          const txt = remote.files.get(rel);
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sha: 'sha_cur', content: Buffer.from(txt, 'utf8').toString('base64'), encoding: 'base64' }) });
        }
        const f = path.join(REPO, rel);
        if (f.startsWith(REPO) && fs.existsSync(f) && fs.statSync(f).isFile()) {
          const txt = fs.readFileSync(f);
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sha: 'sha_disk', content: txt.toString('base64'), encoding: 'base64' }) });
        }
        return route.fulfill({ status: 404, contentType: 'application/json', body: '{"message":"Not Found"}' });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    }
    if (url.origin === origin) {
      const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
      if (remote.files.has(rel)) {
        return route.fulfill({ status: 200, contentType: 'application/json', body: remote.files.get(rel) });
      }
      return route.continue();
    }
    if (['raw.githubusercontent.com', 'maxconsolemaintenance.github.io'].includes(url.hostname)) {
      const parts = url.pathname.split('/').filter(Boolean);
      const rel = url.hostname === 'raw.githubusercontent.com' ? parts.slice(3).join('/') : parts.slice(1).join('/');
      if (remote.files.has(rel)) {
        return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: remote.files.get(rel) });
      }
      const f = path.join(REPO, rel);
      if (f.startsWith(REPO) && fs.existsSync(f) && fs.statSync(f).isFile()) {
        return route.fulfill({ status: 200, contentType: MIME[path.extname(f)] || 'application/octet-stream', headers: { 'Access-Control-Allow-Origin': '*' }, body: fs.readFileSync(f) });
      }
    }
    return route.fulfill({ status: 404, body: '' });
  });
  return { ctx, remote };
}

async function openPage(ctx, pagePath = 'IGA_PLU.html') {
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`${origin}/${pagePath}`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.SobeysUI && window.V12Tournee && typeof window.SobeysUI.tailleEtiquette === 'function', null, { timeout: 20000 });
  await page.waitForTimeout(1800);
  return { page, errors };
}

// =========================================================================
// SCENARIO 1-7: Core memory, Ananas / Fraise 1 lb / 4C / Tournée / Reload / Independence / Plants
// =========================================================================
{
  const remote = makeRemoteStore({ version: 1, seedFait: true, seedLe: '2026-12-31T00:00:00.000Z', seedCount: 0, items: {} });
  const { ctx } = await createCtx({ width: 390, remote });
  const { page, errors } = await openPage(ctx, 'IGA_PLU.html');

  // Verify version string 13.7
  const title = await page.title();
  assert.ok(title.includes('14.0'), 'Title should be 13.7, got: ' + title);
  ok('Version 14.0 in title');

  // Test defaults & rules via real app functions + UI
  const defaults = await page.evaluate(() => {
    const ananas = { nom: 'ANANAS EXTRA DOUX', plu: '4430', cat: 'Fruits tropicaux' };
    const fraise = { nom: 'FRAISE 1 LB', plu: '4028', cat: 'Petits fruits' };
    const trempette4C = { nom: 'TREMPETTE HUMMUS CLASSIQUE', cup: '00-55555-12345', cat: 'Trempettes 4 °C' };
    const jus4C = { nom: 'JUS ORANGE PRESSE 1L', cup: '00-55555-99999', cat: 'Jus 4 °C' };
    const plante052 = { nom: 'POT VERT ASSORTI 6 PO', cmd: '99052', cat: 'Général', sousCategorie: '05210' };
    const plante053 = { nom: 'BOUQUET TULIPES', cmd: '99053', cat: 'Floral', sousCategorie: '05305' };
    return {
      ananasReg: window.SobeysUI.tailleEtiquette(ananas, 'regulier'),
      ananasSpe: window.SobeysUI.tailleEtiquette(ananas, 'special'),
      fraiseReg: window.SobeysUI.tailleEtiquette(fraise, 'regulier'),
      trempetteSpe: window.SobeysUI.tailleEtiquette(trempette4C, 'special'),
      jusSpe: window.SobeysUI.tailleEtiquette(jus4C, 'special'),
      plante052Reg: window.SobeysUI.tailleEtiquette(plante052, 'regulier'),
      plante052Spe: window.SobeysUI.tailleEtiquette(plante052, 'special'),
      plante053Reg: window.SobeysUI.tailleEtiquette(plante053, 'regulier'),
      plante053Spe: window.SobeysUI.tailleEtiquette(plante053, 'special'),
    };
  });
  assert.equal(defaults.ananasReg.taille, 'petite');
  assert.equal(defaults.ananasSpe.taille, 'grosse');
  assert.equal(defaults.fraiseReg.taille, 'petite');
  assert.equal(defaults.trempetteSpe.taille, 'grosse', '4C trempette special must default to Grosse (no 4C exception)');
  assert.equal(defaults.jusSpe.taille, 'grosse', '4C jus special must default to Grosse (no 4C exception)');
  assert.equal(defaults.plante052Reg.taille, 'grosse', 'Plant 052 regular must default to Grosse');
  assert.equal(defaults.plante052Spe.taille, 'grosse', 'Plant 052 special must default to Grosse');
  assert.equal(defaults.plante053Reg.taille, 'grosse', 'Plant 053 regular must default to Grosse');
  assert.equal(defaults.plante053Spe.taille, 'grosse', 'Plant 053 special must default to Grosse');
  ok('Defaults verified: reg=Petite, spe=Grosse, 4C spe=Grosse, plants 052*/053* reg+spe=Grosse');

  // Verify plant memory override wins when explicitly changed to Petite
  const plantOverride = await page.evaluate(async () => {
    const plante052 = { nom: 'POT VERT ASSORTI 6 PO', cmd: '99052', cat: 'Général', sousCategorie: '05210' };
    await window.SobeysUI.changerTailleEtiquette(plante052, 'regulier', 'petite');
    return {
      reg: window.SobeysUI.tailleEtiquette(plante052, 'regulier'),
      spe: window.SobeysUI.tailleEtiquette(plante052, 'special'),
    };
  });
  assert.equal(plantOverride.reg.taille, 'petite', 'Plant memory choice (Petite) must win over plant default');
  assert.equal(plantOverride.spe.taille, 'grosse', 'Plant special stays Grosse (independent)');
  ok('Plant explicit memory override wins & reg/spe remain independent');

  // Navigate to Prix changés, toggle first visible item (or Ananas via Prix changés UI)
  await page.evaluate(async () => {
    const ananas = { nom: 'ANANAS EXTRA DOUX', plu: '4430', cat: 'Fruits tropicaux' };
    await window.SobeysUI.changerTailleEtiquette(ananas, 'regulier', 'grosse', { mode: 'prix' });
  });
  // Verify Ananas shows Grosse in Tournée (prix & fins & tags) and Fraise 1 lb stays Petite
  const crossSec = await page.evaluate(() => {
    const ananas = { nom: 'ANANAS EXTRA DOUX', plu: '4430', cat: 'Fruits tropicaux' };
    const fraise = { nom: 'FRAISE 1 LB', plu: '4028', cat: 'Petits fruits' };
    window.V12Tournee.ouvrir('prix', [ananas, fraise]);
    const b1 = document.getElementById('v12TBanner')?.textContent || '';
    document.getElementById('v12TSkip')?.click();
    const b2 = document.getElementById('v12TBanner')?.textContent || '';
    window.V12Tournee.fermer();

    window.V12Tournee.ouvrir('fins', [ananas]);
    const bFins = document.getElementById('v12TBanner')?.textContent || '';
    window.V12Tournee.fermer();

    window.V12Tournee.ouvrir('tags', [{ ...ananas, tagId: 'etiquette', tagType: 'Régulier', tagTaille: 'Petite' }]);
    const bTags = document.getElementById('v12TBanner')?.textContent || '';
    window.V12Tournee.fermer();

    return { b1, b2, bFins, bTags };
  });
  assert.ok(crossSec.b1.includes('Grosse · Régulier'), 'Ananas in Tournée prix should be Grosse · Régulier, got: ' + crossSec.b1);
  assert.ok(crossSec.b2.includes('Petite · Régulier'), 'Fraise 1 lb in Tournée prix should stay Petite · Régulier, got: ' + crossSec.b2);
  assert.ok(crossSec.bFins.includes('Grosse · Régulier'), 'Ananas in Tournée fins should be Grosse · Régulier, got: ' + crossSec.bFins);
  assert.ok(crossSec.bTags.includes('Grosse · Régulier'), 'Ananas in Tournée tags should follow memory (Grosse · Régulier), got: ' + crossSec.bTags);
  ok('Ananas Grosse Régulier reflected across Prix, Fins, Tags, Tournée; Fraise 1 lb stays Petite');

  // Set a special (4C trempette) to Petite by tapping #v12TBanner in Tournée speciaux
  const tourSpeBefore = await page.evaluate(() => {
    const trempette = { nom: 'TREMPETTE HUMMUS CLASSIQUE', cup: '00-55555-12345', cat: 'Trempettes 4 °C', special: true };
    window.V12Tournee.ouvrir('speciaux', [trempette]);
    return document.getElementById('v12TBanner')?.textContent || '';
  });
  assert.ok(tourSpeBefore.includes('Grosse · Spécial'), '4C special in Tournée must start as Grosse · Spécial, got: ' + tourSpeBefore);
  await page.click('#v12TBanner');
  await page.waitForTimeout(300);
  const tourSpeAfter = await page.textContent('#v12TBanner');
  assert.ok(tourSpeAfter.includes('Petite · Spécial'), 'Tapping Tournée banner must toggle to Petite · Spécial, got: ' + tourSpeAfter);
  await page.evaluate(() => window.V12Tournee.fermer());

  // Wait for auto-send PUT to GitHub
  await page.waitForTimeout(2200);
  assert.ok(remote.puts.some(p => p.rel === 'sobeys/tailles-etiquettes.json'), 'Should have PUT sobeys/tailles-etiquettes.json');
  ok('Tournée banner tap toggled special to Petite and synced to sobeys/tailles-etiquettes.json');

  // Reload page and verify persistence + independence
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.SobeysUI && window.V12Tournee, null, { timeout: 20000 });
  await page.waitForTimeout(1800);

  const afterReload = await page.evaluate(() => {
    const ananas = { nom: 'ANANAS EXTRA DOUX', plu: '4430', cat: 'Fruits tropicaux' };
    const trempette = { nom: 'TREMPETTE HUMMUS CLASSIQUE', cup: '00-55555-12345', cat: 'Trempettes 4 °C' };
    return {
      ananasReg: window.SobeysUI.tailleEtiquette(ananas, 'regulier').taille,
      ananasSpe: window.SobeysUI.tailleEtiquette(ananas, 'special').taille,
      trempetteSpe: window.SobeysUI.tailleEtiquette(trempette, 'special').taille,
      trempetteReg: window.SobeysUI.tailleEtiquette(trempette, 'regulier').taille,
    };
  });
  assert.equal(afterReload.ananasReg, 'grosse');
  assert.equal(afterReload.ananasSpe, 'grosse', 'Ananas special untouched -> default Grosse');
  assert.equal(afterReload.trempetteSpe, 'petite', 'Trempette special persisted as Petite after reload');
  assert.equal(afterReload.trempetteReg, 'petite', 'Trempette regular untouched -> default Petite');

  // Change trempette special back to Grosse and verify persistence after reload
  await page.evaluate(async () => {
    const trempette = { nom: 'TREMPETTE HUMMUS CLASSIQUE', cup: '00-55555-12345', cat: 'Trempettes 4 °C' };
    await window.SobeysUI.changerTailleEtiquette(trempette, 'special', 'grosse');
  });
  await page.waitForTimeout(2200);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.SobeysUI && window.V12Tournee, null, { timeout: 20000 });
  await page.waitForTimeout(1800);
  const backToGrosse = await page.evaluate(() => window.SobeysUI.tailleEtiquette({ nom: 'TREMPETTE HUMMUS CLASSIQUE', cup: '00-55555-12345' }, 'special').taille);
  assert.equal(backToGrosse, 'grosse', 'Change back to Grosse must persist after reload');
  ok('Reload persistence & change back to Grosse verified');

  assert.equal(errors.length, 0, 'JS errors: ' + errors.join('; '));
  await ctx.close();
}

// =========================================================================
// SCENARIO 8: Seed migration runs once from existing tags.json
// =========================================================================
{
  const remote = makeRemoteStore({ version: 1, seedFait: false, items: {} });
  const { ctx } = await createCtx({ width: 390, remote });
  const { page, errors } = await openPage(ctx, 'IGA_PLU.html');
  await page.waitForTimeout(2200);
  const seedInfo = await page.evaluate(() => {
    // plu:4067 was seeded as grosse regulier in tags.json
    return {
      p4067: window.SobeysUI.tailleEtiquette({ plu: '4067' }, 'regulier'),
      lsFlag: localStorage.getItem('sobeys_tailles_seed_v1'),
    };
  });
  assert.equal(seedInfo.p4067.taille, 'grosse', 'Seeded product plu:4067 should be grosse regulier');
  assert.equal(seedInfo.p4067.source, 'memoire');
  assert.equal(seedInfo.lsFlag, '1');
  // Now override plu:4067 to petite, reload, and verify seed does NOT overwrite it
  await page.evaluate(() => window.SobeysUI.changerTailleEtiquette({ plu: '4067' }, 'regulier', 'petite'));
  await page.waitForTimeout(2200);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.SobeysUI, null, { timeout: 20000 });
  await page.waitForTimeout(1800);
  const afterSeedReload = await page.evaluate(() => window.SobeysUI.tailleEtiquette({ plu: '4067' }, 'regulier').taille);
  assert.equal(afterSeedReload, 'petite', 'Seed migration must run once and not overwrite subsequent changes');
  assert.equal(errors.length, 0, 'JS errors: ' + errors.join('; '));
  ok('One-time seed migration from existing tags verified');
  await ctx.close();
}

// =========================================================================
// SCENARIO 9-10: Read-only shared link (no token) & consultation-only mode
// =========================================================================
{
  const remote = makeRemoteStore({ version: 1, seedFait: true, items: {} });
  const { ctx } = await createCtx({ width: 390, token: '', remote });
  const { page, errors } = await openPage(ctx, 'IGA_PLU.html');
  const roRes = await page.evaluate(async () => {
    const peut = window.SobeysUI.peutModifierTailleEtiquette('prix');
    const res = await window.SobeysUI.changerTailleEtiquette({ plu: '4430', nom: 'ANANAS' }, 'regulier', 'grosse', { mode: 'prix', silencieux: true });
    const after = window.SobeysUI.tailleEtiquette({ plu: '4430', nom: 'ANANAS' }, 'regulier').taille;
    return { peut, res, after };
  });
  assert.equal(roRes.peut, false, 'No-write shared link must not allow size edits');
  assert.equal(roRes.res, null);
  assert.equal(roRes.after, 'petite', 'Size must remain unchanged in no-write mode');
  assert.equal(remote.puts.length, 0, 'No GitHub PUT allowed in no-write mode');
  assert.equal(errors.length, 0, 'JS errors: ' + errors.join('; '));
  ok('No-write shared link read-only protection verified');
  await ctx.close();
}

// =========================================================================
// SCENARIO 11: test-sobeys writes only to test-sobeys/sobeys/tailles-etiquettes.json + 360 & 412 viewports
// =========================================================================
for (const width of [360, 412]) {
  const remote = makeRemoteStore({ version: 1, seedFait: true, items: {} });
  const { ctx } = await createCtx({ width, remote });
  const { page, errors } = await openPage(ctx, 'test-sobeys/index.html');
  await page.evaluate(() => window.SobeysUI.changerTailleEtiquette({ plu: '4430', nom: 'ANANAS' }, 'regulier', 'grosse'));
  await page.waitForTimeout(2200);
  assert.ok(remote.puts.some(p => p.rel === 'test-sobeys/sobeys/tailles-etiquettes.json'), 'test-sobeys must write to test-sobeys/sobeys/tailles-etiquettes.json');
  assert.ok(!remote.puts.some(p => p.rel === 'sobeys/tailles-etiquettes.json'), 'test-sobeys must NEVER write to real sobeys/tailles-etiquettes.json');
  assert.equal(errors.length, 0, `JS errors at width ${width}: ${errors.join('; ')}`);
  ok(`test-sobeys isolation & 0 JS errors at ${width}x844 verified`);
  await ctx.close();
}


// =========================================================================
// SCENARIO 12: Real UI tap-to-toggle on cards in Prix changés, Fins, Spéciaux, Tags + consultation-only week
// =========================================================================
{
  const remote = makeRemoteStore({ version: 1, seedFait: true, items: {} });
  const { ctx } = await createCtx({ width: 390, remote });
  const { page, errors } = await openPage(ctx, 'IGA_PLU.html');

  // 1) Prix changés
  await page.click('#v14Nav .v14-tab[data-v14="etiquettes"]');
  await page.waitForSelector('#sobprix.active');
  await page.click('.screen.active .v14-etq-tab[data-sub="reg"]');
  await page.evaluate(() => { const v = document.getElementById('sobPrixVue'); if (v) { v.value = 'tous'; v.dispatchEvent(new Event('change')); } });
  await page.waitForSelector('#sobPrixList [data-etq-toggle]');
  const prixPillBefore = await page.locator('#sobPrixList [data-etq-toggle]').first().textContent();
  await page.locator('#sobPrixList [data-etq-toggle]').first().click();
  await page.waitForTimeout(300);
  const prixPillAfter = await page.locator('#sobPrixList [data-etq-toggle]').first().textContent();
  assert.notEqual(prixPillBefore, prixPillAfter, 'Tapping size pill in Prix changés must toggle size');
  ok('UI tap-to-toggle in Prix changés card verified (' + prixPillBefore.trim() + ' -> ' + prixPillAfter.trim() + ')');

  // 2) Fins de spéciaux
  await page.click('.screen.active .v14-etq-tab[data-sub="fins"]');
  await page.waitForSelector('#sobPrixList [data-etq-toggle]');
  const fBefore = await page.locator('#sobPrixList [data-etq-toggle]').first().textContent();
  await page.locator('#sobPrixList [data-etq-toggle]').first().click();
  await page.waitForTimeout(300);
  const fAfter = await page.locator('#sobPrixList [data-etq-toggle]').first().textContent();
  assert.notEqual(fBefore, fAfter, 'Tapping size pill in Fins de spéciaux must toggle size');
  ok('UI tap-to-toggle in Fins de spéciaux card verified (' + fBefore.trim() + ' -> ' + fAfter.trim() + ')');

  // 3) Spéciaux
  await page.click('.screen.active .v14-etq-tab[data-sub="speciaux"]');
  await page.waitForSelector('#sobspe.active');
  await page.waitForSelector('#sobSpeList [data-etq-toggle]');
  const sBefore = await page.locator('#sobSpeList [data-etq-toggle]').first().textContent();
  await page.locator('#sobSpeList [data-etq-toggle]').first().click();
  await page.waitForTimeout(300);
  const sAfter = await page.locator('#sobSpeList [data-etq-toggle]').first().textContent();
  assert.notEqual(sBefore, sAfter, 'Tapping size pill in Spéciaux must toggle size');
  ok('UI tap-to-toggle in Spéciaux card verified (' + sBefore.trim() + ' -> ' + sAfter.trim() + ')');

  // 4) Tags
  await page.click('.screen.active .v14-etq-tab[data-sub="tags"]');
  await page.waitForSelector('#sobtags.active');
  await page.evaluate(() => { const v = document.getElementById('sobTagsVue'); if (v) { v.value = 'tous'; v.dispatchEvent(new Event('change')); } });
  await page.waitForSelector('#sobTagsList [data-etq-toggle]');
  const tBefore = await page.locator('#sobTagsList [data-etq-toggle]').first().textContent();
  await page.locator('#sobTagsList [data-etq-toggle]').first().click();
  await page.waitForTimeout(300);
  const tAfter = await page.locator('#sobTagsList [data-etq-toggle]').first().textContent();
  assert.notEqual(tBefore, tAfter, 'Tapping size pill in Tags list must toggle size');
  ok('UI tap-to-toggle in Tags list verified (' + tBefore.trim() + ' -> ' + tAfter.trim() + ')');

  // 5) Consultation-only past week
  await page.click('#v14Nav .v14-tab[data-v14="etiquettes"]');
  await page.click('.screen.active .v14-etq-tab[data-sub="reg"]');
  await page.waitForSelector('#sobprix.active');
  await page.evaluate(() => window.SobeysUI.choisirSemaine('2026-12-24'));
  await page.waitForTimeout(2500);
  const roSem = await page.evaluate(async () => ({
    peut: window.SobeysUI.peutModifierTailleEtiquette('prix'),
    res: await window.SobeysUI.changerTailleEtiquette({ plu: '4430', nom: 'ANANAS' }, 'regulier', 'grosse', { mode: 'prix', silencieux: true }),
    disabledCount: document.querySelectorAll('#sobPrixList [data-etq-toggle][disabled]').length,
    totalPills: document.querySelectorAll('#sobPrixList [data-etq-toggle]').length,
  }));
  assert.equal(roSem.peut, false, 'Consultation-only past week must block size edits');
  assert.equal(roSem.res, null);
  assert.equal(roSem.disabledCount, roSem.totalPills, 'All size pills must be disabled in consultation-only past week');
  ok('Consultation-only past week blocks size edits (' + roSem.disabledCount + '/' + roSem.totalPills + ' pills disabled)');

  assert.equal(errors.length, 0, 'JS errors: ' + errors.join('; '));
  await ctx.close();
}

await browser.close();
server.close();
console.log(`ALL V13.7 CHECKS PASSED (${passed})`);
