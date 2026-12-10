// Interface « bottin Sobeys » pour l'app PLU IGA (page de test ou app de production selon window.SOBEYS_TEST). Module chargé après le script principal.
// Utilise les fonctions globales de l'app : P, saveLocal, setBase, refreshUI, ensureIds, pushNav, handleAppBack,
// listDir, ghHeaders, getGitHubToken, userName, setStatus, show, LS, GITHUB_OWNER, GITHUB_REPO, JsBarcode.
import * as pdfjs from './pdf.min.js';
import { parseBottin, extrairePages } from './bottin-core.js';
import { preparerImport, majNotesDepuisP, clesProduit } from './bottin-import.js';
import { proposer, listeSpeciaux, trierEtFiltrerPropositions } from './bottin-propositions.js';
import { filtrerPrixChanges, estFait, signatureLigne, fusionnerFaits, trierFaits } from './bottin-prix-changes.js';
import { changementIdentifications, estTacheHistorique, estIdentificationInfo, reancrerParCle, codesSuppDuProduit, ajouterCodeSupp, retirerCodeSupp, LIBELLES_SOUS, storeVide, versStockage, ICONE_CUPPING, fusionnerTags, appliquerTag, retirerTag, cocherFaitTag, creerTagPerso, modifierTagPerso, supprimerTagPerso, listerLignes, filtrerLignes, compteur, badgesProduit, tagsActifsDuProduit, cleAffectation, definitionsActives } from './bottin-tags.js';
import { creerFile, normaliserPend, total as totalPend, libelle as libellePend } from './bottin-partage.js';
import { cupDepuisScan } from './decoder-codes.js';
import { lireFragment, appliquerFragment, construireLien, masquerLien, LIEN_BASE } from './lien-personnel.js';
import { nipValide, creerFichierNip, verifierNip, fichierNipValide, plusRecent, SESSION_MS } from './admin-nip.js';
import { cleDefautEtiquette, defautEtiquette, tailleDefaut, reconcilierDefautsAnnulation, supprimerAffectation, appliquerSuppressionsTags, peutSupprimerTag, cleSuppressionTag, libelleAffectation, normaliserStore, createurDe } from './bottin-tags.js';
import { decoderMsiImageData, dessinerMsiSurCanvas, creerDetecteurNatif, detecterSurCanvas, imageDataDepuisCanvas, encoderMsiModules, decoderMsiLigne, mod10Msi } from './decoder-codes.js';
pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdf.worker.min.js', import.meta.url).href;
const TEST = !!(window.SOBEYS_TEST && SOBEYS_TEST.actif);
// Filet : le fragment est déjà appliqué par le script du <head> (avant la synchro de l'hôte). Idempotent, ne retire pas le hash, ne journalise pas la clé.
try { appliquerFragment((typeof LS !== 'undefined' && LS) || window.localStorage, window.location.hash); } catch (e) {}

// Android (WebView) : le « travailleur » pdf.js est créé à partir d'un Blob, car les requêtes faites
// depuis un worker ne passent pas toujours par l'app. En cas d'échec, pdf.js lit le PDF sans worker.
let _workerPret = null;
function preparerWorker() {
  if (_workerPret) return _workerPret;
  _workerPret = (async () => {
    try {
      const t = await (await fetch(pdfjs.GlobalWorkerOptions.workerSrc)).text();
      const u = URL.createObjectURL(new Blob([t], { type: 'text/javascript' }));
      pdfjs.GlobalWorkerOptions.workerPort = new Worker(u, { type: 'module' }); etat.worker = 'blob';
    } catch (e) { etat.worker = 'repli'; console.warn('worker pdf.js : repli sans worker', e); }
  })();
  return _workerPret;
}

