// Journal universel des modifications (3.0) — logique pure, sans DOM.
// Toute donnée enregistrée passe par enregistrerDonnees(fichier, avant, apres, action) (dans l'app), qui appelle creerEntree() ici :
// diff JSON générique profond → un nouveau fichier ou un nouveau champ est journalisé sans code supplémentaire.
// Ce fichier est aussi injecté tel quel (sans « export ») dans la page, sous window.Journal.

export const LOG_JOURS = 30;          // purge automatique fixe
export const LOG_MAX = 2000;          // plafond de sécurité
export const ANNULER_JOURS = 3;       // « Annuler » possible sur les entrées de moins de 3 jours
export const FRAIS_JOURS = 7;         // pastille « modifié récemment »
export const SUPPR_JOURNAL_JOURS = 30;  // liste de suppression : ids du journal (l'entrée elle-même est purgée à 30 jours)
export const SUPPR_TAGS_JOURS = 180;    // liste de suppression : tags supprimés (plus long : un vieil appareil pourrait les renvoyer)
export const DETAILS_MAX = 60;

const JOUR = 86400000;
// Métadonnées techniques ignorées partout (le reste, même un champ jamais vu, est journalisé).
const BRUIT = /^(sha|_sha|ts|_ts|.*_ts|majLe|modifieLe|synchroLe|syncedAt|_cache.*|cache|compteur|_vu|_tmp.*)$/i;
export function estBruit(cle) { return BRUIT.test(String(cle)); }

const CHAMPS_PRODUIT = { n: 'Nom', p: 'PLU', c: 'CUP', cat: 'Catégorie', tags: 'Tags', notes: 'Notes', photo: 'Photo', stock: 'Stock', img: 'Image' };
const ACTIONS = { ajout: '➕ Ajout', modif: '✏️ Modification', suppr: '🗑️ Suppression', lot: '📦 Changement en lot', tags: '🏷️ Tags', prix: '💲 Prix changés', import: '📥 Import bottin', annulation: '↩️ Annulation' };
export function libelleAction(a) { return ACTIONS[a] || a || ''; }

const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
function vide(v) {
  if (v === undefined || v === null || v === '') return true;
  if (Array.isArray(v)) return v.length === 0;
  if (estObjet(v)) return Object.keys(v).length === 0;
  return false;
}
const egal = (a, b) => (vide(a) && vide(b)) || JSON.stringify(a) === JSON.stringify(b);
const CLES_ID = ['_id', 'instanceId', 'id', 'signature', 'cmd', 'cle'];
function cleIdentite(a, b) {
  const tous = [...(a || []), ...(b || [])];
  if (!tous.length || !tous.every(estObjet)) return null;
  for (const k of CLES_ID) {
    if (!tous.every((x) => x[k] != null && x[k] !== '')) continue;
    const uniq = (l) => new Set(l.map((x) => String(x[k]))).size === l.length;
    if (uniq(a || []) && uniq(b || [])) return k;
  }
  return null;
}
const segElem = (k, v) => `[${k}=${v}]`;
const lireSeg = (s) => { const m = /^\[([^=\]]+)=(.*)\]$/.exec(String(s)); return m ? { k: m[1], v: m[2] } : null; };

/** Valeur gardée dans le journal : brute si petite (pour « Annuler »), sinon résumé non réversible. */
function garder(v) {
  if (typeof v === 'string' && (v.startsWith('data:') || v.length > 400)) return { v: v.startsWith('data:') ? '(image)' : v.slice(0, 120) + '…', x: 1 };
  if (v !== null && typeof v === 'object') { const j = JSON.stringify(v); if (j.length > 4000) return { v: `(${Array.isArray(v) ? 'liste' : 'objet'} de ${j.length} car.)`, x: 1 }; }
  return { v };
}

