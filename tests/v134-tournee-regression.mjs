import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('/usr/local/lib/pnpm/5/.pnpm/playwright-core@1.59.1/node_modules/playwright-core');

const REPO = '/workspace/v120-release/repo';
const OUT = '/workspace/v134-qa';
fs.mkdirSync(OUT, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  const rel = urlPath === '/' ? 'IGA_PLU.html' : urlPath.replace(/^\/+/, '');
  const full = path.join(REPO, rel);
  if (rel === 'favicon.ico') { res.writeHead(204); res.end(); return; }
  if (!full.startsWith(REPO) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const ext = path.extname(full).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(full).pipe(res);
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}/IGA_PLU.html`;

// Load real tags.json & prix-changes.json to pick real items for migration test
const realTags = JSON.parse(fs.readFileSync(path.join(REPO, 'sobeys/tags.json'), 'utf8'));
const realPrix = JSON.parse(fs.readFileSync(path.join(REPO, 'sobeys/prix-changes.json'), 'utf8'));

// Find an undone etiquette tag, and also create a synthetic future-modified tag in mocked response?
// Better: use real undone etiquette tags from tags.json!
const undoneEtq = [];
for (const [id, item] of Object.entries(realTags.items || {})) {
  for (const a of (item.tags || [])) {
    if (!a.retire && a.tagId === 'etiquette' && !a.fait) {
      const cle = (a.tagId === 'etiquette' ? `etiquette|${a.taille || ''}|${a.type || ''}` : String(a.tagId || '')) + (a.instanceId ? '|' + a.instanceId : '');
      undoneEtq.push({ _id: id, cle, a });
    }
  }
}
assert.ok(undoneEtq.length >= 2, `Expected >= 2 undone etiquette tags in real data, got ${undoneEtq.length}`);
const migTargetTag = undoneEtq[0]; // will be marked with ts > majLe -> MUST migrate
const migSkipTag = undoneEtq[1];   // will be marked with ts < majLe -> MUST NOT migrate

const realPrixLine0 = realPrix.lignes[0];
const realPrixLine1 = realPrix.lignes[1];
assert.ok(realPrixLine0 && realPrixLine1, 'Expected >= 2 prix-changes lines');

const mockedGhPuts = [];
const consoleErrors = [];
const pageErrors = [];

const browser = await chromium.launch({ headless: true, executablePath: '/usr/bin/google-chrome' });
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});

// Mock ALL api.github.com requests so ZERO writes ever touch the real repo!
await context.route('https://api.github.com/**', async (route) => {
  const req = route.request();
  const method = req.method();
  const url = req.url();
  if (method === 'GET') {
    const m = /\/contents\/([^?]+)/.exec(url);
    const filePath = m ? decodeURIComponent(m[1]) : '';
    const local = path.join(REPO, filePath);
    if (filePath && fs.existsSync(local) && !fs.statSync(local).isDirectory()) {
      const content = fs.readFileSync(local).toString('base64');
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sha: 'mocksha123', content }) });
      return;
    }
    await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ message: 'Not Found' }) });
    return;
  }
  if (method === 'PUT') {
    mockedGhPuts.push({ url, body: req.postData() });
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ content: { sha: 'mocksha456' } }) });
    return;
  }
  await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
});

const page = await context.newPage();
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('pageerror', (err) => pageErrors.push(String(err)));

// Seed legacy localStorage BEFORE first load!
const futureTs = Date.now() + 60_000;
const oldTs = Date.parse('2020-01-01T00:00:00Z');
const legacyTagKey1 = 'tag_' + migTargetTag.cle + '_etiquette';
const legacyTagKey2 = 'tag_' + migSkipTag.cle + '_etiquette';
const legacyPrixKey0 = 'prix_' + (realPrixLine0.plu || realPrixLine0.cup || realPrixLine0.cmd);
const legacyPrixKey1 = 'prix_' + (realPrixLine1.plu || realPrixLine1.cup || realPrixLine1.cmd);
const prixDateKey = String(realPrix.dateEffective || '').slice(0, 10);

await page.addInitScript((seed) => {
  if (!localStorage.getItem('__v134_seeded')) {
    localStorage.setItem('__v134_seeded', '1');
    localStorage.setItem('github_token', 'mock_token_for_qa');
    localStorage.setItem('plu_user_name', 'Max');
    localStorage.setItem('v12_tournee_done_tags_2026-12-24', JSON.stringify(seed.tags));
    localStorage.setItem('v12_tournee_done_prix_' + seed.prixDate, JSON.stringify(seed.prix));
  }
}, {
  tags: { [legacyTagKey1]: futureTs, [legacyTagKey2]: oldTs },
  prixDate: prixDateKey,
  prix: { [legacyPrixKey0]: futureTs, [legacyPrixKey1]: oldTs },
});

console.log('1. Loading app and testing legacy migration...');
await page.goto(baseUrl, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.SobeysUI && window.V12Tournee && document.querySelector('#v113Ver')?.textContent === 'v13.4', null, { timeout: 15000 });
// Wait for verifierMeta + migration to finish
await page.waitForFunction(() => { const m = JSON.parse(localStorage.getItem('v134_tournee_migrated') || '{}'); return Object.keys(m).length >= 2; }, null, { timeout: 15000 });

const migResult = await page.evaluate(({ id1, cle1, id2, cle2, sig0, sig1, prixDate }) => {
  return {
    tag1Done: window.SobeysUI.estFaitTag(id1, cle1),
    tag2Done: window.SobeysUI.estFaitTag(id2, cle2),
    prix0Done: !!(window.SobeysUI.etat.prixChanges && window.SobeysUI.etat.prixChanges.faits && window.SobeysUI.etat.prixChanges.faits[sig0] && window.SobeysUI.etat.prixChanges.faits[sig0].fait),
    prix1Done: !!(window.SobeysUI.etat.prixChanges && window.SobeysUI.etat.prixChanges.faits && window.SobeysUI.etat.prixChanges.faits[sig1] && window.SobeysUI.etat.prixChanges.faits[sig1].fait),
    legacyTagGone: localStorage.getItem('v12_tournee_done_tags_2026-12-24') === null,
    legacyPrixGone: localStorage.getItem('v12_tournee_done_prix_' + prixDate) === null,
    migRecord: JSON.parse(localStorage.getItem('v134_tournee_migrated') || '{}'),
  };
}, {
  id1: migTargetTag._id, cle1: migTargetTag.cle,
  id2: migSkipTag._id, cle2: migSkipTag.cle,
  sig0: realPrixLine0.signature, sig1: realPrixLine1.signature,
  prixDate: prixDateKey,
});

console.log('Migration check:', JSON.stringify(migResult));
assert.equal(migResult.tag1Done, true, 'Legacy tag mark (ts > majLe) must be migrated to done');
assert.equal(migResult.tag2Done, false, 'Legacy tag mark (ts < majLe) must NOT mark newer/re-added tag');
assert.equal(migResult.prix0Done, true, 'Legacy prix mark (ts > importeLe) must be migrated to done');
assert.equal(migResult.prix1Done, false, 'Legacy prix mark (ts < importeLe) must NOT mark newer prix import');
assert.equal(migResult.legacyTagGone, true, 'Legacy tag LS key must be removed after successful migration');
assert.equal(migResult.legacyPrixGone, true, 'Legacy prix LS key must be removed after successful migration');

// Test that unchecking a migrated tag persists across reload (legacy never overrides!)
await page.evaluate(({ id1, cle1 }) => window.SobeysUI.cocherFaitTagTournee(id1, cle1, false), { id1: migTargetTag._id, cle1: migTargetTag.cle });
await page.waitForTimeout(300);
await page.reload({ waitUntil: 'networkidle' });
await page.waitForFunction(() => window.SobeysUI && window.V12Tournee, null, { timeout: 15000 });
await page.waitForTimeout(600);
const afterUncheckReload = await page.evaluate(({ id1, cle1 }) => window.SobeysUI.estFaitTag(id1, cle1), { id1: migTargetTag._id, cle1: migTargetTag.cle });
assert.equal(afterUncheckReload, false, 'Unchecking migrated tag must stay unchecked after reload');

// 2. Tags tab UI check: single pill per card, normal button, no clipping at 360/390/412px
console.log('2. Checking Tags tab layout & two-way tour sync...');
await page.click('.screen.active .mode-tab[data-mode="tags"]');
await page.waitForSelector('#sobtags.active');
await page.waitForTimeout(400);

// Filter on Étiquette à remplacer
// Expand hideable filters if collapsed
const filtBtn = page.locator('#sobtags button', { hasText: /Filtres/ });
if (await filtBtn.count() && !(await page.locator('#sobTagsChips').isVisible())) {
  await filtBtn.first().click();
  await page.waitForTimeout(200);
}
const etqChip = page.locator('#sobTagsChips button', { hasText: 'Étiquette à remplacer' });
await etqChip.click();
await page.waitForTimeout(300);

// Check single pill per card and button layout at 360, 390, 412px
for (const w of [360, 390, 412]) {
  await page.setViewportSize({ width: w, height: 844 });
  await page.waitForTimeout(150);
  const layout = await page.evaluate(() => {
    const btn = document.getElementById('v12TourneeTagsBtn');
    const br = btn ? btn.getBoundingClientRect() : null;
    const row = document.querySelector('#sobtags .sob-tags-ligne');
    const rowChildren = row ? [...row.children].map((el) => {
      const r = el.getBoundingClientRect();
      return { id: el.id, right: Math.round(r.right), left: Math.round(r.left), clipped: r.right > window.innerWidth + 1 };
    }) : [];
    const cards = [...document.querySelectorAll('#sobTagsList .sob-card')];
    const maxPills = cards.reduce((m, c) => Math.max(m, c.querySelectorAll('.sob-tag-badge').length), 0);
    return {
      vw: window.innerWidth,
      btnHeight: br ? Math.round(br.height) : 0,
      btnWidth: br ? Math.round(br.width) : 0,
      btnInsideRow: !!(row && btn && row.contains(btn)),
      anyClipped: rowChildren.some((x) => x.clipped),
      rowChildren,
      cardCount: cards.length,
      maxPills,
    };
  });
  console.log(`Layout @${w}px:`, JSON.stringify({ vw: layout.vw, btnH: layout.btnHeight, btnW: layout.btnWidth, insideRow: layout.btnInsideRow, anyClipped: layout.anyClipped, maxPills: layout.maxPills }));
  assert.equal(layout.btnInsideRow, false, 'Tournée button must NOT be inside .sob-tags-ligne');
  assert.ok(layout.btnHeight > 30 && layout.btnHeight <= 52, `Tournée button height should be normal (30-52px), got ${layout.btnHeight}`);
  assert.equal(layout.anyClipped, false, `No controls clipped at ${w}px: ${JSON.stringify(layout.rowChildren)}`);
  assert.equal(layout.maxPills, 1, 'Each tag card must show its tag pill ONLY ONCE');
}

await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(200);
await page.screenshot({ path: path.join(OUT, '01-tags-list-clean.png') });

// 3. Test Grosse · Spécial on Salades Emballées V. Ajout + no raw "etiquette" chip + exclude permanent/info
console.log('3. Testing Tags tour exact taille/type, no raw etiquette chip, two-way sync, Android back, confirm reset...');
// First verify permanent/info exclusion on unfiltered Tags
await etqChip.click(); // unfilter
await page.waitForTimeout(200);
const permCheck = await page.evaluate(() => {
  const all = window.__v12Lists.tags || [];
  const hasPerm = all.some((x) => x.permanent || x.info);
  window.V12Tournee.ouvrir('tags');
  const st = window.V12Tournee.state();
  const tourHasPerm = st.items.some((it) => it.tagId === 'filles' || it.tagId === 'surveiller' || it.tagId === 'cupping');
  window.V12Tournee.fermer();
  return { hasPerm, tourCount: st.items.length, tourHasPerm };
});
console.log('Permanent/info exclusion check:', JSON.stringify(permCheck));
assert.equal(permCheck.tourHasPerm, false, 'Permanent/info tags must be excluded from tour');

// Re-filter on Étiquette à remplacer and test real ATTITUDE Salades Emballées V. Ajout Grosse · Spécial!
await etqChip.click();
await page.waitForTimeout(200);

// Also verify calculerEtiquette directly for Grosse·Spécial on Salades Emballées V. Ajout AND automatic 4°C rule!
const etiqCheck = await page.evaluate(() => {
  const saladeTag = window.V12Tournee.calculerEtiquette({
    nom: 'ATTITUDE ENS FAMILIAL SUD OUEST 6/402G',
    cat: 'Salades Emballées V. Ajout',
    tagTaille: 'Grosse',
    tagType: 'Spécial',
    special: true,
  }, 'tags');
  const saladeAutoSpe = window.V12Tournee.calculerEtiquette({
    nom: 'ATTITUDE ENS FAMILIAL SUD OUEST 6/402G',
    cat: 'Salades Emballées V. Ajout',
    special: true,
  }, 'speciaux');
  const trempetteAutoSpe = window.V12Tournee.calculerEtiquette({
    nom: 'TREMPETTE HUMMUS CLASSIQUE 227G',
    cat: 'Trempettes',
    special: true,
  }, 'speciaux');
  const tagPetiteReg = window.V12Tournee.calculerEtiquette({
    nom: 'POINSETTIA 6PO',
    cat: 'Plantes',
    tagTaille: 'Petite',
    tagType: 'Régulier',
    special: false,
  }, 'tags');
  return { saladeTag, saladeAutoSpe, trempetteAutoSpe, tagPetiteReg };
});
console.log('Etiquette rules check:', JSON.stringify(etiqCheck));
assert.equal(etiqCheck.saladeTag.label, 'Grosse · Spécial');
assert.equal(etiqCheck.saladeAutoSpe.label, 'Grosse · Spécial', 'Salades Emballées V. Ajout should NOT be forced into 4°C Petite');
assert.equal(etiqCheck.trempetteAutoSpe.label, 'Petite · Spécial (4 °C)', 'Trempettes should still be 4°C Petite');
assert.equal(etiqCheck.tagPetiteReg.label, 'Petite · Régulier', 'Explicit tag taille/type must override plant/auto guess');

// Open Tags tour via real click on the button!
await page.click('#v12TourneeTagsBtn');
await page.waitForSelector('#v12TourneeOverlay:not([hidden])');
await page.waitForTimeout(250);

const tourFirstCard = await page.evaluate(() => {
  const chips = [...document.querySelectorAll('#v12TStage .v12-t-chip')].map((x) => x.textContent.trim());
  const banner = document.querySelector('#v12TBanner .v12-t-blab')?.textContent.trim();
  const afaire = document.getElementById('v12TabAfaire')?.textContent.trim();
  const faits = document.getElementById('v12TabFaits')?.textContent.trim();
  const st = window.V12Tournee.state();
  const cur = st.items.find((it) => !window.SobeysUI.estFaitTag(it._id, it.cle));
  return { chips, banner, afaire, faits, curId: cur?._id, curCle: cur?.cle, curNom: cur?.nom };
});
console.log('Tags tour card 1:', JSON.stringify(tourFirstCard));
assert.equal(tourFirstCard.chips.includes('etiquette'), false, 'Raw "etiquette" chip must NOT appear');
await page.screenshot({ path: path.join(OUT, '02-tournee-tags-card.png') });

// Mark done in tour via real click on ✓ Fait → Suivant!
await page.click('#v12TDone');
await page.waitForTimeout(250);

// Close via Android back (window.retourAndroid())!
const androidBackHandled = await page.evaluate(() => window.retourAndroid());
assert.equal(androidBackHandled, true, 'window.retourAndroid() must close open tour and return true');
await page.waitForSelector('#v12TourneeOverlay', { state: 'hidden' });
await page.waitForTimeout(250);

// Verify item is now DONE in the Tags list!
const doneInList = await page.evaluate(({ id, cle }) => {
  const cb = document.querySelector(`#sobTagsList input[data-fait-tag="${id}"][data-cle="${cle}"]`);
  return { sharedDone: window.SobeysUI.estFaitTag(id, cle), checkboxChecked: cb ? cb.checked : null };
}, { id: tourFirstCard.curId, cle: tourFirstCard.curCle });
console.log('After tour done + Android back:', JSON.stringify(doneInList));
assert.equal(doneInList.sharedDone, true, 'Tag must be marked done in shared state');
assert.equal(doneInList.checkboxChecked, true, 'Tags list checkbox must be checked immediately on return');