const DOSSIER = (window.SOBEYS_TEST && SOBEYS_TEST.dossier) || '';
const SOB = DOSSIER + 'sobeys/';
// Données PARTAGÉES de travail (tags, « fait » des prix changés, notes) : toujours à la RACINE du dépôt, comme l'APK.
// Le catalogue / bottin de la page de test peut rester dans test-sobeys/sobeys/ (SOB).
const SOB_PART = 'sobeys/';
const PARTAGE_SEPARE = SOB !== SOB_PART;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const argent = (c) => (c == null ? '—' : (c / 100).toFixed(2).replace('.', ',') + ' $');
const fmtPrix = (p) => !p ? '—' : p.prix != null ? argent(p.prix) : `${argent(p.parKg)}/kg · ${argent(p.parLb)}/lb`;
const dateFr = (iso) => { if (!iso) return '—'; const [y, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
const dateHeureFr = (iso) => {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('fr-CA', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  } catch (e) { return dateFr(iso); }
};

// ---------- petit magasin IndexedDB (catalogue, notes, historique, rapport)
let _db;
function db() {
  if (_db) return _db;
  _db = new Promise((res, rej) => { const r = indexedDB.open(((window.SOBEYS_TEST && SOBEYS_TEST.prefixe) || '') + 'sobeys', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  return _db;
}
async function kvGet(k) { const d = await db(); return new Promise((res) => { const t = d.transaction('kv').objectStore('kv').get(k); t.onsuccess = () => res(t.result ?? null); t.onerror = () => res(null); }); }
async function kvSet(k, v) { const d = await db(); return new Promise((res, rej) => { const tx = d.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }

const etat = { catalogue: null, meta: null, notes: null, index: null, rapport: null, prixChanges: null, tags: null, enCours: null };
let _periTab = null, _saisonTab = null, _grosTab = null, _propCache = null;
// La synchro de l'app hôte peut appeler SobeysUI avant la fin de chargerCache() : sans cette barrière, un état vide écraserait les données locales (tags gardés sur le téléphone).
let _assoc = null; // scan non reconnu : { code, attend }
let _histOuvert = false; // 3.0.3 : historique des tâches replié par défaut
let _cachePretOk; const _cachePret = new Promise((r) => { _cachePretOk = r; });
// 3.0 : journal universel, NIP administrateur, sélection en lot (déclarés ici : utilisables dès le début, pas de TDZ)
const J = window.Journal;
let _adminJusqua = 0, _nipSession = '', _dlgResolve = null, _fraisCache = null;
let _invOuverture = null, _invAvantLot = null, _glisse = null, _dernierPointeur = 0;
try { const v = Number(sessionStorage.getItem('sobeys_admin_jusqua') || 0); if (v > Date.now()) _adminJusqua = v; } catch (e) {}
// Icône du tag système « cupping » : barquette de plastique transparente (nervures, film au-dessus), lisible sur fond clair ou foncé (double trait).
const SVG_CUPPING = (() => {
  // Barquette de plastique grise à nervures, couvercle transparent entrouvert (soulevé à droite) ; contour bleu-gris foncé, remplissage gris clair.
  const trait = '#37474f';
  return `<svg class="sob-ico-cup" viewBox="0 0 24 24" width="20" height="20" role="img" aria-label="cupping" focusable="false">`
    + `<g stroke-linejoin="round" stroke-linecap="round">`
    + `<path d="M3.2 12.4 L20.6 5.2 L22 8.2 L5 14.6 Z" fill="#e3edf2" fill-opacity=".55" stroke="${trait}" stroke-width="1.3"/>` // couvercle incliné
    + `<path d="M3 13.2 H21 L19 21 H5 Z" fill="#cfd8dc" stroke="${trait}" stroke-width="1.5"/>` // cuve
    + `<path d="M2.2 13.2 H21.8" fill="none" stroke="${trait}" stroke-width="1.9"/>` // rebord
    + `<path d="M8.2 15.2 L8.8 19.6 M12 15.2 V19.8 M15.8 15.2 L15.2 19.6" fill="none" stroke="${trait}" stroke-width="1.15"/>` // nervures
    + `</g></svg>`;
})();
/** Texte de libellé → HTML sûr ; le marqueur du tag cupping devient l'icône SVG (les tags perso gardent leur emoji). */
const htmlIcone = (t) => esc(t).split(ICONE_CUPPING).join(SVG_CUPPING);

async function chargerCache() {
  for (const k of ['catalogue', 'meta', 'notes', 'index', 'rapport', 'prixChanges', 'tags']) etat[k] = await kvGet(k);
  if (!etat.tags) etat.tags = storeVide();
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
function cheminPublic(path) {
  return (DOSSIER && path.startsWith(DOSSIER)) ? path.slice(DOSSIER.length) : path;
}
/** URL d'un fichier servi avec la page (GitHub Pages / assets), pas relativement au module sobeys-lib/. */
function urlPage(pathRelatif) {
  const u = new URL(location.href);
  u.hash = ''; u.search = '';
  if (!u.pathname.endsWith('/')) u.pathname = u.pathname.replace(/[^/]+$/, '');
  return new URL(pathRelatif, u).href;
}
/** Chemin du dépôt (ex. 'sobeys/tags.json' ou 'test-sobeys/sobeys/meta.json') → URL statique servie par Pages, à partir de la page. */
function urlDepot(path) {
  if (DOSSIER && path.startsWith(DOSSIER)) return urlPage(path.slice(DOSSIER.length));
  const profondeur = DOSSIER ? DOSSIER.split('/').filter(Boolean).length : 0;
  return urlPage('../'.repeat(profondeur) + path);
}
async function fetchJsonOk(url, headers) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(url, { headers: headers || {}, cache: 'no-store', signal: ctl.signal });
    if (r.status === 404) return { vide: true };
    if (!r.ok) return null;
    return { data: JSON.parse(await r.text()) };
  } catch (e) { return null; }
  finally { clearTimeout(t); }
}
async function lireJSON(path) {
  // Sans clé : d'abord les fichiers de la page (GitHub Pages), pour ne pas dépendre du quota de l'API.
  // Avec clé : d'abord l'API GitHub (plus à jour entre collègues), puis repli sur la page.
  const depuisPage = () => fetchJsonOk(`${urlDepot(path)}?t=${Date.now()}`);
  const depuisGitHub = () => {
    const h = ghHeaders(); h.Accept = 'application/vnd.github.raw';
    return fetchJsonOk(api(path) + `?ref=main&t=${Date.now()}`, h);
  };
  const sansCle = typeof LS !== 'undefined' && !LS.getItem('github_token');
  const ordre = sansCle ? [depuisPage, depuisGitHub] : [depuisGitHub, depuisPage];
  for (const fn of ordre) {
    const r = await fn();
    if (r && 'data' in r) return r.data;
  }
  return null;
}
/** Lecture stricte via l'API GitHub (avant d'écrire) : jamais de copie périmée de Pages. null = fichier absent ; erreur = on n'écrit pas. */
async function lireApiStrict(path) {
  const h = ghHeaders(); h.Accept = 'application/vnd.github.raw';
  const r = await fetch(api(path) + `?ref=main&t=${Date.now()}`, { headers: h, cache: 'no-store' });
  if (r.status === 404) return null;
  if (!r.ok) { const e = new Error(`GitHub ${r.status} (${path})`); e.status = r.status; throw e; }
  return JSON.parse(await r.text());
}
let _avisSansCle = false;
function avisEcritureSansCle() {
  if (_avisSansCle) return;
  _avisSansCle = true;
  if (typeof setStatus === 'function') setStatus("Changements gardés sur cet appareil. Pour les partager avec les autres, une clé d'accès GitHub est requise (⚙️ Paramètres).");
}
const b64 = (s) => { const u = new TextEncoder().encode(s); let b = ''; for (let i = 0; i < u.length; i += 0x8000) b += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(b); };
async function ecrireJSON(path, obj, message, indent, shaFourni) {
  if (typeof LS !== 'undefined' && !LS.getItem('github_token')) {
    const err = new Error("Clé d'accès requise pour envoyer aux autres");
    err.status = 401; err.sansCle = true; throw err;
  }
  const sha = shaFourni !== undefined ? shaFourni : await shaDe(path);
  const body = { message, content: b64(JSON.stringify(obj, null, indent)), branch: 'main' };
  if (sha) body.sha = sha;
  const r = await fetch(api(path), { method: 'PUT', headers: ghHeaders(true), body: JSON.stringify(body) }); // journal: écriture brute ; chaque appelant est vérifié par le garde-fou
  if (!r.ok) { const e = new Error(`GitHub ${r.status} (${path})`); e.status = r.status; throw e; }
  const j = await r.json().catch(() => ({}));
  return j.content && j.content.sha;
}
/** Relit le distant (API), fusionne, écrit avec le sha lu AVANT la lecture ; conflit (409/422) → on recommence (3 essais). */
async function ecrireFusion(path, fusionner, message, indent) {
  let derniere = null;
  for (let essai = 0; essai < 3; essai++) {
    const sha = await shaDe(path);
    const distant = sha ? await lireApiStrict(path) : null;
    const obj = fusionner(distant);
    if (obj === undefined) return null; // rien à écrire
    try { await ecrireJSON(path, obj, message, indent, sha); return obj; } // journal: écriture brute (appelants vérifiés)
    catch (e) { derniere = e; if (e && (e.status === 409 || e.status === 422)) continue; throw e; }
  }
  throw derniere;
}


// ---------- PARTAGE (2.9) : les changements s'accumulent sur l'appareil ; la disquette 💾 permanente les envoie (un tap),
// et l'APK propose de partager avant de quitter. Plus d'invite après chaque changement.
const PEND_KEY = 'sobeys_a_partager';
function lirePend() { try { return normaliserPend(JSON.parse(LS.getItem(PEND_KEY) || '{}')); } catch (e) { return normaliserPend(null); } }
const filePartage = creerFile(lirePend());
let _modePartage = null, _msgErreur = '', _msgsOk = [], _partageEnCours = false, _apresPartage = null, _depuisSortie = false;
function sauverPend() { try { LS.setItem(PEND_KEY, // journal: compteur de file (bruit)
 JSON.stringify(filePartage.pend())); } catch (e) { console.warn(e); } majCompteursPartage(); }
function heureCourte() { return new Date().toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Toronto' }); }
const estApk = () => !!(window.AndroidApp && window.AndroidApp.quitter);
let _toastT = null;
function toast(msg) {
  const t = $('sobToast'); if (!t) { setStatus(msg); return; }
  t.textContent = msg; t.hidden = false; clearTimeout(_toastT); _toastT = setTimeout(() => { t.hidden = true; }, 2600);
}

/** Appelé après chaque modification locale de donnée partagée ('tags' | 'prix' | 'produits'). Ne demande rien : ça s'accumule. */
function marquerChangement(genre) { filePartage.marquer(genre); sauverPend(); }
function fermerInvite() { const ov = $('sobPart'); if (ov) ov.hidden = true; _modePartage = null; _apresPartage = null; _depuisSortie = false; }
function majCompteursPartage() {
  const e = filePartage.etat(), n = e.total;
  const txt = n ? `📤 ${n} changement${n > 1 ? 's' : ''} à partager (${libellePend(e.pend)})` : '';
  for (const id of ['sobPartBandeau', 'sobPartCompteurTags']) { const el = $(id); if (el) { el.textContent = txt; el.hidden = !n; } }
  const cs = $('sobPartCompteurSet'); if (cs) cs.textContent = n ? txt : 'Rien en attente : tout est partagé.';
  for (const id of ['sobPartMaintenantTagsB']) { const b = $(id); if (b) b.hidden = !n; }
  const d = $('sobDisque');
  if (d) {
    d.classList.toggle('on', n > 0);
    d.title = n ? `Partager ${n} changement${n > 1 ? 's' : ''} avec tout le monde` : 'Rien à partager';
    d.setAttribute('aria-label', d.title);
    const bd = $('sobDisqueBadge'); if (bd) { bd.textContent = n > 99 ? '99+' : String(n); bd.hidden = !n; }
  }
  const g = $('githubSaveB'); if (g) g.title = n ? `Partager maintenant (${n} à partager)` : 'Partager maintenant';
}
function erreurDepuis(info) {
  const e = new Error((info && info.msg) || 'Échec du partage');
  e.status = info && info.status; if (info && info.status === 'nokey') e.code = 'cle';
  return e;
}
function texteErreur(e) {
  const st = e && e.status;
  if (st === 409 || st === 422) return "Quelqu'un d'autre a partagé en même temps. Rien n'est perdu : réessaie dans quelques secondes.";
  if (st === 401 || st === 403) return "GitHub refuse la clé (expirée, ou sans permission d'écriture). Vérifie-la dans ⚙️ Paramètres. Tes changements restent sur ton téléphone.";
  if (st === 404) return "Dépôt ou fichier introuvable avec cette clé. Vérifie la clé dans ⚙️ Paramètres. Tes changements restent sur ton téléphone.";
  return `Pas de connexion à GitHub (${(e && e.message) || 'réseau'}). Tes changements restent sur ton téléphone ; touche 💾 pour réessayer.`;
}
function rendreInvite() {
  const ov = $('sobPart'), card = $('sobPartCard'); if (!ov || !card || !_modePartage) return;
  const e = filePartage.etat();
  const gros = (id, cls, txt) => `<button type="button" class="btn ${cls} sob-gros" id="${id}">${txt}</button>`;
  const sortie = _depuisSortie ? gros('sobQuitSansB', '', 'Quitter sans partager') + gros('sobQuitResterB', '', 'Rester') : gros('sobPartFermerB', '', 'Fermer (tout reste sur mon téléphone)');
  if (_modePartage === 'quitter') {
    card.innerHTML = `<h3>Partager avant de quitter ?</h3><p>${esc(e.total === 1 ? '1 changement' : e.total + ' changements')} à partager (${esc(libellePend(e.pend))}). Si tu quittes sans partager, tout reste sur ton téléphone, rien n'est perdu.</p>${gros('sobQuitPartagerB', 'p', 'Partager et quitter')}${gros('sobQuitSansB', '', 'Quitter sans partager')}${gros('sobQuitResterB', '', 'Rester')}`;
  } else if (_modePartage === 'envoi') {
    card.innerHTML = '<h3>⏳ Envoi en cours…</h3><p class="sob-muted">Ne ferme pas l\'app.</p>';
  } else if (_modePartage === 'ok') {
    card.innerHTML = `<h3>Partagé ✅</h3>${_msgsOk.map((m) => `<p class="sob-muted">${esc(m)}</p>`).join('')}`;
  } else if (_modePartage === 'cle') {
    card.innerHTML = `<h3>Il faut une clé d'accès</h3><p>Pour partager avec tout le monde, une clé d'accès GitHub est requise. Tes changements sont gardés sur ton téléphone (« à partager »). Tu peux continuer à tout consulter et utiliser ici. Demande à Max un lien personnel (il contient la clé).</p>${gros('sobPartParamB', 'p', 'Ouvrir les paramètres')}${sortie}`;
  } else {
    card.innerHTML = `<h3>Pas partagé</h3><p>${esc(_msgErreur)}</p>${gros('sobPartOui', 'p', 'Réessayer')}${sortie}`;
  }
  ov.hidden = false;
  const clic = (id, f) => { const b = $(id); if (b) b.onclick = f; };
  clic('sobPartOui', () => executerPartage({ quitter: _depuisSortie }));
  clic('sobPartFermerB', () => { fermerInvite(); setStatus(`📱 Gardé sur ton téléphone — ${filePartage.etat().total} à partager.`); });
  clic('sobPartParamB', () => { fermerInvite(); if ($('setB')) $('setB').click(); });
  clic('sobQuitPartagerB', () => { _depuisSortie = true; toucherDisquette({ quitter: true }); });
  clic('sobQuitSansB', () => { fermerInvite(); quitterApp(); });
  clic('sobQuitResterB', () => { fermerInvite(); });
}
/** Envoie à la racine du dépôt tout ce qui est en attente. `quitter` : ferme l'app après un envoi réussi. */
async function executerPartage(opts = {}) {
  if (_partageEnCours) return;
  if (opts.quitter) _depuisSortie = true;
  if (!LS.getItem('github_token')) { _modePartage = 'cle'; rendreInvite(); return; }
  _partageEnCours = true;
  const snap = filePartage.demarrer(); _modePartage = 'envoi'; rendreInvite();
  _msgsOk = [];
  try {
    if (snap.admin || LS.getItem('sobeys_supprimes_a_envoyer') || LS.getItem('sobeys_admin_a_envoyer')) { await pousserAdmin(); filePartage.genreReussi('admin', snap); sauverPend(); }
    if (snap.tags) { await partagerTags(); filePartage.genreReussi('tags', snap); sauverPend(); }
    if (snap.prix) {
      const r = await partagerPrix();
      if (r.saute === 'bottin') _msgsOk.push(`Les « j'ai changé le prix » restent sur ton téléphone : le bottin de cette page (${dateFr(r.local)}) n'est pas le même que celui du dépôt (${dateFr(r.depot)}).`);
      filePartage.genreReussi('prix', snap); sauverPend();
    }
    if (snap.produits) {
      window.__erreurPartage = null;
      const ok = typeof saveToGitHub === 'function' ? await saveToGitHub({ quiet: true }) : true;
      if (!ok) throw erreurDepuis(window.__erreurPartage);
      filePartage.genreReussi('produits', snap); sauverPend();
    }
    // Le journal part toujours avec la disquette (entrées en attente, purge 30 jours, entrées supprimées retirées du fichier partagé)
    if (typeof pushLog === 'function') await pushLog();
    filePartage.terminer(); sauverPend();
    _modePartage = 'ok'; setStatus(`Partagé ✅ (${heureCourte()})`); rendreInvite();
    const quitter = !!opts.quitter;
    setTimeout(() => { if (_modePartage === 'ok') { fermerInvite(); if (quitter) quitterApp(); } }, quitter ? 700 : (_msgsOk.length ? 4500 : 1400));
  } catch (e) {
    console.warn('partage', e);
    filePartage.echec(); sauverPend();
    if (e && (e.sansCle || e.code === 'cle')) { _modePartage = 'cle'; }
    else { _modePartage = 'erreur'; _msgErreur = texteErreur(e); }
    rendreInvite();
  } finally { _partageEnCours = false; }
}
/** La disquette 💾 (un tap) : partage immédiat avec tout le monde ; « Rien à partager » s'il n'y a rien en attente. */
function toucherDisquette(opts = {}) {
  if (_partageEnCours) return;
  const n = filePartage.etat().total;
  if (!n) { if (opts.quitter) { quitterApp(); return; } toast('Rien à partager'); return; }
  executerPartage(opts);
}
const partagerMaintenant = () => toucherDisquette();

// ----- Sortie de l'app (APK) : retour à l'accueil + changements en attente → « Partager avant de quitter ? »
function quitterApp() { if (estApk()) { try { window.AndroidApp.quitter(); } catch (e) { console.warn(e); } } }
/** true si la fenêtre « Partager avant de quitter ? » est (ou vient d'être) affichée ; false s'il n'y a rien en attente. */
function demanderQuitter() {
  if (!filePartage.etat().total) return false;
  if (_modePartage === 'quitter') return true;
  _depuisSortie = true; _modePartage = 'quitter'; rendreInvite();
  return true;
}
/** Hook appelé par le bouton retour Android (MainActivity.onBackPressed). true = géré par la page ; false = Android quitte / revient comme avant. */
function retourAndroid() {
  if ($('sobDlg') && !$('sobDlg').hidden) { fermerDlg(); return true; }
  const ov = $('sobPart');
  if (ov && !ov.hidden) { if (_modePartage === 'envoi') return true; fermerInvite(); return true; } // « Rester »
  const sc = $('sobScan'); if (sc && !sc.hidden) { fermerScanneur(); return true; }
  if (typeof handleAppBack === 'function' && handleAppBack()) return true; // sous-écran / onglet : comportement habituel
  return demanderQuitter(); // accueil : demande seulement s'il y a des changements
}
window.retourAndroid = retourAndroid;
window.addEventListener('beforeunload', (ev) => { // Safari / navigateur : avertissement natif, best-effort seulement
  if (!estApk() && filePartage.etat().total) { ev.preventDefault(); ev.returnValue = ''; return ''; }
});

// ---------- appelé par l'app pendant la synchro : un nouveau bottin a-t-il été importé par quelqu'un d'autre ?
async function chargerDepuisPublic() {
  await _cachePret;
  const meta = await lireJSON(SOB + 'meta.json');
  if (!meta) return false;
  if (meta.importId === LS.getItem('sobeys_import_id') && etat.catalogue) {
    try { await synchroniserTags(); } catch (e) {}
    return false;
  }
  const [catalogue, notes, index, prixChanges, tags] = await Promise.all([
    lireJSON(SOB + 'catalogue.json'), lireJSON(SOB + 'notes.json'), lireJSON(SOB + 'historique/index.json'),
    lireJSON(SOB + 'prix-changes.json'), lireJSON(SOB_PART + 'tags.json'),
  ]);
  _propCache = null;
  Object.assign(etat, {
    meta,
    catalogue: catalogue || etat.catalogue,
    notes: notes || etat.notes,
    index: index || etat.index,
    prixChanges: prixChanges || etat.prixChanges,
    tags: tags ? fusionnerTags(tags, storeTags()) : storeTags(),
  });
  await Promise.all([
    // journal: bottin importé par quelqu'un d'autre (entrant ; son import est déjà journalisé par lui)
    kvSet('meta', etat.meta), kvSet('catalogue', etat.catalogue), kvSet('notes', etat.notes),
    kvSet('index', etat.index), kvSet('prixChanges', etat.prixChanges), kvSet('tags', etat.tags),
  ]);
  // journal: métadonnées techniques de l'import (entrant)
  { let av = []; try { av = JSON.parse(LS.getItem('sobeys_retires') || '[]'); } catch (e) {} LS.setItem('sobeys_retires', JSON.stringify([...new Set([...av, ...((meta && meta.retiresIds) || [])])])); }
  LS.setItem('sobeys_import_id', meta.importId); // journal: métadonnée technique
  majInfo();
  setStatus(`📥 Bottin du ${dateFr(meta.dateEffective)} chargé` + (meta.importePar ? ` (importé par ${meta.importePar})` : '') + '.');
  return true;
}
async function verifierMeta() {
  await _cachePret;
  try { await synchroniserTags(); } catch (e) { console.warn('tags', e); }
  let r = false;
  try { r = await chargerDepuisPublic(); } finally { try { await synchroniserPrixFaits(); } catch (e) { console.warn('prix faits', e); } }
  return r;
}
/** Lecture seule : relit les « fait » partagés (racine) et les fusionne dans la copie locale (le plus récent gagne). Aucune écriture. */
async function synchroniserPrixFaits() {
  await _cachePret;
  const st = etat.prixChanges; if (!st) return;
  const distant = await lireJSON(SOB_PART + 'prix-changes.json');
  if (!distant) { etat.bottinRacine = null; return; }
  etat.bottinRacine = { importId: distant.importId, dateEffective: distant.dateEffective };
  if (distant.importId !== st.importId) { try { if (typeof renderPrixChanges === 'function') renderPrixChanges(); } catch (e) {} return; }
  const faits = fusionnerFaits(distant, st).faits;
  etat.prixChanges = { ...st, faits };
  await kvSet('prixChanges', etat.prixChanges); // journal: synchro entrante (les « fait » des autres sont journalisés par eux)
  try { if (typeof renderPrixChanges === 'function') renderPrixChanges(); } catch (e) {}
}
async function assurerBottinDansP() {
  if (typeof P === 'undefined' || !etat.meta) return;
  const aJour = P.some((p) => p.sobeys) && LS.getItem('sobeys_import_id') === etat.meta.importId;
  if (aJour) return;
  try {
    const r = await fetch(urlPage('plu_data.json') + '?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return;
    const data = await r.json();
    if (!Array.isArray(data) || !data.some((p) => p.sobeys)) return;
    P = data;
    if (typeof ensureIds === 'function') ensureIds(P);
    if (typeof saveLocal === 'function') saveLocal(); // journal: base publique chargée (entrant)
    if (typeof refreshUI === 'function') refreshUI();
    majInfo();
  } catch (e) { console.warn('plu_data public', e); }
}

// ---------- appelé après 💾 : range les notes modifiées dans sobeys/notes.json (par PLU / code-barres / # commande)
async function pousserNotes() {
  await _cachePret;
  let n = 0, derniere = null;
  // journal: dérivé des fiches produit (chaque note est journalisée à la modification de la fiche)
  const obj = await ecrireFusion(SOB_PART + 'notes.json', (distant) => {
    const m = majNotesDepuisP(distant || etat.notes, P, userName());
    n = m.changees; derniere = m.store;
    return m.changees ? m.store : undefined;
  }, `Notes par code (${userName()})`, 1);
  if (obj) { etat.notes = obj; await kvSet('notes', obj); } // journal: notes rangées par code, dérivées des fiches (déjà journalisées)
  return n;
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
    await preparerWorker();
    const buf = await file.arrayBuffer();
    const sha = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buf))).map((b) => b.toString(16).padStart(2, '0')).join('');
    const G = await (await fetch(new URL('./gabarit.json', import.meta.url), { cache: 'no-store' })).json();
    const t0 = performance.now();
    const pages = await extrairePages(pdfjs, new Uint8Array(buf), { onPage: (n, t) => progression(`Lecture… page ${n} sur ${t}`, 5 + 85 * n / t) });
    progression('Vérification…', 92);
    const res = parseBottin({ pages, gabarit: G, pdfSha256: sha, lecteur: 'app PLU (pdf.js)' });
    // dernière version des fichiers Sobeys (GitHub si possible, sinon le téléphone)
    let notes = etat.notes, index = etat.index, cata = etat.catalogue, prixCh = etat.prixChanges;
    try { const [n, i, c, px] = await Promise.all([lireJSON(SOB + 'notes.json'), lireJSON(SOB + 'historique/index.json'), lireJSON(SOB + 'catalogue.json'), lireJSON(SOB + 'prix-changes.json')]); notes = n ?? notes; index = i ?? index; cata = c ?? cata; prixCh = px ?? prixCh; } catch (e) { /* hors ligne */ }
    const memePdf = !!(etat.meta && etat.meta.pdfSha256 === sha);
    // les « fait » du jour vivent surtout dans la copie locale / à la racine : on les ajoute à ceux du fichier de la page avant de régénérer
    if (prixCh && etat.prixChanges && etat.prixChanges.faits) prixCh = { ...prixCh, faits: fusionnerFaits(etat.prixChanges, prixCh).faits };
    const prep = preparerImport({ resultat: res, ancienP: P, ancienCatalogue: cata, notesStore: notes, histIndex: index, auteur: userName(), prixChangesExistant: prixCh, memePdf, ancienMeta: etat.meta });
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
    ${avertissementAncien(ec)}
    <h3>🟢 Le bottin</h3>
    <table class="sob-t">
      <tr><td>Magasin / département</td><td><b>${esc(m.magasin)} / ${esc(m.departement)}</b></td></tr>
      <tr><td>Date effective</td><td><b>${dateFr(m.dateEffective)}</b> (imprimé le ${dateFr(m.imprimeLe)})</td></tr>
      <tr><td>Pages lues</td><td><b>${c.pages ?? '—'}</b>${ec ? ` en ${(ec.ms / 1000).toFixed(1)} s` : ''}${(m.pagesVides || (r.items||[]).filter(i=>i.code==='page_vide').length) ? ` · ${(m.pagesVides || (r.items||[]).filter(i=>i.code==='page_vide').length)} page(s) vide(s) ignorée(s)` : ''}</td></tr>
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
      <tr><td>Prix changés</td><td><b>${s.comparaisonPrix ? s.prixChanges : '— (1er bottin)'}</b>${s.comparaisonPrix && s.prixChanges ? ' — vois l’onglet Prix changés' : ''}</td></tr>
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
  $('sobAnnulerB').onclick = () => fermerRapport();
  if ($('sobRapFermerHautB')) $('sobRapFermerHautB').onclick = () => fermerRapport();
  if ($('sobRapRetourB')) $('sobRapRetourB').onclick = () => fermerRapport();
  if ($('sobRemplacerB')) $('sobRemplacerB').onclick = remplacer;
}

async function remplacer() {
  const ec = etat.enCours; if (!ec || ec.res.meta.etat === 'rouge') return;
  const s = ec.prep.resume;
  if (!getGitHubToken()) {
    alert("Remplacer la base partagée demande une clé d'accès GitHub (⚙️ Paramètres → Entrer / changer le token).\n\nSans clé, tu peux tout consulter sur cet appareil, mais le nouveau bottin ne sera pas envoyé aux autres téléphones.");
    return;
  }
  if (!confirm(`Remplacer la base${TEST ? ' de test' : ''} ?\n\n${s.produitsAvant} produits → ${s.produitsApres}\n${s.disparus} disparus (gardés dans 🗂️ Disparus)\nPhotos et notes conservées.`)) return;
  const btn = $('sobRemplacerB'); btn.disabled = true;
  const { prep, res } = ec;
  const id = res.meta.importId, qui = userName();
  try {
    const rapport = { ...res.rapport, meta: prep.meta, resume: prep.resume, importeLe: prep.meta.importeLe };
    const etapes = [
      [SOB + 'catalogue.json', res.catalogue, 0], [SOB + 'notes.json', prep.notes, 1], [prep.historiqueFichier.replace(/^sobeys\//, SOB), prep.historique, 1],
      [SOB + 'historique/index.json', prep.index, 1], [SOB + 'rapports/' + id.replace(/[^0-9A-Za-z-]/g, '') + '.json', rapport, 1], [SOB + 'prix-changes.json', prep.prixChanges, 1], [SOB + 'meta.json', prep.meta, 1],
    ];
    let k = 0;
    for (const [path, obj, ind] of etapes) { btn.textContent = `⏳ Envoi ${++k}/${etapes.length + 1}…`; await ecrireJSON(path, obj, `Bottin Sobeys ${res.meta.dateEffective} : ${path.split('/').pop()} (${qui})`, ind || undefined); }
    btn.textContent = `⏳ Envoi ${etapes.length + 1}/${etapes.length + 1}…`;
    const shaP = await ecrireJSON(GITHUB_FILE, prep.nouveauP, `Remplacement complet par le bottin Sobeys du ${dateFr(res.meta.dateEffective)} (${prep.nouveauP.length} produits, ${qui})`, 2);
    P = prep.nouveauP; ensureIds(P); setBase(P, shaP); saveLocal();
    LS.setItem('sobeys_import_id', id); { let av = []; try { av = JSON.parse(LS.getItem('sobeys_retires') || '[]'); } catch (e) {} const ids = new Set(P.map((x) => x._id)); LS.setItem('sobeys_retires', JSON.stringify([...new Set([...av, ...prep.meta.retiresIds])].filter((x) => !ids.has(x)))); }
     _propCache = null;
    Object.assign(etat, { catalogue: res.catalogue, meta: prep.meta, notes: prep.notes, index: prep.index, rapport, prixChanges: prep.prixChanges, enCours: null });
    await Promise.all([kvSet('catalogue', res.catalogue), kvSet('meta', prep.meta), kvSet('notes', prep.notes), kvSet('index', prep.index), kvSet('rapport', rapport), kvSet('prixChanges', prep.prixChanges)]);
    try { await reancrerTagsLocal(); } catch (e) { console.warn(e); } // 3.0.1 : les identifications suivent leur produit par PLU / CUP
    etat.vientDeRemplacer = true; refreshUI(); majInfo();
    enregistrerDonnees(GITHUB_FILE, null, null, 'import', { force: true, sansDetails: true, resume: `Import bottin du ${dateFr(res.meta.dateEffective)} : ${P.length} produits, ${((prep.prixChanges && prep.prixChanges.lignes) || []).length} prix changés` });
    try { if (typeof pushLog === 'function') await pushLog(); } catch (e) { console.warn('journal', e); }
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
  const cle = [etat.catalogue, P, P.length, etat.tags];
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
    for (const c of codesSuppDuProduit(storeTags(), p)) {
      if (c.code) ajoute(c.code, p, 'unite');
      if (c.chiffres) ajoute(c.chiffres, p, 'unite');
      const u = codeUnite(c.code) || (c.chiffres && c.chiffres.length === 12 ? codeUnite(c.chiffres) : null);
      if (u) ajoute(u.scan, p, 'unite');
    }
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
  injecterTagsFiche(p);
  injecterCodesSuppFiche(p);
}


function majInfo() {
  const el = $('sobInfo'); if (!el) return;
  el.textContent = etat.meta ? `Bottin actif : ${dateFr(etat.meta.dateEffective)} (magasin ${etat.meta.magasin}) — importé par ${etat.meta.importePar || '?'} le ${dateFr(etat.meta.importeLe)}.` : (TEST ? 'Aucun bottin importé dans cette base de test.' : 'Aucun bottin importé pour l\'instant.');
}

function afficher(screen) {
  if (screen === 'sobrap') renderRapport();
  else if (screen === 'sobhist') renderHistorique();
  else if (screen === 'sobspe') renderSpeciaux();
  else if (screen === 'sobprop') renderPropositions();
  else if (screen === 'sobprix') renderPrixChanges();
  else if (screen === 'sobtags') renderTags(); // 3.0 : toujours à jour en arrivant sur l'écran (tags reçus ou supprimés ailleurs)
}

// ---------- branchements
$('sobImportB').onclick = lancerImport;
$('sobFile').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) lireFichier(f); }; // vider : permet de choisir le même PDF une 2e fois
$('sobHistB').onclick = () => pushNav({ screen: 'sobhist' });
$('sobRapB').onclick = () => { etat.enCours = null; pushNav({ screen: 'sobrap' }); };
window.SobeysUI = { verifierMeta, pousserNotes, afficher, fiche, etat, lireFichier, trouverParCode, lignesDe, codeUnite, ouvrirScanneur, fermerScanneur, fermerRapport, appliquerCodeLu, decoderDepuisCanvas, dessinerMsiSurCanvas, decoderMsiImageData, decoderMsiLigne, encoderMsiModules, mod10Msi, renderPrixChanges, cocherFait, toutDecocher, filtresPrix, renderTags, ouvrirSelecteurTags, fermerSelecteurTags, synchroniserTags, synchroniserPrixFaits, marquerChangement, partagerMaintenant, toucherDisquette, demanderQuitter, retourAndroid, etatPartage: () => filePartage.etat(), remplirChampCode, afficherNonReconnu, etatAssoc: () => _assoc, onCodeLu, ouvrirLienPersonnel, construireLienPersonnel: (nom) => construireLien({ cle: (typeof LS !== 'undefined' && LS.getItem('github_token')) || '', nom }), masquerLien, dernierLienPersonnel: () => _lienPersoCourant, LIEN_BASE, exigerNip, deverrouiller, verrouiller, adminOuvert, changerNip, annulerEntree, supprimerEntreesJournal, viderJournal, supprimerTagsLignes, libelleTag, nomLignePrix, apresJournal, carteFraicheur, htmlFrais, invToutCocher, invInverser, invToutRemettre, appliquerStockLot, ouvrirChoixCategorie, supprimesLocaux, pousserAdmin, appliquerVerrouParametres, choisir, fermerDlg, rafraichirJournalPublic, cleDefautEtiquette, defautEtiquette, reancrerTagsLocal, codesSuppDuProduit, associerCodeAuProduit };
try { await chargerCache(); } finally { _cachePretOk(); }
hookRenderList(); hookShowAssociation();
try { await chargerDepuisPublic(); } catch (e) { console.warn(e); }
try { await synchroniserPrixFaits(); } catch (e) { console.warn(e); }
try { await assurerBottinDansP(); } catch (e) {}
try { await reancrerTagsLocal(); } catch (e) { console.warn(e); }
const top = (typeof nav !== 'undefined' && nav[nav.length - 1]) || null;
if (top && String(top.screen).startsWith('sob')) afficher(top.screen);
if (typeof cur !== 'undefined' && cur && $('d').classList.contains('active')) fiche(cur);
if (typeof renderMain === 'function') renderMain();


// ---------- fermeture du rapport (ne pas se fier seulement à history.back())
function fermerRapport() {
  etat.enCours = null;
  etat.vientDeRemplacer = false;
  const surRap = typeof nav !== 'undefined' && nav.length && nav[nav.length - 1] && nav[nav.length - 1].screen === 'sobrap';
  if (surRap) {
    nav.pop();
    const next = nav[nav.length - 1] || { screen: 's' };
    if (typeof applyNav === 'function') applyNav(next);
    try { if (typeof replaceHist === 'function') replaceHist(); } catch (e) {}
  } else if (typeof handleAppBack === 'function') {
    handleAppBack();
  }
}

function avertissementAncien(ec) {
  if (!ec || !etat.meta || !etat.meta.dateEffective || !ec.res.meta.dateEffective) return '';
  if (String(ec.res.meta.dateEffective) < String(etat.meta.dateEffective)) {
    return `<div class="sob-q">⚠️ Ce bottin est plus ancien que la base actuelle (date effective ${dateFr(ec.res.meta.dateEffective)} &lt; ${dateFr(etat.meta.dateEffective)}). Tu peux quand même remplacer, mais les prix et la liste reviendront en arrière.</div>`;
  }
  return '';
}

function lienProduit(it) {
  if (!it) return null;
  if (it._id) { const p = P.find((x) => x._id === it._id); if (p) return p; }
  if (it.venteId) { const p = P.find((x) => x.sobeys && x.sobeys.venteId === it.venteId); if (p) return p; }
  if (it.plu) { const p = P.find((x) => String(x.p || '') === String(it.plu)); if (p) return p; }
  if (it.cmd) { const p = P.find((x) => x.sobeys && (x.sobeys.cmd || []).map(String).includes(String(it.cmd))); if (p) return p; }
  return null;
}

function pills(it) {
  const etq = it.periEtiquette || ({1:'se garde bien (≈ 1 sem.+)',2:'moyen (≈ 3-6 jours)',3:'fragile (≈ 1-3 jours)'}[it.perissabilite] || 'moyen (≈ 3-6 jours)');
  let s = `<span class="sob-peri sob-peri-${it.perissabilite || 2}" title="approximatif / idée générale"></span><span class="sob-peri-lib" title="approximatif / idée générale">${esc(etq)}</span>`;
  if (it.special) s += '<span class="sob-pill" style="background:#b71c1c;color:#ffcdd2">spécial</span>';
  if (it.saison) s += '<span class="sob-pill sob-pill-sai">saison</span>';
  if (it.appel) s += '<span class="sob-pill sob-pill-app">produit d\'appel</span>';
  return s;
}

function carteProduit(it, extra) {
  return `<div class="sob-card" data-cmd="${esc(it.cmd || '')}" data-plu="${esc(it.plu || '')}" data-vid="${esc(it.venteId || '')}" data-id="${esc(it._id || '')}">
    <h4>${esc(it.nom)}</h4>
    <div>${pills(it)} <span class="sob-muted">${esc(it.cat || '')}</span></div>
    <div>Rég. ${argent(it.prixReg)}${it.special && it.prixSpecial != null ? ` → <b>${argent(it.prixSpecial)}</b>` : ''} · marge ${it.marge != null ? (String(it.marge).replace('.', ',') + ' %') : '—'} ${it.score != null ? ` · score ${String(it.score).replace('.', ',')}` : ''}${it.rabaisPct != null ? ` · rabais ${String(it.rabaisPct).replace('.', ',')} %` : ''}</div>
    ${it.noteQte ? `<div class="sob-muted">${esc(it.noteQte)}</div>` : ''}
    ${it.familleVolume ? `<div class="sob-muted">${esc(it.familleVolume.nom)}${it.suggestion ? ' · suggestion (pas de données de ventes)' : ''}</div>` : ''}
    ${htmlBadges(it._id)}
    ${htmlBoutonsProduit(it._id)}
    ${extra || ''}
  </div>`;
}

function brancherCartes(el) {
  if (!el) return;
  el.querySelectorAll('.sob-card').forEach((c) => {
    c.onclick = (e) => {
      if (e.target.closest && e.target.closest('[data-ouvrir-tags], .sob-prod-actions, label')) return;
      const p = lienProduit({ _id: c.dataset.id, venteId: c.dataset.vid, plu: c.dataset.plu, cmd: c.dataset.cmd });
      if (p && typeof show === 'function') show(p);
    };
  });
  brancherBoutonsProduit(el);
}

async function tablesProp() {
  if (_periTab && _saisonTab && _grosTab) return { peri: _periTab, saison: _saisonTab, gros: _grosTab };
  const base = new URL('./', import.meta.url);
  const [peri, saison, gros] = await Promise.all([
    fetch(new URL('perissabilite.json', base)).then((r) => r.json()),
    fetch(new URL('saison-quebec.json', base)).then((r) => r.json()),
    fetch(new URL('gros-volume.json', base)).then((r) => r.json()),
  ]);
  _periTab = peri; _saisonTab = saison; _grosTab = gros;
  return { peri, saison, gros };
}

async function calcProp() {
  const { peri, saison, gros } = await tablesProp();
  const cat = etat.catalogue;
  if (!cat) return null;
  _propCache = null; // toujours recalculer à partir du bottin / de la base actuels, jamais un ancien top 5
  const dateEffective = (etat.meta && etat.meta.dateEffective) || (etat.enCours && etat.enCours.res.meta.dateEffective) || null;
  return {
    prop: proposer({ catalogue: cat, ventes: typeof P !== 'undefined' ? P : [], perissabilite: peri, saisonCal: saison, grosVolume: gros, dateEffective }),
    spe: listeSpeciaux({ catalogue: cat, ventes: typeof P !== 'undefined' ? P : [] }),
  };
}

function renderSpeciaux() {
  const box = $('sobSpeList'), info = $('sobSpeInfo'), sel = $('sobSpeCat');
  if (!box) return;
  if (!etat.catalogue) {
    if (info) info.textContent = '';
    box.innerHTML = '<p class="sob-muted" style="padding:16px">Aucun bottin importé pour l\'instant. Va dans ⚙️ Paramètres → « 📥 Nouvelle base de données » pour charger le bottin Sobeys.</p>';
    return;
  }
  calcProp().then((d) => {
    if (!d) return;
    const q = normTxt(($('sobSpeQ') && $('sobSpeQ').value) || '');
    const cat = sel ? sel.value : '';
    const cats = [...new Set(d.spe.map((x) => x.cat).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
    if (sel && sel.options.length <= 1) {
      sel.innerHTML = '<option value="">Toutes catégories</option>' + cats.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
      if (cat) sel.value = cat;
    }
    let L = d.spe;
    if (cat) L = L.filter((x) => x.cat === cat);
    if (q) L = L.filter((x) => normTxt(x.nom).includes(q) || String(x.plu || '').includes(q));
    if (info) info.textContent = L.length ? `${L.length} spécial${L.length > 1 ? 'aux' : ''} cette semaine (triés par rabais).` : 'Aucun spécial à afficher.';
    box.innerHTML = L.length ? L.map((it) => carteProduit({ ...it, special: true, perissabilite: 2 })).join('') : '<p class="sob-muted" style="padding:16px">Aucun spécial ne correspond.</p>';
    brancherCartes(box);
  }).catch((e) => { console.warn(e); box.innerHTML = '<p class="sob-muted">Impossible de calculer les spéciaux.</p>'; });
}

function normTxt(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }

function renderPropositions() {
  const box = $('sobPropBody'); if (!box) return;
  if (!etat.catalogue) {
    box.innerHTML = '<p class="sob-muted">Aucun bottin importé pour l\'instant. Importe un bottin pour voir les propositions de commande.</p>';
    return;
  }
  box.innerHTML = '<p class="sob-muted">Calcul des propositions…</p>';
  calcProp().then((d) => {
    if (!d) return;
    const p = d.prop;
    const moisNoms = ['', 'janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
    const aide = `<details class="sob-aide" id="sobPropAide"><summary><b>Comment ça marche</b></summary>
      <p>${esc(p.formule)}</p>
      <ul>
        <li>On ne propose que les fruits et légumes frais (pas les jus, collations, présentoirs, ni les produits sans coûtant ou sans vendant).</li>
        <li>Le tri par défaut (« meilleures propositions ») reprend le score du top 5 : une bonne marge, un spécial, un produit de saison au Québec (calendrier Mangez Québec, mois de la date effective du bottin : ${esc(moisNoms[p.mois] || p.mois)}), et un « produit d'appel » (banane, pomme, patate, oignon, carotte, tomate, laitue, orange, clémentine, raisin, citron) ajoutent des points. Tu peux aussi trier par meilleure marge, par plus gros rabais, ou par plus gros volume.</li>
        <li>Le tri « plus gros volume » met en avant les familles du fichier gros-volume.json (petits fruits d'abord). Ce n'est pas basé sur des chiffres de ventes — on n'en a pas. Les familles « suggestion » sont indiquées comme telles.</li>
        <li>Le filtre de durabilité se combine avec n'importe quel tri. Il s'appuie sur les zones approximatives (fichier éditable) : 🟢 meilleure = se garde bien (≈ 1 sem.+), 🔴 moindre = fragile (≈ 1-3 jours). Ce n'est pas une date exacte. La périssabilité n'enlève pas de points au score.</li>
        <li>La section « Gros spéciaux » (en haut) est à part : spéciaux des familles à gros volume, triés par profondeur du rabais puis par marge.</li>
        <li>Sources : calendrier des arrivages Mangez Québec / Aliments du Québec (consulté le 3 décembre 2026). Les familles absentes du calendrier (ex. banane, avocat, agrumes d'importation) restent « saison inconnue ».</li>
      </ul>
    </details>`;
    const non = p.nonClasses && p.nonClasses.length ? `<details class="sob-aide"><summary>Produits dont la périssabilité ou la saison n'est pas classée (${p.nonClasses.length}) — à corriger si tu veux</summary>${p.nonClasses.slice(0, 200).map((x) => `<div>${esc(x.nom)}</div>`).join('')}</details>` : '';
    const controles = `<div class="header sob-prop-filtres" style="position:static">
      <label class="sob-prop-lab">Trier par
        <select id="sobPropTri">
          <option value="score">Meilleures propositions (score)</option>
          <option value="marge">Meilleure marge</option>
          <option value="rabais">Plus gros rabais</option>
          <option value="volume">Plus gros volume</option>
        </select>
      </label>
      <label class="sob-prop-lab">Durabilité
        <select id="sobPropDura">
          <option value="">Toutes</option>
          <option value="meilleure">Meilleure durabilité</option>
          <option value="moindre">Moindre durabilité</option>
        </select>
      </label>
      <input type="text" id="sobPropQ" placeholder="Nom ou PLU…" autocomplete="off">
      <label style="color:#ccc;font-size:13px"><input type="checkbox" id="sobPropSpeSeulement"> en spécial seulement</label>
      <select id="sobPropCat"><option value="">Toutes catégories</option>${(p.familles || []).map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select>
    </div>
    <p class="sob-muted" id="sobPropTriNote"></p>
    <div id="sobPropListe"></div>`;
    box.innerHTML = `${aide}
      <p class="sob-muted">${p.compte.admissibles} produits frais admissibles · ${p.compte.speciaux} en spécial · mois évalué : ${esc(moisNoms[p.mois] || '')}.</p>
      <h3>Gros spéciaux</h3>
      <p class="sob-muted">Indépendant de la marge : spéciaux des familles à gros volume (petits fruits d'abord — ceux qu'on vend en tonnes). Triés par profondeur du rabais (régulier → spécial), puis par marge. Les familles « suggestion » n'ont pas de données de ventes — on n'invente pas de chiffres.</p>
      ${(p.grosSpeciaux || []).map((it) => carteProduit(it)).join('') || '<p class="sob-muted">Aucun gros spécial cette semaine.</p>'}
      <h3>Classement</h3>
      ${controles}
      ${non}`;
    const noteVolume = 'Le tri « plus gros volume » met les familles de gros-volume.json en premier (petits fruits d\'abord). Pas de chiffres de ventes — on n\'en a pas.';
    const dessiner = () => {
      const tri = ($('sobPropTri') && $('sobPropTri').value) || 'score';
      const durabilite = ($('sobPropDura') && $('sobPropDura').value) || '';
      const q = ($('sobPropQ') && $('sobPropQ').value) || '';
      const only = $('sobPropSpeSeulement') && $('sobPropSpeSeulement').checked;
      const cat = $('sobPropCat') && $('sobPropCat').value;
      const L = trierEtFiltrerPropositions(p.tous || p.top100 || [], { tri, durabilite, q, cat, specialSeul: only, tableVolume: _grosTab });
      const dest = $('sobPropListe');
      const note = $('sobPropTriNote');
      if (note) note.textContent = tri === 'volume' ? noteVolume : (durabilite ? 'Filtre de durabilité combiné au tri choisi (zones approximatives, fichier éditable).' : '');
      const defaut = tri === 'score' && !durabilite && !q && !only && !cat;
      if (!L.length) {
        dest.innerHTML = '<p class="sob-muted">Aucun produit ne correspond aux filtres.</p>';
        return;
      }
      if (defaut) {
        dest.innerHTML = `<h3>Top 5 — à commander en priorité</h3>
          ${p.top5.map((it) => carteProduit(it)).join('') || '<p class="sob-muted">Rien à proposer pour l\'instant.</p>'}
          <h3>Top 5 filets de sécurité</h3>
          <p class="sob-muted">Intéressants (marge ou spécial) mais qui se gardent mieux (zones verte ou jaune, idée générale), au cas où un spécial fragile est dans le top 5. Les durées sont approximatives.</p>
          ${p.backups.map((it) => carteProduit(it, it.noteBackup ? `<div class="sob-muted">${esc(it.noteBackup)}</div>` : '')).join('') || '<p class="sob-muted">Pas de filet de sécurité cette semaine.</p>'}
          <h3>Toutes les propositions</h3>
          ${L.map((it) => carteProduit(it)).join('')}`;
      } else {
        const titres = { score: 'Meilleures propositions', marge: 'Meilleure marge', rabais: 'Plus gros rabais', volume: 'Plus gros volume' };
        const dLab = durabilite === 'meilleure' ? ' — meilleure durabilité' : (durabilite === 'moindre' ? ' — moindre durabilité' : '');
        dest.innerHTML = `<h3>${titres[tri] || 'Classement'}${dLab}</h3>` + L.map((it) => carteProduit(it)).join('');
      }
      brancherCartes(dest);
    };
    if ($('sobPropTri')) $('sobPropTri').onchange = dessiner;
    if ($('sobPropDura')) $('sobPropDura').onchange = dessiner;
    if ($('sobPropQ')) $('sobPropQ').oninput = dessiner;
    if ($('sobPropSpeSeulement')) $('sobPropSpeSeulement').onchange = dessiner;
    if ($('sobPropCat')) $('sobPropCat').onchange = dessiner;
    dessiner();
    brancherCartes(box);
  }).catch((e) => { console.warn(e); box.innerHTML = '<p class="sob-muted">Impossible de calculer les propositions.</p>'; });
}

// ---------- scanneur caméra (getUserMedia + BarcodeDetector / ZXing / MSI local)
let _scan = { actif: false, stream: null, zxing: null, timer: null, lu: false };

function bipEtVibre() {
  try { if (navigator.vibrate) navigator.vibrate(80); } catch (e) {}
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = 1200; o.connect(g); g.connect(ctx.destination);
    g.gain.setValueAtTime(0.12, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
    o.start(); o.stop(ctx.currentTime + 0.15);
  } catch (e) {}
}

function msgScan(t) { const el = $('sobScanMsg'); if (el) el.textContent = t; }

async function ouvrirScanneur(opts) {
  const ov = $('sobScan'); if (!ov) { if (typeof scanFromPhoto === 'function') scanFromPhoto(opts && opts.cible || null); return; }
  _scan.cible = (opts && typeof opts.cible === 'string') ? opts.cible : null;
  const titre = $('sobScanTitre'); if (titre) titre.textContent = _scan.cible ? '📷 Scanner le code-barres du produit' : '📷 Scanner un code-barres';
  _scan.lu = false;
  ov.hidden = false;
  $('sobScanPhotoB').hidden = true;
  msgScan('Pointe la caméra vers le code-barres (caisse, emballage ou PLU).');
  const video = $('sobScanVideo');
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('getUserMedia absent');
    _scan.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
    video.srcObject = _scan.stream;
    await video.play().catch(() => {});
    _scan.actif = true;
    const natif = creerDetecteurNatif();
    const canvas = document.createElement('canvas');
    const tour = async () => {
      if (!_scan.actif || _scan.lu) return;
      if (video.videoWidth) {
        canvas.width = video.videoWidth; canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(video, 0, 0);
        let texte = null;
        const d = await detecterSurCanvas(natif, canvas);
        if (d) texte = d.texte;
        if (!texte) {
          try {
            const msi = decoderMsiImageData(ctx.getImageData(0, 0, canvas.width, canvas.height));
            if (msi) texte = msi;
          } catch (e) {}
        }
        if (texte) { await onCodeLu(texte); return; }
      }
      _scan.timer = setTimeout(tour, 180);
    };
    if (window.ZXing && ZXing.BrowserMultiFormatReader) {
      try {
        _scan.zxing = new ZXing.BrowserMultiFormatReader();
        const cb = (result, err) => { if (_scan.lu || !result) return; onCodeLu(result.text); };
        if (_scan.zxing.decodeFromStream) _scan.zxing.decodeFromStream(_scan.stream, video, cb);
        else if (_scan.zxing.decodeFromVideoElement) _scan.zxing.decodeFromVideoElement(video, cb);
      } catch (e) { console.warn('ZXing vidéo', e); }
    }
    tour();
  } catch (e) {
    console.warn('caméra', e);
    const refuse = /NotAllowedError|PermissionDenied|not allowed|denied|Permission/i.test(String(e && (e.name || e.message))) || (e && e.name === 'NotAllowedError');
    msgScan(refuse
      ? 'La caméra a été refusée. Autorise l\'accès à la caméra dans les réglages du téléphone, ou choisis une photo du code-barres.'
      : 'Impossible d\'ouvrir la caméra sur cet appareil. Tu peux choisir une photo du code-barres à la place.');
    $('sobScanPhotoB').hidden = false;
  }
}

function fermerScanneur() {
  _scan.actif = false; _scan.lu = true; _scan.cible = null;
  if (_scan.timer) { clearTimeout(_scan.timer); _scan.timer = null; }
  try { if (_scan.zxing && _scan.zxing.reset) _scan.zxing.reset(); } catch (e) {}
  _scan.zxing = null;
  if (_scan.stream) { try { _scan.stream.getTracks().forEach((t) => t.stop()); } catch (e) {} _scan.stream = null; }
  const video = $('sobScanVideo');
  if (video) { try { video.pause(); } catch (e) {} video.srcObject = null; }
  const ov = $('sobScan'); if (ov) ov.hidden = true;
}

async function onCodeLu(texte) {
  if (_scan.lu) return;
  const code = String(texte || '').trim();
  if (!code) return;
  _scan.lu = true;
  const cible = _scan.cible;
  bipEtVibre();
  fermerScanneur();
  if (cible) {
    const p = (typeof editIdx === 'number' && editIdx >= 0 && typeof P !== 'undefined') ? P[editIdx] : null;
    if (p && cleDefautEtiquette(p)) { await associerCodeAuProduit(p, code, { depuisForm: true }); return; }
    remplirChampCode(cible, code); return;
  }
  appliquerCodeLu(code);
}

// ---------- Scan depuis la fiche « Modifier le produit » : remplit le champ code-barres / CUP, sans toucher aux autres champs
function remplirChampCode(cible, code) {
  const champ = $(cible); if (!champ) return null;
  const r = cupDepuisScan(code);
  champ.value = r.valeur;
  try { champ.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
  let msg = r.cup ? `Code lu ${r.chiffres} (${r.type}) → CUP ${r.cup}.` : `Code lu : ${r.valeur}.`;
  if (r.controleOk === false) msg += ' ⚠️ Chiffre de contrôle invalide : code gardé tel quel, vérifie-le.';
  const autre = trouverParCode(code).find((h) => h.p && h.p !== (typeof editIdx === 'number' && editIdx >= 0 ? P[editIdx] : null));
  if (autre) msg += ` ⚠️ Ce code correspond déjà à : ${autre.p.n}.`;
  msg += ' Touche « Sauver » pour confirmer.';
  const h = $('sobFcHint'); if (h) { h.textContent = msg; h.hidden = false; }
  toast('Code rempli');
  return r;
}

// ---------- Scan non reconnu → « Associer à un produit » (code gardé en mémoire, on cherche le produit, sa fiche s'ouvre avec le code inséré)
function afficherNonReconnu(code) {
  _assoc = { code: String(code), attend: false };
  rendreNonReconnu();
}
function effacerNonReconnu() { _assoc = null; rendreNonReconnu(); }
function rendreNonReconnu() {
  const b = $('sobNonRec'); if (!b) return;
  if (!_assoc) { b.hidden = true; b.innerHTML = ''; return; }
  const c = esc(_assoc.code);
  b.innerHTML = _assoc.attend
    ? `<div><b>Associer le code ${c}</b> : cherche le produit à la main ou à la voix, puis touche-le.</div><div class="sob-nonrec-b"><button type="button" class="btn" id="sobAssocAnnulerB">Annuler</button></div>`
    : `<div><b>Code non reconnu : ${c}</b></div><div class="sob-nonrec-b"><button type="button" class="btn p" id="sobAssocB">Associer à un produit</button><button type="button" class="btn" id="sobAssocRetryB">📷 Réessayer</button><button type="button" class="btn" id="sobAssocCopieB">Copier ce code</button><button type="button" class="btn" id="sobAssocFermerB" aria-label="Fermer">✕</button></div>`;
  b.hidden = false;
  const clic = (id, f) => { const e = $(id); if (e) e.onclick = f; };
  clic('sobAssocB', () => { _assoc.attend = true; q = ''; const qe = $('q'); if (qe) qe.value = ''; if (typeof renderMain === 'function') renderMain(); rendreNonReconnu(); toast('Cherche le produit (texte ou 🎤)'); });
  clic('sobAssocRetryB', () => { effacerNonReconnu(); ouvrirScanneur(); });
  clic('sobAssocCopieB', async () => { try { await navigator.clipboard.writeText(_assoc.code); toast('Code copié'); } catch (e) { const qe = $('q'); if (qe) { qe.value = _assoc.code; } toast('Code remis dans la recherche'); } });
  clic('sobAssocFermerB', effacerNonReconnu);
  clic('sobAssocAnnulerB', effacerNonReconnu);
}
/** Le produit choisi pendant une association : le code scanné s'ajoute aux codes existants (sans les remplacer) et la fiche s'ouvre. */
function ouvrirFormAvecCode(p) {
  const a = _assoc; _assoc = null; rendreNonReconnu();
  void associerCodeAuProduit(p, a && a.code);
  if (typeof show === 'function') show(p);
}
function _chiffresNorm(c) { return String(c == null ? '' : c).replace(/\D/g, ''); }
function _dejaCodeDuProduit(p, chiffres) {
  const n = (c) => _chiffresNorm(c).replace(/^0+/, '');
  const cible = n(chiffres);
  if (!cible) return false;
  if ([p.p, p.c, ...((p.sobeys && p.sobeys.codes) || [])].some((c) => n(c) === cible)) return 'officiel';
  if (codesSuppDuProduit(storeTags(), p).some((c) => n(c.chiffres || c.code) === cible)) return 'supp';
  return false;
}
async function associerCodeAuProduit(p, codeBrut, opts = {}) {
  const r = cupDepuisScan(codeBrut);
  const ch = r.chiffres || _chiffresNorm(r.valeur || codeBrut);
  const hint = (t) => { const h = $('sobFcHint'); if (h && opts.depuisForm) { h.textContent = t; h.hidden = false; } };
  if (!p || !cleDefautEtiquette(p)) { toast('Ce produit n\'a ni PLU ni CUP : impossible d\'y attacher un code supplémentaire.'); hint('Pas de PLU ni de CUP pour attacher ce code.'); return r; }
  const deja = _dejaCodeDuProduit(p, ch);
  if (deja === 'officiel') { toast('Ce code est déjà celui du produit.'); hint('Ce code est déjà le code du produit. Rien n\'a été remplacé.'); return r; }
  if (deja === 'supp') { toast('Ce code supplémentaire est déjà enregistré.'); hint('Ce code supplémentaire est déjà enregistré.'); return r; }
  const affiche = r.cup ? r.valeur : (r.valeur || String(codeBrut || '').trim());
  const res = ajouterCodeSupp(storeTags(), { p, code: affiche, chiffres: ch, auteur: userName() });
  if (!res.ok) { toast('Impossible d\'ajouter ce code.'); return r; }
  await enregistrerTags(res.store, `Code supplémentaire de ${p.n || p._id} (${userName()})`);
  indexCodes = null;
  injecterCodesSuppFiche(p);
  if (opts.depuisForm) hint(`Code ${affiche} ajouté en plus des codes existants (il reste après un import de bottin).`);
  toast('Code supplémentaire enregistré');
  return r;
}
function injecterCodesSuppFiche(p) {
  if (!p) return;
  let box = $('sobCodesSupp');
  if (!box) {
    box = document.createElement('div');
    box.id = 'sobCodesSupp';
    const cupBox = $('cupBox');
    if (cupBox && cupBox.parentNode) cupBox.insertAdjacentElement('afterend', box);
    else if ($('dt')) $('dt').insertAdjacentElement('beforebegin', box);
    else if ($('d')) $('d').appendChild(box);
  }
  const liste = codesSuppDuProduit(storeTags(), p);
  if (!liste.length) { box.innerHTML = ''; box.hidden = true; return; }
  box.hidden = false;
  box.innerHTML = `<div class="sob-muted" style="font-size:.75em;margin:8px 0 4px">Codes supplémentaires (ajoutés au scan, conservés lors d'un import)</div>`
    + liste.map((c) => `<div class="sob-code-supp" style="display:flex;align-items:center;gap:8px;margin:4px 0">${esc(c.code)} <button type="button" class="btn sob-mini" data-retirer-code="${esc(c.chiffres)}" aria-label="Supprimer ce code">✕</button></div>`).join('');
  box.querySelectorAll('[data-retirer-code]').forEach((b) => {
    b.onclick = async (e) => {
      e.stopPropagation();
      const res = retirerCodeSupp(storeTags(), { p, chiffres: b.getAttribute('data-retirer-code'), auteur: userName() });
      if (!res.ok) return;
      await enregistrerTags(res.store, `Code supplémentaire retiré (${userName()})`);
      indexCodes = null;
      injecterCodesSuppFiche(p);
      toast('Code supplémentaire retiré');
    };
  });
}

function hookShowAssociation() {
  if (typeof window.show !== 'function' || window.__sobShowHook) return;
  const orig = window.show; window.__sobShowHook = true;
  // L'index des codes (PLU, CUP) garde les anciens objets produit : après une modification (formulaire, scan associé), on le refait
  if (typeof window.saveLocal === 'function') { const sl = window.saveLocal; window.saveLocal = function () { indexCodes = null; return sl.apply(this, arguments); }; }
  if (typeof window.openForm === 'function') { const of = window.openForm; window.openForm = function () { const r = of.apply(this, arguments); const h = $('sobFcHint'); if (h) { h.hidden = true; h.textContent = ''; } return r; }; }
  window.show = function (p) { if (_assoc && _assoc.attend && p) { ouvrirFormAvecCode(p); return; } return orig.apply(this, arguments); };
}

function appliquerCodeLu(code) {
  const ecran = typeof nav !== 'undefined' && nav.length && nav[nav.length - 1] && nav[nav.length - 1].screen;
  const surTags = ecran === 'sobtags';
  if (surTags) {
    const qEl = $('sobTagsQ'); if (qEl) qEl.value = String(code);
    renderTags();
    return [];
  }
  const surPrix = ecran === 'sobprix';
  if (surPrix) {
    const qEl = $('sobPrixQ'); if (qEl) qEl.value = String(code);
    renderPrixChanges();
    const hits = filtrerListePrixCourante(String(code));
    if (hits.length === 1) ouvrirLignePrix(hits[0]);
    return hits;
  }
  if (typeof goRecherche === 'function') goRecherche();
  q = String(code);
  const qEl = $('q'); if (qEl) qEl.value = q;
  if (typeof renderMain === 'function') renderMain();
  const hits = trouverParCode(code);
  if (!hits.length && /^[\d\s\-<>*]+$/.test(String(code).trim()) && chiffres(code).length >= 4) afficherNonReconnu(code);
  else effacerNonReconnu();
  if (hits.length === 1 && typeof show === 'function') show(hits[0].p);
  return hits;
}

function canvasAvecMarge(src, pad = 40) {
  const c = document.createElement('canvas');
  c.width = src.width + pad * 2; c.height = src.height + pad * 2;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(src, pad, pad);
  return c;
}
async function decoderDepuisCanvas(canvas) {
  const cibles = [canvas, canvasAvecMarge(canvas, 40)];
  for (const c of cibles) {
    const natif = creerDetecteurNatif();
    const d = await detecterSurCanvas(natif, c);
    if (d) return d.texte;
    if (window.ZXing && ZXing.BrowserMultiFormatReader) {
      try {
        const r = new ZXing.BrowserMultiFormatReader();
        const result = await r.decodeFromImageUrl(c.toDataURL('image/png'));
        if (result && result.text) return result.text;
      } catch (e) {}
    }
    try {
      const msi = decoderMsiImageData(imageDataDepuisCanvas(c));
      if (msi) return msi;
    } catch (e) {}
  }
  return null;
}


function filtresPrix() {
  return {
    sens: ($('sobPrixSens') && $('sobPrixSens').value) || '',
    cat: ($('sobPrixCat') && $('sobPrixCat').value) || '',
    seuil: Number(($('sobPrixSeuil') && $('sobPrixSeuil').value) || 0),
    q: ($('sobPrixQ') && $('sobPrixQ').value) || '',
    vue: ($('sobPrixVue') && $('sobPrixVue').value) || 'afaire',
  };
}

function fmtEcart(e, sorte) {
  if (!e) return '';
  const u = e.unite === 'kg' ? '/kg' : '';
  const fleche = e.ecart > 0 ? '↑' : (e.ecart < 0 ? '↓' : '→');
  const cls = sorte === 'cout'
    ? (e.ecart > 0 ? 'sob-fleche-up-cout' : 'sob-fleche-dn-cout')
    : (e.ecart > 0 ? 'sob-fleche-up-vend' : 'sob-fleche-dn-vend');
  const lab = sorte === 'cout' ? 'coûtant' : (sorte === 'regulier' ? 'vendant rég.' : 'vendant spé.');
  const pct = e.pct != null ? ` (${e.pct > 0 ? '+' : ''}${String(e.pct).replace('.', ',')} %)` : '';
  const ev = e.ecart != null ? `${e.ecart > 0 ? '+' : ''}${argent(e.ecart)}${u}` : '—';
  return `<div><span class="${cls}">${fleche} ${lab}</span> ${argent(e.avant)}${u} → <b>${argent(e.apres)}${u}</b> · ${ev}${pct}</div>`;
}

function ouvrirLignePrix(L) {
  const p = lienProduit(L);
  if (p && typeof show === 'function') show(p);
}

function filtrerListePrixCourante(qForce) {
  const st = etat.prixChanges;
  if (!st || !st.lignes) return [];
  const f = filtresPrix();
  if (qForce != null) f.q = qForce;
  const faits = st.faits || st.vus || {};
  return filtrerPrixChanges(st.lignes, { ...f, faits, dateEffective: st.dateEffective });
}

function renderPrixChanges() {
  const box = $('sobPrixList'), info = $('sobPrixInfo');
  if (!box) return;
  const st = etat.prixChanges;
  const sel = $('sobPrixCat');
  if (!st || st.vide || !(st.lignes || []).length) {
    const pourquoi = (st && st.raison === 'premier') || !st
      ? "C'est le premier bottin chargé (ou il n'y a pas encore de comparaison). Les prix changés apparaîtront à la prochaine mise à jour, par rapport à ce bottin-ci."
      : "Aucun prix changé à afficher pour l'instant.";
    if (info) info.textContent = '';
    box.innerHTML = `<p class="sob-muted" style="padding:16px">${pourquoi}</p>`;
    return;
  }
  const lignesReg = (st.lignes || []).filter((x) => x.regulier);
  const cats = [...new Set(lignesReg.map((x) => x.cat).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
  if (sel && sel.options.length <= 1) {
    const cur = sel.value;
    sel.innerHTML = '<option value="">Toutes catégories</option>' + cats.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    if (cur) sel.value = cur;
  }
  const f = filtresPrix();
  const faits = st.faits || st.vus || {};
  let L = filtrerPrixChanges(lignesReg, { ...f, faits, dateEffective: st.dateEffective });
  if (f.vue === 'tous') L = trierFaits(L, faits, st.dateEffective);
  const nHausse = lignesReg.filter((x) => x.regulier && x.regulier.ecart > 0).length;
  const nBaisse = lignesReg.filter((x) => x.regulier && x.regulier.ecart < 0).length;
  const nFait = lignesReg.filter((x) => estFait(x, faits, st.dateEffective)).length;
  const nTot = lignesReg.length;
  if (info) {
    info.innerHTML = `${nTot} prix réguliers changés (${dateFr(st.dateEffectiveAvant)} → ${dateFr(st.dateEffective)}) : ${nHausse} hausse${nHausse > 1 ? 's' : ''}, ${nBaisse} baisse${nBaisse > 1 ? 's' : ''}`
      + ` · <b>${nFait} / ${nTot} faits</b>.`
      + ` Affichés : ${L.length}. Les spéciaux sont dans l'onglet Spéciaux.`
      + (etat.bottinRacine && etat.bottinRacine.importId !== st.importId ? ` <span style="color:#ffb74d">⚠️ Le bottin du dépôt (${dateFr(etat.bottinRacine.dateEffective)}) n'est pas celui de cette page (${dateFr(st.dateEffective)}) : tes « fait » restent sur ton téléphone.</span>` : '');
  }
  if (!L.length) { box.innerHTML = '<p class="sob-muted" style="padding:16px">Aucun changement ne correspond aux filtres.</p>'; return; }
  box.innerHTML = L.map((it) => {
    const fait = estFait(it, faits, st.dateEffective);
    const marge = it.marge && (it.marge.avant != null || it.marge.apres != null)
      ? `<div class="sob-muted">Marge ${it.marge.avant != null ? String(it.marge.avant).replace('.', ',') + ' %' : '—'} → ${it.marge.apres != null ? String(it.marge.apres).replace('.', ',') + ' %' : '—'}${it.marge.ecart != null ? ` (${it.marge.ecart > 0 ? '+' : ''}${String(it.marge.ecart).replace('.', ',')} pt)` : ''}</div>` : '';
    return `<div class="sob-card ${fait ? 'sob-fait' : ''}" data-cmd="${esc(it.cmd)}" data-sig="${esc(it.signature || '')}">
      <h4>${esc(it.nom)}</h4>
      <div class="sob-muted">${it.plu ? 'PLU ' + esc(it.plu) + ' · ' : ''}${it.cup ? esc(it.cup) + ' · ' : ''}# ${esc(it.cmd)}${it.format ? ' · ' + esc(it.format) : ''} · ${esc(it.cat || '')}</div>
      <div class="sob-prix-ligne">
        ${fmtEcart(it.regulier, 'regulier')}${fmtEcart(it.cout, 'cout')}
      </div>
      ${marge}
      <label class="sob-fait-lab"><input type="checkbox" data-fait="${esc(it.signature || it.cmd)}" ${fait ? 'checked' : ''}> J'ai changé le prix (étiquette)</label>
    </div>`;
  }).join('');
  box.querySelectorAll('.sob-card').forEach((c) => {
    c.addEventListener('click', (e) => {
      if (e.target.closest && e.target.closest('[data-fait], label')) return;
      const ligne = (st.lignes || []).find((x) => x.cmd === c.dataset.cmd);
      if (ligne) ouvrirLignePrix(ligne);
    });
  });
  box.querySelectorAll('[data-fait]').forEach((b) => {
    b.addEventListener('click', (e) => e.stopPropagation());
    b.addEventListener('change', (e) => { e.stopPropagation(); cocherFait(b.getAttribute('data-fait'), b.checked); });
  });
}

async function enregistrerPrixChanges(st, message, avant, opts = {}) {
  // Plus d'écriture silencieuse : on garde en local (IndexedDB) et on propose le partage.
  enregistrerDonnees(SOB_PART + 'prix-changes.json', avant || etat.prixChanges, st, opts.action || 'prix', opts.resume ? { resume: opts.resume } : {});
  etat.prixChanges = st;
  await kvSet('prixChanges', st);
  marquerChangement('prix');
}

/** Partage réel des « fait » (racine du dépôt). Fusion par date avec ce que les autres ont déjà partagé. */
async function partagerPrix() {
  const local = etat.prixChanges; if (!local) return { saute: 'rien' };
  let saute = null;
  // journal: partage de changements déjà journalisés
  const obj = await ecrireFusion(SOB_PART + 'prix-changes.json', (distant) => {
    if (distant && distant.importId !== local.importId) {
      saute = { raison: 'bottin', local: local.dateEffective, depot: distant.dateEffective };
      return undefined; // jamais d'écrasement : un autre bottin est déjà au dépôt
    }
    return distant ? { ...local, faits: fusionnerFaits(distant, local).faits } : local;
  }, `Prix changés : faits (${userName()})`, 1);
  if (obj) { etat.prixChanges = obj; await kvSet('prixChanges', obj); } // journal: envoi (déjà journalisé à la modification)
  return saute ? { saute: saute.raison, ...saute } : { ok: true };
}

function cleOuLigne(cle) {
  const st = etat.prixChanges;
  if (!st) return { st: null, L: null, cle };
  const L = (st.lignes || []).find((x) => x.signature === cle || x.cmd === cle);
  return { st, L, cle: (L && (L.signature || signatureLigne(L, st.dateEffective))) || cle };
}

async function cocherFait(cle, valeur) {
  const { st, L, cle: k } = cleOuLigne(cle);
  if (!st || !k) return;
  const avant = JSON.parse(JSON.stringify(st));
  st.faits = st.faits || {};
  st.faits[k] = { fait: !!valeur, faitLe: new Date().toISOString(), auteur: userName(), cmd: L && L.cmd, _id: L && L._id, importId: st.importId };
  renderPrixChanges();
  await enregistrerPrixChanges(st, undefined, avant);
}

async function toutDecocher() {
  const st = etat.prixChanges; if (!st || !(st.lignes || []).length) return;
  if (!confirm('Tout décocher ? Les lignes redeviennent à faire, aussi chez tes collègues après la synchro.')) return;
  const avant = JSON.parse(JSON.stringify(st));
  st.faits = st.faits || {};
  const quand = new Date().toISOString(), qui = userName();
  for (const L of st.lignes) {
    const k = L.signature || signatureLigne(L, st.dateEffective);
    st.faits[k] = { fait: false, faitLe: quand, auteur: qui, cmd: L.cmd, _id: L._id, importId: st.importId };
  }
  renderPrixChanges();
  await enregistrerPrixChanges(st, `Prix changés : tout décoché (${qui})`, avant, { action: 'lot', resume: 'Prix changés : tout décoché' });
}



// ---------- Tags (fichier sobeys/tags.json, liés au _id)
const filtresTagsSel = new Set();

function storeTags() { return etat.tags || storeVide(); }
/** 3.0.1 : ré-ancrage par clé stable (PLU / CUP) des identifications dont le produit a changé d'_id (import qui regroupe). Ne retire rien. */
async function reancrerTagsLocal() {
  if (typeof P === 'undefined' || !P.length || !etat.tags) return false;
  const r = reancrerParCle(etat.tags, P);
  if (!r.changed) return false;
  etat.tags = r.store;
  await kvSet('tags', etat.tags); // journal: ré-ancrage automatique (même identification, nouvelle adresse ; aucune donnée de travail ne change)
  marquerChangement('tags');
  return true;
}

async function synchroniserTags() {
  await _cachePret;
  let distant = null;
  try { distant = await lireJSON(SOB_PART + 'tags.json'); } catch (e) {}
  const local = storeTags();
  try { const sd = await lireJSON(SOB_PART + 'supprimes.json'); if (sd) fusionnerSupprimesLocaux(sd); } catch (e) {}
  etat.tags = appliquerSuppressionsTags(distant ? fusionnerTags(distant, local) : local, supprimesLocaux().tags);
  if (typeof P !== 'undefined' && P.length) { const r = reancrerParCle(etat.tags, P); if (r.changed) { etat.tags = r.store; marquerChangement('tags'); } }
  await kvSet('tags', etat.tags); // journal: synchro entrante (tags des autres, journalisés par eux)
  try { rafraichirBadgesVisibles(); } catch (e) {}
  return etat.tags;
}

async function enregistrerTags(st, message, opts = {}) {
  // Plus d'écriture silencieuse : copie locale (IndexedDB) + proposition de partage.
  // Journal : diff générique du fichier tags.json (sauf suppression totale demandée : aucune trace).
  if (!opts.sansTrace) enregistrerDonnees(SOB_PART + 'tags.json', versStockage(etat.tags || storeVide()), versStockage(st), opts.action || 'tags', opts.resume ? { resume: opts.resume } : {});
  etat.tags = st;
  await kvSet('tags', st);
  renderTags();
  rafraichirBadgesVisibles();
  marquerChangement('tags');
}

/** Partage réel des tags (racine du dépôt) : relit le distant, fusionne (historique compris), écrit ; conflit → réessai. */
async function partagerTags() {
  // journal: partage de changements déjà journalisés ; la liste de suppression est respectée (rien ne réapparaît)
  const obj = await ecrireFusion(SOB_PART + 'tags.json', (distant) => versStockage(reancrerParCle(appliquerSuppressionsTags(distant ? fusionnerTags(distant, storeTags()) : storeTags(), supprimesLocaux().tags), typeof P !== 'undefined' ? P : []).store), `Tags (${userName()})`, 1);
  if (obj) { etat.tags = normaliserStore(obj); await kvSet('tags', etat.tags); } // journal: copie locale après envoi
  renderTags();
  rafraichirBadgesVisibles();
}

function htmlBadges(_id, opts = {}) {
  if (!_id) return '';
  const bs = badgesProduit(storeTags(), _id).filter((b) => !(opts.sansInfo && estIdentificationInfo(b.tagId))); // 3.0.3 : l'historique n'affiche pas cupping / filles
  const pills = bs.map((b) => `<span class="sob-tag-badge${b.fait ? ' sob-tag-fait' : ''}" style="background:${esc(b.couleur)}">${htmlIcone(b.libelle)}</span>`).join('');
  return `<div class="sob-tag-badges">${pills}</div>`;
}

/** 3.0.3 (fiche) : tâches à part ; cupping et filles = pastilles d'identification (information, sans case ni « fait »). */
function htmlBadgesFiche(_id) {
  if (!_id) return '';
  const st = storeTags();
  const taches = badgesProduit(st, _id).filter((b) => !estIdentificationInfo(b.tagId))
    .map((b) => `<span class="sob-tag-badge${b.fait ? ' sob-tag-fait' : ''}" style="background:${esc(b.couleur)}">${htmlIcone(b.libelle)}</span>`).join('');
  const item = (st.items || {})[_id];
  const vus = new Map();
  for (const a of ((item && item.tags) || [])) if (!a.retire && estIdentificationInfo(a.tagId) && !vus.has(a.tagId)) vus.set(a.tagId, a);
  const idents = [...vus.values()].map((a) => {
    const d = definitionsActives(st).find((x) => x.id === a.tagId) || {};
    return `<span class="sob-tag-badge sob-pastille-id" data-ident="${esc(a.tagId)}" style="--c:${esc(d.couleur || '#37474f')}" title="Identification du produit">${htmlIcone(libelleAffectation(a, st))}</span>`;
  }).join('');
  return `<div class="sob-tag-badges">${taches}</div>${idents ? `<div class="sob-ident"><span class="sob-muted">Identification :</span> ${idents}</div>` : ''}`;
}
function htmlBoutonsProduit(_id, opts = {}) {
  if (!_id) return '';
  return `<div class="sob-prod-actions">
    <button type="button" class="btn sob-mini" data-ouvrir-tags="${esc(_id)}">🏷️ Tags</button>
  </div>`;
}

function brancherBoutonsProduit(racine) {
  if (!racine) return;
  racine.querySelectorAll('[data-ouvrir-tags]').forEach((b) => {
    b.onclick = (e) => { e.preventDefault(); e.stopPropagation(); const p = (typeof P !== 'undefined' && P.find((x) => x._id === b.getAttribute('data-ouvrir-tags'))); if (p) ouvrirSelecteurTags(p); };
  });
}

function injecterTagsFiche(p) {
  if (!p) return;
  const bloc = `<div class="sob-fiche-tags">${htmlFrais(p._id)}${htmlBadgesFiche(p._id)}${htmlBoutonsProduit(p._id)}</div>`;
  const dt = $('dt');
  if (dt) {
    let box = $('sobTagsFiche');
    if (!box) { box = document.createElement('div'); box.id = 'sobTagsFiche'; dt.insertAdjacentElement('afterend', box); }
    box.innerHTML = bloc;
    brancherBoutonsProduit(box);
  }
  const fic = $('sobFiche');
  if (fic) {
    let box = fic.querySelector('.sob-fiche-tags');
    if (!box) { box = document.createElement('div'); box.className = 'sob-fiche-tags'; fic.insertBefore(box, fic.firstChild); }
    box.innerHTML = bloc;
    brancherBoutonsProduit(box);
  }
}

function enrichirResultats(container) {
  if (!container) return;
  container.querySelectorAll('.item').forEach((el) => {
    const p = (typeof P !== 'undefined') ? P[parseInt(el.dataset.i, 10)] : null;
    if (!p || !p._id) return;
    let box = el.querySelector('.sob-tags-inline');
    if (!box) {
      box = document.createElement('div');
      box.className = 'sob-tags-inline';
      const info = el.querySelector('.info') || el;
      info.appendChild(box);
      box.addEventListener('click', (e) => e.stopPropagation());
    }
    box.innerHTML = htmlBadges(p._id) + htmlBoutonsProduit(p._id);
    brancherBoutonsProduit(box);
    const nom = el.querySelector('.name');
    if (nom && !nom.querySelector('.sob-frais')) { const f = htmlFrais(p._id); if (f) nom.insertAdjacentHTML('beforeend', f); }
  });
}

function hookRenderList() {
  if (typeof window.renderList !== 'function' || window.__sobTagsListHook) return;
  window.__sobTagsListHook = true;
  const orig = window.renderList;
  window.renderList = function (container, items) {
    orig(container, items);
    enrichirResultats(container);
  };
}

function rafraichirBadgesVisibles() {
  if (typeof renderMain === 'function') { try { renderMain(); } catch (e) {} }
  const top = (typeof nav !== 'undefined' && nav[nav.length - 1]) || null;
  if (top && top.screen === 'sobspe') renderSpeciaux();
  if (top && top.screen === 'sobprop') renderPropositions();
  if (top && top.screen === 'sobprix') renderPrixChanges();
  if (top && top.screen === 'sobtags') renderTags();
  if (typeof cur !== 'undefined' && cur) { injecterTagsFiche(cur); injecterCodesSuppFiche(cur); }
}

function dessinerChipsTags() {
  const box = $('sobTagsChips'); if (!box) return;
  box.innerHTML = definitionsActives(storeTags()).map((d) => {
    const on = filtresTagsSel.has(d.id) ? ' on' : '';
    return `<button type="button" class="sob-chip${on}" data-filtre="${esc(d.id)}">${htmlIcone(d.emoji || '')} ${esc(d.nom)}</button>`;
  }).join('');
  box.querySelectorAll('[data-filtre]').forEach((b) => {
    b.onclick = () => { const k = b.getAttribute('data-filtre'); if (filtresTagsSel.has(k)) filtresTagsSel.delete(k); else filtresTagsSel.add(k); renderTags(); };
  });
  const sous = $('sobTagsSous');
  if (sous) {
    sous.querySelectorAll('[data-filtre]').forEach((b) => {
      const k = b.getAttribute('data-filtre');
      b.classList.toggle('on', filtresTagsSel.has(k));
      b.onclick = () => { if (filtresTagsSel.has(k)) filtresTagsSel.delete(k); else filtresTagsSel.add(k); renderTags(); };
    });
  }
}

function renderTags() {
  const box = $('sobTagsList'), info = $('sobTagsInfo');
  if (!box) return;
  dessinerChipsTags();
  const disparus = (etat.index && etat.index.disparusActifs) || [];
  const toutes = listerLignes(storeTags(), typeof P !== 'undefined' ? P : [], disparus);
  const vue = ($('sobTagsVue') && $('sobTagsVue').value) || 'tous';
  const q = ($('sobTagsQ') && $('sobTagsQ').value) || '';
  const L = filtrerLignes(toutes, { tags: [...filtresTagsSel], vue, q });
  const c = compteur(toutes);
  const nHist = toutes.filter((x) => x.fait && !x.permanent && !x.info && estTacheHistorique(x.tagId)).length; // 3.0.3 : l'historique ne montre que les deux tâches
  if (info) info.innerHTML = `<b>${nHist} dans l'historique</b> · ${c.afaire} à faire. Affichés : ${L.length}. Cocher « fait » envoie le tag dans l'historique (date et auteur), sans l'effacer. Tu peux le décocher si c'est une erreur, ou en remettre un nouveau sur le même produit : l'ancien reste dans l'historique. Les tags restent accrochés au produit (même après un nouveau bottin).`;
  if (!toutes.length) {
    box.innerHTML = '<p class="sob-muted" style="padding:16px">Aucun produit taggé pour l\'instant. Ouvre une fiche (ou une ligne de Spéciaux, Propositions, Prix changés) et appuie sur « 🏷️ Tags ».</p>';
    return;
  }
  if (!L.length) { box.innerHTML = '<p class="sob-muted" style="padding:16px">Aucun produit ne correspond aux filtres.</p>'; return; }
  const admin = adminOuvert(), moi = userName();
  const carte = (it) => {
    const quand = it.fait && (it.faitLe || it.majLe) ? dateHeureFr(it.faitLe || it.majLe) : '';
    const peut = peutSupprimerTag(it, moi, admin);
    const metaFait = it.fait ? `<div class="sob-muted">Faite${quand ? ' le ' + esc(quand) : ''}${it.auteur ? ' · ' + esc(it.auteur) : ''}</div>` : '';
    return `<div class="sob-card ${it.fait ? 'sob-hist' : ''}" data-id="${esc(it._id)}" data-cle="${esc(it.cle)}">
    <h4>${esc(it.nom)}${it.disparu ? ' <span class="sob-muted">(disparu)</span>' : ''}</h4>
    ${htmlBadges(it._id, { sansInfo: it.fait })}
    <div class="sob-muted">${it.plu ? 'PLU ' + esc(it.plu) : ''} ${it.cat ? ' · ' + esc(it.cat) : ''}</div>
    <div><span class="sob-tag-badge" style="background:${esc((it.def && it.def.couleur) || '#37474f')}">${htmlIcone(it.libelle)}</span></div>
    ${it.note ? `<div class="sob-muted">📝 ${esc(it.note)}</div>` : ''}
    ${metaFait}
    ${(it.permanent || it.info) ? '<div class="sob-muted">Permanent : reste sur le produit jusqu\'à ce que tu le retires (fiche › 🏷️ Tags).</div>' : `<label class="sob-fait-lab"><input type="checkbox" data-fait-tag="${esc(it._id)}" data-cle="${esc(it.cle)}" ${it.fait ? 'checked' : ''}> Fait</label>`}
    ${peut ? `<button type="button" class="btn sob-mini sob-suppr-tag" data-suppr-tag="${esc(it._id)}" data-cle="${esc(it.cle)}">🗑️ Supprimer</button>` : ''}
    ${admin ? `<label class="sob-sel-tag"><input type="checkbox" data-sel-tag="${esc(it._id)}" data-cle="${esc(it.cle)}"> Sélection</label>` : ''}
  </div>`;
  };
  const perm = L.filter((x) => x.permanent || x.info);
  const aFaire = L.filter((x) => !x.fait && !x.permanent && !x.info);
  const faits = L.filter((x) => x.fait && !x.permanent && !x.info && estTacheHistorique(x.tagId)).slice().sort((a, b) => String(b.faitLe || b.majLe || '').localeCompare(String(a.faitLe || a.majLe || '')));
  let html = '';
  if (vue !== 'faits') {
    if (vue === 'tous') html += '<h3 class="sob-tags-sec">À faire</h3>';
    html += aFaire.length ? aFaire.map(carte).join('') : (vue === 'tous' ? '<p class="sob-muted" style="padding:8px 16px">Rien à faire pour l\'instant.</p>' : '');
  }
  if (perm.length && vue !== 'faits') html += '<h3 class="sob-tags-sec">Permanents</h3>' + perm.map(carte).join('');
  if (vue !== 'afaire') {
    // 3.0.3 : historique replié par défaut (on appuie pour le voir) ; ouvert seulement si on choisit la vue « Historique »
    const ouvert = _histOuvert || vue === 'faits';
    html += `<details class="sob-hist-det" id="sobHistDet"${ouvert ? ' open' : ''}><summary class="sob-tags-sec">Historique : étiquettes faites (${faits.length})</summary>`
      + (faits.length ? faits.map(carte).join('') : '<p class="sob-muted" style="padding:8px 16px">Aucun tag dans l\'historique.</p>') + '</details>';
  }
  if (admin) html = `<div class="sob-tags-admin" style="padding:6px 12px"><button type="button" class="btn" id="sobTagsSupprSelB" disabled>🗑️ Supprimer la sélection</button> <span class="sob-muted">NIP : tu peux supprimer n'importe quel tag ou historique.</span></div>` + html;
  box.innerHTML = html;
  const det = $('sobHistDet'); if (det) det.addEventListener('toggle', () => { if (vue !== 'faits') _histOuvert = det.open; });
  const parCle = new Map(L.map((x) => [x._id + '|' + x.cle, x]));
  box.querySelectorAll('[data-suppr-tag]').forEach((b) => {
    b.onclick = async (e) => { e.stopPropagation(); const l = parCle.get(b.getAttribute('data-suppr-tag') + '|' + b.getAttribute('data-cle')); if (l) await supprimerTagsLignes([l]); };
  });
  const majSel = () => { const n = box.querySelectorAll('[data-sel-tag]:checked').length; const b = $('sobTagsSupprSelB'); if (b) { b.disabled = !n; b.textContent = n ? `🗑️ Supprimer la sélection (${n})` : '🗑️ Supprimer la sélection'; } };
  box.querySelectorAll('[data-sel-tag]').forEach((c) => { c.addEventListener('click', (e) => e.stopPropagation()); c.onchange = majSel; });
  if ($('sobTagsSupprSelB')) $('sobTagsSupprSelB').onclick = async () => {
    const l = [...box.querySelectorAll('[data-sel-tag]:checked')].map((c) => parCle.get(c.getAttribute('data-sel-tag') + '|' + c.getAttribute('data-cle'))).filter(Boolean);
    if (l.length) await supprimerTagsLignes(l);
  };
  box.querySelectorAll('.sob-card').forEach((c) => {
    c.onclick = (e) => {
      if (e.target.closest && e.target.closest('[data-fait-tag], [data-suppr-tag], [data-sel-tag], label')) return;
      const p = (typeof P !== 'undefined' && P.find((x) => x._id === c.dataset.id));
      if (p && typeof show === 'function') show(p);
    };
  });
  box.querySelectorAll('[data-fait-tag]').forEach((b) => {
    b.addEventListener('change', (e) => { e.stopPropagation(); cocherFaitLigneTag(b.getAttribute('data-fait-tag'), b.getAttribute('data-cle'), b.checked); });
  });
}

async function cocherFaitLigneTag(_id, cle, valeur) {
  const st = cocherFaitTag(storeTags(), { _id, cle, fait: !!valeur, auteur: userName() });
  await enregistrerTags(st, `Tag ${valeur ? 'fait' : 'à faire'} (${userName()})`);
}

function ouvrirSelecteurTags(p) {
  const ov = $('sobTagSel'); if (!ov || !p || !p._id) return;
  ov.hidden = false;
  const defs = definitionsActives(storeTags());
  const curA = tagsActifsDuProduit(storeTags(), p._id);
  const parId = new Map(curA.map((a) => [a.tagId, a]));
  // 3.0.1 : défauts retenus pour ce produit (PLU / CUP), séparément pour le régulier et le spécial ; au départ, le dernier type utilisé
  const defautE = defautEtiquette(storeTags(), p);
  const etq = parId.get('etiquette') || (defautE ? { type: defautE.dernierType, taille: (defautE[defautE.dernierType] || {}).taille } : {});
  $('sobTagSelTitre').textContent = '🏷️ Tags — ' + (p.n || 'Produit');
  const body = $('sobTagSelBody');
  body.innerHTML = `<div class="sob-muted" style="padding:0 0 8px">${esc(p.n || '')}${p.p ? ' · PLU ' + esc(p.p) : ''}. Les tags déjà faits restent dans l'historique ; en cocher un ici en ajoute un nouveau, sans effacer l'ancien.</div>
    ${[...defs.filter((d) => !estIdentificationInfo(d.id)), ...defs.filter((d) => estIdentificationInfo(d.id))].map((d, i, tous) => {
      const enTete = i === 0 ? '<h4 class="sob-sel-sec">Tâches à faire</h4>' : (estIdentificationInfo(d.id) && !estIdentificationInfo(tous[i - 1].id) ? '<h4 class="sob-sel-sec">Identification du produit (information)</h4>' : '');
      const on = parId.has(d.id);
      const extra = d.id === 'etiquette' ? `<div class="sob-etq-opts" data-etq-opts>
        ${defautE ? `<div class="sob-muted sob-etq-defaut">Retenu pour ce produit : ${['regulier', 'special'].filter((t) => defautE[t]).map((t) => `${esc(LIBELLES_SOUS[t])} → ${esc(LIBELLES_SOUS[defautE[t].taille])}`).join(' · ')} (tu peux changer)</div>` : ''}
        <div>Taille : <label><input type="radio" name="sobEtqTaille" value="grosse" ${etq.taille === 'grosse' ? 'checked' : ''}> Grosse</label>
        <label><input type="radio" name="sobEtqTaille" value="petite" ${etq.taille === 'petite' ? 'checked' : ''}> Petite</label></div>
        <div>Type : <label><input type="radio" name="sobEtqType" value="regulier" ${etq.type === 'regulier' ? 'checked' : ''}> Régulier</label>
        <label><input type="radio" name="sobEtqType" value="special" ${etq.type === 'special' ? 'checked' : ''}> Spécial</label></div>
      </div>` : '';
      const note = on ? (parId.get(d.id).note || '') : '';
      return `${enTete}<label class="sob-tag-opt"><input type="checkbox" data-tag-id="${esc(d.id)}" ${on ? 'checked' : ''}>
        <span class="sob-tag-badge" style="background:${esc(d.couleur)}">${htmlIcone(d.emoji || '')} ${esc(d.nom)}</span></label>
        ${extra}
        <input type="text" class="sob-tag-note" data-note-for="${esc(d.id)}" placeholder="Note (optionnelle)" value="${esc(note)}">`;
    }).join('')}
    <div class="sob-muted" style="margin-top:8px">🔒 Ajouter ou retirer « cupping » ou « produits pour les filles » demande le NIP. « Étiquette à remplacer » s'ajoute et se retire sans NIP. Cocher « fait » n'en demande pas. Supprimer l'historique demande le NIP.</div>
    <button class="btn" type="button" id="sobTagSelSauverB" style="margin-top:10px">Enregistrer</button>`;
  // Choisir un type pré-sélectionne la taille retenue pour ce type
  body.querySelectorAll('input[name="sobEtqType"]').forEach((r) => {
    r.addEventListener('change', () => {
      const t = tailleDefaut(storeTags(), p, r.value);
      if (t) { const rt = body.querySelector(`input[name="sobEtqTaille"][value="${t}"]`); if (rt) rt.checked = true; }
    });
  });
  const sauver = $('sobTagSelSauverB');
  if (sauver) sauver.onclick = () => sauverSelecteurTags(p);
}

function fermerSelecteurTags() { const ov = $('sobTagSel'); if (ov) ov.hidden = true; }

async function sauverSelecteurTags(p) {
  const body = $('sobTagSelBody'); if (!body) return;
  let st = storeTags();
  const actuel = tagsActifsDuProduit(st, p._id);
  const voulu = new Set([...body.querySelectorAll('[data-tag-id]:checked')].map((x) => x.getAttribute('data-tag-id')));
  try {
    for (const a of actuel) {
      if (!voulu.has(a.tagId)) st = retirerTag(st, { _id: p._id, cle: cleAffectation(a), auteur: userName() });
    }
    for (const id of voulu) {
      const note = (body.querySelector(`[data-note-for="${id}"]`) || {}).value || '';
      const opts = id === 'etiquette' ? {
        taille: (body.querySelector('input[name="sobEtqTaille"]:checked') || {}).value,
        type: (body.querySelector('input[name="sobEtqType"]:checked') || {}).value,
      } : {};
      st = appliquerTag(st, { _id: p._id, tagId: id, note, auteur: userName(), cleProduit: cleDefautEtiquette(p), ...opts });
    }
  } catch (e) { alert(e.message || String(e)); return; }
  // 3.0.2 : l'étiquette s'ajoute et se retire sans NIP ; cupping et filles exigent encore le NIP pour les deux
  const chg = changementIdentifications(storeTags(), st, p._id);
  if ([...chg.ajoutees, ...chg.retirees].some((id) => id !== 'etiquette')) {
    if (!(await exigerNip('identification'))) { toast('NIP requis pour ajouter ou retirer une identification du produit'); return; }
  }
  await enregistrerTags(st, `Tags de ${p.n || p._id} (${userName()})`);
  fermerSelecteurTags();
  if (typeof cur !== 'undefined' && cur && cur._id === p._id) fiche(cur);
}

function ouvrirGererTags() {
  const ov = $('sobTagGerer'); if (!ov) return;
  ov.hidden = false;
  const box = $('sobTagGererBody'); if (!box) return;
  const perso = definitionsActives(storeTags()).filter((d) => !d.systeme);
  box.innerHTML = `<p class="sob-muted">Les quatre tags de base (inventaire, étiquette, cupping, produits pour les filles) restent. Tu peux en créer d'autres, les renommer ou les supprimer.</p>
    ${perso.map((d) => `<div class="sob-al" data-def="${esc(d.id)}">
      <span class="sob-tag-badge" style="background:${esc(d.couleur)}">${htmlIcone(d.emoji || '')} ${esc(d.nom)}</span>
      <button type="button" class="btn sob-mini" data-renommer="${esc(d.id)}">Renommer</button>
      ${(d.auteur && d.auteur === userName()) || adminOuvert() ? `<button type="button" class="btn sob-mini" data-supprimer="${esc(d.id)}">Supprimer</button>` : '<span class="sob-muted">(créé par ' + esc(d.auteur || 'un autre') + ')</span>'}
    </div>`).join('') || '<p class="sob-muted">Pas encore de tag perso.</p>'}
    <h4>Nouveau tag</h4>
    <input type="text" id="sobTagNouveauNom" placeholder="Nom du tag" autocomplete="off">
    <input type="text" id="sobTagNouveauEmoji" placeholder="Emoji (ex. ⚖️)" maxlength="4" style="width:6em">
    <input type="color" id="sobTagNouveauCouleur" value="#37474f">
    <button type="button" class="btn" id="sobTagCreerB">Créer</button>`;
  box.querySelectorAll('[data-renommer]').forEach((b) => {
    b.onclick = async () => {
      const id = b.getAttribute('data-renommer');
      const d = definitionsActives(storeTags()).find((x) => x.id === id);
      const nom = prompt('Nouveau nom :', d ? d.nom : '');
      if (!nom) return;
      const st = modifierTagPerso(storeTags(), { id, nom, auteur: userName() });
      await enregistrerTags(st, `Tag renommé (${userName()})`);
      ouvrirGererTags();
    };
  });
  box.querySelectorAll('[data-supprimer]').forEach((b) => {
    b.onclick = async () => {
      if (!confirm('Supprimer ce tag ? Il sera retiré des produits, aussi chez tes collègues après la synchro.')) return;
      const st = supprimerTagPerso(storeTags(), { id: b.getAttribute('data-supprimer'), auteur: userName() });
      await enregistrerTags(st, `Tag supprimé (${userName()})`);
      ouvrirGererTags();
    };
  });
  const creer = $('sobTagCreerB');
  if (creer) creer.onclick = async () => {
    try {
      const r = creerTagPerso(storeTags(), { nom: ($('sobTagNouveauNom') || {}).value, emoji: ($('sobTagNouveauEmoji') || {}).value || '🏷️', couleur: ($('sobTagNouveauCouleur') || {}).value, auteur: userName() });
      await enregistrerTags(r.store, `Nouveau tag (${userName()})`);
      ouvrirGererTags();
    } catch (e) { alert(e.message || String(e)); }
  };
}
function fermerGererTags() { const ov = $('sobTagGerer'); if (ov) ov.hidden = true; }



// ----- Lien personnel permanent (Safari / écran d'accueil) : la clé voyage dans le fragment #cle=, jamais envoyé au serveur.
let _lienPersoCourant = '';
function prenomLien() { const i = $('sobLienNom'); return i ? i.value.trim() : ''; }
function rafraichirLienPersoApercu() {
  const apercu = $('sobLienApercu');
  if (!apercu || !_lienPersoCourant) return;
  apercu.textContent = masquerLien(_lienPersoCourant);
}
function reconstruireLienPerso() {
  const cle = ((typeof LS !== 'undefined' && LS.getItem('github_token')) || '');
  _lienPersoCourant = construireLien({ cle, nom: prenomLien() });
  rafraichirLienPersoApercu();
  return _lienPersoCourant;
}
async function copierTexte(texte) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(texte); return true; }
  } catch (e) {}
  try {
    const ta = document.createElement('textarea'); ta.value = texte; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.left = '-9999px';
    document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok;
  } catch (e) { return false; }
}
async function partagerOuCopierLien(url) {
  if (!url) return;
  const titre = 'Lien personnel PLU IGA';
  const texte = 'Ton lien personnel pour ouvrir PLU IGA avec ta clé.';
  if (window.AndroidApp && typeof AndroidApp.partager === 'function') {
    try { AndroidApp.partager(titre, texte, url); return 'partage'; } catch (e) {}
  }
  if (navigator.share) {
    try { await navigator.share({ title: titre, text: texte, url }); return 'partage'; } catch (e) { if (e && e.name === 'AbortError') return 'annule'; }
  }
  const ok = await copierTexte(url);
  if (ok) toast('Lien copié');
  else if (typeof setStatus === 'function') setStatus('Impossible de copier le lien');
  return ok ? 'copie' : 'echec';
}
function ouvrirLienPersonnel() {
  const ov = $('sobPart'), card = $('sobPartCard');
  if (!ov || !card) return;
  const cle = (typeof LS !== 'undefined' && LS.getItem('github_token')) || '';
  _modePartage = 'lien';
  _depuisSortie = false;
  const gros = (id, cls, txt) => `<button type="button" class="btn ${cls} sob-gros" id="${id}">${txt}</button>`;
  if (!cle.trim()) {
    _lienPersoCourant = '';
    card.innerHTML = `<h3>Lien personnel</h3><p>Colle d'abord une clé</p>${gros('sobPartFermerB', '', 'Fermer')}`;
    ov.hidden = false;
    const b = $('sobPartFermerB'); if (b) b.onclick = () => fermerInvite();
    return;
  }
  _lienPersoCourant = construireLien({ cle, nom: '' });
  card.innerHTML = `<h3>🔗 Lien personnel</h3>
    <label style="font-size:.85em;color:#aaa" for="sobLienNom">Prénom (optionnel, pour l'auteur des tags)</label>
    <input type="text" id="sobLienNom" placeholder="Ex. : Prénom" autocomplete="name" style="width:100%;margin:8px 0;padding:8px;border-radius:8px;border:1px solid #444;background:#1a1a1a;color:#eee">
    <p id="sobLienApercu" class="sob-muted" style="font-size:.8em;word-break:break-all;margin:8px 0"></p>
    <p style="font-size:.85em;color:#e6a23c;margin:8px 0 12px">Ce lien contient la clé : envoie-le seulement à la personne concernée.</p>
    ${gros('sobLienPartagerB', 'p', 'Partager')}${gros('sobLienCopierB', '', 'Copier')}${gros('sobPartFermerB', '', 'Fermer')}`;
  ov.hidden = false;
  const nom = $('sobLienNom');
  if (nom) nom.addEventListener('input', () => reconstruireLienPerso());
  rafraichirLienPersoApercu();
  const clic = (id, f) => { const b = $(id); if (b) b.onclick = f; };
  clic('sobLienPartagerB', () => { reconstruireLienPerso(); partagerOuCopierLien(_lienPersoCourant); });
  clic('sobLienCopierB', async () => { reconstruireLienPerso(); const ok = await copierTexte(_lienPersoCourant); toast(ok ? 'Lien copié' : 'Impossible de copier le lien'); });
  clic('sobPartFermerB', () => fermerInvite());
}


// =====================================================================================
// 3.0 — journal universel (point unique enregistrerDonnees dans la page), NIP administrateur, suppression totale,
// paramètres minimal, sélection en lot, fraîcheur. Toute nouvelle donnée doit passer par enregistrerDonnees.
// =====================================================================================
function enregistrerDonnees(fichier, avant, apres, action, opts) {
  return (typeof window.enregistrerDonnees === 'function') ? window.enregistrerDonnees(fichier, avant, apres, action, opts) : null;
}
function lireLS(k, d) { try { const v = LS.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
function ecrireLS(k, v) { try { LS.setItem(k, JSON.stringify(v)); } catch (e) { console.warn(e); } } // journal: écriture brute (appelants : journal, liste de suppression, NIP)
function supprimesLocaux() { return J.normaliserSupprimes(lireLS('sobeys_supprimes', null)); }
function fusionnerSupprimesLocaux(autre) { // journal: liste de suppression (ids seulement, jamais affichée ; pas journalisée par conception)
  const m = J.purgerSupprimes(J.fusionnerSupprimes(supprimesLocaux(), autre));
  ecrireLS('sobeys_supprimes', m);
  return m;
}
function ajouterSupprimes(genre, ids) { // journal: suppression totale demandée (aucune trace)
  const s = supprimesLocaux(); const q = new Date().toISOString();
  for (const id of ids) if (id) s[genre][id] = q;
  ecrireLS('sobeys_supprimes', J.purgerSupprimes(s));
  LS.setItem('sobeys_supprimes_a_envoyer', '1'); // journal: drapeau technique
  marquerChangement('admin');
}
/** Envoie la liste de suppression et le fichier NIP (hash salé) : appelé par la disquette. */
async function pousserAdmin() {
  if (LS.getItem('sobeys_supprimes_a_envoyer')) {
    // journal: liste de suppression (ids seulement ; jamais journalisée, jamais affichée)
    const obj = await ecrireFusion(SOB_PART + 'supprimes.json', (d) => J.purgerSupprimes(J.fusionnerSupprimes(d, supprimesLocaux())), `Réglages (${userName()})`, 1);
    if (obj) ecrireLS('sobeys_supprimes', obj);
    LS.removeItem('sobeys_supprimes_a_envoyer');
  }
  if (LS.getItem('sobeys_admin_a_envoyer')) {
    const f = lireLS('sobeys_admin_nip', null);
    // journal: fichier du NIP (hash salé seulement, jamais le NIP) — pas une donnée de travail
    if (fichierNipValide(f)) await ecrireJSON(SOB_PART + 'admin.json', f, `Réglage administrateur (${userName()})`, 1);
    LS.removeItem('sobeys_admin_a_envoyer');
  }
}

// ---------- fenêtre générique dans l'app (défile, pas de prompt système)
function ouvrirDlg(html, brancher) {
  const ov = $('sobDlg'), c = $('sobDlgCard'); if (!ov || !c) return null;
  c.innerHTML = html; ov.hidden = false; if (brancher) brancher(c);
  return c;
}
function fermerDlg(valeur = null) {
  const ov = $('sobDlg'); if (!ov || ov.hidden) return false;
  ov.hidden = true; const r = _dlgResolve; _dlgResolve = null; if (r) r(valeur);
  return true;
}
/** Boutons [{ id, txt, cls }] → Promise de l'id choisi (null = fermé). */
function choisir(titre, texte, boutons) {
  return new Promise((res) => {
    if (_dlgResolve) { const r = _dlgResolve; _dlgResolve = null; r(null); }
    ouvrirDlg(`<h3>${esc(titre)}</h3>${texte ? `<p>${esc(texte)}</p>` : ''}${boutons.map((b) => `<button type="button" class="btn sob-gros ${b.cls || ''}" data-choix="${esc(b.id)}">${esc(b.txt)}</button>`).join('')}`, (c) => {
      c.querySelectorAll('[data-choix]').forEach((b) => { b.onclick = () => fermerDlg(b.getAttribute('data-choix')); });
    });
    _dlgResolve = res;
  });
}
async function confirmer(titre, texte, oui = 'Confirmer') {
  return (await choisir(titre, texte, [{ id: 'oui', txt: oui, cls: 'p' }, { id: 'non', txt: 'Annuler' }])) === 'oui';
}

// ---------- NIP administrateur (4 chiffres, hash salé PBKDF2 dans sobeys/admin.json ; jamais en clair)
function adminOuvert() { return _adminJusqua > Date.now(); }
function ouvrirSession(nip) {
  _adminJusqua = Date.now() + SESSION_MS; _nipSession = nip;
  try { sessionStorage.setItem('sobeys_admin_jusqua', String(_adminJusqua)); } catch (e) {} // journal: session (technique)
  appliquerVerrouParametres(); rafraichirApresAdmin();
}
function verrouiller() {
  _adminJusqua = 0; _nipSession = '';
  try { sessionStorage.removeItem('sobeys_admin_jusqua'); } catch (e) {}
  appliquerVerrouParametres(); rafraichirApresAdmin();
  const top = (typeof nav !== 'undefined' && nav[nav.length - 1]) || null;
  if (top && top.screen === 'logs' && typeof resetToRoot === 'function') resetToRoot();
}
function rafraichirApresAdmin() {
  const top = (typeof nav !== 'undefined' && nav[nav.length - 1]) || null;
  try { if (top && top.screen === 'sobtags') renderTags(); } catch (e) {}
}
async function chargerFichierNip() {
  const local = lireLS('sobeys_admin_nip', null);
  let distant = null;
  try { distant = await Promise.race([lireJSON(SOB_PART + 'admin.json'), new Promise((r) => setTimeout(() => r(null), 6000))]); } catch (e) {}
  const f = plusRecent(local, distant);
  if (f && f === distant && !LS.getItem('sobeys_admin_a_envoyer')) ecrireLS('sobeys_admin_nip', f); // journal: copie locale du fichier NIP (entrant)
  return f;
}
/** Demande le NIP (ou le fait définir au premier usage). true si déverrouillé. */
async function exigerNip(raison = '') {
  if (adminOuvert()) { _adminJusqua = Date.now() + SESSION_MS; return true; }
  const f = await chargerFichierNip();
  return new Promise((res) => {
    if (_dlgResolve) { const r = _dlgResolve; _dlgResolve = null; r(null); }
    const champ = (id, ph) => `<input type="password" id="${id}" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" placeholder="${ph}">`;
    const premier = !f;
    ouvrirDlg(premier
      ? `<h3>🔒 Définir le NIP administrateur</h3><p>Premier usage : choisis un NIP de 4 chiffres (à saisir deux fois). Seul un hash salé est enregistré, pour qu'il marche sur tous les appareils.</p>${champ('sobNip1', 'NIP (4 chiffres)')}${champ('sobNip2', 'Encore une fois')}<div class="sob-err" id="sobNipErr"></div><button type="button" class="btn p sob-gros" id="sobNipOk">Enregistrer le NIP</button><button type="button" class="btn sob-gros" id="sobNipAnnuler">Annuler</button>`
      : `<h3>🔒 NIP administrateur</h3><p>${esc(raison === 'journal' ? 'Le journal demande le NIP.' : 'Cette action demande le NIP.')}</p>${champ('sobNip1', 'NIP (4 chiffres)')}<div class="sob-err" id="sobNipErr"></div><button type="button" class="btn p sob-gros" id="sobNipOk">Déverrouiller</button><button type="button" class="btn sob-gros" id="sobNipAnnuler">Annuler</button>`,
    (c) => {
      const err = (t) => { $('sobNipErr').textContent = t; };
      const ok = async () => {
        const n1 = ($('sobNip1') || {}).value || '';
        if (!nipValide(n1)) { err('Le NIP doit avoir exactement 4 chiffres.'); return; }
        if (premier) {
          if (n1 !== (($('sobNip2') || {}).value || '')) { err('Les deux NIP ne sont pas pareils.'); return; }
          const nf = await creerFichierNip(n1, { auteur: userName() });
          ecrireLS('sobeys_admin_nip', nf); LS.setItem('sobeys_admin_a_envoyer', '1'); marquerChangement('admin'); // journal: fichier NIP (hash salé), réglage
          if (LS.getItem('github_token')) { try { await pousserAdmin(); } catch (e) { console.warn('NIP', e); } }
        } else if (!(await verifierNip(n1, f))) { err('NIP incorrect.'); ($('sobNip1') || {}).value = ''; return; }
        _dlgResolve = null; $('sobDlg').hidden = true; ouvrirSession(n1); res(true);
      };
      $('sobNipOk').onclick = ok;
      c.querySelectorAll('input').forEach((i) => i.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); }));
      $('sobNipAnnuler').onclick = () => fermerDlg(false);
      setTimeout(() => { try { $('sobNip1').focus(); } catch (e) {} }, 50);
    });
    _dlgResolve = (v) => res(!!v);
  });
}
/** Tests / automatisation : déverrouille avec un NIP (le définit s'il n'existe pas). */
async function deverrouiller(nip) {
  const f = await chargerFichierNip();
  if (!f) { const nf = await creerFichierNip(nip, { auteur: userName() }); ecrireLS('sobeys_admin_nip', nf); LS.setItem('sobeys_admin_a_envoyer', '1'); marquerChangement('admin'); } // journal: fichier NIP (hash salé)
  else if (!(await verifierNip(nip, f))) return false;
  ouvrirSession(nip); return true;
}
async function changerNip() {
  if (!(await exigerNip('nip'))) return false;
  return new Promise((res) => {
    const champ = (id, ph) => `<input type="password" id="${id}" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" placeholder="${ph}">`;
    ouvrirDlg(`<h3>🔑 NIP administrateur</h3><p>NIP de cette session : <b id="sobNipVu">••••</b> <button type="button" class="btn sob-mini" id="sobNipVoirB">Afficher</button></p><p class="sob-muted">Seul un hash salé est enregistré : le NIP ne peut être affiché que pendant la session où tu l'as saisi.</p><h4>Nouveau NIP</h4>${champ('sobNipN1', 'Nouveau NIP (4 chiffres)')}${champ('sobNipN2', 'Encore une fois')}<div class="sob-err" id="sobNipErr"></div><button type="button" class="btn p sob-gros" id="sobNipChOk">Changer le NIP</button><button type="button" class="btn sob-gros" id="sobNipChAnnuler">Fermer</button>`, () => {
      $('sobNipVoirB').onclick = () => { $('sobNipVu').textContent = _nipSession || '(inconnu)'; };
      $('sobNipChAnnuler').onclick = () => fermerDlg(false);
      $('sobNipChOk').onclick = async () => {
        const a = $('sobNipN1').value, b = $('sobNipN2').value;
        if (!nipValide(a)) { $('sobNipErr').textContent = 'Le NIP doit avoir exactement 4 chiffres.'; return; }
        if (a !== b) { $('sobNipErr').textContent = 'Les deux NIP ne sont pas pareils.'; return; }
        const nf = await creerFichierNip(a, { auteur: userName() });
        ecrireLS('sobeys_admin_nip', nf); LS.setItem('sobeys_admin_a_envoyer', '1'); marquerChangement('admin'); // journal: fichier NIP (hash salé)
        if (LS.getItem('github_token')) { try { await pousserAdmin(); } catch (e) { console.warn('NIP', e); } }
        _nipSession = a; fermerDlg(true); toast('NIP changé ✅'); res(true);
      };
    });
    _dlgResolve = (v) => res(!!v);
  });
}

// ---------- Paramètres minimal : sans NIP, seulement « Ton nom » et « Déverrouiller »
function appliquerVerrouParametres() {
  const box = document.querySelector('#set .setp'); if (!box) return;
  const ouvert = adminOuvert();
  const enfants = [...box.children];
  const libres = new Set([enfants[0], $('setName'), $('setNameB'), $('sobNipB'), enfants[enfants.length - 1]]);
  const nom = $('setName'); if (nom && nom.previousElementSibling && nom.previousElementSibling.tagName === 'LABEL') libres.add(nom.previousElementSibling);
  for (const el of enfants) el.classList.toggle('sob-admin-cache', !ouvert && !libres.has(el));
  const b = $('sobNipB'); if (b) b.classList.toggle('sob-admin-cache', ouvert);
  const info = $('sobNipInfo');
  if (info) info.textContent = ouvert ? `Déverrouillé jusqu'à ${new Date(_adminJusqua).toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Toronto' })} (environ 10 minutes).` : '';
}

// ---------- Journal : actions administrateur
async function supprimerEntreesJournal(ids) {
  if (!ids || !ids.length || !(await exigerNip('journal'))) return 0;
  if (!(await confirmer('Supprimer définitivement ?', `${ids.length} entrée${ids.length > 1 ? 's' : ''} du journal. Aucune trace ne reste, ni ici ni sur les autres appareils.`, 'Supprimer'))) return 0;
  effacerDuJournal(ids);
  toast(`${ids.length} entrée${ids.length > 1 ? 's' : ''} supprimée${ids.length > 1 ? 's' : ''}`);
  return ids.length;
}
function effacerDuJournal(ids) { // journal: suppression totale demandée (pas d'entrée « supprimée »)
  const set = new Set(ids);
  ecrireLS('plu_log_pending', lireLS('plu_log_pending', []).filter((e) => !set.has(e.id)));
  ecrireLS('plu_log_cache', lireLS('plu_log_cache', []).filter((e) => !set.has(e.id)));
  ajouterSupprimes('journal', ids);
  LS.setItem('sobeys_journal_a_nettoyer', 'true'); // journal: drapeau technique
  _fraisCache = null;
}
async function viderJournal() {
  if (!(await exigerNip('journal'))) return 0;
  const tous = J.fusionnerJournal(lireLS('plu_log_cache', []), lireLS('plu_log_pending', []), { supprimes: supprimesLocaux().journal });
  if (!tous.length) { toast('Le journal est déjà vide'); return 0; }
  if (!(await confirmer('Vider le journal ?', `${tous.length} entrée(s), sur tous les appareils après la 💾. Aucune trace ne reste.`, 'Vider le journal'))) return 0;
  effacerDuJournal(tous.map((e) => e.id));
  toast('Journal vidé');
  return tous.length;
}
function trouverEntree(id) {
  return J.fusionnerJournal(lireLS('plu_log_cache', []), lireLS('plu_log_pending', []), { supprimes: supprimesLocaux().journal }).find((e) => e.id === id) || null;
}
/** « Annuler » (moins de 3 jours) : remet la valeur d'avant ; partagée avec la 💾 ; elle-même journalisée. */
async function annulerEntree(id) {
  if (!(await exigerNip('annuler'))) return false;
  const e = trouverEntree(id);
  if (!e || !J.annulable(e)) { toast('Cette modification ne peut plus être annulée (plus de 3 jours)'); return false; }
  if (!(await confirmer('Annuler cette modification ?', `${e.r || ''} — la valeur d'avant sera remise (partagée avec la 💾).`, 'Annuler la modification'))) return false;
  const quand = new Date().toISOString();
  const resume = `Annulation : ${e.r || J.libelleAction(e.a)}`;
  if (/plu_data\.json$/.test(e.f)) {
    const det = e.pid ? e.det.map((d) => ({ ...d, c: [e.pid, ...d.c] })) : e.det;
    const ids = [...new Set(det.map((d) => d.c[0]))];
    const racine = {}; for (const pid of ids) { const p = P.find((x) => x._id === pid); if (p) racine[pid] = p; }
    const avant = JSON.parse(JSON.stringify(racine));
    const apres = J.inverser(racine, det, quand);
    for (const pid of ids) {
      const nv = apres[pid], i = P.findIndex((x) => x._id === pid);
      const videProd = !nv || !Object.keys(nv).some((k) => k !== '_id' && k !== 'img' && nv[k] !== '' && nv[k] != null && !(Array.isArray(nv[k]) && !nv[k].length));
      if (videProd) { if (i >= 0) P.splice(i, 1); }
      else if (i >= 0) P[i] = { ...nv, _id: pid };
      else P.unshift({ n: '', p: '', c: '', cat: '', tags: [], notes: '', img: '', ...nv, _id: pid });
    }
    enregistrerDonnees(GITHUB_FILE, avant, apres, 'annulation', { resume, pid: e.pid, plu: e.plu, n: e.n });
    marquerChangement('produits');
    saveLocal();
    if (typeof refreshUI === 'function') refreshUI();
  } else if (/tags\.json$/.test(e.f)) {
    const st = normaliserStore(J.inverser(versStockage(storeTags()), e.det, quand));
    reconcilierDefautsAnnulation(st, storeTags().defautsEtiquette, quand); // 3.0.1 : défauts d'étiquette (date d'annulation ; un défaut retiré revient)
    await enregistrerTags(st, resume, { action: 'annulation', resume });
  } else if (/prix-changes\.json$/.test(e.f)) {
    const avant = JSON.parse(JSON.stringify(etat.prixChanges));
    const st = J.inverser(etat.prixChanges, e.det, quand);
    await enregistrerPrixChanges(st, resume, avant, { action: 'annulation', resume });
    renderPrixChanges();
  } else return false;
  _fraisCache = null;
  toast('Annulé ✅ (partagé avec la 💾)');
  return true;
}

// ---------- Tags : suppression TOTALE (son propre tag ; ceux des autres seulement avec le NIP)
async function supprimerTagsLignes(lignes, { sansConfirmer = false } = {}) {
  const admin = adminOuvert(), moi = userName();
  const permises = lignes.filter((l) => peutSupprimerTag(l, moi, admin));
  if (!permises.length) { toast('Tu peux seulement supprimer les tags que tu as créés (ou avec le NIP).'); return 0; }
  if (!sansConfirmer && !(await confirmer('Supprimer définitivement ?', `${permises.length} tag${permises.length > 1 ? 's' : ''} et ${permises.length > 1 ? 'leur' : 'son'} historique. Aucune trace ne reste, et ${permises.length > 1 ? 'ils ne reviendront' : 'il ne reviendra'} pas après une synchro.`, 'Supprimer'))) return 0;
  let st = storeTags(); const cles = [], instances = [];
  for (const l of permises) {
    const aff = ((st.items[l._id] || {}).tags || []).filter((a) => cleSuppressionTag(l._id, a) === cleSuppressionTag(l._id, l.cle));
    instances.push(...aff.map((a) => ({ _id: l._id, inst: a.instanceId })));
    const r = supprimerAffectation(st, { _id: l._id, cle: l.cle }); st = r.store; cles.push(...r.cles);
  }
  ajouterSupprimes('tags', cles);
  // Les entrées du journal qui ne parlent que de ces tags disparaissent aussi (suppression totale)
  const vis = new Set(instances.filter((x) => x.inst).map((x) => `${x._id}|[instanceId=${x.inst}]`));
  const tous = J.fusionnerJournal(lireLS('plu_log_cache', []), lireLS('plu_log_pending', []), { supprimes: supprimesLocaux().journal });
  const aEffacer = tous.filter((e) => /tags\.json$/.test(e.f || '') && Array.isArray(e.det) && e.det.length && !e.nd
    && e.det.some((d) => d.c[0] === 'items') && e.det.every((d) => d.c[0] === 'defautsEtiquette' || (d.c[0] === 'items' && (vis.has(`${d.c[1]}|${d.c[3]}`) || (d.c.length === 2 && !st.items[d.c[1]]))))).map((e) => e.id);
  if (aEffacer.length) effacerDuJournal(aEffacer);
  await enregistrerTags(normaliserStore(st), 'Tag supprimé', { sansTrace: true }); // journal: suppression totale demandée (aucune trace, par conception)
  toast(`${permises.length} tag${permises.length > 1 ? 's' : ''} supprimé${permises.length > 1 ? 's' : ''}`);
  return permises.length;
}
function libelleTag(a) { try { return libelleAffectation(a, storeTags()).replace(ICONE_CUPPING, '🍱'); } catch (e) { return (a && a.tagId) || ''; } }
function nomLignePrix(sig) { const L = ((etat.prixChanges && etat.prixChanges.lignes) || []).find((x) => x.signature === sig || x.cmd === sig); return L ? L.nom : null; }

// ---------- Fraîcheur : pastille sur un produit modifié dans les 7 derniers jours (journal + prix changés)
function carteFraicheur() {
  if (_fraisCache) return _fraisCache;
  const m = J.datesFraicheur(J.fusionnerJournal(lireLS('plu_log_cache', []), lireLS('plu_log_pending', []), { supprimes: supprimesLocaux().journal }));
  const st = etat.prixChanges, lim = new Date(Date.now() - J.FRAIS_JOURS * 86400000).toISOString().slice(0, 10);
  if (st && st.dateEffective && st.dateEffective >= lim) for (const L of st.lignes || []) if (L._id && (!m.has(L._id) || m.get(L._id) < st.dateEffective)) m.set(L._id, st.dateEffective + 'T12:00:00.000Z');
  _fraisCache = m; return m;
}
function htmlFrais(_id) {
  const d = _id && carteFraicheur().get(_id); if (!d) return '';
  return `<span class="sob-frais" title="Modifié récemment (${esc(dateHeureFr(d))})">🆕 ${esc(dateFr(d).slice(0, 5))}</span>`;
}
function apresJournal() { _fraisCache = null; }
async function rafraichirJournalPublic() { // journal: copie locale du journal partagé (entrant, jamais rejournalisé)
  try {
    const d = await lireJSON(DOSSIER + 'changelog.json');
    if (Array.isArray(d)) { ecrireLS('plu_log_cache', J.fusionnerJournal(d, [], { supprimes: supprimesLocaux().journal })); _fraisCache = null; if (typeof renderMain === 'function') renderMain(); }
  } catch (e) {}
}

// ---------- Sélection en glissant le doigt (inventaire, multi-sélection)
function installerGlisser(conteneur, { poignee, ligne, lire, poser, fin }) {
  if (!conteneur || conteneur.__glisser) return; conteneur.__glisser = true;
  const ligneSous = (x, y) => { const el = document.elementFromPoint(x, y); const l = el && el.closest && el.closest(ligne); return l && conteneur.contains(l) ? l : null; };
  conteneur.addEventListener('pointerdown', (e) => {
    const h = e.target.closest && e.target.closest(poignee); if (!h || !conteneur.contains(h)) return;
    const l = h.closest(ligne); if (!l || lire(l) === null) return;
    e.preventDefault();
    _glisse = { val: !lire(l), vues: new Set([l]), conteneur };
    poser(l, _glisse.val);
    _dernierPointeur = Date.now();
    try { conteneur.setPointerCapture(e.pointerId); } catch (err) {}
  });
  conteneur.addEventListener('pointermove', (e) => {
    if (!_glisse || _glisse.conteneur !== conteneur) return;
    const l = ligneSous(e.clientX, e.clientY);
    if (l && !_glisse.vues.has(l)) { _glisse.vues.add(l); if (lire(l) !== null && lire(l) !== _glisse.val) poser(l, _glisse.val); }
    _dernierPointeur = Date.now();
  });
  const finir = () => { if (!_glisse || _glisse.conteneur !== conteneur) return; const g = _glisse; _glisse = null; _dernierPointeur = Date.now(); fin(g); };
  conteneur.addEventListener('pointerup', finir);
  conteneur.addEventListener('pointercancel', finir);
  // Le clic qui suit un appui géré ici ne doit pas re-basculer la case (le clavier, lui, garde le comportement natif).
  conteneur.addEventListener('click', (e) => {
    if (e.detail === 0 || Date.now() - _dernierPointeur > 700) return;
    if (e.target.closest && e.target.closest(poignee)) { e.preventDefault(); e.stopPropagation(); }
  }, true);
}

// ---------- Inventaire complet : changements en lot = UNE entrée de journal
function etatStockTous() { const m = new Map(); for (const p of P) if (p && p._id && isFruitsLegumes(p)) m.set(p._id, p.stock === undefined ? null : p.stock); return m; }
function valeursStock(p) { return { stock: p.stock === undefined ? null : p.stock }; }
/** cible(p) → 'utilise' | 'non' | null(=par défaut) | undefined(=ne pas toucher). Une seule entrée de journal. */
function appliquerStockLot(produits, cible, resume, { garderAvant = true } = {}) {
  const av = {}, ap = {}; let n = 0;
  const snap = etatStockTous();
  for (const p of produits) {
    if (!p || !isFruitsLegumes(p)) continue;
    const v = cible(p); if (v === undefined) continue;
    const ancien = p.stock === undefined ? null : p.stock;
    if (ancien === v) continue;
    if (v === null) delete p.stock; else p.stock = v;
    av[p._id] = { stock: ancien }; ap[p._id] = { stock: v }; n++;
  }
  if (!n) { toast('Rien à changer'); return 0; }
  if (garderAvant) _invAvantLot = snap;
  enregistrerDonnees(GITHUB_FILE, av, ap, 'lot', { resume: `${resume} : ${n} produit${n > 1 ? 's' : ''}` });
  marquerChangement('produits');
  saveLocal();
  try { renderInventoryScreen(); if (typeof updateInvHint === 'function') updateInvHint(); } catch (e) {}
  toast(`${resume} : ${n} produit${n > 1 ? 's' : ''}`);
  return n;
}
function produitsAffichesInventaire() {
  return [...document.querySelectorAll('#invList input[data-stock-i]')].map((i) => P[parseInt(i.getAttribute('data-stock-i'), 10)]).filter(Boolean);
}
function invToutCocher(val) { return appliquerStockLot(produitsAffichesInventaire(), () => (val ? 'utilise' : 'non'), val ? 'Tout cocher' : 'Tout décocher'); }
function invInverser() { return appliquerStockLot(produitsAffichesInventaire(), (p) => (isStockUsed(p) ? 'non' : 'utilise'), 'Inverser'); }
async function invToutRemettre() {
  let cible = _invOuverture;
  if (_invAvantLot) {
    const c = await choisir('Tout remettre ?', 'Remettre les cases comme elles étaient :', [{ id: 'lot', txt: 'Avant le dernier changement en lot', cls: 'p' }, { id: 'ouv', txt: "Comme à l'ouverture de l'écran" }, { id: 'non', txt: 'Annuler' }]);
    if (c === 'lot') cible = _invAvantLot; else if (c !== 'ouv') return 0;
  } else if (!cible || !(await confirmer('Tout remettre ?', "Remettre toutes les cases comme à l'ouverture de l'écran ?", 'Tout remettre'))) return 0;
  if (!cible) return 0;
  return appliquerStockLot(P.filter((p) => p && cible.has(p._id)), (p) => cible.get(p._id), 'Tout remettre');
}
function brancherInventaireLot() {
  const b = (id, f) => { const el = $(id); if (el) el.onclick = f; };
  b('invToutB', () => invToutCocher(true)); b('invRienB', () => invToutCocher(false));
  b('invInverserB', () => invInverser()); b('invRemettreB', () => invToutRemettre());
  const box = $('invList');
  installerGlisser(box, {
    poignee: '.inv-ck', ligne: '.inv-row',
    lire: (l) => { const i = l.querySelector('input[data-stock-i]'); return i ? !!i.checked : null; },
    poser: (l, v) => { const i = l.querySelector('input[data-stock-i]'); if (!i) return; i.checked = v; l.dataset.glisse = v ? 'utilise' : 'non'; },
    fin: (g) => {
      const lignes = [...g.vues].filter((l) => l.dataset.glisse);
      const prods = lignes.map((l) => P[parseInt(l.getAttribute('data-i'), 10)]).filter(Boolean);
      const cibles = new Map(lignes.map((l) => [l.getAttribute('data-i'), l.dataset.glisse]));
      lignes.forEach((l) => delete l.dataset.glisse);
      if (prods.length === 1) { // une seule case : modification normale d'une fiche
        const p = prods[0], v = cibles.get(String(P.indexOf(p))) === 'utilise';
        if (typeof setStock === 'function') setStock(p, v);
        try { renderInventoryScreen(); if (typeof updateInvHint === 'function') updateInvHint(); } catch (e) {}
        return;
      }
      appliquerStockLot(prods, (p) => cibles.get(String(P.indexOf(p))), 'Sélection en glissant');
    },
  });
}

// ---------- Recherche : multi-sélection en glissant + liste de catégories qui défile (recherche, nouvelle catégorie, résumé)
function brancherMultiGlisser() {
  installerGlisser($('res'), {
    poignee: '.tick', ligne: '.item',
    lire: (l) => { if (typeof multiOn === 'undefined' || !multiOn) return null; const p = P[parseInt(l.dataset.i, 10)]; return p ? multiSel.has(p._id) : null; },
    poser: (l, v) => {
      const p = P[parseInt(l.dataset.i, 10)]; if (!p) return;
      if (!p._id && typeof newId === 'function') p._id = newId();
      if (v) multiSel.add(p._id); else multiSel.delete(p._id);
      l.classList.toggle('sel', v); l.setAttribute('aria-checked', v ? 'true' : 'false');
      const t = l.querySelector('.tick'); if (t) t.textContent = v ? '✓' : '';
    },
    fin: () => { if (typeof updateMultiChrome === 'function') updateMultiChrome(); },
  });
}
function ouvrirChoixCategorie() {
  if (typeof multiSel === 'undefined' || !multiSel.size) return;
  const cats = (typeof getCategories === 'function') ? getCategories() : [];
  const choix = { cat: '' };
  const dessiner = (c) => {
    const f = norm(($('sobCatQ') || {}).value || '');
    const l = cats.filter((x) => !f || norm(x).includes(f));
    $('sobCatListe').innerHTML = l.map((x) => `<button type="button" data-cat="${esc(x)}" class="${x === choix.cat ? 'on' : ''}">${esc(x)}</button>`).join('') || '<p class="sob-muted" style="padding:10px">Aucune catégorie ne correspond.</p>';
    $('sobCatListe').querySelectorAll('[data-cat]').forEach((b) => { b.onclick = () => resume(b.getAttribute('data-cat')); });
  };
  const resume = (cat) => {
    cat = String(cat || '').trim(); if (!cat) return;
    const ids = new Set(multiSel); const sel = P.filter((p) => ids.has(p._id));
    const deja = sel.filter((p) => (p.cat || '') === cat).length;
    ouvrirDlg(`<h3>Confirmer</h3><p>${sel.length} produit${sel.length > 1 ? 's' : ''} sélectionné${sel.length > 1 ? 's' : ''} → catégorie « ${esc(cat)} »${deja ? ` (${deja} déjà dedans)` : ''}.</p><p class="sob-muted">${esc(sel.slice(0, 8).map((p) => p.n).join(', '))}${sel.length > 8 ? '…' : ''}</p><button type="button" class="btn p sob-gros" id="sobCatAppliquerB">Appliquer</button><button type="button" class="btn sob-gros" id="sobCatRetourB">Retour à la liste</button>`, () => {
      $('sobCatAppliquerB').onclick = () => { fermerDlg(); if (typeof applyBulkCategory === 'function') applyBulkCategory(cat); };
      $('sobCatRetourB').onclick = () => ouvrirChoixCategorie();
    });
  };
  ouvrirDlg(`<h3>Changer la catégorie</h3><p class="sob-muted">${multiSel.size} produit${multiSel.size > 1 ? 's' : ''} sélectionné${multiSel.size > 1 ? 's' : ''}.</p><input type="search" id="sobCatQ" placeholder="Chercher une catégorie…" autocomplete="off"><div class="sob-cat-list" id="sobCatListe"></div><button type="button" class="btn sob-gros" id="sobCatNouvelleB">➕ Nouvelle catégorie…</button><div id="sobCatNouvelleBox" hidden><input type="text" id="sobCatNouvelle" placeholder="Nom de la nouvelle catégorie" autocomplete="off"><button type="button" class="btn p sob-gros" id="sobCatNouvelleOk">Continuer</button></div><button type="button" class="btn sob-gros" id="sobCatAnnulerB">Annuler</button>`, () => {
    dessiner();
    $('sobCatQ').oninput = () => dessiner();
    $('sobCatNouvelleB').onclick = () => { $('sobCatNouvelleBox').hidden = false; try { $('sobCatNouvelle').focus(); } catch (e) {} };
    $('sobCatNouvelleOk').onclick = () => resume($('sobCatNouvelle').value);
    $('sobCatAnnulerB').onclick = () => fermerDlg();
  });
}

function brancher30() {
  // NIP / paramètres
  if ($('sobNipB')) $('sobNipB').onclick = async () => { if (await exigerNip('parametres')) appliquerVerrouParametres(); };
  if ($('sobNipChangerB')) $('sobNipChangerB').onclick = () => changerNip();
  if ($('sobNipVerrouB')) $('sobNipVerrouB').onclick = () => { verrouiller(); toast('Verrouillé'); };
  if ($('logB')) $('logB').onclick = () => { if (typeof openLog === 'function') openLog(); };
  const _openSettings = window.openSettings;
  if (typeof _openSettings === 'function') window.openSettings = function () { const r = _openSettings.apply(this, arguments); appliquerVerrouParametres(); return r; };
  if ($('setB')) $('setB').onclick = () => window.openSettings();
  const _applyNav = window.applyNav;
  if (typeof _applyNav === 'function') {
    window.applyNav = function (entry) {
      if (entry && entry.screen === 'logs' && !adminOuvert()) { setTimeout(() => { if (typeof resetToRoot === 'function') resetToRoot(); }, 0); return _applyNav.call(this, { screen: 's' }); }
      const pile = (typeof nav !== 'undefined') ? nav : [];
      if (pile.some((x) => x.screen === 'inv') || (entry && entry.screen === 'inv')) { if (!_invOuverture) { _invOuverture = etatStockTous(); _invAvantLot = null; } }
      else { _invOuverture = null; _invAvantLot = null; }
      const r = _applyNav.apply(this, arguments);
      if (entry && entry.screen === 'set') appliquerVerrouParametres();
      return r;
    };
  }
  appliquerVerrouParametres();
  setInterval(() => { if (_adminJusqua && Date.now() > _adminJusqua) verrouiller(); }, 5000);
  // Inventaire / multi-sélection / catégories
  brancherInventaireLot();
  brancherMultiGlisser();
  window.openCatPick = ouvrirChoixCategorie;
  const _close = window.closeCatPick;
  window.closeCatPick = function () { const a = fermerDlg(); const b = _close ? _close() : false; return a || b; };
  // Journal partagé (fraîcheur des produits modifiés par les autres)
  _cachePret.then(() => rafraichirJournalPublic());
}

function brancherUi() {
  const f = () => fermerRapport();
  if ($('sobRapFermerHautB')) $('sobRapFermerHautB').onclick = f;
  if ($('sobRapRetourB')) $('sobRapRetourB').onclick = f;
  if ($('sobScanAnnulerB')) $('sobScanAnnulerB').onclick = () => fermerScanneur();
  if ($('sobScanPhotoB')) $('sobScanPhotoB').onclick = () => { fermerScanneur(); if (typeof scanFromPhoto === 'function') scanFromPhoto(null); };
  if ($('sobSpeQ')) $('sobSpeQ').oninput = renderSpeciaux;
  if ($('sobSpeCat')) $('sobSpeCat').onchange = renderSpeciaux;
  ['sobPrixQ','sobPrixSens','sobPrixCat','sobPrixSeuil','sobPrixVue'].forEach((id) => {
    const el = $(id); if (!el) return;
    el.addEventListener(id === 'sobPrixQ' ? 'input' : 'change', () => renderPrixChanges());
  });
  if ($('sobPrixScanB')) $('sobPrixScanB').onclick = () => ouvrirScanneur();
  if ($('sobPrixToutDecocherB')) $('sobPrixToutDecocherB').onclick = () => toutDecocher();
  if ($('sobTagsQ')) $('sobTagsQ').addEventListener('input', () => renderTags());
  if ($('sobTagsVue')) $('sobTagsVue').addEventListener('change', () => renderTags());
  if ($('sobTagsScanB')) $('sobTagsScanB').onclick = () => ouvrirScanneur();
  if ($('sobTagsGererB')) $('sobTagsGererB').onclick = () => ouvrirGererTags();
  for (const id of ['sobPartMaintenantTagsB', 'sobPartMaintenantSetB', 'sobPartBandeau']) if ($(id)) $(id).onclick = () => partagerMaintenant();
  if ($('sobDisque')) $('sobDisque').onclick = () => toucherDisquette();
  if ($('setLienPersoB')) $('setLienPersoB').onclick = () => ouvrirLienPersonnel();
  majCompteursPartage();
  if ($('sobTagSelFermerB')) $('sobTagSelFermerB').onclick = () => fermerSelecteurTags();
  if ($('sobTagGererFermerB')) $('sobTagGererFermerB').onclick = () => fermerGererTags();
  hookRenderList();
  brancher30();
  document.querySelectorAll('[data-mode="tags"]').forEach((t) => {
    t.addEventListener('click', () => {
      setTimeout(() => { renderTags(); Promise.resolve(synchroniserTags()).then(() => renderTags()).catch(() => {}); }, 50);
    });
  });
  const _back = window.handleAppBack;

  window.handleAppBack = function () {
    if ($('sobDlg') && !$('sobDlg').hidden) { fermerDlg(); return true; }
    if ($('sobScan') && !$('sobScan').hidden) { fermerScanneur(); return true; }
    if ($('sobTagSel') && !$('sobTagSel').hidden) { fermerSelecteurTags(); return true; }
    if ($('sobTagGerer') && !$('sobTagGerer').hidden) { fermerGererTags(); return true; }
    return _back ? _back() : false;
  };
}

brancherUi();