/** Diff profond générique : [{ c: [chemin], k: '+'|'~'|'-', o, n }]. */
export function diffProfond(avant, apres, chemin = [], out = []) {
  if (egal(avant, apres)) return out;
  if (estObjet(avant) && estObjet(apres)) {
    for (const k of new Set([...Object.keys(avant), ...Object.keys(apres)])) {
      if (estBruit(k)) continue;
      diffProfond(avant[k], apres[k], [...chemin, k], out);
    }
    return out;
  }
  if (Array.isArray(avant) && Array.isArray(apres)) {
    const id = cleIdentite(avant, apres);
    if (id) {
      const ma = new Map(avant.map((x) => [String(x[id]), x])), mb = new Map(apres.map((x) => [String(x[id]), x]));
      for (const [v, x] of ma) diffProfond(x, mb.get(v), [...chemin, segElem(id, v)], out);
      for (const [v, x] of mb) if (!ma.has(v)) diffProfond(undefined, x, [...chemin, segElem(id, v)], out);
      return out;
    }
  }
  if (vide(avant) && estObjet(apres) && Object.keys(apres).some((k) => !estBruit(k) && !vide(apres[k]))) {
    // élément ajouté : un seul détail (l'objet entier, sans le bruit)
    out.push({ c: chemin, k: '+', ...enc('n', sansBruit(apres)) });
    return out;
  }
  if (vide(apres) && estObjet(avant) && Object.keys(avant).some((k) => !estBruit(k) && !vide(avant[k]))) {
    out.push({ c: chemin, k: '-', ...enc('o', avant) });
    return out;
  }
  const k = vide(avant) ? '+' : vide(apres) ? '-' : '~';
  const d = { c: chemin, k };
  if (!vide(avant)) Object.assign(d, enc('o', avant));
  if (!vide(apres)) Object.assign(d, enc('n', apres));
  out.push(d);
  return out;
}
function enc(champ, v) { const g = garder(v); return g.x ? { [champ]: g.v, x: 1 } : { [champ]: g.v }; }
function sansBruit(o) { const r = {}; for (const k of Object.keys(o)) if (!estBruit(k) || k === 'majLe') r[k] = o[k]; return r; }

export function lireChemin(racine, chemin) {
  let cur = racine;
  for (const s of chemin) {
    if (cur == null) return undefined;
    const e = lireSeg(s);
    cur = e && Array.isArray(cur) ? cur.find((x) => x && String(x[e.k]) === e.v) : cur[s];
  }
  return cur;
}
export function fmt(v) {
  if (v === undefined || v === null || v === '') return '∅';
  if (typeof v === 'boolean') return v ? 'oui' : 'non';
  if (Array.isArray(v)) return v.every((x) => x === null || typeof x !== 'object') ? v.join(', ') || '∅' : `${v.length} élément(s)`;
  if (typeof v === 'object') { const j = JSON.stringify(v); return j.length > 80 ? j.slice(0, 80) + '…' : j; }
  return String(v);
}