// Two-way: uncheck in Tags list -> reopen tour -> item must be back in À faire!
await page.evaluate(({ id, cle }) => {
  const det = document.getElementById('sobHistDet');
  if (det) det.open = true;
}, {});
const cbLoc = page.locator(`#sobTagsList input[data-fait-tag="${tourFirstCard.curId}"][data-cle="${tourFirstCard.curCle}"]`);
await cbLoc.click();
await page.waitForTimeout(250);
await page.click('#v12TourneeTagsBtn');
await page.waitForSelector('#v12TourneeOverlay:not([hidden])');
const backInAfaire = await page.evaluate(({ id, cle }) => !window.SobeysUI.estFaitTag(id, cle), { id: tourFirstCard.curId, cle: tourFirstCard.curCle });
assert.equal(backInAfaire, true, 'Unchecking in Tags list must reflect immediately in Tour');

// Test confirm before bulk reset: first dismiss, verify nothing reset!
let lastDialogMsg = '';
page.once('dialog', async (d) => { lastDialogMsg = d.message(); await d.dismiss(); });
const faitsBeforeReset = await page.locator('#v12TabFaits').textContent();
await page.click('#v12TReset');
await page.waitForTimeout(200);
assert.ok(lastDialogMsg.includes('Remettre'), `Bulk reset must show confirm dialog, got: ${lastDialogMsg}`);
assert.equal(await page.locator('#v12TabFaits').textContent(), faitsBeforeReset, 'Dismissing confirm must NOT reset faits');

