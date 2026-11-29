// Interface « bottin Sobeys » pour l'app PLU IGA (version TEST). Module chargé après le script principal.
// Utilise les fonctions globales de l'app : P, saveLocal, setBase, refreshUI, ensureIds, pushNav, handleAppBack,
// listDir, ghHeaders, getGitHubToken, userName, setStatus, show, LS, GITHUB_OWNER, GITHUB_REPO, JsBarcode.
import * as pdfjs from './pdf.min.js';
import { parseBottin, extrairePages } from './bottin-core.js';
import { preparerImport, majNotesDepuisP, clesProduit } from './bottin-import.js';
pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdf.worker.min.js', import.meta.url).href;

const DOSSIER = (window.SOBEYS_TEST && SOBEYS_TEST.dossier) || '';
const SOB = DOSSIER + 'sobeys/';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const argent = (c) => (c == null ? '—' : (c / 100).toFixed(2).replace('.', ',') + ' $');
const fmtPrix = (p) => !p ? '—' : p.prix != null ? argent(p.prix) : `${argent(p.parKg)}/kg · ${argent(p.parLb)}/lb`;
const dateFr = (iso) => { if (!iso) return '—'; const [y, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}/${y}`; };

// ---------- petit magasin IndexedDB (catalogue, notes, historique, rapport)
let _db;
function db() {
  if (_db) return _db;
  _db = new Promise((res, rej) => { const r = indexedDB.open(((window.SOBEYS_TEST && SOBEYS_TEST.prefixe) || '') + 'sobeys', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  return _db;
}
async function kvGet(k) { const d = await db(); return new Promise((res) => { const t = d.transaction('kv').objectStore('kv').get(k); t.onsuccess = () => res(t.result ?? null); t.onerror = () => res(null); }); }
async function kvSet(k, v) { const d = await db(); return new Promise((res, rej) => { const tx = d.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }

const etat = { catalogue: null, meta: null, notes: null, index: null, rapport: null, enCours: null };
async function chargerCache() {
  for (const k of ['catalogue', 'meta', 'notes', 'index', 'rapport']) etat[k] = await kvGet(k);
  majInfo();
}

// ---------- GitHub (fichiers JSON du dossier de test)
const api = (path) => `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${path}`;
async function shaDe(path) {
  const i = path.lastIndexOf('/');
  const l = await listDir(i >= 0 ? path.slice(0, i) : '');
  const e = (Array.isArray(l) ? l : []).find((x) => x.name === path.slice(i + 1));
  return e ? e.sha : null;
}
async function lireJSON(path) {
  const h = ghHeaders(); h.Accept = 'application/vnd.github.raw';
  const r = await fetch(api(path) + `?ref=main&t=${Date.now()}`, { headers: h, cache: 'no-store' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('GitHub ' + r.status);
  return JSON.parse(await r.text());
}
const b64 = (s) => { const u = new TextEncoder().encode(s); let b = ''; for (let i = 0; i < u.length; i += 0x8000) b += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(b); };
async function ecrireJSON(path, obj, message, indent) {
  const sha = await shaDe(path);
  const body = { message, content: b64(JSON.stringify(obj, null, indent)), branch: 'main' };
  if (sha) body.sha = sha;
  const r = await fetch(api(path), { method: 'PUT', headers: ghHeaders(true), body: JSON.stringify(body) });
  if (!r.ok) { const e = new Error(`GitHub ${r.status} (${path})`); e.status = r.status; throw e; }
  const j = await r.json().catch(() => ({}));
  return j.content && j.content.sha;
}

// ---------- appelé par l'app pendant la synchro : un nouveau bottin a-t-il été importé par quelqu'un d'autre ?
async function verifierMeta() {
  const meta = await lireJSON(SOB + 'meta.json');
  if (!meta || meta.importId === LS.getItem('sobeys_import_id')) return false;
  const [catalogue, notes, index] = await Promise.all([lireJSON(SOB + 'catalogue.json'), lireJSON(SOB + 'notes.json'), lireJSON(SOB + 'historique/index.json')]);
  Object.assign(etat, { meta, catalogue, notes, index });
  await Promise.all([kvSet('meta', meta), kvSet('catalogue', catalogue), kvSet('notes', notes), kvSet('index', index)]);
  { let av = []; try { av = JSON.parse(LS.getItem('sobeys_retires') || '[]'); } catch (e) {} LS.setItem('sobeys_retires', JSON.stringify([...new Set([...av, ...(meta.retiresIds || [])])])); }
  LS.setItem('sobeys_import_id', meta.importId);
  majInfo();
  setStatus(`📥 Nouveau bottin du ${dateFr(meta.dateEffective)} chargé par ${meta.importePar || '?'}.`);
  return true;
}

// ---------- appelé après 💾 : range les notes modifiées dans sobeys/notes.json (par PLU / code-barres / # commande)
async function pousserNotes() {
  let store = null; try { store = await lireJSON(SOB + 'notes.json'); } catch (e) { store = etat.notes; }
  const m = majNotesDepuisP(store || etat.notes, P, userName());
  if (!m.changees) return 0;
  await ecrireJSON(SOB + 'notes.json', m.store, `Notes par code (${userName()})`, 1);
  etat.notes = m.store; await kvSet('notes', m.store);
  return m.changees;
}

// ---------- IMPORT
function lancerImport() { const f = $('sobFile'); f.value = ''; f.click(); }
function progression(txt, pct) {
  const o = $('sobProg'); o.hidden = !txt; if (!txt) return;
  $('sobProgTxt').textContent = txt; $('sobProgBar').style.width = (pct || 0) + '%';
}
async function lireFichier(file) {
  try {
    progression('Ouverture du PDF…', 2);
    const buf = await file.arrayBuffer();
    const sha = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buf))).map((b) => b.toString(16).padStart(2, '0')).join('');
    const G = await (await fetch(new URL('./gabarit.json', import.meta.url), { cache: 'no-store' })).json();
    const t0 = performance.now();
    const pages = await extrairePages(pdfjs, new Uint8Array(buf), { onPage: (n, t) => progression(`Lecture… page ${n} sur ${t}`, 5 + 85 * n / t) });
    progression('Vérification…', 92);
    const res = parseBottin({ pages, gabarit: G, pdfSha256: sha, lecteur: 'app PLU (pdf.js)' });
    // dernière version des fichiers Sobeys (GitHub si possible, sinon le téléphone)
    let notes = etat.notes, index = etat.index, cata = etat.catalogue;
    try { const [n, i, c] = await Promise.all([lireJSON(SOB + 'notes.json'), lireJSON(SOB + 'historique/index.json'), lireJSON(SOB + 'catalogue.json')]); notes = n ?? notes; index = i ?? index; cata = c ?? cata; } catch (e) { /* hors ligne */ }
    const prep = preparerImport({ resultat: res, ancienP: P, ancienCatalogue: cata, notesStore: notes, histIndex: index, auteur: userName() });
    // règles bloquantes de l'import (en plus de celles du lecteur)
    const min = G.validation.minProduitsVsAncienPct;
    if (P.length && prep.resume.produitsApres < P.length * min / 100)
      res.rapport.items.unshift({ niveau: 'rouge', code: 'trop_peu_de_produits', message: `Seulement ${prep.resume.produitsApres} produits lus pour ${P.length} dans la base actuelle (minimum ${min} %).`, page: null, cmd: null, nom: null });
    if (!res.ventes.length) res.rapport.items.unshift({ niveau: 'rouge', code: 'aucun_produit', message: 'Aucun produit lu dans ce PDF.', page: null, cmd: null, nom: null });
    const rouges = res.rapport.items.filter((i) => i.niveau === 'rouge').length;
    res.meta.etat = rouges ? 'rouge' : res.rapport.items.length ? 'orange' : 'vert';
    res.rapport.etat = res.meta.etat;
    etat.enCours = { res, prep, G, fichier: file.name, ms: Math.round(performance.now() - t0), memePdf: etat.meta && etat.meta.pdfSha256 === sha };
    progression(null);
    pushNav({ screen: 'sobrap' });
  } catch (e) {
    progression(null); console.error(e);
    alert('❌ Impossible de lire ce PDF : ' + e.message);
  }
}

function blocAlertes(items, niveau, G) {
  const its = items.filter((i) => i.niveau === niveau);
  if (!its.length) return '<p class="sob-muted">Rien.</p>';
  const LAB = { cup_partage: 'Code-barres partagé par plusieurs produits', type_vente_ambigu: 'Vrac ou emballé ? (à confirmer)', cout_absent: 'Coûtant absent', caractere_illisible: 'Accent perdu dans le PDF (réparé)', qte_deduite: 'Quantité par caisse déduite', vendant_absent: 'Vendant absent', aucun_code_vente: 'Ni PLU ni code-barres', special_pas_moins_cher: 'Spécial pas moins cher que le régulier', marge_incoherente: 'Marge qui ne colle pas au coûtant', format_inconnu: 'Format de caisse non reconnu', pas_un_bottin: "Ce n'est pas un bottin Sobeys", entete_absente: 'En-tête de page introuvable', compte_page: 'Compte incohérent sur une page', trop_peu_de_produits: 'Trop peu de produits', aucun_produit: 'Aucun produit', cmd_double: '# commande en double', code_barre_different: 'Code-barres ≠ # commande', chiffre_controle: 'Chiffre de contrôle invalide', plu_double_ventes: 'PLU en double', cup_double_ventes: 'Code-barres en double', mot_non_classe: 'Texte non rangé', champ_multiple: 'Plusieurs valeurs pour un champ' };
  const par = new Map(); its.forEach((i) => { if (!par.has(i.code)) par.set(i.code, []); par.get(i.code).push(i); });
  return [...par.entries()].sort((a, b) => b[1].length - a[1].length).map(([code, L]) =>
    `<details class="sob-det"><summary>${esc(LAB[code] || code)} <b>(${L.length})</b></summary>` +
    L.slice(0, 300).map((i) => `<div class="sob-al">${i.page ? `<span class="sob-pg">p. ${i.page}</span>` : ''}${i.nom ? `<b>${esc(i.nom)}</b><br>` : ''}<span>${esc(i.message)}</span></div>`).join('') +
    (L.length > 300 ? `<div class="sob-muted">… ${L.length - 300} autres</div>` : '') + '</details>').join('');
}
function questions(items, G) {
  const qs = (G.questionsOuvertes || []).map((q) => ({ q, n: items.filter((i) => i.code === q.code && (!q.contient || String(i.message).includes(q.contient))).length })).filter((x) => x.n);
  if (!qs.length) return '';
  return `<h3>❓ Questions en attente pour Max</h3>` + qs.map(({ q, n }) => `<div class="sob-q">${esc(q.texte)} <span class="sob-muted">(${n} cas — comportement actuel gardé)</span></div>`).join('');
}
function renderRapport() {
  const box = $('sobRapBody');
  const ec = etat.enCours;
  const r = ec ? ec.res.rapport : etat.rapport;
  if (!r) { box.innerHTML = '<p class="sob-muted">Aucun rapport. Utilise « 📥 Nouvelle base de données ».</p>'; $('sobRapActions').innerHTML = ''; return; }
  const m = ec ? ec.res.meta : r.meta, c = m.compte || {}, s = ec ? ec.prep.resume : (r.resume || null);
  const badge = { vert: ['🟢 TOUT EST BEAU', '#2e7d32'], orange: ['🟠 À VÉRIFIER — on peut remplacer', '#e67e22'], rouge: ['🔴 BLOQUÉ — rien ne sera remplacé', '#c62828'] }[r.etat];
  const G = ec ? ec.G : { questionsOuvertes: [] };
  const nR = r.items.filter((i) => i.niveau === 'rouge').length, nO = r.items.filter((i) => i.niveau === 'orange').length;
  box.innerHTML = `
    <div class="sob-badge" style="background:${badge[1]}">${badge[0]}</div>
    ${ec && ec.memePdf ? '<div class="sob-q">ℹ️ C\'est le même PDF que le bottin déjà chargé. Remplacer refera la base à partir de ce PDF (tes notes et photos restent).</div>' : ''}
    <h3>🟢 Le bottin</h3>
    <table class="sob-t">
      <tr><td>Magasin / département</td><td><b>${esc(m.magasin)} / ${esc(m.departement)}</b></td></tr>
      <tr><td>Date effective</td><td><b>${dateFr(m.dateEffective)}</b> (imprimé le ${dateFr(m.imprimeLe)})</td></tr>
      <tr><td>Pages lues</td><td><b>${c.pages ?? '—'}</b>${ec ? ` en ${(ec.ms / 1000).toFixed(1)} s` : ''}</td></tr>
      <tr><td>Lignes de commande</td><td><b>${c.lignesCommande ?? '—'}</b></td></tr>
      <tr><td>Produits vendables (pertes/ventes)</td><td><b>${c.produitsVendables ?? '—'}</b></td></tr>
      <tr><td>Produits en spécial</td><td><b>${c.avecSpecial ?? '—'}</b></td></tr>
      <tr><td>Prix au kilo / à la livre</td><td><b>${c.prixKgLb ?? '—'}</b></td></tr>
    </table>
    ${s ? `<h3>🔁 Par rapport à la base actuelle</h3>
    <table class="sob-t">
      <tr><td>Produits avant → après</td><td><b>${s.produitsAvant} → ${s.produitsApres}</b></td></tr>
      <tr><td>Nouveaux</td><td><b>${s.nouveaux}</b></td></tr>
      <tr><td>Disparus (vont dans 🗂️ Disparus)</td><td><b>${s.disparus}</b></td></tr>
      <tr><td>Formats regroupés (même PLU / code)</td><td><b>${s.fusionnes}</b></td></tr>
      <tr><td>Revenus</td><td><b>${s.revenus}</b></td></tr>
      <tr><td>Fiches modifiées (nom, PLU, code, catégorie)</td><td><b>${s.modifies}</b></td></tr>
      <tr><td>Prix changés</td><td><b>${s.comparaisonPrix ? s.prixChanges : '— (1er bottin)'}</b></td></tr>
      <tr><td>Photos gardées</td><td><b>${s.photosGardees} / ${s.photosAvant}</b></td></tr>
      <tr><td>Notes (gardées / orphelines)</td><td><b>${s.notesActives} / ${s.notesOrphelines}</b></td></tr>
    </table>` : ''}
    ${questions(r.items, G)}
    <h3>🔴 Bloquant (${nR})</h3>${blocAlertes(r.items, 'rouge')}
    <h3>🟠 À vérifier (${nO})</h3>${blocAlertes(r.items, 'orange')}`;
  const act = $('sobRapActions');
  if (!ec && etat.vientDeRemplacer) { act.innerHTML = `<div class="sob-badge" style="background:#2e7d32">✅ Base remplacée : ${P.length} produits. Les autres téléphones la recevront à leur prochaine synchro.</div><button class="btn p sob-gros" id="sobFiniB">OK</button>`; $('sobFiniB').onclick = () => { etat.vientDeRemplacer = false; resetToRoot(); }; return; }
  if (!ec) { act.innerHTML = `<div class="sob-muted">Rapport du bottin importé le ${dateFr(r.importeLe || (etat.meta && etat.meta.importeLe))}.</div>`; return; }
  act.innerHTML = r.etat === 'rouge'
    ? `<button class="btn" id="sobAnnulerB">Fermer</button><div class="sob-muted">Le remplacement est bloqué tant qu'il y a du 🔴.</div>`
    : `<button class="btn p sob-gros" id="sobRemplacerB">✅ Remplacer la base (${ec.prep.resume.produitsApres} produits)</button><button class="btn" id="sobAnnulerB">Annuler</button>`;
  $('sobAnnulerB').onclick = () => { etat.enCours = null; handleAppBack(); };
  if ($('sobRemplacerB')) $('sobRemplacerB').onclick = remplacer;
}

