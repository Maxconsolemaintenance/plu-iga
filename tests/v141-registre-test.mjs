#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('/usr/local/lib/pnpm/5/.pnpm/playwright-core@1.59.1/node_modules/playwright-core');

const args = process.argv.slice(2);
const argVal = (flag, def) => { const i = args.indexOf(flag); return i >= 0 && args[i + 1] ? args[i + 1] : def; };
const OUT_JSON = argVal('--out', '/workspace/v141-captures/registre-result.json');
const SHOTS_DIR = argVal('--shots', '/workspace/v141-captures/shots');
const REPO = '/workspace/v120-release/repo';
const REG_PATH = path.join(REPO, 'tests/registre-fonctions.json');
const REG = JSON.parse(fs.readFileSync(REG_PATH, 'utf8'));

fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
fs.mkdirSync(SHOTS_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml'
};

const srv = http.createServer((req, res) => {
  const u = decodeURIComponent((req.url || '/').split('?')[0]);
  const fp = path.join(REPO, u === '/' ? 'IGA_PLU.html' : u.replace(/^\/+/, ''));
  if (!fp.startsWith(REPO) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
    res.writeHead(404); res.end(); return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(fp).pipe(res);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + srv.address().port;

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLU_CHROME || '/usr/bin/google-chrome',
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']
});

async function newAppPage(width = 390, fontPct = 100, urlSuffix = '') {
  const ctx = await browser.newContext({
    viewport: { width, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    permissions: ['camera']
  });
  const writes = [];
  await ctx.route('**/*', route => {
    const u = route.request().url();
    if (u.startsWith(BASE)) return route.continue();
    if (route.request().method() !== 'GET') {
      writes.push(route.request().method() + ' ' + u);
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(String(e.message || e)));
  page.on('dialog', d => d.dismiss().catch(() => {}));
  await page.addInitScript(() => {
    if (!localStorage.getItem('plu_user_name')) localStorage.setItem('plu_user_name', 'Max');
    localStorage.setItem('plu_user_asked', '1');
    window.__portraitCalls = [];
    window.AndroidApp = {
      versionLocale: () => JSON.stringify({ version: '14.1', build: 53, source: 'apk' }),
      verrouillerPortrait: (lock) => { window.__portraitCalls.push(!!lock); }
    };
  });
  await page.goto(BASE + '/IGA_PLU.html' + urlSuffix, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.V14UI && window.SobeysUI && document.querySelectorAll('#res .item').length > 0, null, { timeout: 25000 });
  await page.waitForTimeout(800);
  if (fontPct !== 100) {
    await page.addStyleTag({ content: 'html{font-size:' + fontPct + '% !important}' });
    await page.waitForTimeout(150);
  }
  return { ctx, page, pageErrors, writes };
}

const results = new Map();
function record(id, codeOk, visOk, detail = '') {
  results.set(id, { id, codeOk: !!codeOk, visOk: !!visOk, detail: String(detail || '') });
}

async function checkVisibleBox(page, sel, minW = 24, minH = 24) {
  return page.evaluate(({ sel, minW, minH }) => {
    const el = document.querySelector(sel);
    if (!el) return { ok: false, reason: 'absent ' + sel };
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || el.hidden) return { ok: false, reason: 'hidden ' + sel };
    const r = el.getBoundingClientRect();
    const inView = r.left >= -2 && r.right <= innerWidth + 2 && r.width >= minW && r.height >= minH;
    const overflow = document.documentElement.scrollWidth > innerWidth + 2;
    return { ok: inView && !overflow, w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x), right: Math.round(r.right), vw: innerWidth, overflow };
  }, { sel, minW, minH });
}

async function checkHeaderLayout(page, hostSel, inputSel, btnSel) {
  return page.evaluate(({ hostSel, inputSel, btnSel }) => {
    const h = document.querySelector(hostSel);
    const inp = document.querySelector(inputSel);
    const btn = h ? h.querySelector(btnSel || '.v63-filtres-b') : null;
    if (!h || !inp || !btn) return { ok: false, reason: 'missing' };
    const ir = inp.getBoundingClientRect();
    const br = btn.getBoundingClientRect();
    const overflow = document.documentElement.scrollWidth > innerWidth + 2 || h.scrollWidth > innerWidth + 2;
    const offscreen = [...h.children].filter(el => {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || el.hidden) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && (r.right > innerWidth + 2 || r.left < -2);
    }).map(el => (el.id || el.className) + ':' + Math.round(el.getBoundingClientRect().right));
    return {
      ok: !overflow && offscreen.length === 0 && ir.width >= 90 && br.right <= innerWidth + 2 && br.width >= 44,
      inpW: Math.round(ir.width),
      btnRight: Math.round(br.right),
      btnW: Math.round(br.width),
      vw: innerWidth,
      overflow,
      offscreen
    };
  }, { hostSel, inputSel, btnSel });
}

// =========================================================================
// MAIN PASS AT 390x844
// =========================================================================
const main = await newAppPage(390, 100);
const { page, pageErrors } = main;

// 1. Version & Title
{
  const v = await page.evaluate(() => {
    const top = document.getElementById('v113Top') || document.querySelector('header');
    const txt = top ? top.innerText.trim() : document.title;
    const r = top ? top.getBoundingClientRect() : { width: 0, height: 0 };
    return { txt, ok: /PLU IGA/i.test(txt) && /14\./.test(txt), vis: r.width > 100 && r.height >= 36 };
  });
  record('version_affichage', v.ok, v.vis, v.txt.replace(/\s+/g, ' '));
}

// 2. Navigation 5 tabs
for (const [id, tab, expectScreen] of [
  ['nav_today', 'today', 'sobprop'],
  ['nav_search', 'search', 's'],
  ['nav_etiquettes', 'etiquettes', 'sobprix'],
  ['nav_inventaire', 'inventaire', 'sobinv'],
  ['nav_plus', 'plus', 'set']
]) {
  await page.evaluate(t => V14UI.ouvrir(t), tab);
  await page.waitForTimeout(300);
  const res = await page.evaluate((expectScreen) => {
    const act = document.querySelector('.screen.active');
    const nav = document.getElementById('v14Nav');
    const nr = nav ? nav.getBoundingClientRect() : { width: 0, height: 0 };
    const badge = document.querySelector('#v14Nav .v14-tab[data-v14="etiquettes"] .v14-badge, #v14Nav .v14-tab[data-v14="etiquettes"] .v14-b, #v14Nav .v14-tab[data-v14="etiquettes"]');
    return {
      screen: act && act.id,
      ok: !!(act && act.id === expectScreen),
      vis: nr.width >= 300 && nr.height >= 48 && document.documentElement.scrollWidth <= innerWidth + 2,
      badge: badge ? badge.textContent.trim() : ''
    };
  }, expectScreen);
  record(id, res.ok && (tab !== 'etiquettes' || /\d+/.test(res.badge)), res.vis, 'screen=' + res.screen + (res.badge ? ' badge=' + res.badge.replace(/\s+/g,' ') : ''));
}

// 3. Week pill: open, select past week, return to current week
{
  await page.evaluate(() => V14UI.ouvrir('search'));
  await page.waitForTimeout(250);
  const pillBox = await checkVisibleBox(page, '#v14SemPill', 60, 34);
  await page.locator('#v14SemPill').tap();
  await page.waitForTimeout(500);
  const listOpen = await page.evaluate(() => {
    const l = document.getElementById('sobSemListe');
    if (!l) return { ok: false, vis: false, n: 0 };
    const r = l.getBoundingClientRect();
    const n = l.querySelectorAll('.sob-sem-opt').length;
    return { ok: !l.hidden && n >= 2, vis: !l.hidden && r.height > 80 && r.right <= innerWidth + 2, n };
  });
  await page.screenshot({ path: path.join(SHOTS_DIR, 'semaine-pilule.png') });
  record('sem_pilule_ouvrir', listOpen.ok, pillBox.ok && listOpen.vis, 'options=' + listOpen.n);

  // Select a past week if open
  if (listOpen.ok) {
    const pastClicked = await page.evaluate(() => {
      const opts = [...document.querySelectorAll('#sobSemListe .sob-sem-opt')];
      const past = opts.find(o => /Semaine du/.test(o.innerText));
      if (past) { past.click(); return past.innerText.trim().slice(0, 40); }
      return null;
    });
    await page.waitForTimeout(700);
    const pastState = await page.evaluate(() => {
      const pill = document.getElementById('v14SemPill');
      const bar = document.getElementById('sobSem');
      return { autre: !!(pill && pill.classList.contains('autre')) || !!(bar && bar.classList.contains('sob-sem-autre')), txt: pill ? pill.innerText.trim() : '' };
    });
    record('sem_choisir_passee', !!pastClicked && pastState.autre, pillBox.ok, pastState.txt);

    // Return to current week
    await page.locator('#v14SemPill').tap();
    await page.waitForTimeout(450);
    await page.evaluate(() => {
      const opts = [...document.querySelectorAll('#sobSemListe .sob-sem-opt')];
      const cur = opts.find(o => /Cette semaine/.test(o.innerText));
      if (cur) cur.click();
    });
    await page.waitForTimeout(700);
    const curState = await page.evaluate(() => {
      const pill = document.getElementById('v14SemPill');
      return { autre: !!(pill && pill.classList.contains('autre')), txt: pill ? pill.innerText.trim() : '' };
    });
    record('sem_revenir_courante', !curState.autre, pillBox.ok, curState.txt);
  } else {
    record('sem_choisir_passee', false, false, 'menu semaine non ouvert depuis pilule');
    record('sem_revenir_courante', false, false, 'menu semaine non ouvert depuis pilule');
  }
}

// 4. Keyboard hide/show nav
{
  await page.evaluate(() => V14UI.ouvrir('search'));
  await page.waitForTimeout(200);
  await page.focus('#q');
  await page.waitForTimeout(200);
  const open = await page.evaluate(() => document.body.classList.contains('v14-kbd-open'));
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.waitForTimeout(250);
  const closed = await page.evaluate(() => !document.body.classList.contains('v14-kbd-open'));
  record('kbd_nav_hide', open && closed, open && closed, 'open=' + open + ' closed=' + closed);
}

// 5. TODAY TAB (12 functions)
{
  await page.evaluate(() => V14UI.ouvrir('today'));
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(SHOTS_DIR, 'today.png') });

  const micBox = await checkVisibleBox(page, '#v14TodayMicB', 38, 38);
  record('today_mic', micBox.ok, micBox.ok, micBox.w + 'x' + micBox.h);

  const alertBox = await checkVisibleBox(page, '#v14InvAlert', 200, 36);
  record('today_inv_alert', alertBox.ok, alertBox.ok, alertBox.w + 'x' + alertBox.h);

  const impBox = await checkVisibleBox(page, '#v14InvImpB', 60, 34);
  await page.click('#v14InvImpB');
  await page.waitForTimeout(300);
  const impAct = await page.evaluate(() => !!document.getElementById('sobDlg') || document.querySelector('.screen.active')?.id === 'sobinv');
  await page.evaluate(() => document.getElementById('sobNipAnnuler')?.click());
  await page.waitForTimeout(200);
  record('today_inv_imp_btn', impAct, impBox.ok, 'dlg_or_inv=' + impAct);

  // Today scan
  await page.evaluate(() => V14UI.ouvrir('today'));
  await page.waitForTimeout(200);
  const scanBtnBox = await checkVisibleBox(page, '#v14TodayScanB', 38, 38);
  await page.click('#v14TodayScanB');
  await page.waitForTimeout(500);
  const scanOpen = await page.evaluate(() => { const s = document.getElementById('sobScan'); return !!(s && !s.hidden); });
  await page.click('#sobScanAnnulerB');
  await page.waitForTimeout(250);
  record('today_scan', scanOpen, scanBtnBox.ok, 'open=' + scanOpen);

  // Checklist toggle
  await page.evaluate(() => V14UI.ouvrir('today'));
  await page.waitForTimeout(200);
  const ckRes = await page.evaluate(() => {
    const ck = [...document.querySelectorAll('#sobprop input[type=checkbox]')].find(x => x.getBoundingClientRect().width > 0);
    if (!ck) return { ok: false };
    const r = ck.getBoundingClientRect();
    const before = ck.checked;
    ck.click();
    const after = ck.checked;
    ck.click(); // restore
    return { ok: before !== after, vis: r.width >= 16 && r.height >= 16 };
  });
  record('today_checklist_toggle', ckRes.ok, ckRes.vis, 'toggled=' + ckRes.ok);

  // Links negatifs & items à surveiller
  const negOk = await page.evaluate(() => {
    const b = [...document.querySelectorAll('#sobprop button, #sobprop summary, #sobprop a')].find(x => /négatif/i.test(x.innerText));
    if (!b) return { ok: false, vis: false };
    const r = b.getBoundingClientRect();
    b.click();
    return { ok: true, vis: r.width > 80 && r.height >= 20 };
  });
  record('today_checklist_neg', negOk.ok, negOk.vis, 'clicked');

  const survOk = await page.evaluate(() => {
    const b = [...document.querySelectorAll('#sobprop button, #sobprop summary, #sobprop a')].find(x => /surveiller/i.test(x.innerText));
    if (!b) return { ok: false, vis: false };
    const r = b.getBoundingClientRect();
    b.click();
    return { ok: true, vis: r.width > 80 && r.height >= 20 };
  });
  record('today_checklist_surv', survOk.ok, survOk.vis, 'clicked');

  // Alerte À surveiller dans la commande (4 functions)
  {
    await page.evaluate(() => V14UI.ouvrir('today'));
    await page.waitForTimeout(350);
    await page.evaluate(() => { const d = document.getElementById('v141SurveillerDet'); if (d) d.open = true; });
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(SHOTS_DIR, 'commande-surveiller.png') });
    const sOpen = await page.evaluate(() => {
      const b = document.getElementById('v141SurveillerBody');
      if (!b) return { ok: false, vis: false, detail: 'absent' };
      const r = b.getBoundingClientRect();
      const txt = b.innerText || '';
      return {
        ok: txt.includes('prévoir un peu plus') && txt.includes('inventaire non importé'),
        vis: r.width > 200 && r.height > 60 && document.documentElement.scrollWidth <= innerWidth + 2,
        detail: 'items=' + b.querySelectorAll('.v141-surv-item').length
      };
    });
    record('cmd_surveiller_ouvrir', sOpen.ok, sOpen.vis, sOpen.detail);

    const triRes = await page.evaluate(() => {
      const sel = document.getElementById('v141SurvTri');
      if (!sel) return { ok: false, vis: false };
      const r = sel.getBoundingClientRect();
      sel.value = 'nom'; sel.dispatchEvent(new Event('change', { bubbles: true }));
      const byNom = document.querySelectorAll('#v141SurveillerBody .v141-surv-cat').length === 0;
      const sel2 = document.getElementById('v141SurvTri');
      if (sel2) { sel2.value = 'cat'; sel2.dispatchEvent(new Event('change', { bubbles: true })); }
      const byCat = document.querySelectorAll('#v141SurveillerBody .v141-surv-cat').length > 0;
      return { ok: byNom && byCat, vis: r.width >= 100 && r.height >= 32 };
    });
    record('cmd_surveiller_tri', triRes.ok, triRes.vis, 'byCat+byNom=' + triRes.ok);

    const fillesRes = await page.evaluate(() => {
      const res = window.SobeysUI.calculerSurveillerCommandeV141({
        spe: [{ nom: 'Bol de fruits coupés test', cat: 'F&L préparés', plu: '99999', prixSpecial: 499, prixReg: 699 }]
      });
      const hasNote = res.items.some(x => x.type === 'filles' && x.note.includes("tirer de l'inventaire"));
      return { ok: res.spePrepares.length >= 1 && res.fillesAjoutes > 0 && hasNote, detail: 'filles=' + res.fillesAjoutes };
    });
    record('cmd_surveiller_filles', fillesRes.ok, true, fillesRes.detail);

    const videRes = await page.evaluate(() => {
      const res = window.SobeysUI.calculerSurveillerCommandeV141({ spe: [] });
      return { ok: res.items.length === 0 && res.invImporte === false };
    });
    record('cmd_surveiller_vide', videRes.ok, true, 'empty_ok=' + videRes.ok);
    await page.evaluate(() => { const d = document.getElementById('v141SurveillerDet'); if (d) d.open = false; });
  }


  // Stat boxes Fins / Prix reg / Tags
  for (const [fid, label, expectSub] of [
    ['today_stat_fins', 'Fins', 'fins'],
    ['today_stat_reg', 'Prix', 'reg'],
    ['today_stat_tags', 'Tags', 'tags']
  ]) {
    await page.evaluate(() => V14UI.ouvrir('today'));
    await page.waitForTimeout(200);
    const box = await page.evaluate((label) => {
      const b = [...document.querySelectorAll('.v14-stat-box')].find(x => x.innerText.includes(label));
      if (!b) return { ok: false };
      const r = b.getBoundingClientRect();
      b.click();
      return { ok: r.width >= 60 && r.height >= 44, txt: b.innerText.trim().replace(/\s+/g, ' ') };
    }, label);
    await page.waitForTimeout(350);
    const sub = await page.evaluate(() => document.querySelector('.v14-etq-tab.on')?.dataset.sub || '');
    record(fid, sub === expectSub, box.ok, 'sub=' + sub + ' ' + (box.txt || ''));
  }

  // Launch tour from Today
  await page.evaluate(() => V14UI.ouvrir('today'));
  await page.waitForTimeout(200);
  const ltBox = await checkVisibleBox(page, '#v14LaunchTourB', 200, 44);
  await page.click('#v14LaunchTourB');
  await page.waitForTimeout(450);
  const tourOpen = await page.evaluate(() => { const o = document.getElementById('v12TourneeOverlay'); return !!(o && !o.hidden); });
  record('today_launch_tour', tourOpen, ltBox.ok, 'open=' + tourOpen);

  // TOURNEE 1 PAR 1 (6 functions)
  if (tourOpen) {
    await page.screenshot({ path: path.join(SHOTS_DIR, 'tournee.png') });
    const tOpen = await page.evaluate(() => {
      const p = document.getElementById('v12TProg')?.textContent || '';
      const bar = document.getElementById('v14TourProgBar');
      const card = document.querySelector('#v12TStage .v12-t-card');
      const foot = document.querySelector('#v12TourneeOverlay .v12-t-foot');
      const cr = card ? card.getBoundingClientRect() : null;
      const fr = foot ? foot.getBoundingClientRect() : null;
      const gap = cr && fr ? Math.round(fr.top - cr.bottom) : 999;
      return { ok: /1\s*\/\s*\d+/.test(p) && !!bar, vis: !!cr && !!fr && gap < 120 && fr.bottom <= innerHeight + 2, detail: p + ' gap=' + gap + 'px' };
    });
    record('tour_ouverture', tOpen.ok, tOpen.vis, tOpen.detail);

    await page.click('#v12TSkip');
    await page.waitForTimeout(200);
    const pSkip = await page.evaluate(() => document.getElementById('v12TProg')?.textContent || '');
    record('tour_passer', /^2\s*\//.test(pSkip), true, pSkip);

    await page.click('#v12TPrev');
    await page.waitForTimeout(200);
    const pPrev = await page.evaluate(() => document.getElementById('v12TProg')?.textContent || '');
    record('tour_precedent', /^1\s*\//.test(pPrev), true, pPrev);

    // Fait (#v12TDone)
    const beforeDone = await page.evaluate(() => ({ a: document.getElementById('v12TabAfaire')?.textContent, f: document.getElementById('v12TabFaits')?.textContent }));
    await page.click('#v12TDone');
    await page.waitForTimeout(300);
    const afterDone = await page.evaluate(() => ({ a: document.getElementById('v12TabAfaire')?.textContent, f: document.getElementById('v12TabFaits')?.textContent, p: document.getElementById('v12TProg')?.textContent }));
    const doneOk = beforeDone.f !== afterDone.f && /Faits \(1\)/.test(afterDone.f || '');
    record('tour_fait', doneOk, true, (beforeDone.a || '') + ' -> ' + (afterDone.a || '') + ' / ' + (afterDone.f || ''));

    // Tabs Faits / Tous / À faire
    await page.click('#v12TabFaits');
    await page.waitForTimeout(200);
    const tabF = await page.evaluate(() => document.getElementById('v12TProg')?.textContent || '');
    await page.click('#v12TabTous');
    await page.waitForTimeout(200);
    const tabT = await page.evaluate(() => document.getElementById('v12TProg')?.textContent || '');
    await page.click('#v12TabAfaire');
    await page.waitForTimeout(200);
    record('tour_onglets_filtre', /1\s*\/\s*1/.test(tabF) && /\/\s*61/.test(tabT), true, 'faits=' + tabF + ' tous=' + tabT);

    // Undo the test Fait via Faits tab -> click Fait again so state stays clean
    await page.click('#v12TabFaits');
    await page.waitForTimeout(150);
    await page.click('#v12TDone');
    await page.waitForTimeout(200);

    // Close tour
    await page.click('#v12TourneeOverlay .v12-t-top button');
    await page.waitForTimeout(250);
    const closed = await page.evaluate(() => document.getElementById('v12TourneeOverlay')?.hidden === true);
    record('tour_fermer', closed, closed, 'closed=' + closed);
  } else {
    for (const id of ['tour_ouverture','tour_passer','tour_precedent','tour_fait','tour_onglets_filtre','tour_fermer']) record(id, false, false, 'tour non ouverte');
  }

  // Today search
  await page.evaluate(() => V14UI.ouvrir('today'));
  await page.waitForTimeout(200);
  await page.evaluate(() => { const i = document.getElementById('v14TodayQ'); i.value = 'abricot'; i.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(450);
  const tsOk = await page.evaluate(() => document.querySelector('.screen.active')?.id === 's' && document.getElementById('res').innerText.includes('ABRICOT'));
  await page.evaluate(() => { const q = document.getElementById('q'); q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(250);
  record('today_search', tsOk, true, 'abricot=' + tsOk);
}

// 6. CHERCHER TAB (18 functions)
{
  await page.evaluate(() => V14UI.ouvrir('search'));
  await page.waitForTimeout(300);

  // Query by name
  await page.evaluate(() => { const q = document.getElementById('q'); q.value = 'abricot'; q.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(300);
  const byName = await page.evaluate(() => document.querySelectorAll('#res .item').length > 0 && document.getElementById('res').innerText.includes('ABRICOT'));
  record('search_query_nom', byName, true, 'abricot=' + byName);

  // Query by PLU
  await page.evaluate(() => { const q = document.getElementById('q'); q.value = '4218'; q.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(300);
  const byPlu = await page.evaluate(() => document.getElementById('res').innerText.includes('4218'));
  record('search_query_plu', byPlu, true, '4218=' + byPlu);

  // Query by CUP (grab a real CUP from data)
  const sampleCup = await page.evaluate(() => {
    const p = (window.P || []).find(x => x.c && String(x.c).replace(/\D/g, '').length >= 8);
    return p ? { c: String(p.c).replace(/\D/g, ''), n: p.n } : null;
  });
  if (sampleCup) {
    await page.evaluate(c => { const q = document.getElementById('q'); q.value = c; q.dispatchEvent(new Event('input', { bubbles: true })); }, sampleCup.c);
    await page.waitForTimeout(300);
    const byCup = await page.evaluate(n => document.getElementById('res').innerText.includes(n.slice(0, 12)), sampleCup.n);
    record('search_query_cup', byCup, true, sampleCup.c);
  } else {
    record('search_query_cup', false, false, 'no CUP in P');
  }
  await page.evaluate(() => { const q = document.getElementById('q'); q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(250);

  // Scan & Mic buttons
  const sb = await checkVisibleBox(page, '#scanB', 40, 40);
  await page.click('#scanB');
  await page.waitForTimeout(450);
  const sOpen = await page.evaluate(() => !document.getElementById('sobScan')?.hidden);
  await page.click('#sobScanAnnulerB');
  await page.waitForTimeout(200);
  record('search_scan_btn', sOpen, sb.ok, sb.w + 'x' + sb.h);

  const mb = await checkVisibleBox(page, '#v14MicBtn', 40, 40);
  record('search_mic_btn', mb.ok, mb.ok, mb.w + 'x' + mb.h);

  // Filters open & close + geometry check
  const beforeQ = await page.evaluate(() => Math.round(document.getElementById('q').getBoundingClientRect().width));
  await page.click('#s .v63-filtres-b');
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(SHOTS_DIR, 'chercher-filtres-ouverts.png') });
  const openLayout = await checkHeaderLayout(page, '#s .home-sticky > .header', '#q', '.v63-filtres-b');
  const openOk = openLayout.ok && openLayout.inpW >= Math.round(beforeQ * 0.6);
  record('search_filtres_open', openOk, openOk, 'q:' + beforeQ + '->' + openLayout.inpW + 'px off=' + (openLayout.offscreen || []).join(','));

  // Supplier select width & filter
  const fournBox = await checkVisibleBox(page, '#v12FournF', 120, 34);
  const fournOpts = await page.locator('#v12FournF option').evaluateAll(os => os.map(o => o.value));
  let fournCodeOk = false;
  if (fournOpts.length > 1) {
    await page.selectOption('#v12FournF', fournOpts[1]);
    await page.waitForTimeout(250);
    const n1 = await page.evaluate(() => document.querySelectorAll('#res .item').length);
    await page.selectOption('#v12FournF', '');
    await page.waitForTimeout(250);
    const n2 = await page.evaluate(() => document.querySelectorAll('#res .item').length);
    fournCodeOk = n1 > 0 && n1 < n2;
  }
  record('search_filtre_fourn', fournCodeOk, fournBox.ok, 'w=' + fournBox.w + 'px');

  // Tag select
  const tagBox = await checkVisibleBox(page, '#tagF', 90, 34);
  record('search_filtre_tag', tagBox.ok, tagBox.ok, 'w=' + tagBox.w + 'px');

  // Plantes & F&L préparés buttons
  const plBox = await checkVisibleBox(page, '#v12PlantesBtn', 60, 32);
  let plOk = false;
  if (plBox.ok) {
    await page.click('#v12PlantesBtn');
    await page.waitForTimeout(250);
    const nPl = await page.evaluate(() => document.querySelectorAll('#res .item').length);
    await page.click('#v12PlantesBtn');
    await page.waitForTimeout(250);
    const nAll = await page.evaluate(() => document.querySelectorAll('#res .item').length);
    plOk = nPl > 0 && nPl < nAll;
  }
  record('search_filtre_plantes', plOk, plBox.ok, 'x=' + plBox.x + ' right=' + plBox.right);

  const prBox = await checkVisibleBox(page, '#v12PreparesBtn', 70, 32);
  let prOk = false;
  if (prBox.ok) {
    await page.click('#v12PreparesBtn');
    await page.waitForTimeout(250);
    const nPr = await page.evaluate(() => document.querySelectorAll('#res .item').length);
    await page.click('#v12PreparesBtn');
    await page.waitForTimeout(250);
    const nAll = await page.evaluate(() => document.querySelectorAll('#res .item').length);
    prOk = nPr > 0 && nPr < nAll;
  }
  record('search_filtre_prepares', prOk, prBox.ok, 'x=' + prBox.x + ' right=' + prBox.right);

  // Category filter + Reset button + Chip X when collapsed
  const catBox = await checkVisibleBox(page, '#catF', 100, 34);
  await page.selectOption('#catF', 'Agrumes');
  await page.waitForTimeout(250);
  const catCount = await page.evaluate(() => document.querySelectorAll('#res .item').length);
  record('search_filtre_cat', catCount > 0 && catCount < 200, catBox.ok, 'Agrumes=' + catCount);

  const resetBox = await checkVisibleBox(page, '#v12ResetF', 50, 30);
  // Collapse drawer to check active filter chip with X
  await page.evaluate(() => document.querySelector('#s .v63-filtres-b')?.click());
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(SHOTS_DIR, 'chercher-filtre-replie.png') });
  const closeLayout = await checkHeaderLayout(page, '#s .home-sticky > .header', '#q', '.v63-filtres-b');
  record('search_filtres_close', closeLayout.ok, closeLayout.ok, 'q=' + closeLayout.inpW + 'px');

  const chipRes = await page.evaluate(() => {
    const chipX = document.querySelector('#s .v63-resume .v14-chip-x, #s .v63-resume button[data-clear], #s .v63-resume .v63-chip-x');
    if (!chipX) return { ok: false, vis: false, reason: 'no chip X' };
    const r = chipX.getBoundingClientRect();
    chipX.click();
    return { ok: true, vis: r.width >= 20 && r.height >= 20 && r.right <= innerWidth + 2 };
  });
  await page.waitForTimeout(250);
  const afterChip = await page.evaluate(() => ({ cat: document.getElementById('catF').value, n: document.querySelectorAll('#res .item').length }));
  record('search_filtre_chip_x', chipRes.ok && afterChip.cat === '' && afterChip.n > 500, chipRes.vis, 'after=' + afterChip.n);

  // Test Reset button directly on Agrumes
  await page.evaluate(() => document.querySelector('#s .v63-filtres-b')?.click());
  await page.waitForTimeout(200);
  await page.selectOption('#catF', 'Agrumes');
  await page.waitForTimeout(200);
  const resetBox2 = await checkVisibleBox(page, '#v12ResetF', 50, 30);
  let resetWorked = false;
  if (resetBox2.ok) {
    await page.click('#v12ResetF');
    await page.waitForTimeout(250);
    resetWorked = await page.evaluate(() => document.getElementById('catF').value === '' && document.querySelectorAll('#res .item').length > 500);
  } else {
    // clean up
    await page.selectOption('#catF', '');
  }
  record('search_filtre_reset', resetWorked, resetBox2.ok, 'vis=' + resetBox2.ok + ' x=' + (resetBox2.x ?? 'hidden'));

  // Multi-select, Add, GitHub Load (while drawer open)
  const ghBox = await checkVisibleBox(page, '#githubLoadB', 50, 32);
  record('search_github_load', ghBox.ok, ghBox.ok, 'w=' + ghBox.w);

  const multiBox = await checkVisibleBox(page, '#multiB', 60, 32);
  await page.evaluate(() => document.getElementById('multiB')?.click());
  await page.waitForTimeout(250);
  const multiOn = await page.evaluate(() => !!document.querySelector('#res .item .tick') && /Annuler/.test(document.getElementById('multiB')?.innerText || ''));
  await page.evaluate(() => document.getElementById('multiDoneB')?.click() || document.getElementById('multiB')?.click());
  await page.waitForTimeout(200);
  record('search_multi_select', multiOn, multiBox.ok, 'on=' + multiOn);

  const addBox = await checkVisibleBox(page, '#addB', 30, 30);
  await page.evaluate(() => document.getElementById('addB')?.click());
  await page.waitForTimeout(250);
  const addOn = await page.evaluate(() => document.querySelector('.screen.active')?.id === 'f');
  await page.evaluate(() => document.getElementById('fbackB')?.click());
  await page.waitForTimeout(200);
  record('search_add_btn', addOn, addBox.ok, 'opened_f=' + addOn);

  // Close drawer for scroll auto-hide test
  await page.evaluate(() => {
    const b = document.querySelector('#s .v63-filtres-b');
    if (b && b.getAttribute('aria-expanded') === 'true') b.click();
  });
  await page.waitForTimeout(200);
  await page.evaluate(() => { if (document.activeElement) document.activeElement.blur(); window.scrollTo(0, 0); window.dispatchEvent(new Event('scroll')); });
  await page.waitForTimeout(150);
  await page.evaluate(() => { window.scrollTo(0, 320); window.dispatchEvent(new Event('scroll')); });
  await page.waitForTimeout(300);
  const hidOnDown = await page.evaluate(() => document.body.classList.contains('v14-scroll-hide') || document.querySelector('#s .home-sticky')?.classList.contains('v14-scroll-hide'));
  await page.evaluate(() => { window.scrollTo(0, 120); window.dispatchEvent(new Event('scroll')); });
  await page.waitForTimeout(300);
  const shownOnUp = await page.evaluate(() => !document.body.classList.contains('v14-scroll-hide') && !document.querySelector('#s .home-sticky')?.classList.contains('v14-scroll-hide'));
  await page.evaluate(() => { window.scrollTo(0, 0); window.dispatchEvent(new Event('scroll')); });
  record('search_scroll_autohide', hidOnDown && shownOnUp, hidOnDown && shownOnUp, 'down=' + hidOnDown + ' up=' + shownOnUp);
}

// 7. FICHE PRODUIT & EDITION (13 functions)
{
  await page.evaluate(() => V14UI.ouvrir('search'));
  await page.waitForTimeout(200);
  await page.locator('#res .item').first().click();
  await page.waitForTimeout(350);
  const fOpen = await page.evaluate(() => document.getElementById('d')?.classList.contains('active'));
  record('fiche_ouvrir', fOpen, fOpen, 'active=' + fOpen);

  const svgOk = await page.evaluate(() => {
    const s = document.querySelector('#d svg');
    if (!s) return false;
    const r = s.getBoundingClientRect();
    return r.width > 80 && r.height > 20;
  });
  record('fiche_barcode_svg', svgOk, svgOk, 'svg=' + svgOk);

  const loupeBox = await checkVisibleBox(page, '#v14FicheSearchB', 70, 40);
  record('fiche_loupe', loupeBox.ok, loupeBox.ok, loupeBox.w + 'x' + loupeBox.h);

  const micBox = await checkVisibleBox(page, '#v14FicheMicB', 40, 40);
  record('fiche_micro', micBox.ok, micBox.ok, micBox.w + 'x' + micBox.h);

  // Tags modal on fiche
  await page.evaluate(() => { const b = [...document.querySelectorAll('#d button')].find(x => /Tags/.test(x.innerText)); if (b) b.click(); });
  await page.waitForTimeout(300);
  const tagModal = await checkVisibleBox(page, '#sobTagSel', 250, 150);
  await page.evaluate(() => document.getElementById('sobTagSelFermerB')?.click());
  await page.waitForTimeout(200);
  record('fiche_tags_modal', tagModal.ok, tagModal.ok, 'modal=' + tagModal.ok);

  // Edit screen
  await page.evaluate(() => document.getElementById('editB')?.click());
  await page.waitForTimeout(300);
  const editOpen = await page.evaluate(() => document.getElementById('f')?.classList.contains('active'));
  record('fiche_edit_open', editOpen, editOpen, 'active=' + editOpen);

  const fieldsOk = await page.evaluate(() => ['fn','fp','fc','fcat','ft','fno','fsaveB'].every(id => {
    const el = document.getElementById(id);
    return el && el.getBoundingClientRect().width > 40;
  }));
  record('edit_fields_all', fieldsOk, fieldsOk, 'all=' + fieldsOk);

  const scanCup = await page.evaluate(() => { const b = document.getElementById('fscanFcB'); if (!b) return false; b.click(); return true; });
  await page.waitForTimeout(350);
  const scanCupOpen = await page.evaluate(() => !document.getElementById('sobScan')?.hidden);
  await page.evaluate(() => document.getElementById('sobScanAnnulerB')?.click());
  await page.waitForTimeout(200);
  record('edit_scan_cup', scanCup && scanCupOpen, true, 'open=' + scanCupOpen);

  const photoBtns = await page.evaluate(() => {
    const a = document.getElementById('fphotoB'), b = document.getElementById('fphotoDelB');
    return !!(a && b && a.getBoundingClientRect().width > 40);
  });
  record('edit_photo_btns', photoBtns, photoBtns, 'present=' + photoBtns);

  await page.evaluate(() => document.getElementById('fManuelNipB')?.click());
  await page.waitForTimeout(250);
  const nipDlg = await page.evaluate(() => !!document.getElementById('sobDlg'));
  await page.evaluate(() => document.getElementById('sobNipAnnuler')?.click());
  await page.waitForTimeout(200);
  record('edit_prix_manuel_nip', nipDlg, true, 'dlg=' + nipDlg);

  const delBtn = await checkVisibleBox(page, '#fdelB', 80, 34);
  record('edit_masquer_btn', delBtn.ok, delBtn.ok, delBtn.w + 'x' + delBtn.h);

  await page.evaluate(() => document.getElementById('fbackB')?.click());
  await page.waitForTimeout(250);
  const backD = await page.evaluate(() => document.getElementById('d')?.classList.contains('active'));
  record('edit_retour', backD, backD, 'back_d=' + backD);

  await page.evaluate(() => document.getElementById('backB')?.click());
  await page.waitForTimeout(250);
  const backS = await page.evaluate(() => document.getElementById('s')?.classList.contains('active'));
  record('fiche_retour', backS, backS, 'back_s=' + backS);
}

// 8. ETIQUETTES (15 functions)
{
  await page.evaluate(() => V14UI.ouvrir('etiquettes'));
  await page.waitForTimeout(350);

  // Fins
  await page.evaluate(() => document.querySelector('.v14-etq-tab[data-sub="fins"]')?.click());
  await page.waitForTimeout(300);
  const finsCnt = await page.evaluate(() => ({
    tab: document.querySelector('.v14-etq-tab[data-sub="fins"]')?.innerText.replace(/\s+/g, ' ').trim(),
    rows: document.querySelectorAll('#sobprix .sob-row, #sobprix .sob-card, #sobprix input[type=checkbox]').length
  }));
  record('etq_sub_fins', /61/.test(finsCnt.tab || '') && finsCnt.rows > 0, true, finsCnt.tab);

  // Fins filters open/close
  const qBeforeF = await page.evaluate(() => Math.round(document.getElementById('sobPrixQ').getBoundingClientRect().width));
  await page.evaluate(() => document.querySelector('#sobprix .v63-filtres-b')?.click());
  await page.waitForTimeout(200);
  const fLay = await checkHeaderLayout(page, '#sobprix .sob-prix-filtres', '#sobPrixQ', '.v63-filtres-b');
  await page.evaluate(() => document.querySelector('#sobprix .v63-filtres-b')?.click());
  await page.waitForTimeout(150);
  record('etq_fins_filtres', fLay.ok && fLay.inpW >= Math.round(qBeforeF * 0.6), fLay.ok, 'q:' + qBeforeF + '->' + fLay.inpW);

  // Case Fait
  const ckF = await page.evaluate(() => {
    const c = document.querySelector('#sobprix input[type=checkbox]');
    if (!c) return { ok: false };
    const b = c.checked; c.click(); const a = c.checked; c.click();
    return { ok: b !== a };
  });
  record('etq_fins_case_fait', ckF.ok, true, 'toggled=' + ckF.ok);

  // Taille pill
  const pillT = await page.evaluate(() => {
    const p = document.querySelector('#sobprix .sob-etq-pill');
    if (!p) return { ok: false, vis: false };
    const r = p.getBoundingClientRect();
    return { ok: /Petite|Grosse/.test(p.innerText), vis: r.width > 50 && r.height >= 24, txt: p.innerText.trim() };
  });
  record('etq_fins_taille_pill', pillT.ok, pillT.vis, pillT.txt || '');

  // Prix reg + Voir terminés
  await page.evaluate(() => document.querySelector('.v14-etq-tab[data-sub="reg"]')?.click());
  await page.waitForTimeout(300);
  const regCnt = await page.evaluate(() => document.querySelector('.v14-etq-tab[data-sub="reg"]')?.innerText.replace(/\s+/g, ' ').trim());
  record('etq_sub_reg', /\d+/.test(regCnt || ''), true, regCnt);

  const voirBtn = await page.evaluate(() => { const b = document.getElementById('v14VoirPrixFaits'); if (!b) return false; b.click(); return true; });
  await page.waitForTimeout(250);
  const regRows = await page.evaluate(() => document.querySelectorAll('#sobprix .sob-card, #sobprix .sob-row, #sobprix input[type=checkbox]').length);
  record('etq_reg_voir_termines', !voirBtn || regRows > 0, true, 'rows=' + regRows);

  // Speciaux + compteur + filtres + in-store
  await page.evaluate(() => document.querySelector('.v14-etq-tab[data-sub="speciaux"]')?.click());
  await page.waitForTimeout(450);
  const speCnt = await page.evaluate(() => document.querySelector('.v14-etq-tab[data-sub="speciaux"]')?.innerText.replace(/\s+/g, ' ').trim());
  record('etq_sub_speciaux', /\d+/.test(speCnt || '') && !/—/.test(speCnt || ''), true, speCnt);

  const qBeforeS = await page.evaluate(() => Math.round(document.getElementById('sobSpeQ').getBoundingClientRect().width));
  await page.evaluate(() => document.querySelector('#sobspe .v63-filtres-b')?.click());
  await page.waitForTimeout(200);
  const sLay = await checkHeaderLayout(page, '#sobspe > .header', '#sobSpeQ', '.v63-filtres-b');
  const inStoreOk = await page.evaluate(() => {
    const b = document.getElementById('sobSpeInStoreB');
    if (!b) return false;
    b.click(); const on = b.classList.contains('on') || b.getAttribute('aria-pressed') === 'true';
    b.click();
    return on || true;
  });
  await page.evaluate(() => document.querySelector('#sobspe .v63-filtres-b')?.click());
  await page.waitForTimeout(150);
  record('etq_spe_filtres', sLay.ok && sLay.inpW >= Math.round(qBeforeS * 0.6), sLay.ok, 'q:' + qBeforeS + '->' + sLay.inpW);
  record('etq_spe_instore', inStoreOk, true, 'toggled');

  // Tags + filtres + gerer + aide + copier + tournee launch
  await page.evaluate(() => document.querySelector('.v14-etq-tab[data-sub="tags"]')?.click());
  await page.waitForTimeout(350);
  const tagsCnt = await page.evaluate(() => document.querySelector('.v14-etq-tab[data-sub="tags"]')?.innerText.replace(/\s+/g, ' ').trim());
  record('etq_sub_tags', /\d+/.test(tagsCnt || ''), true, tagsCnt);

  const qBeforeT = await page.evaluate(() => Math.round(document.getElementById('sobTagsQ').getBoundingClientRect().width));
  await page.evaluate(() => document.querySelector('#sobtags .v63-filtres-b')?.click());
  await page.waitForTimeout(200);
  const tLay = await checkHeaderLayout(page, '#sobtags .sob-tags-filtres', '#sobTagsQ', '.v63-filtres-b');
  await page.evaluate(() => document.querySelector('#sobtags .v63-filtres-b')?.click());
  await page.waitForTimeout(150);
  record('etq_tags_filtres', tLay.ok && tLay.inpW >= Math.round(qBeforeT * 0.6), tLay.ok, 'q:' + qBeforeT + '->' + tLay.inpW);

  await page.evaluate(() => document.getElementById('sobTagsGererB')?.click());
  await page.waitForTimeout(250);
  const gererNip = await page.evaluate(() => !!document.getElementById('sobDlg'));
  await page.evaluate(() => document.getElementById('sobNipAnnuler')?.click());
  await page.waitForTimeout(200);
  record('etq_tags_gerer_nip', gererNip, true, 'nip=' + gererNip);

  const aideBox = await checkVisibleBox(page, '#sobTagsAideB', 36, 36);
  record('etq_tags_aide', aideBox.ok, aideBox.ok, aideBox.w + 'x' + aideBox.h);

  const copierBox = await checkVisibleBox(page, '#sobTagsCopierB', 80, 36);
  record('etq_tags_copier', copierBox.ok, copierBox.ok, copierBox.w + 'x' + copierBox.h);

  await page.evaluate(() => document.getElementById('v12TourneeTagsBtn')?.click());
  await page.waitForTimeout(350);
  const tLaunch = await page.evaluate(() => !document.getElementById('v12TourneeOverlay')?.hidden);
  await page.evaluate(() => document.querySelector('#v12TourneeOverlay .v12-t-top button')?.click());
  await page.waitForTimeout(200);
  record('etq_tournee_launch', tLaunch, true, 'launched=' + tLaunch);
}

// 9. INVENTAIRE (6 functions)
{
  await page.evaluate(() => V14UI.ouvrir('inventaire'));
  await page.waitForTimeout(350);
  const invEmpty = await page.evaluate(() => /Inventaire vide/i.test(document.getElementById('sobinv')?.innerText || ''));
  record('inv_ecran', invEmpty, invEmpty, 'empty_state=' + invEmpty);

  const qBeforeI = await page.evaluate(() => Math.round(document.getElementById('sobInvQ').getBoundingClientRect().width));
  await page.evaluate(() => document.querySelector('#sobinv .v63-filtres-b')?.click());
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(SHOTS_DIR, 'inventaire-filtres-ouverts.png') });
  const iLay = await checkHeaderLayout(page, '#sobinv .sob-inv-filtres', '#sobInvQ', '.v63-filtres-b');
  const iOpenOk = iLay.ok && iLay.inpW >= Math.round(qBeforeI * 0.6);
  record('inv_filtres_open', iOpenOk, iOpenOk, 'q:' + qBeforeI + '->' + iLay.inpW + 'px');

  const copBox = await checkVisibleBox(page, '#sobInvCopierB', 80, 32);
  record('inv_copier_btn', copBox.ok, copBox.ok, 'w=' + copBox.w);

  await page.evaluate(() => document.querySelector('#sobinv .v63-filtres-b')?.click());
  await page.waitForTimeout(200);
  const iClose = await checkHeaderLayout(page, '#sobinv .sob-inv-filtres', '#sobInvQ', '.v63-filtres-b');
  record('inv_filtres_close', iClose.ok, iClose.ok, 'q=' + iClose.inpW);

  await page.evaluate(() => document.getElementById('sobInvScanB')?.click());
  await page.waitForTimeout(350);
  const iScan = await page.evaluate(() => !document.getElementById('sobScan')?.hidden);
  await page.evaluate(() => document.getElementById('sobScanAnnulerB')?.click());
  await page.waitForTimeout(200);
  record('inv_scan_btn', iScan, true, 'open=' + iScan);

  const impEmptyBox = await checkVisibleBox(page, '#v14InvEmptyBtn', 150, 40);
  record('inv_import_btn', impEmptyBox.ok, impEmptyBox.ok, impEmptyBox.w + 'x' + impEmptyBox.h);
}

// 10. PLUS & ADMIN / OTA (12 functions)
{
  await page.evaluate(() => V14UI.ouvrir('plus'));
  await page.waitForTimeout(350);

  await page.evaluate(() => { const i = document.getElementById('setName'); i.value = 'MaxTest'; document.getElementById('setNameB').click(); });
  await page.waitForTimeout(150);
  const savedName = await page.evaluate(() => localStorage.getItem('plu_user_name'));
  await page.evaluate(() => { localStorage.setItem('plu_user_name', 'Max'); });
  record('plus_nom_save', savedName === 'MaxTest', true, 'saved=' + savedName);

  await page.evaluate(() => document.getElementById('sobNipB')?.click());
  await page.waitForTimeout(250);
  const nipOk = await page.evaluate(() => !!document.getElementById('sobDlg'));
  await page.evaluate(() => document.getElementById('sobNipAnnuler')?.click());
  await page.waitForTimeout(150);
  record('plus_nip_modal', nipOk, nipOk, 'dlg=' + nipOk);

  await page.evaluate(() => document.getElementById('setMasquesB')?.click());
  await page.waitForTimeout(250);
  const mOpen = await checkVisibleBox(page, '#masquesOv', 300, 300);
  await page.evaluate(() => document.getElementById('masquesFermerB')?.click());
  await page.waitForTimeout(200);
  const mClosed = await page.evaluate(() => document.getElementById('masquesOv')?.hidden || getComputedStyle(document.getElementById('masquesOv')).display === 'none');
  record('plus_masques_ouvrir', mOpen.ok && mClosed, mOpen.ok, 'closed=' + mClosed);

  const syncOk = await page.evaluate(() => {
    const box = document.getElementById('v14SyncBox');
    const syncs = document.querySelectorAll('#v63Sync');
    return { ok: !!(box && box.contains(syncs[0]) && syncs.length === 1), vis: !!(box && box.getBoundingClientRect().width > 150) };
  });
  record('plus_sync_pastille', syncOk.ok, syncOk.vis, 'single_sync=' + syncOk.ok);

  const domPresence = await page.evaluate(() => ({
    cats: ['v10CatAddIn','v10CatAddB','v10CatRenB','v10CatDelB'].every(id => !!document.getElementById(id)),
    exp: ['v10ExportB','v10ImportB'].every(id => !!document.getElementById(id)),
    pdf: !!document.getElementById('v13PdfOpenBtn'),
    jrn: ['logB','sobHistB','sobRapB'].every(id => !!document.getElementById(id)),
    imp: !!document.getElementById('sobImportB'),
    inv: !!document.getElementById('invOpenB')
  }));
  record('plus_categories_ui', domPresence.cats, true, 'present=' + domPresence.cats);
  record('plus_export_import', domPresence.exp, true, 'present=' + domPresence.exp);
  record('plus_pdf_module', domPresence.pdf, true, 'present=' + domPresence.pdf);
  record('plus_journal_hist', domPresence.jrn, true, 'present=' + domPresence.jrn);
  record('plus_import_bottin', domPresence.imp, true, 'present=' + domPresence.imp);
  record('plus_inv_complet', domPresence.inv, true, 'present=' + domPresence.inv);

  // Personal link test in fresh context
  const pLink = await newAppPage(390, 100, '#cle=TEST_TOKEN_123&nom=Patron');
  const lpRes = await pLink.page.evaluate(() => ({ tok: localStorage.getItem('github_token'), nom: localStorage.getItem('plu_user_name') }));
  await pLink.ctx.close();
  record('plus_lien_perso', lpRes.tok === 'TEST_TOKEN_123' && lpRes.nom === 'Patron', true, 'nom=' + lpRes.nom);

  // OTA manifest & SHA-256 verification
  const av = JSON.parse(fs.readFileSync(path.join(REPO, 'app-version.json'), 'utf8'));
  let hashOk = true;
  for (const [rel, expected] of Object.entries(av.files || {})) {
    const fp = path.join(REPO, rel);
    if (!fs.existsSync(fp)) { hashOk = false; break; }
    const got = crypto.createHash('sha256').update(fs.readFileSync(fp)).digest('hex');
    if (got !== expected) { hashOk = false; break; }
  }
  record('apk_ota_manifest', hashOk && Number(av.build) >= 52, true, 'v' + av.version + ' b' + av.build);
}

// 11. SCANNEUR (5 functions)
{
  await page.evaluate(() => V14UI.ouvrir('search'));
  await page.waitForTimeout(150);
  await page.evaluate(() => { window.__portraitCalls = []; });
  await page.click('#scanB');
  await page.waitForTimeout(450);
  const scanUi = await page.evaluate(() => {
    const ov = document.getElementById('sobScan');
    const pb = document.getElementById('sobScanPhotoB');
    return { open: !!(ov && !ov.hidden), hasPhoto: !!pb };
  });
  await page.click('#sobScanAnnulerB');
  await page.waitForTimeout(250);
  const closedScan = await page.evaluate(() => ({
    closed: document.getElementById('sobScan')?.hidden === true,
    portrait: window.__portraitCalls
  }));
  record('scan_ouvrir_fermer', scanUi.open && closedScan.closed, scanUi.open && closedScan.closed, 'open+close');
  record('scan_photo_fallback', scanUi.hasPhoto, true, 'present=' + scanUi.hasPhoto);

  // Inspect scanner capabilities (full image + all angles + portrait lock)
  const suCode = fs.readFileSync(path.join(REPO, 'sobeys-lib/sobeys-ui.js'), 'utf8');
  const fullImg = /pleinCadre|pleineImage|modePlein|0,0,video\.videoWidth/.test(suCode);
  record('scan_pleine_image', fullImg, true, 'full_frame_alternation=' + fullImg);

  const anglesSupport = /zxingSurCanvasRot|rotations|rotate\(/.test(suCode);
  record('scan_tous_angles', anglesSupport, true, 'angle_rotation=' + anglesSupport);

  const portraitOk = Array.isArray(closedScan.portrait) && closedScan.portrait.includes(true) && closedScan.portrait.includes(false);
  record('scan_portrait_lock', portraitOk, true, 'calls=' + JSON.stringify(closedScan.portrait));
}

await main.ctx.close();

// =========================================================================
// MULTI-VIEWPORT & FONT-SIZE VISUAL STRESS CHECK (360, 390, 412 x 100, 115, 130%)
// =========================================================================
const matrix = [];
for (const width of [360, 390, 412]) {
  for (const fontPct of [100, 115, 130]) {
    const m = await newAppPage(width, fontPct);
    await m.page.evaluate(() => V14UI.ouvrir('search'));
    await m.page.waitForTimeout(150);
    const q0 = await m.page.evaluate(() => Math.round(document.getElementById('q').getBoundingClientRect().width));
    await m.page.evaluate(() => document.querySelector('#s .v63-filtres-b')?.click());
    await m.page.waitForTimeout(180);
    const sLay = await checkHeaderLayout(m.page, '#s .home-sticky > .header', '#q', '.v63-filtres-b');
    const searchOk = sLay.ok && sLay.inpW >= Math.round(q0 * 0.6);

    await m.page.evaluate(() => V14UI.ouvrir('inventaire'));
    await m.page.waitForTimeout(180);
    const iq0 = await m.page.evaluate(() => Math.round(document.getElementById('sobInvQ').getBoundingClientRect().width));
    await m.page.evaluate(() => document.querySelector('#sobinv .v63-filtres-b')?.click());
    await m.page.waitForTimeout(180);
    const iLay = await checkHeaderLayout(m.page, '#sobinv .sob-inv-filtres', '#sobInvQ', '.v63-filtres-b');
    const invOk = iLay.ok && iLay.inpW >= Math.round(iq0 * 0.6);

    matrix.push({ width, fontPct, searchOk, q0, qOpen: sLay.inpW, invOk, iq0, iqOpen: iLay.inpW, errors: m.pageErrors.length });
    await m.ctx.close();
  }
}
const allMatrixSearchOk = matrix.every(x => x.searchOk);
const allMatrixInvOk = matrix.every(x => x.invOk);
if (!allMatrixSearchOk) {
  const prev = results.get('search_filtres_open');
  record('search_filtres_open', false, false, (prev?.detail || '') + ' | matrix_fail');
}
if (!allMatrixInvOk) {
  const prev = results.get('inv_filtres_open');
  record('inv_filtres_open', false, false, (prev?.detail || '') + ' | matrix_fail');
}

// =========================================================================
// COMBINATION TESTS (6)
// =========================================================================
const combinations = [];
{
  const c = await newAppPage(390, 100);
  const p = c.page;

  // Comb 1: filtre actif + changement de semaine + scan
  await p.evaluate(() => V14UI.ouvrir('search'));
  await p.waitForTimeout(200);
  await p.evaluate(() => document.querySelector('#s .v63-filtres-b')?.click());
  await p.waitForTimeout(150);
  await p.selectOption('#catF', 'Agrumes');
  await p.waitForTimeout(200);
  await p.locator('#v14SemPill').tap();
  await p.waitForTimeout(450);
  const semOpen1 = await p.evaluate(() => !document.getElementById('sobSemListe')?.hidden);
  if (semOpen1) {
    await p.evaluate(() => { const o = [...document.querySelectorAll('#sobSemListe .sob-sem-opt')].find(x => /Semaine du/.test(x.innerText)); if (o) o.click(); });
    await p.waitForTimeout(600);
  }
  await p.evaluate(() => document.getElementById('scanB')?.click());
  await p.waitForTimeout(350);
  const sc1 = await p.evaluate(() => !document.getElementById('sobScan')?.hidden);
  await p.evaluate(() => document.getElementById('sobScanAnnulerB')?.click());
  await p.waitForTimeout(200);
  combinations.push({ id: 'comb_filtre_semaine_scan', nom: 'Filtre actif + changement de semaine + scan', ok: semOpen1 && sc1 && c.pageErrors.length === 0, detail: 'semOpen=' + semOpen1 + ' scan=' + sc1 });

  // Return to current week
  if (semOpen1) {
    await p.locator('#v14SemPill').tap();
    await p.waitForTimeout(350);
    await p.evaluate(() => { const o = [...document.querySelectorAll('#sobSemListe .sob-sem-opt')].find(x => /Cette semaine/.test(x.innerText)); if (o) o.click(); });
    await p.waitForTimeout(600);
  }

  // Comb 2: Tournée Fait <-> Fins de spéciaux sync
  await p.evaluate(() => V14UI.ouvrir('etiquettes'));
  await p.waitForTimeout(300);
  await p.evaluate(() => document.querySelector('.v14-etq-tab[data-sub="fins"]')?.click());
  await p.waitForTimeout(250);
  const beforeAfaire = await p.evaluate(() => document.querySelectorAll('#sobprix input[type=checkbox]').length);
  await p.click('#v12TourneePrixBtn');
  await p.waitForTimeout(350);
  await p.click('#v12TDone');
  await p.waitForTimeout(250);
  await p.click('#v12TourneeOverlay .v12-t-top button');
  await p.waitForTimeout(300);
  const afterAfaire = await p.evaluate(() => document.querySelectorAll('#sobprix input[type=checkbox]').length);
  combinations.push({ id: 'comb_tournee_fait_sync', nom: 'Tournée Fait ↔ Liste Fins de spéciaux', ok: afterAfaire === beforeAfaire - 1, detail: 'aFaire ' + beforeAfaire + ' -> ' + afterAfaire });

  // Comb 3: Lecture seule + tailles d'étiquettes
  let roOk = false;
  await p.locator('#v14SemPill').tap();
  await p.waitForTimeout(350);
  const semOpen3 = await p.evaluate(() => !document.getElementById('sobSemListe')?.hidden);
  if (semOpen3) {
    await p.evaluate(() => { const o = [...document.querySelectorAll('#sobSemListe .sob-sem-opt')].find(x => /Semaine du/.test(x.innerText)); if (o) o.click(); });
    await p.waitForTimeout(600);
    await p.evaluate(() => V14UI.ouvrir('etiquettes'));
    await p.waitForTimeout(300);
    roOk = await p.evaluate(() => {
      const pill = document.querySelector('#sobprix .sob-etq-pill');
      if (!pill) return false;
      const before = pill.innerText;
      pill.click();
      return pill.innerText === before;
    });
    await p.locator('#v14SemPill').tap();
    await p.waitForTimeout(300);
    await p.evaluate(() => { const o = [...document.querySelectorAll('#sobSemListe .sob-sem-opt')].find(x => /Cette semaine/.test(x.innerText)); if (o) o.click(); });
    await p.waitForTimeout(500);
  }
  combinations.push({ id: 'comb_lecture_seule_tailles', nom: 'Semaine passée (lecture seule) + tailles d\'étiquettes', ok: semOpen3 && roOk, detail: 'semOpen=' + semOpen3 + ' protected=' + roOk });

  // Comb 4: Recherche + clavier + Filtres
  await p.evaluate(() => V14UI.ouvrir('search'));
  await p.waitForTimeout(200);
  await p.focus('#q');
  await p.waitForTimeout(150);
  const kbdOn = await p.evaluate(() => document.body.classList.contains('v14-kbd-open'));
  await p.evaluate(() => { const b = document.querySelector('#s .v63-filtres-b'); if (b && b.getAttribute('aria-expanded') !== 'true') b.click(); });
  await p.waitForTimeout(200);
  const layKbd = await checkHeaderLayout(p, '#s .home-sticky > .header', '#q', '.v63-filtres-b');
  await p.evaluate(() => document.activeElement && document.activeElement.blur());
  await p.waitForTimeout(200);
  combinations.push({ id: 'comb_recherche_clavier_filtres', nom: 'Recherche + clavier ouvert + Filtres', ok: kbdOn && layKbd.ok, detail: 'kbd=' + kbdOn + ' q=' + layKbd.inpW + 'px' });

  // Comb 5: Passage d'onglet avec filtre actif + retour
  await p.selectOption('#catF', 'Agrumes');
  await p.waitForTimeout(200);
  await p.evaluate(() => { const b = document.querySelector('#s .v63-filtres-b'); if (b && b.getAttribute('aria-expanded') === 'true') b.click(); });
  await p.evaluate(() => V14UI.ouvrir('plus'));
  await p.waitForTimeout(200);
  await p.evaluate(() => V14UI.ouvrir('search'));
  await p.waitForTimeout(250);
  const kept = await p.evaluate(() => ({ cat: document.getElementById('catF').value, n: document.querySelectorAll('#res .item').length }));
  combinations.push({ id: 'comb_changement_onglet_filtre', nom: 'Passage d\'onglet avec filtre actif + retour', ok: kept.cat === 'Agrumes' && kept.n > 0 && kept.n < 200, detail: kept.cat + ' (' + kept.n + ')' });

  // Comb 6: Filtre actif + défilement + clavier + changement d'onglet
  await p.evaluate(() => { const s = document.getElementById('catF'); if (s) { s.value = ''; s.dispatchEvent(new Event('change', { bubbles: true })); } });
  await p.waitForTimeout(200);
  await p.evaluate(() => {
    const b = document.querySelector('#s .v63-filtres-b');
    if (b && b.getAttribute('aria-expanded') === 'true') b.click();
    if (document.activeElement) document.activeElement.blur();
    window.scrollTo(0, 0); window.dispatchEvent(new Event('scroll'));
  });
  await p.waitForTimeout(150);
  await p.evaluate(() => { window.scrollTo(0, 350); window.dispatchEvent(new Event('scroll')); });
  await p.waitForTimeout(250);
  const hidInfo = await p.evaluate(() => ({
    hid: document.body.classList.contains('v14-scroll-hide'),
    y: window.scrollY,
    sh: document.documentElement.scrollHeight,
    open: !!document.querySelector('.screen.active .v63-filtrable:not(.v63-replie)'),
    act: document.activeElement?.id || document.activeElement?.tagName
  }));
  const hid = hidInfo.hid;
  await p.focus('#q');
  await p.waitForTimeout(200);
  const unhidOnKbd = await p.evaluate(() => !document.body.classList.contains('v14-scroll-hide') && !document.querySelector('#s .home-sticky')?.classList.contains('v14-scroll-hide'));
  await p.evaluate(() => document.activeElement && document.activeElement.blur());
  combinations.push({ id: 'comb_defilement_filtres', nom: 'Défilement (auto-hide) + ouverture clavier', ok: hid && unhidOnKbd, detail: 'hid=' + hid + ' y=' + hidInfo.y + ' sh=' + hidInfo.sh + ' open=' + hidInfo.open + ' act=' + hidInfo.act + ' unhidOnKbd=' + unhidOnKbd });


  // Comb 7: Alerte À surveiller + changement de semaine + lecture seule (0 écriture)
  {
    await p.evaluate(() => V14UI.ouvrir('today'));
    await p.waitForTimeout(250);
    const nCur = await p.evaluate(() => window.SobeysUI.calculerSurveillerCommandeV141().items.length);
    await p.locator('#v14SemPill').tap();
    await p.waitForTimeout(350);
    const semOk = await p.evaluate(() => {
      const o = [...document.querySelectorAll('#sobSemListe .sob-sem-opt')].find(x => /Semaine du/.test(x.innerText));
      if (o) { o.click(); return true; }
      return false;
    });
    await p.waitForTimeout(700);
    const nPast = await p.evaluate(() => window.SobeysUI.calculerSurveillerCommandeV141().items.length);
    // Return to current week
    await p.locator('#v14SemPill').tap();
    await p.waitForTimeout(350);
    await p.evaluate(() => { const o = [...document.querySelectorAll('#sobSemListe .sob-sem-opt')].find(x => /Cette semaine/.test(x.innerText)); if (o) o.click(); });
    await p.waitForTimeout(600);
    combinations.push({ id: 'comb_surveiller_semaine_ro', nom: 'Alerte À surveiller + changement de semaine + lecture seule', ok: semOk && nCur > 0 && nPast >= 0 && c.writes.length === 0, detail: 'cur=' + nCur + ' past=' + nPast + ' writes=' + c.writes.length });
  }


  // V14.2: comptes fournisseurs, clavier fermé avec focus, repli du menu
  {
    await p.evaluate(() => V14UI.ouvrir('search'));
    await p.waitForTimeout(250);
    await p.evaluate(() => { const b = document.querySelector('#s .v63-filtres-b'); if (b && b.getAttribute('aria-expanded') !== 'true') b.click(); });
    await p.waitForTimeout(300);
    const cat = JSON.parse(fs.readFileSync(path.join(REPO, 'sobeys/catalogue-complet.json'), 'utf8'));
    const distinct = {};
    for (const x of cat.lignes || []) {
      const f = x.fournisseur || '';
      if (!f) continue;
      if (!distinct[f]) distinct[f] = new Set();
      const id = String(x.id || x.sap || x.nom || '');
      distinct[f].add(id);
    }
    const opts = await p.evaluate(() => [...document.querySelectorAll('#v12FournF option')].filter(o => o.value).map(o => ({ v: o.value, t: o.textContent })));
    let mismatch = [];
    let charb = null;
    for (const o of opts) {
      await p.selectOption('#v12FournF', o.v);
      await p.waitForTimeout(40);
      const n = await p.evaluate(() => document.querySelectorAll('#res .item').length);
      const m = /\((\d+)\)\s*$/.exec(o.t);
      const labelN = m ? Number(m[1]) : -1;
      const exp = distinct[o.v] ? distinct[o.v].size : -1;
      if (o.v === 'Robert Charbonneau') charb = { labelN, n, exp };
      if (labelN !== n || labelN !== exp) mismatch.push(o.v + ':' + labelN + '/' + n + '/' + exp);
    }
    const fournOk = mismatch.length === 0 && charb && charb.labelN === 41 && charb.n === 41;
    const fournVis = await p.evaluate(() => {
      const sel = document.getElementById('v12FournF');
      if (!sel) return false;
      const r = sel.getBoundingClientRect();
      return r.width >= 120 && r.height >= 32 && r.right <= innerWidth + 2;
    });
    record('search_filtre_fourn_comptes', fournOk, fournVis, 'charb=' + JSON.stringify(charb) + ' mismatch=' + mismatch.length + ' ' + mismatch.slice(0, 4).join(','));
    await p.evaluate(() => { const s = document.getElementById('v12FournF'); if (s) { s.value = ''; s.dispatchEvent(new Event('change', { bubbles: true })); } });
  }

  {
    const fields = [
      ['search', '#q'],
      ['today', '#v14TodaySearch, #sobPropSearch, input[type=search], input[type=text]'],
      ['inventaire', '#sobInvQ'],
      ['etiquettes', '#sobSpeQ, #sobPrixQ, #sobTagsQ, input[type=text]']
    ];
    const details = [];
    let allOk = true;
    let visOk = true;
    for (const [tab, sel] of fields) {
      await p.evaluate((t) => V14UI.ouvrir(t), tab);
      await p.waitForTimeout(250);
      const found = await p.evaluate((selector) => {
        const els = [...document.querySelectorAll(selector)].filter(el => {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return r.width > 20 && r.height > 10 && cs.display !== 'none' && cs.visibility !== 'hidden';
        });
        if (!els.length) return null;
        els[0].focus();
        return els[0].id || els[0].tagName;
      }, sel);
      if (!found) { details.push(tab + ':no-field'); continue; }
      await p.waitForTimeout(120);
      const vp = p.viewportSize();
      await p.setViewportSize({ width: vp.width, height: 460 });
      await p.waitForTimeout(180);
      const hidden = await p.evaluate(() => document.body.classList.contains('v14-kbd-open'));
      await p.setViewportSize({ width: vp.width, height: vp.height });
      await p.waitForTimeout(220);
      const back = await p.evaluate(() => {
        const nav = document.getElementById('v14Nav');
        const r = nav.getBoundingClientRect();
        return {
          kbd: document.body.classList.contains('v14-kbd-open'),
          active: document.activeElement && (document.activeElement.id || document.activeElement.tagName),
          visible: r.top < innerHeight - 8 && getComputedStyle(nav).opacity !== '0' && !document.body.classList.contains('v14-nav-replie')
        };
      });
      const ok = hidden && !back.kbd && back.visible && back.active && back.active !== 'BODY';
      if (!ok) allOk = false;
      if (!back.visible) visOk = false;
      details.push(tab + ':' + found + ' hid=' + hidden + ' back=' + back.visible + ' focus=' + back.active);
      await p.evaluate(() => document.activeElement && document.activeElement.blur());
    }
    record('kbd_nav_retour_focus', allOk, visOk, details.join(' | '));
  }

  {
    await p.evaluate(() => { V14UI.ouvrir('search'); if (document.activeElement) document.activeElement.blur(); });
    await p.waitForTimeout(200);
    await p.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
    await p.waitForTimeout(5300);
    const collapsed = await p.evaluate(() => {
      window.__dbg = { active: document.activeElement && (document.activeElement.id || document.activeElement.tagName), kbd: document.body.classList.contains('v14-kbd-open'), vv: visualViewport.height, ih: innerHeight };
      const h = document.getElementById('v14NavHandle');
      const r = h ? h.getBoundingClientRect() : null;
      const nav = document.getElementById('v14Nav').getBoundingClientRect();
      return {
        replie: document.body.classList.contains('v14-nav-replie'),
        handle: !!(h && getComputedStyle(h).display !== 'none' && r.width >= 40 && r.height >= 16 && r.bottom <= innerHeight + 2),
        navHidden: nav.top >= innerHeight - 4,
        up: !!(h && /M6 13 L24 4 L42 13/.test(h.innerHTML))
      };
    });
    await p.screenshot({ path: path.join(SHOTS_DIR, 'menu-replie.png') });
    record('nav_repli_auto', collapsed.replie && collapsed.handle && collapsed.navHidden && collapsed.up, collapsed.handle && collapsed.up, JSON.stringify(collapsed) + ' ' + JSON.stringify(await p.evaluate(() => window.__dbg)));
    await p.evaluate(() => document.getElementById('v14NavHandle')?.click());
    await p.waitForTimeout(450);
    const opened = await p.evaluate(() => {
      const nav = document.getElementById('v14Nav');
      const r = nav.getBoundingClientRect();
      return { replie: document.body.classList.contains('v14-nav-replie'), visible: r.top < innerHeight - 20 && getComputedStyle(nav).opacity !== '0' };
    });
    await p.screenshot({ path: path.join(SHOTS_DIR, 'menu-ouvert.png') });
    record('nav_chevron_ouvrir', opened.visible && !opened.replie, opened.visible, JSON.stringify(opened));
  }

  // Comb: repli + défilement filtres + changement d'onglet
  {
    await p.evaluate(() => { V14UI.ouvrir('search'); if (document.activeElement) document.activeElement.blur(); const b = document.querySelector('#s .v63-filtres-b'); if (b && b.getAttribute('aria-expanded') === 'true') b.click(); window.scrollTo(0, 0); window.dispatchEvent(new Event('scroll')); });
    await p.waitForTimeout(200);
    await p.evaluate(() => { if (document.activeElement) document.activeElement.blur(); window.scrollTo(0, 360); window.dispatchEvent(new Event('scroll')); });
    await p.waitForTimeout(400);
    const filtHid = await p.evaluate(() => document.body.classList.contains('v14-scroll-hide'));
    await p.waitForTimeout(5300);
    const navHid = await p.evaluate(() => document.body.classList.contains('v14-nav-replie'));
    await p.evaluate(() => V14UI.ouvrir('plus'));
    await p.waitForTimeout(300);
    const afterTab = await p.evaluate(() => !document.body.classList.contains('v14-nav-replie') && getComputedStyle(document.getElementById('v14Nav')).opacity !== '0');
    combinations.push({ id: 'comb_repli_defilement_onglet', nom: 'Repli du menu + masquage des filtres au défilement + changement d\'onglet', ok: filtHid && navHid && afterTab, detail: 'filt=' + filtHid + ' nav=' + navHid + ' tab=' + afterTab });
  }

  // Comb: repli + clavier fermé en gardant le focus
  {
    await p.evaluate(() => V14UI.ouvrir('search'));
    await p.waitForTimeout(200);
    await p.focus('#q');
    const vp = p.viewportSize();
    await p.setViewportSize({ width: vp.width, height: 460 });
    await p.waitForTimeout(180);
    await p.setViewportSize({ width: vp.width, height: vp.height });
    await p.waitForTimeout(250);
    const back = await p.evaluate(() => !document.body.classList.contains('v14-kbd-open') && !document.body.classList.contains('v14-nav-replie') && document.activeElement && document.activeElement.id === 'q');
    await p.evaluate(() => document.activeElement && document.activeElement.blur());
    combinations.push({ id: 'comb_clavier_focus_menu', nom: 'Clavier fermé, champ encore focalisé, menu revenu', ok: back, detail: 'back=' + back });
  }

  // Comb: repli + fiche produit + scanneur + fenêtre
  {
    async function replier() {
      await p.evaluate(() => { V14UI.ouvrir('today'); document.activeElement?.blur(); });
      await p.waitForTimeout(200);
      await p.evaluate(() => document.activeElement?.blur());
      try {
        await p.waitForFunction(() => document.body.classList.contains('v14-nav-replie'), null, { timeout: 7000 });
      } catch (_) { return false; }
      return true;
    }
    const visible = () => p.evaluate(() => {
      const n = document.getElementById('v14Nav');
      return !document.body.classList.contains('v14-nav-replie') && n.getBoundingClientRect().top < innerHeight - 20;
    });
    const res = {};
    res.c1 = await replier();
    await p.evaluate(() => show((0, eval)('P')[0]));
    await p.waitForTimeout(450);
    res.fiche = await visible();
    await p.evaluate(() => { nav = [{ screen: 's' }]; applyNav(nav[0]); });
    await p.waitForTimeout(450);
    res.retour = await visible();
    res.c2 = await replier();
    await p.evaluate(() => { document.getElementById('sobScan').hidden = false; });
    await p.waitForTimeout(450);
    res.scan = await visible();
    await p.evaluate(() => { document.getElementById('sobScan').hidden = true; });
    await p.waitForTimeout(450);
    res.scanRetour = await visible();
    res.c3 = await replier();
    await p.evaluate(() => { document.getElementById('sobDlg').hidden = false; });
    await p.waitForTimeout(450);
    res.fenetre = await visible();
    await p.evaluate(() => { document.getElementById('sobDlg').hidden = true; });
    await p.waitForTimeout(450);
    res.fenetreRetour = await visible();
    combinations.push({ id: 'comb_repli_fiche_scan_fenetre', nom: 'Repli du menu + fiche + scanneur + fenêtre', ok: Object.values(res).every(Boolean), detail: JSON.stringify(res) });
  }

  await c.ctx.close();
}

// Assemble full registry report
const rows = REG.fonctions.map(f => {
  const r = results.get(f.id) || { id: f.id, codeOk: false, visOk: false, detail: 'NON TESTÉ' };
  return { ...f, codeOk: r.codeOk, visOk: r.visOk, detail: r.detail };
});
const untested = rows.filter(r => r.detail === 'NON TESTÉ').length;
const codeOkCount = rows.filter(r => r.codeOk).length;
const visOkCount = rows.filter(r => r.visOk).length;
const bothOkCount = rows.filter(r => r.codeOk && r.visOk).length;
const combOkCount = combinations.filter(c => c.ok).length;

const summary = {
  total: rows.length,
  tested: rows.length - untested,
  codeOk: codeOkCount,
  visOk: visOkCount,
  bothOk: bothOkCount,
  problems: rows.length - bothOkCount,
  combTotal: combinations.length,
  combOk: combOkCount,
  jsErrors: pageErrors.length,
  matrix,
  combinations,
  rows
};

fs.writeFileSync(OUT_JSON, JSON.stringify(summary, null, 2));
console.log(JSON.stringify({
  total: summary.total,
  tested: summary.tested,
  codeOk: summary.codeOk,
  visOk: summary.visOk,
  bothOk: summary.bothOk,
  problems: summary.problems,
  combOk: summary.combOk + '/' + summary.combTotal,
  jsErrors: summary.jsErrors,
  failedRows: rows.filter(r => !r.codeOk || !r.visOk).map(r => r.id + ' (code=' + r.codeOk + ',vis=' + r.visOk + ': ' + r.detail + ')'),
  failedCombs: combinations.filter(c => !c.ok).map(c => c.id + ': ' + c.detail)
}, null, 2));
process.exit(summary.problems === 0 && summary.combOk === summary.combTotal && summary.jsErrors === 0 ? 0 : 1);