// Close tour via ← Retour
await page.click('#v12TClose');
await page.waitForSelector('#v12TourneeOverlay', { state: 'hidden' });

// 4. Test Prix changés two-way sync + read-only week rule
console.log('4. Testing Prix changés two-way sync & read-only week...');
await page.click('.screen.active .mode-tab[data-mode="prix"]');
await page.waitForSelector('#sobprix.active');
await page.waitForTimeout(400);
// Ensure active bottin (2026-12-31) is selected for writable Prix changés test
await page.evaluate(async () => {
  if (window.SobeysUI && window.SobeysUI.choisirSemaineUtilisateurV63) {
    await window.SobeysUI.choisirSemaineUtilisateurV63('2026-12-31');
  }
});
await page.waitForTimeout(500);

await page.click('#v12TourneePrixBtn');
await page.waitForSelector('#v12TourneeOverlay:not([hidden])');
await page.waitForTimeout(200);

const prixFirst = await page.evaluate(() => {
  const st = window.V12Tournee.state();
  const cur = st.items.find((it) => !window.SobeysUI.estFaitPrix(it.signature || it.cmd));
  return { sig: cur?.signature, cmd: cur?.cmd, nom: cur?.nom };
});
assert.ok(prixFirst.sig, 'Expected an undone Prix changés item');
await page.screenshot({ path: path.join(OUT, '03-tournee-prix-card.png') });