async function remplacer() {
  const ec = etat.enCours; if (!ec || ec.res.meta.etat === 'rouge') return;
  const s = ec.prep.resume;
  if (!getGitHubToken()) return;
  if (!confirm(`Remplacer la base de test ?\n\n${s.produitsAvant} produits → ${s.produitsApres}\n${s.disparus} disparus (gardés dans 🗂️ Disparus)\nPhotos et notes conservées.`)) return;
  const btn = $('sobRemplacerB'); btn.disabled = true;
  const { prep, res } = ec;
  const id = res.meta.importId, qui = userName();
  try {
    const rapport = { ...res.rapport, meta: prep.meta, resume: prep.resume, importeLe: prep.meta.importeLe };
    const etapes = [
      [SOB + 'catalogue.json', res.catalogue, 0], [SOB + 'notes.json', prep.notes, 1], [prep.historiqueFichier.replace(/^sobeys\//, SOB), prep.historique, 1],
      [SOB + 'historique/index.json', prep.index, 1], [SOB + 'rapports/' + id.replace(/[^0-9A-Za-z-]/g, '') + '.json', rapport, 1], [SOB + 'meta.json', prep.meta, 1],
    ];
    let k = 0;
    for (const [path, obj, ind] of etapes) { btn.textContent = `⏳ Envoi ${++k}/${etapes.length + 1}…`; await ecrireJSON(path, obj, `Bottin Sobeys ${res.meta.dateEffective} : ${path.split('/').pop()} (${qui})`, ind || undefined); }
    btn.textContent = `⏳ Envoi ${etapes.length + 1}/${etapes.length + 1}…`;
    const shaP = await ecrireJSON(GITHUB_FILE, prep.nouveauP, `Remplacement complet par le bottin Sobeys du ${dateFr(res.meta.dateEffective)} (${prep.nouveauP.length} produits, ${qui})`, 2);
    P = prep.nouveauP; ensureIds(P); setBase(P, shaP); saveLocal();
    LS.setItem('sobeys_import_id', id); { let av = []; try { av = JSON.parse(LS.getItem('sobeys_retires') || '[]'); } catch (e) {} const ids = new Set(P.map((x) => x._id)); LS.setItem('sobeys_retires', JSON.stringify([...new Set([...av, ...prep.meta.retiresIds])].filter((x) => !ids.has(x)))); }
    Object.assign(etat, { catalogue: res.catalogue, meta: prep.meta, notes: prep.notes, index: prep.index, rapport, enCours: null });
    await Promise.all([kvSet('catalogue', res.catalogue), kvSet('meta', prep.meta), kvSet('notes', prep.notes), kvSet('index', prep.index), kvSet('rapport', rapport)]);
    etat.vientDeRemplacer = true; refreshUI(); majInfo();
    setStatus(`✅ Base remplacée par le bottin du ${dateFr(res.meta.dateEffective)} — ${P.length} produits.`);
    alert(`✅ Base remplacée : ${P.length} produits.\n${s.disparus} disparus, ${s.nouveaux} nouveaux.`);
    renderRapport();
  } catch (e) {
    console.error(e); btn.disabled = false; btn.textContent = '✅ Réessayer le remplacement';
    alert('❌ Envoi sur GitHub interrompu (' + e.message + ').\nLa base du téléphone n\'a pas été remplacée. Réessaie quand tu auras du réseau.');
  }
}

// ---------- DISPARUS / HISTORIQUE
async function renderHistorique() {
  const box = $('sobHistBody');
  const idx = etat.index;
  if (!idx) { box.innerHTML = '<p class="sob-muted">Aucun import encore.</p>'; return; }
  const dern = idx.imports[idx.imports.length - 1];
  let h = `<h3>📅 Imports</h3>` + idx.imports.slice().reverse().map((i) => `<div class="sob-al"><b>Bottin du ${dateFr(i.dateEffective)}</b> — importé le ${dateFr(i.importeLe)} par ${esc(i.importePar)}<br><span class="sob-muted">${i.resume.produitsAvant} → ${i.resume.produitsApres} produits · ${i.resume.nouveaux} nouveaux · ${i.resume.disparus} disparus · ${i.resume.fusionnes} regroupés</span></div>`).join('');
  h += `<h3>🗂️ Produits disparus (${idx.disparusActifs.length})</h3>`;
  h += idx.disparusActifs.length ? idx.disparusActifs.slice().reverse().map((d) => `<div class="sob-al"><b>${esc(d.nom)}</b><br><span class="sob-muted">${d.plu ? 'PLU ' + esc(d.plu) + ' · ' : ''}${d.cup ? esc(d.cup) + ' · ' : ''}${esc(d.cat || '')} · disparu au bottin du ${dateFr(d.depuis)}${d.photo ? ' · 📷 photo gardée' : ''}</span>${d.notes && d.notes.length ? `<div class="sob-q">📝 ${esc(d.notes.join(' · '))}</div>` : ''}</div>`).join('') : '<p class="sob-muted">Aucun.</p>';
  const orph = (etat.notes && etat.notes.notes || []).filter((n) => n.etat === 'orpheline');
  if (orph.length) h += `<h3>📝 Notes orphelines (${orph.length})</h3><p class="sob-muted">Gardées : elles reviendront si le produit revient.</p>` + orph.map((n) => `<div class="sob-al"><b>${esc(n.cle)}</b> — ${esc(n.texte)}</div>`).join('');
  box.innerHTML = h;
  // détails du dernier import (chargés depuis GitHub au besoin)
  if (dern) {
    try {
      const hist = await lireJSON(SOB + 'historique/' + dern.fichier);
      if (hist) {
        const li = (arr, f) => arr.length ? arr.slice(0, 100).map(f).join('') : '<p class="sob-muted">Aucun.</p>';
        box.insertAdjacentHTML('beforeend', `<h3>🔎 Dernier import en détail</h3>
          <details class="sob-det"><summary>Nouveaux (${hist.nouveaux.length})</summary>${li(hist.nouveaux, (x) => `<div class="sob-al">${esc(x.nom)}</div>`)}</details>
          <details class="sob-det"><summary>Formats regroupés (${hist.fusionnes.length})</summary>${li(hist.fusionnes, (x) => `<div class="sob-al">${esc(x.ancienNom)} <span class="sob-muted">→</span> ${esc(x.nom)}</div>`)}</details>
          <details class="sob-det"><summary>Fiches modifiées (${hist.changes.length})</summary>${li(hist.changes, (x) => `<div class="sob-al"><b>${esc(x.nom)}</b><br><span class="sob-muted">${esc(Object.entries(x.ch).map(([k, [a, b]]) => `${k} : ${a} → ${b}`).join(' · '))}</span></div>`)}</details>
          <details class="sob-det"><summary>Prix / lignes changés (${hist.lignesChangees.length})</summary>${li(hist.lignesChangees, (x) => `<div class="sob-al"><b>${esc(x.nom)}</b><br><span class="sob-muted">${esc(Object.entries(x.ch).map(([k, [a, b]]) => `${k} : ${typeof a === 'number' ? argent(a) : a} → ${typeof b === 'number' ? argent(b) : b}`).join(' · '))}</span></div>`)}</details>`);
      }
    } catch (e) { /* hors ligne */ }
  }
}

// ---------- CODES SCANNÉS → produit (recherche pour passer les commandes)
// Tout est ramené à des chiffres sans zéros au début. Un code scanné correspond à un code connu
// s'il est identique, ou s'il est identique + 1 chiffre de contrôle valide (Luhn pour le code-barres
// de commande <…>, modulo 10 UPC/EAN pour les CUP). Les codes-barres à poids variable 2 PPPPP xxxxx
// des fruits et légumes renvoient au PLU PPPPP.
const chiffres = (s) => String(s ?? '').replace(/\D/g, '');
const sansZeros = (s) => chiffres(s).replace(/^0+/, '');
function gtinOk(d) { // d = chiffres avec le contrôle à la fin (UPC-A, EAN-8/13, GTIN-14)
  let t = 0; const n = d.length;
  for (let i = 0; i < n - 1; i++) t += Number(d[n - 2 - i]) * (i % 2 === 0 ? 3 : 1);
  return (10 - (t % 10)) % 10 === Number(d[n - 1]);
}
function luhn(d) { let t = 0; for (let i = 0; i < d.length; i++) { let v = Number(d[d.length - 1 - i]); if (i % 2 === 1) { v *= 2; if (v > 9) v -= 9; } t += v; } return t % 10 === 0; }
// Code unité (emballage) : le bottin écrit le CUP sur 12 chiffres SANS le chiffre de contrôle (ex. 07-15756-30009).
// Le code-barres sur l'emballage = ces chiffres + contrôle : UPC-A (12 chiffres, on enlève le 0 du début) ou EAN-13.
// Vérifié : 07-15756-30009 → 715756300099 = bleuets bio Driscoll's.
function gtinControle(corps) { let t = 0; for (let i = 0; i < corps.length; i++) t += Number(corps[corps.length - 1 - i]) * (i % 2 === 0 ? 3 : 1); return String((10 - (t % 10)) % 10); }
function codeUnite(cup) {
  const d = chiffres(cup); if (d.length !== 12) return null;
  if (d[0] === '0') { const u = d.slice(1) + gtinControle(d.slice(1)); return { scan: u, type: 'UPC-A', format: 'UPC' }; }
  const e = d + gtinControle(d); return { scan: e, type: 'EAN-13', format: 'EAN13' };
}
function luhnControle(corps) { let t = 0; for (let i = 0; i < corps.length; i++) { let v = Number(corps[corps.length - 1 - i]); if (i % 2 === 0) { v *= 2; if (v > 9) v -= 9; } t += v; } return String((10 - (t % 10)) % 10); }
let indexCodes = null, indexCle = null;
function lignesDe(p) {
  const L = etat.catalogue ? etat.catalogue.lignes : [];
  if (!p || !L.length) return [];
  const cmds = new Set((p.sobeys && p.sobeys.cmd) || []);
  if (!cmds.size && String(p._id || '').startsWith('p_')) cmds.add(String(p._id).slice(2));
  return L.filter((x) => !x.interne && cmds.has(x.cmd));
}
function construireIndex() {
  const cle = [etat.catalogue, P, P.length];
  if (indexCodes && indexCle && cle.every((v, i) => v === indexCle[i])) return indexCodes;
  const m = new Map(); // code normalisé → { p, sorte }
  const ajoute = (code, p, sorte) => { const k = sansZeros(code); if (k.length < 3) return; if (!m.has(k)) m.set(k, []); const a = m.get(k); const e = a.find((e) => e.p === p); if (!e) a.push({ p, sorte }); else if (e.sorte !== sorte) e.sorte = 'les deux'; };
  for (const p of P) {
    if (p.p) ajoute(p.p, p, 'unite');
    if (p.c) ajoute(p.c, p, 'unite');
    for (const c of (p.sobeys && p.sobeys.codes) || []) ajoute(c, p, 'unite');
    for (const x of lignesDe(p)) {
      ajoute(x.cmd, p, 'caisse'); ajoute(x.codeBarreCmd, p, 'caisse');
      for (const c of [x.cup, x.cupAlt]) if (c) { ajoute(c, p, 'unite'); const u = codeUnite(c); if (u) ajoute(u.scan, p, 'unite'); }
      if (x.plu) ajoute(x.plu, p, 'unite');
    }
    for (const c of (p.sobeys && p.sobeys.cmd) || []) ajoute(c, p, 'caisse');
  }
  indexCodes = m; indexCle = cle; return m;
}
// Retourne [{p, sorte, code}] ou [] si la saisie ne ressemble pas à un code
function trouverParCode(saisie, priorite) { // priorite : 'caisse' (commandes) ou 'unite' (pertes) — passe en premier, les autres suivent
  const brut = String(saisie || '').trim();
  if (!/^[\d\s\-<>*]+$/.test(brut)) return [];
  const d = chiffres(brut); if (d.length < 4) return [];
  const m = construireIndex(); const s = d.replace(/^0+/, ''); const out = [];
  const prend = (k, pourquoi) => { for (const e of m.get(k) || []) if (!out.some((o) => o.p === e.p)) out.push({ p: e.p, sorte: e.sorte, code: pourquoi || k }); };
  prend(s);
  if (!out.length && d.length >= 7) { // dernier chiffre = chiffre de contrôle ?
    const k = s.slice(0, -1);
    if ((m.get(k) || []).length && (gtinOk(d) || luhn(d))) prend(k);
  }
  if (!out.length) { // poids/prix variable : 2 PPPPP xxxxx (c)
    const v = d.replace(/^0+/, '').match(/^2(\d{5})\d{4,6}$/);
    if (v) { const plu = v[1].replace(/^0+/, ''); for (const p of P) if (p.p === plu && !out.some((o) => o.p === p)) out.push({ p, sorte: 'PLU (code à poids variable)', code: plu }); }
  }
  if (priorite) out.sort((a, b) => (b.sorte === priorite || b.sorte === 'les deux') - (a.sorte === priorite || a.sorte === 'les deux'));
  return out;
}

// ---------- fiche produit : TOUT le bottin Sobeys pour ce produit
const pct = (v) => (v == null ? '' : `${String(v).replace('.', ',')} %`);
function prixDetail(v, special) {
  if (!v) return '—';
  const parts = [];
  if (v.prix != null) parts.push(`<b>${argent(v.prix)}</b>`);
  if (v.parKg != null || v.parLb != null) parts.push(`<b>${argent(v.parLb)}/lb · ${argent(v.parKg)}/kg</b>`);
  const s = parts.join(' · ') || '—';
  return `${special ? `<span class="sob-spx">${s}</span>` : s}${v.marge != null ? ` <span class="sob-muted">marge ${pct(v.marge)}</span>` : ''}${v.drapeau ? ` <span class="sob-fl">${esc(v.drapeau)}</span>` : ''}`;
}
// 2e code de la fiche : PLU (vrac) ou code de l'emballage (emballé), selon x.vente (classerVente du lecteur)
function deuxiemeCode(x) {
  const v = x.vente || {};
  const incertain = v.type === 'ambigu' ? `<div class="sob-incertain">🟠 Vrac ou emballé ? À confirmer (${esc(v.raison)}).</div>` : '';
  if (v.affiche === 'vrac' && v.plu) {
    const cupPlu = v.pluCup || `02-${String(v.plu).padStart(5, '0')}-00000`; const u = codeUnite(cupPlu);
    const autre = v.upc ? `<div class="sob-muted">Autre code au bottin : CUP ${esc(v.upc)} → ${esc((codeUnite(v.upc) || {}).scan || '')} (reconnu aussi au scan)</div>` : '';
    return `<div class="sob-code"><div class="sob-code-t">🍋 Code PLU (vrac)</div>
      <svg class="sob-bc" data-v="${esc(u.scan)}" data-f="${u.format}"></svg>
      <div class="sob-scan">Le scanneur tape : <b>${esc(u.scan)}</b></div>
      <div class="sob-scan">PLU à la caisse : <b>${esc(v.plu)}</b></div>
      <div class="sob-muted">${esc(cupPlu)} + chiffre de contrôle ${esc(u.scan.slice(-1))} (UPC-A). Sur une étiquette de balance, les derniers chiffres contiennent le prix : reconnue par le PLU.</div>${autre}${incertain}</div>`;
  }
  if (v.affiche === 'emballe' && v.upc) {
    const u = codeUnite(v.upc);
    const autre = v.plu ? `<div class="sob-muted">PLU ${esc(v.plu)} aussi au bottin (reconnu aussi au scan)</div>` : '';
    return `<div class="sob-code"><div class="sob-code-t">🏷️ Code emballage</div>
      ${u ? `<svg class="sob-bc" data-v="${esc(u.scan)}" data-f="${u.format}"></svg>
      <div class="sob-scan">Le scanneur tape : <b>${esc(u.scan)}</b></div>
      <div class="sob-muted">CUP ${esc(v.upc)} + chiffre de contrôle ${esc(u.scan.slice(-1))} (${u.type})</div>` : `<div class="sob-muted">${esc(v.upc)}</div>`}${autre}${incertain}</div>`;
  }
  return `<div class="sob-code"><div class="sob-code-t">❔ Aucun code de vente dans le bottin</div><div class="sob-muted">Ni PLU ni CUP pour ce format.</div></div>`;
}

function fiche(p) {
  const el = $('sobFiche'); if (!el) return;
  const L = lignesDe(p);
  if (!L.length) { el.innerHTML = etat.catalogue ? '<div class="sob-fiche sob-muted">Pas dans le bottin Sobeys actif.</div>' : ''; return; }
  const catNom = Object.fromEntries((etat.catalogue.categories || []).map((c) => [c.code, c.nom]));
  const ligne = (t, v) => (v == null || v === '' ? '' : `<tr><td>${t}</td><td>${v}</td></tr>`);
  const bloc = (x, i) => {
    const f = x.format || {}, qte = f.qteParCaisse ?? f.qteDeduite, reg = x.vendant.regulier, sp = x.vendant.special;
    return `<div class="sob-format">
      <div class="sob-nm">${L.length > 1 ? `Format ${i + 1}/${L.length} — ` : ''}${esc(f.brut || '—')} ${sp ? '<span class="sob-spe">SPÉCIAL</span>' : ''}</div>
      <div class="sob-code"><div class="sob-code-t">📦 Code caisse (commande)</div>
        <svg class="sob-bc" data-v="${esc(x.codeBarreCmd)}" data-f="MSI"></svg>
        <div class="sob-scan">Le scanneur tape : <b>${esc(x.codeBarreCmd)}</b></div>
        <div class="sob-muted"># commande ${esc(x.cmd)} + chiffre de contrôle ${esc(String(x.codeBarreCmd).slice(-1))} (code-barres MSI, comme dans le PDF)</div></div>
      ${deuxiemeCode(x)}
      <table class="sob-t">
        ${ligne('# commande', `<b>${esc(x.cmd)}</b>`)}
        ${ligne('Nom Sobeys', esc(x.nomSobeys))}
        ${ligne('Catégorie', esc(catNom[x.categorie] || x.categorie))}
        ${ligne('Format', esc(f.brut || '—'))}
        ${ligne('Qté par caisse', qte != null ? `${qte}${f.qteDeduite != null && f.qteParCaisse == null ? ' (déduite de la marge)' : ''}` : '—')}
        ${ligne('Coûtant (caisse)', `<b>${argent(x.cout.caisse)}</b>`)}
        ${ligne('Coût / kg', x.cout.parKg != null ? argent(x.cout.parKg) : null)}
        ${ligne('Vendant régulier', prixDetail(reg, false))}
        ${ligne('Vendant spécial', sp ? prixDetail(sp, true) : '—')}
        ${ligne('PLU', x.plu ? `<b>${esc(x.plu)}</b>` : null)}
        ${ligne('CUP (unité)', x.cup ? `${esc(x.cup)} → <b>${esc((codeUnite(x.cup) || {}).scan || '')}</b>` : '—')}
        ${ligne('CUP alt (unité)', x.cupAlt ? `${esc(x.cupAlt)} → <b>${esc((codeUnite(x.cupAlt) || {}).scan || '')}</b>` : null)}
        ${ligne('Code caisse scanné', `<b>${esc(x.codeBarreCmd)}</b>`)}
        ${ligne('Type de vente', x.vente ? (x.vente.type === 'vrac' ? '🍋 Vrac (PLU)' : x.vente.type === 'emballe' ? '🏷️ Emballé' : x.vente.type === 'ambigu' ? `🟠 Incertain — montré comme ${x.vente.affiche === 'vrac' ? 'vrac' : 'emballé'}` : '—') : null)}
        ${ligne('# produit vente', x.noVente ? esc(x.noVente) : null)}
        ${ligne('Source / vendeur', [x.source, x.vendeur].filter(Boolean).map(esc).join(' · ') || null)}
        ${ligne('Page du bottin', x.page)}
        ${x.alertes && x.alertes.length ? ligne('À vérifier', `<span style="color:#e67e22">🟠 ${esc([...new Set(x.alertes)].join(', '))}</span>`) : ''}
      </table></div>`;
  };
  el.innerHTML = `<div class="sob-fiche"><div class="sob-muted">Bottin Sobeys du ${dateFr(etat.meta && etat.meta.dateEffective)} — ${L.length} format(s)</div>
    ${p.notes ? `<div class="sob-note">📝 ${esc(p.notes)}</div>` : ''}
    ${L.map(bloc).join('')}</div>`;
  el.querySelectorAll('svg.sob-bc').forEach((svg) => { const f = svg.dataset.f || 'CODE128'; try { JsBarcode(svg, f === 'MSI' ? svg.dataset.v : svg.dataset.v.slice(0, -1), { format: f, width: f === 'MSI' ? 1.6 : 2, height: 50, displayValue: true, fontSize: 14, margin: 8, background: '#fff', flat: f !== 'MSI' }); } catch (e) { console.warn('code-barres', f, e); svg.remove(); } });
}

function majInfo() {
  const el = $('sobInfo'); if (!el) return;
  el.textContent = etat.meta ? `Bottin actif : ${dateFr(etat.meta.dateEffective)} (magasin ${etat.meta.magasin}) — importé par ${etat.meta.importePar || '?'} le ${dateFr(etat.meta.importeLe)}.` : 'Aucun bottin importé dans cette base de test.';
}

function afficher(screen) {
  if (screen === 'sobrap') renderRapport();
  else if (screen === 'sobhist') renderHistorique();
}

// ---------- branchements
$('sobImportB').onclick = lancerImport;
$('sobFile').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) lireFichier(f); }; // vider : permet de choisir le même PDF une 2e fois
$('sobHistB').onclick = () => pushNav({ screen: 'sobhist' });
$('sobRapB').onclick = () => { etat.enCours = null; pushNav({ screen: 'sobrap' }); };
window.SobeysUI = { verifierMeta, pousserNotes, afficher, fiche, etat, lireFichier, trouverParCode, lignesDe, codeUnite };
await chargerCache();
const top = (typeof nav !== 'undefined' && nav[nav.length - 1]) || null;
if (top && String(top.screen).startsWith('sob')) afficher(top.screen);
if (typeof cur !== 'undefined' && cur && $('d').classList.contains('active')) fiche(cur);
if (typeof renderMain === 'function' && typeof q !== 'undefined' && q) renderMain();