/** Libellé lisible d'un chemin (produit par nom, tag par nom, ligne de prix par nom), sinon chemin brut. */
export function libelleChemin(fichier, chemin, { avant, apres, ctx = {}, pid } = {}) {
  const f = String(fichier || '');
  const brut = chemin.map((s) => { const e = lireSeg(s); return e ? e.v : s; }).join(' › ');
  const nomProd = (id) => { const r = ctx.produit && ctx.produit(id); return r && typeof r === 'object' ? (r.n || r.p || null) : (r || null); };
  if (/plu_data\.json$/.test(f)) {
    let ch = chemin, prefixe = '';
    if (!pid && ch.length && nomProd(ch[0])) { prefixe = nomProd(ch[0]) + ' › '; ch = ch.slice(1); }
    if (!ch.length) return prefixe.replace(/ › $/, '') || brut;
    return prefixe + [CHAMPS_PRODUIT[ch[0]] || ch[0], ...ch.slice(1)].join(' › ');
  }
  if (/tags\.json$/.test(f)) {
    if (chemin[0] === 'items' && chemin.length >= 2 && chemin.length < 4) {
      const it = lireChemin(apres, chemin.slice(0, 2)) || lireChemin(avant, chemin.slice(0, 2)) || {};
      const noms = [...new Set((Array.isArray(it.tags) ? it.tags : []).map((a) => (ctx.libelleTag && ctx.libelleTag(a)) || (a && a.tagId) || 'tag'))];
      return `Tag${noms.length > 1 ? 's' : ''} « ${noms.join(', ') || 'tag'} » sur ${nomProd(chemin[1]) || chemin[1]}`;
    }
    if (chemin[0] === 'items' && chemin.length >= 4) {
      const aff = lireChemin(apres, chemin.slice(0, 4)) || lireChemin(avant, chemin.slice(0, 4)) || {};
      const nomTag = (ctx.libelleTag && ctx.libelleTag(aff)) || aff.tagId || 'tag';
      const champ = chemin[4] ? ' : ' + ({ fait: 'fait', retire: 'retiré', note: 'note', auteur: 'auteur', faitLe: 'fait le' }[chemin[4]] || chemin.slice(4).join(' › ')) : '';
      return `Tag « ${nomTag} » sur ${nomProd(chemin[1]) || chemin[1]}${champ}`;
    }
    if (chemin[0] === 'defautsEtiquette' && chemin.length >= 2) {
      const k = String(chemin[1]).replace(/^plu:/, 'PLU ').replace(/^cup:/, 'CUP ');
      const T = { regulier: 'régulier', special: 'spécial', dernierType: 'dernier type', taille: 'taille', par: 'auteur', le: 'date' };
      return `Étiquette par défaut du produit ${k}${chemin.length > 2 ? ' : ' + chemin.slice(2).map((x) => T[x] || x).join(' › ') : ''}`;
    }
    if (chemin[0] === 'codesSupplementaires' && chemin.length >= 2) {
      const k = String(chemin[1]).replace(/^plu:/, 'PLU ').replace(/^cup:/, 'CUP ');
      return `Code supplémentaire du produit ${k}${chemin.length > 2 ? ' : ' + chemin.slice(2).join(' › ') : ''}`;
    }
    if (chemin[0] === 'definitions' && chemin.length >= 2) {
      const d = lireChemin(apres, chemin.slice(0, 2)) || lireChemin(avant, chemin.slice(0, 2)) || {};
      return `Tag « ${d.nom || (lireSeg(chemin[1]) || {}).v} »${chemin[2] ? ' : ' + chemin.slice(2).join(' › ') : ''}`;
    }
  }
  if (/prix-changes\.json$/.test(f) && chemin[0] === 'faits' && chemin.length >= 2) {
    const nom = (ctx.ligne && ctx.ligne(chemin[1])) || chemin[1];
    return `Prix changé ${nom}${chemin[2] ? ' : ' + chemin.slice(2).join(' › ') : ''}`;
  }
  return brut || f;
}

export function typeDeFichier(f, det) {
  f = String(f || '');
  if (/tags\.json$/.test(f)) return 'tags';
  if (/notes\.json$/.test(f)) return 'notes';
  if (/prix-changes\.json$/.test(f)) return 'prix';
  if (/plu_data\.json$/.test(f) || !f) {
    if (det && det.length && det.every((d) => d.c[d.c.length - 1] === 'notes' || d.c[0] === 'notes')) return 'notes';
    return 'produits';
  }
  return 'autres';
}
export const TYPES = { produits: 'Produits', tags: 'Tags / étiquettes', notes: 'Notes', prix: 'Prix changés', autres: 'Autres' };
/** Type d'une entrée, y compris les anciennes (format produit 2.x : { pid, ch }). */
export function typeEntree(e) {
  if (!e) return 'autres';
  if (e.t) return e.t;
  if (e.ch && Object.keys(e.ch).length && Object.keys(e.ch).every((k) => k === 'notes')) return 'notes';
  return e.f ? typeDeFichier(e.f, e.det) : 'produits';
}

let _seq = 0;
function nouvelId(quand) { return 'j_' + quand.getTime().toString(36) + '_' + (++_seq).toString(36) + Math.random().toString(36).slice(2, 7); }

/**
 * Crée une entrée de journal, ou null si rien n'a changé.
 * opts : { fichier, action, avant, apres, auteur, maintenant, ctx, resume, pid, plu, n, force }
 */