await page.click('#v12TDone');
await page.waitForTimeout(250);
await page.click('#v12TClose');
await page.waitForSelector('#v12TourneeOverlay', { state: 'hidden' });
await page.waitForTimeout(250);

// Switch Prix vue to 'tous' so done item is visible with checked checkbox
await page.evaluate(() => {
  const v = document.getElementById('sobPrixVue');
  if (v && v.value !== 'tous') { v.value = 'tous'; v.dispatchEvent(new Event('change')); }
});
await page.waitForTimeout(200);
const prixDoneInList = await page.evaluate((sig) => {
  const cb = document.querySelector(`#sobPrixList input[data-fait="${sig}"]`);
  return { sharedDone: window.SobeysUI.estFaitPrix(sig), checkboxChecked: cb ? cb.checked : null };
}, prixFirst.sig);
console.log('Prix after tour done:', JSON.stringify(prixDoneInList));
assert.equal(prixDoneInList.sharedDone, true, 'Prix item must be done in shared state');
assert.equal(prixDoneInList.checkboxChecked, true, 'Prix list checkbox must be checked');
await page.screenshot({ path: path.join(OUT, '04-prix-list-synced.png') });

// Uncheck in Prix list -> verify reflected in Tour
await page.locator(`#sobPrixList input[data-fait="${prixFirst.sig}"]`).click();
await page.waitForTimeout(200);
assert.equal(await page.evaluate((sig) => window.SobeysUI.estFaitPrix(sig), prixFirst.sig), false, 'Unchecking in Prix list must reflect in Tour');

// 4b. Test read-only week rule for Prix changés
const roCheck = await page.evaluate(async () => {
  const past = '2026-12-24';
  await window.SobeysUI.choisirSemaineUtilisateurV63(past);
  await new Promise(r => setTimeout(r, 700));
  const ls = window.SobeysUI.estLectureSeulePrix();
  let opened = window.V12Tournee.ouvrir('prix');
  const btnText = document.getElementById('v12TDone')?.textContent?.trim();
  const btnDis = document.getElementById('v12TDone')?.disabled;
  const resetDis = document.getElementById('v12TReset')?.disabled;
  if (opened) window.V12Tournee.fermer();
  await window.SobeysUI.choisirSemaineUtilisateurV63('2026-12-31');
  await new Promise(r => setTimeout(r, 500));
  return { past, ls, opened, btnText, btnDis, resetDis };
});
console.log('Read-only week check:', JSON.stringify(roCheck));
if (!roCheck.skipped && roCheck.opened) {
  assert.equal(roCheck.ls, true, 'Past week must be read-only');
  assert.equal(roCheck.btnDis, true, 'Done button must be disabled in read-only week');
  assert.equal(roCheck.resetDis, true, 'Reset button must be disabled in read-only week');
}

// 5. Test Fins de spéciaux mode
console.log('5. Testing Fins de spéciaux mode...');
const finsBtn = page.locator('.sob-prix-mode-btn', { hasText: 'Fins de spéciaux' });
await finsBtn.click();
await page.waitForTimeout(500);
await page.click('#v12TourneePrixBtn');
await page.waitForSelector('#v12TourneeOverlay:not([hidden])');
const finsModeCheck = await page.evaluate(() => ({ mode: window.V12Tournee.state().mode, count: window.V12Tournee.state().items.length }));
console.log('Fins tour:', JSON.stringify(finsModeCheck));
assert.equal(finsModeCheck.mode, 'fins');
assert.ok(finsModeCheck.count > 0, 'Expected fins de spéciaux items');
await page.click('#v12TDone');
await page.waitForTimeout(200);
await page.click('#v12TClose');
await page.waitForSelector('#v12TourneeOverlay', { state: 'hidden' });
const finsChecked = await page.locator('#sobPrixList input[data-fin-fait]:checked').count();
assert.ok(finsChecked >= 1, 'Fins de spéciaux checkbox must be checked after tour');