export function creerEntree(opts = {}) {
  const { fichier = '', action = 'modif', avant, apres, auteur = 'Inconnu', ctx = {}, pid, plu, n, force } = opts;
  const quand = opts.maintenant ? new Date(opts.maintenant) : new Date();
  const tous = opts.sansDetails ? [] : diffProfond(avant, apres);
  if (!tous.length && !force) return null;
  const det = tous.slice(0, DETAILS_MAX).map((d) => ({ ...d, l: libelleChemin(fichier, d.c, { avant, apres, ctx, pid }) }));
  const e = { id: nouvelId(quand), d: quand.toISOString(), u: auteur || 'Inconnu', a: action, f: fichier, t: typeDeFichier(fichier, tous) };
  if (pid) { e.pid = pid; e.plu = plu || ''; e.n = n || ''; }
  e.r = opts.resume || resumer(e, det, tous.length);
  if (det.length) e.det = det;
  if (tous.length > det.length) e.nd = tous.length;
  // Compatibilité avec les versions 2.x (affichage « champ : avant → après ») : clé de champ produit quand le chemin a 1 niveau.
  const ch = {};
  const resumeVal = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? '(ajouté)' : fmt(v));
  for (const d of det.slice(0, 12)) ch[d.c.length === 1 && pid ? d.c[0] : d.l] = [d.k === '+' ? '∅' : resumeVal(d.o).replace('ajouté', 'élément'), d.k === '-' ? '∅' : resumeVal(d.n)];
  if (Object.keys(ch).length) e.ch = ch;
  return e;
}
function resumer(e, det, total) {
  const qui = e.n ? e.n + ' : ' : '';
  if (!det.length) return qui + libelleAction(e.a);
  const noms = [...new Set(det.map((d) => d.l))];
  const tete = noms.slice(0, 3).join(' ; ');
  return qui + tete + (noms.length > 3 || total > det.length ? ` (+${Math.max(noms.length - 3, total - 3)})` : '');
}

/** Lignes de détail lisibles d'une entrée (nouveau format ou ancien). */
export function lignesDetail(e, champs = CHAMPS_PRODUIT) {
  if (e && Array.isArray(e.det)) {
    const obj = (v) => v && typeof v === 'object' && !Array.isArray(v);
    const l = e.det.map((d) => {
      const nom = d.l || d.c.join(' › ');
      if (d.k === '+' && obj(d.n)) return `${nom} : ajouté`;
      if (d.k === '-' && obj(d.o)) return `${nom} : retiré`;
      return `${nom} : ${d.k === '+' ? '∅' : fmt(d.o)} → ${d.k === '-' ? '∅' : fmt(d.n)}`;
    });
    if (e.nd) l.push(`… ${e.nd - e.det.length} autre(s) changement(s)`);
    return l;
  }
  return Object.entries((e && e.ch) || {}).map(([k, v]) => `${champs[k] || k} : ${v[0]} → ${v[1]}`);
}

/** Texte cherchable (filtre de l'écran journal). */
export function texteEntree(e) {
  return [e.u, e.n, e.plu, e.r, libelleAction(e.a), e.f, ...lignesDetail(e)].filter(Boolean).join(' ');
}

/** Purge : 30 jours fixes + plafond LOG_MAX + ids supprimés (jamais réaffichés). */
export function purger(entries, { jours = LOG_JOURS, max = LOG_MAX, maintenant = Date.now(), supprimes = null } = {}) {
  const lim = new Date(+new Date(maintenant) - jours * JOUR).toISOString();
  const supp = supprimes ? (supprimes instanceof Set ? supprimes : new Set(Object.keys(supprimes))) : null;
  return (entries || []).filter((e) => e && e.id && (!e.d || e.d >= lim) && !(supp && supp.has(e.id)))
    .sort((x, y) => (x.d < y.d ? -1 : x.d > y.d ? 1 : 0)).slice(-max);
}
export function fusionnerJournal(a, b, opts = {}) {
  const m = new Map();
  for (const e of [...(a || []), ...(b || [])]) if (e && e.id) m.set(e.id, e);
  return purger([...m.values()], opts);
}