// 6. Test Spéciaux mode
console.log('6. Testing Spéciaux mode...');
await page.click('.screen.active .mode-tab[data-mode="speciaux"]');
await page.waitForSelector('#sobspe.active');
await page.waitForTimeout(400);
await page.click('#v12TourneeSpeBtn');
await page.waitForSelector('#v12TourneeOverlay:not([hidden])');
const speCheck = await page.evaluate(() => ({ mode: window.V12Tournee.state().mode, count: window.V12Tournee.state().items.length }));
console.log('Spéciaux tour:', JSON.stringify(speCheck));
assert.equal(speCheck.mode, 'speciaux');
assert.ok(speCheck.count > 0);
await page.click('#v12TDone');
await page.waitForTimeout(150);
await page.click('#v12TClose');

await browser.close();
server.close();

console.log('Mocked GitHub PUTs intercepted (never sent to real repo):', mockedGhPuts.length);
console.log('Console errors:', consoleErrors.length, consoleErrors);
console.log('Page errors:', pageErrors.length, pageErrors);
const realConsoleErrors = consoleErrors.filter(e => !/status of 404/.test(e));
assert.equal(realConsoleErrors.length, 0, 'Must have 0 real console errors: ' + JSON.stringify(realConsoleErrors));
assert.equal(pageErrors.length, 0, 'Must have 0 uncaught page errors');
console.log('ALL_V134_QA_PASSED');