// ---------- « Annuler » (moins de 3 jours)
const FICHIERS_ANNULABLES = /(plu_data\.json|tags\.json|prix-changes\.json)$/;
export function annulable(e, maintenant = Date.now(), jours = ANNULER_JOURS) {
  if (!e || !e.d || !e.f || e.a === 'import' || !FICHIERS_ANNULABLES.test(e.f)) return false;
  if (+new Date(maintenant) - Date.parse(e.d) > jours * JOUR) return false;
  return Array.isArray(e.det) && e.det.some((d) => !d.x) && !e.nd;
}
function poser(racine, chemin, valeur, retirer) {
  let cur = racine;
  for (let i = 0; i < chemin.length; i++) {
    const s = chemin[i], dernier = i === chemin.length - 1, e = lireSeg(s);
    if (e && Array.isArray(cur)) {
      const j = cur.findIndex((x) => x && String(x[e.k]) === e.v);
      if (dernier) {
        if (retirer) { if (j >= 0) cur.splice(j, 1); }
        else if (j >= 0) cur[j] = valeur; else cur.push(valeur);
        return;
      }
      if (j < 0) { if (retirer) return; cur.push({ [e.k]: e.v }); cur = cur[cur.length - 1]; } else cur = cur[j];
    } else {
      if (dernier) { if (retirer) delete cur[s]; else cur[s] = valeur; return; }
      if (cur[s] == null) { if (retirer) return; cur[s] = lireSeg(chemin[i + 1]) ? [] : {}; }
      cur = cur[s];
    }
  }
}
/** Remet les valeurs d'avant (sur une copie). `quand` : met à jour les majLe rencontrés pour que la fusion retienne l'annulation. */
export function inverser(racine, det, quand = new Date().toISOString()) {
  const out = JSON.parse(JSON.stringify(racine));
  for (const d of [...(det || [])].reverse()) {
    if (d.x) continue;
    if (d.k === '+') poser(out, d.c, undefined, true);
    else poser(out, d.c, JSON.parse(JSON.stringify(d.o)), false);
    // horodatage de modification : sur chaque niveau du chemin qui en a un
    let cur = out;
    for (const s of d.c) {
      if (cur == null) break;
      if (estObjet(cur) && 'majLe' in cur) cur.majLe = quand;
      const e = lireSeg(s); cur = e && Array.isArray(cur) ? cur.find((x) => x && String(x[e.k]) === e.v) : cur[s];
    }
    if (estObjet(cur) && 'majLe' in cur) cur.majLe = quand;
  }
  return out;
}

// ---------- Liste de suppression partagée (ids seulement, jamais affichée)
export function supprimesVide() { return { version: 1, journal: {}, tags: {} }; }
export function normaliserSupprimes(s) {
  const o = supprimesVide();
  if (s && typeof s === 'object') for (const k of ['journal', 'tags']) if (s[k] && typeof s[k] === 'object') for (const [id, d] of Object.entries(s[k])) if (id) o[k][id] = String(d || '');
  return o;
}
export function fusionnerSupprimes(a, b) {
  const x = normaliserSupprimes(a), y = normaliserSupprimes(b);
  for (const k of ['journal', 'tags']) for (const [id, d] of Object.entries(y[k])) if (!x[k][id] || d < x[k][id]) x[k][id] = d;
  return x;
}
export function purgerSupprimes(s, maintenant = Date.now()) {
  const o = normaliserSupprimes(s), t = +new Date(maintenant);
  const lim = (j) => new Date(t - j * JOUR).toISOString();
  for (const [k, j] of [['journal', SUPPR_JOURNAL_JOURS], ['tags', SUPPR_TAGS_JOURS]]) for (const [id, d] of Object.entries(o[k])) if (d && d < lim(j)) delete o[k][id];
  return o;
}

// ---------- Fraîcheur : produits modifiés dans les 7 derniers jours (d'après le journal)
export function datesFraicheur(entries, maintenant = Date.now(), jours = FRAIS_JOURS) {
  const lim = new Date(+new Date(maintenant) - jours * JOUR).toISOString();
  const m = new Map();
  const noter = (id, d) => { if (id && d >= lim && (!m.has(id) || m.get(id) < d)) m.set(id, d); };
  for (const e of entries || []) {
    if (!e || !e.d || e.d < lim) continue;
    const t = typeEntree(e);
    if (t !== 'produits' && t !== 'notes') continue;
    if (e.pid) noter(e.pid, e.d);
    else for (const d of e.det || []) noter(d.c[0], e.d);
  }
  return m;
}
