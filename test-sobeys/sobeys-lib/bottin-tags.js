// Tags de suivi (inventaire, étiquettes, cupping, tags perso) — liés au produit par _id.
// Fichier séparé sobeys/tags.json : un import de bottin ne les efface pas.
// Fusion par date (majLe) pour la synchro entre collègues.

// Icône du tag système « cupping » (barquette de plastique transparente) : dessinée en SVG par l'interface ; ce marqueur la remplace dans les libellés.
export const ICONE_CUPPING = '⟦cupping⟧';
export const TAGS_SYSTEME = [
  { id: 'inventaire', nom: "Vérifier l'inventaire", emoji: '📦', couleur: '#1565c0', systeme: true },
  { id: 'etiquette', nom: 'Étiquette à remplacer', emoji: '🏷️', couleur: '#e65100', systeme: true, identification: true,
    sousOptions: { taille: ['grosse', 'petite'], type: ['regulier', 'special'] } },
  { id: 'cupping', nom: 'Emballé en cupping', emoji: ICONE_CUPPING, couleur: '#6a1b9a', systeme: true, identification: true },
  // 3.0.1 : tag permanent (jamais « fait » ni dans l'historique), sans sous-options : les produits que les filles commandent tout le temps
  { id: 'filles', nom: 'Produits pour les filles', emoji: '🥗', couleur: '#ad1457', systeme: true, permanent: true, identification: true },
];

export const LIBELLES_SOUS = { grosse: 'Grosse', petite: 'Petite', regulier: 'Régulier', special: 'Spécial' };

const t = (x) => Date.parse((x && (x.majLe || x.modifieLe || x.faitLe || x.creeLe)) || 0) || 0;

export function storeVide() {
  return { version: 1, definitions: TAGS_SYSTEME.map((d) => ({ ...d, majLe: null })), items: {}, defautsEtiquette: {}, codesSupplementaires: {} };
}

// ---------- 3.0.1 : combinaison d'étiquette retenue par produit (défaut), partagée dans tags.json
// Clé d'ancrage STABLE : le PLU (« plu:4053 »), sinon le code CUP en chiffres (« cup:0715756300009 »). Jamais un _id ni un index.
export function cleDefautEtiquette(p) {
  if (!p) return null;
  const plu = String(p.p == null ? '' : p.p).replace(/\s+/g, '');
  if (plu) return 'plu:' + plu;
  const cup = String(p.c == null ? '' : p.c).replace(/\D/g, '');
  return /[1-9]/.test(cup) ? 'cup:' + cup : null;
}
const TAILLES = ['grosse', 'petite'], TYPES_ETQ = ['regulier', 'special'];
const dateDe = (x) => Date.parse((x && x.le) || 0) || 0;
/**
 * Défauts par produit : { [cle]: { regulier: {taille, par, le}, special: {taille, par, le}, dernierType, par, le } }.
 * La taille est retenue séparément pour le régulier et pour le spécial ; `dernierType` est le dernier type utilisé.
 * Ancien format 3.0.1 de travail { taille, type, par, le } accepté et converti.
 */
export function normaliserDefauts(d) {
  const out = {};
  if (!d || typeof d !== 'object') return out;
  for (const [k, v] of Object.entries(d)) {
    if (!k || !v || typeof v !== 'object') continue;
    const e = {};
    if (TAILLES.includes(v.taille) && TYPES_ETQ.includes(v.type)) e[v.type] = { taille: v.taille, par: v.par || null, le: v.le || null }; // ancien format
    for (const t of TYPES_ETQ) if (v[t] && TAILLES.includes(v[t].taille)) e[t] = { taille: v[t].taille, par: v[t].par || null, le: v[t].le || null };
    if (!e.regulier && !e.special) continue;
    const dt = TYPES_ETQ.includes(v.dernierType) && e[v.dernierType] ? v.dernierType : (TYPES_ETQ.includes(v.type) && e[v.type] ? v.type : (e.special && !e.regulier ? 'special' : 'regulier'));
    out[k] = { ...e, dernierType: dt, par: v.par || e[dt].par || null, le: v.le || e[dt].le || null };
  }
  return out;
}
/** Fusion par clé : chaque type (le plus récent gagne), et le dernier type utilisé (le plus récent gagne). */
export function fusionnerDefauts(a, b) {
  const x = normaliserDefauts(a), y = normaliserDefauts(b), out = {};
  for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) {
    const u = x[k], v = y[k];
    if (!u || !v) { out[k] = { ...(u || v) }; continue; }
    const e = {};
    for (const t of TYPES_ETQ) {
      const c = [u[t], v[t]].filter(Boolean);
      if (c.length) e[t] = c.length === 2 ? (dateDe(v[t]) >= dateDe(u[t]) ? v[t] : u[t]) : c[0];
    }
    const g = dateDe(v) >= dateDe(u) ? v : u;
    out[k] = { ...e, dernierType: g.dernierType, par: g.par, le: g.le };
  }
  return out;
}
/** Défaut du produit : { dernierType, regulier?: {taille}, special?: {taille} } ou null. */
export function defautEtiquette(store, p) {
  const k = cleDefautEtiquette(p);
  const d = k && normaliserStore(store).defautsEtiquette[k];
  return d || null;
}
/** Taille retenue pour un type (ou null). */
export function tailleDefaut(store, p, type) {
  const d = defautEtiquette(store, p);
  return (d && d[type] && d[type].taille) || null;
}
/** Après « Annuler » d'une entrée de tags : le défaut annulé prend la date de l'annulation (sinon la fusion garderait la version récente des autres) ; un défaut retiré revient tel quel (la fusion le ferait revenir). */
export function reconcilierDefautsAnnulation(st, courant, quand) {
  const nv = normaliserDefauts(st.defautsEtiquette), cur = normaliserDefauts(courant);
  for (const k of Object.keys(cur)) {
    if (!nv[k]) { nv[k] = cur[k]; continue; }
    for (const t of TYPES_ETQ) {
      if (!nv[k][t] && cur[k][t]) nv[k][t] = cur[k][t];
      else if (nv[k][t] && (!cur[k][t] || cur[k][t].taille !== nv[k][t].taille)) nv[k][t] = { ...nv[k][t], le: quand };
    }
    if (nv[k].dernierType !== cur[k].dernierType) nv[k].le = quand;
  }
  for (const k of Object.keys(nv)) if (!cur[k]) for (const t of TYPES_ETQ) if (nv[k][t]) nv[k][t] = { ...nv[k][t], le: quand };
  st.defautsEtiquette = nv;
  return st;
}


// ---------- 3.0.2 : codes scannés supplémentaires (hors plu_data.json), ancrés sur la même clé stable que les défauts d'étiquette
const chiffresCode = (c) => String(c == null ? '' : c).replace(/\D/g, '');
export function normaliserCodesSupp(d) {
  const out = {};
  if (!d || typeof d !== 'object' || Array.isArray(d)) return out;
  for (const [k, v] of Object.entries(d)) {
    if (!k || !v || typeof v !== 'object') continue;
    const codes = (Array.isArray(v.codes) ? v.codes : []).map((c) => ({
      code: String((c && c.code) || ''),
      chiffres: chiffresCode((c && (c.chiffres || c.code)) || ''),
      par: (c && c.par) || null,
      le: (c && c.le) || null,
      retire: !!(c && c.retire),
    })).filter((c) => c.chiffres);
    out[k] = { codes, majLe: v.majLe || null };
  }
  return out;
}
export function fusionnerCodesSupp(a, b) {
  const A = normaliserCodesSupp(a), B = normaliserCodesSupp(b), out = {};
  for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) {
    const map = new Map();
    for (const src of [A[k], B[k]]) {
      if (!src) continue;
      for (const c of src.codes || []) {
        const prev = map.get(c.chiffres);
        const dc = dateDe(c), dp = prev ? dateDe(prev) : -1;
        if (!prev || dc > dp || (dc === dp && c.retire && !prev.retire)) map.set(c.chiffres, { ...c });
      }
    }
    const majLe = [A[k] && A[k].majLe, B[k] && B[k].majLe].filter(Boolean).sort().slice(-1)[0] || null;
    out[k] = { codes: [...map.values()], majLe };
  }
  return out;
}
export function codesSuppDuProduit(store, p) {
  const k = cleDefautEtiquette(p);
  if (!k) return [];
  return ((normaliserStore(store).codesSupplementaires || {})[k] || { codes: [] }).codes.filter((c) => !c.retire);
}
export function ajouterCodeSupp(store, { p, code, chiffres, auteur = 'Inconnu', maintenant = new Date() }) {
  const st = clone(store);
  const k = cleDefautEtiquette(p);
  const ch = chiffresCode(chiffres || code);
  if (!k || !ch) return { store: st, ok: false, raison: !k ? 'cle' : 'code' };
  const rec = st.codesSupplementaires[k] || (st.codesSupplementaires[k] = { codes: [], majLe: null });
  const le = new Date(maintenant).toISOString();
  const nouv = { code: String(code || ch), chiffres: ch, par: auteur, le, retire: false };
  const i = rec.codes.findIndex((c) => c.chiffres === ch);
  if (i >= 0) rec.codes[i] = nouv; else rec.codes.push(nouv);
  rec.majLe = le;
  return { store: st, ok: true, cle: k };
}
export function retirerCodeSupp(store, { p, chiffres, auteur = 'Inconnu', maintenant = new Date() }) {
  const st = clone(store);
  const k = cleDefautEtiquette(p);
  const ch = chiffresCode(chiffres);
  const rec = k && st.codesSupplementaires[k];
  if (!rec) return { store: st, ok: false };
  const i = rec.codes.findIndex((c) => c.chiffres === ch && !c.retire);
  if (i < 0) return { store: st, ok: false };
  const le = new Date(maintenant).toISOString();
  rec.codes[i] = { ...rec.codes[i], retire: true, par: auteur, le };
  rec.majLe = le;
  return { store: st, ok: true };
}

export function normaliserStore(st) {
  const out = storeVide();
  if (!st || typeof st !== 'object') return out;
  const vues = new Map(out.definitions.map((d) => [d.id, d]));
  for (const d of st.definitions || []) {
    if (!d || !d.id) continue;
    const sys = TAGS_SYSTEME.find((x) => x.id === d.id);
    if (sys) vues.set(d.id, { ...sys, ...d, id: sys.id, systeme: true, supprime: false, sousOptions: sys.sousOptions, permanent: !!sys.permanent, identification: !!sys.identification, ...(sys.id === 'cupping' ? { emoji: sys.emoji } : {}) }); // migration à l'affichage : ancien 🧁 / 🍱 stocké → icône barquette (tag système seulement)
    else vues.set(d.id, { ...d, systeme: false });
  }
  out.definitions = [...vues.values()];
  out.items = {};
  for (const [id, it] of Object.entries(st.items || {})) {
    if (!it) continue;
    out.items[id] = { _id: it._id || id, tags: Array.isArray(it.tags) ? it.tags.map((a) => ({ ...a })) : [], majLe: it.majLe || null };
  }
  out.defautsEtiquette = normaliserDefauts(st.defautsEtiquette);
  out.codesSupplementaires = normaliserCodesSupp(st.codesSupplementaires);
  // Ancien champ `vedettes` (retiré en 2.6) : ignoré, pas d'erreur.
  return out;
}


// Dans le fichier partagé, l'icône du tag système reste un emoji (🍱) : les anciennes versions de l'app l'affichent normalement. Le marqueur ne sert qu'à l'affichage.
export function versStockage(store) {
  if (!store || !Array.isArray(store.definitions)) return store;
  return { ...store, definitions: store.definitions.map((d) => (d && d.id === 'cupping' ? { ...d, emoji: '🍱' } : d)) };
}

export function definitionDe(store, id) {
  const d = ((store && store.definitions) || []).find((x) => x.id === id && !x.supprime) || TAGS_SYSTEME.find((x) => x.id === id) || null;
  return d && d.id === 'cupping' && d.emoji !== ICONE_CUPPING ? { ...d, emoji: ICONE_CUPPING } : d; // migration d'affichage (tag système seulement)
}

export function definitionsActives(store) {
  const st = normaliserStore(store);
  return st.definitions.filter((d) => !d.supprime);
}

/** Clé « typologique » (sans instance) : une seule affectation active de ce type à la fois. */
export function cleBase(a) {
  if (!a) return '';
  if (a.tagId === 'etiquette') return `etiquette|${a.taille || ''}|${a.type || ''}`;
  return String(a.tagId || '');
}

/** Clé unique de fusion/synchro : inclut l'instance si présente, sinon la clé typologique (données anciennes). */
export function cleAffectation(a) {
  const base = cleBase(a);
  if (!base) return '';
  return a.instanceId ? `${base}|${a.instanceId}` : base;
}

function nouvelInstanceId(quand) {
  const iso = (quand instanceof Date ? quand : new Date(quand)).toISOString();
  return 'a_' + iso.replace(/[^0-9]/g, '').slice(0, 14) + Math.random().toString(36).slice(2, 6);
}

/** Correspondance exacte de la clé d'instance, ou clé typologique s'il n'y en a qu'une (données anciennes / appels courts). */
function affectationsParCle(tags, cle) {
  const all = (tags || []).filter((a) => !a.retire);
  const exact = all.filter((a) => cleAffectation(a) === cle);
  if (exact.length) return exact;
  const base = all.filter((a) => cleBase(a) === cle);
  return base.length === 1 ? base : [];
}

export function libelleAffectation(a, store) {
  const def = definitionDe(store, a && a.tagId);
  const nom = def ? `${def.emoji || ''} ${def.nom}`.trim() : (a && a.tagId) || '';
  if (a && a.tagId === 'etiquette') {
    const bits = [LIBELLES_SOUS[a.taille], LIBELLES_SOUS[a.type]].filter(Boolean);
    return bits.length ? `${nom} (${bits.join(' · ')})` : nom;
  }
  return nom;
}

export function fusionnerTags(base, apport) {
  const a = normaliserStore(base), b = normaliserStore(apport);
  const defs = new Map();
  for (const d of [...a.definitions, ...b.definitions]) {
    const prev = defs.get(d.id);
    if (!prev || t(d) >= t(prev)) defs.set(d.id, { ...d });
  }
  for (const sys of TAGS_SYSTEME) {
    const cur = defs.get(sys.id) || {};
    defs.set(sys.id, { ...sys, ...cur, id: sys.id, systeme: true, supprime: false, sousOptions: sys.sousOptions, permanent: !!sys.permanent, identification: !!sys.identification });
  }
  const items = {};
  const ids = new Set([...Object.keys(a.items), ...Object.keys(b.items)]);
  for (const id of ids) {
    const ia = a.items[id], ib = b.items[id];
    const map = new Map();
    for (const src of [ia, ib]) {
      if (!src) continue;
      for (const aff of src.tags || []) {
        const k = cleAffectation(aff);
        if (!k) continue;
        const prev = map.get(k);
        if (!prev || t(aff) >= t(prev)) map.set(k, { ...aff, ...(!aff.cleProduit && prev && prev.cleProduit ? { cleProduit: prev.cleProduit } : {}) });
        else if (!prev.cleProduit && aff.cleProduit) prev.cleProduit = aff.cleProduit;
      }
    }
    const majLe = [ia && ia.majLe, ib && ib.majLe].filter(Boolean).sort().slice(-1)[0] || null;
    items[id] = { _id: id, tags: [...map.values()], majLe };
  }
  return { version: 1, definitions: [...defs.values()], items, defautsEtiquette: fusionnerDefauts(a.defautsEtiquette, b.defautsEtiquette), codesSupplementaires: fusionnerCodesSupp(a.codesSupplementaires, b.codesSupplementaires) };
}


function clone(st) { return JSON.parse(JSON.stringify(normaliserStore(st))); }

export function appliquerTag(store, { _id, tagId, taille = null, type = null, note = '', auteur = 'Inconnu', maintenant = new Date(), cleProduit = null }) {
  if (!_id || !tagId) return normaliserStore(store);
  const st = clone(store);
  const quand = (maintenant instanceof Date ? maintenant : new Date(maintenant)).toISOString();
  if (tagId === 'etiquette' && (!taille || !type)) {
    const err = new Error('Pour « Étiquette à remplacer », choisis la taille (grosse ou petite) et le type (régulier ou spécial).');
    err.code = 'sous-options';
    throw err;
  }
  const item = st.items[_id] || { _id, tags: [], majLe: quand };
  const base = tagId === 'etiquette' ? `etiquette|${taille}|${type}` : tagId;
  // Une seule étiquette *active* à la fois : les autres actives (pas les faits, qui restent dans l'historique) sont retirées.
  if (tagId === 'etiquette') {
    item.tags = item.tags.map((a) => (a.tagId === 'etiquette' && !a.retire && !a.fait && cleBase(a) !== base)
      ? { ...a, retire: true, majLe: quand, auteur } : a);
  }
  // Met à jour l'affectation active du même type, s'il y en a une ; sinon crée une nouvelle instance (l'historique fait est conservé).
  const i = item.tags.findIndex((a) => !a.retire && !a.fait && cleBase(a) === base);
  const aff = {
    tagId, taille: tagId === 'etiquette' ? taille : null, type: tagId === 'etiquette' ? type : null,
    note: String(note || '').trim(), fait: false, faitLe: null, retire: false, auteur, majLe: quand,
  };
  if (cleProduit) aff.cleProduit = cleProduit; // 3.0.1 : ancrage stable (PLU / CUP) de l'identification
  if (i >= 0) {
    const ancien = item.tags[i];
    if (ancien.instanceId) aff.instanceId = ancien.instanceId;
    aff.creePar = ancien.creePar || ancien.auteur || auteur;
    if (!aff.cleProduit && ancien.cleProduit) aff.cleProduit = ancien.cleProduit;
    if (note == null) aff.note = ancien.note || '';
    item.tags[i] = aff;
  } else {
    aff.instanceId = nouvelInstanceId(quand);
    aff.creePar = auteur;
    item.tags.push(aff);
  }
  item.majLe = quand;
  st.items[_id] = item;
  // 3.0.1 : la taille choisie devient le défaut de CE type (régulier / spécial) pour ce produit (clé stable PLU / CUP) ; le type devient « dernier type ». Seulement si ça change.
  if (tagId === 'etiquette' && cleProduit) {
    const d = st.defautsEtiquette[cleProduit] || {};
    const nv = { ...d };
    let change = false;
    if (!d[type] || d[type].taille !== taille) { nv[type] = { taille, par: auteur, le: quand }; change = true; }
    if (d.dernierType !== type) { nv.dernierType = type; change = true; }
    if (change) { nv.par = auteur; nv.le = quand; st.defautsEtiquette[cleProduit] = nv; }
  }
  return st;
}

export function retirerTag(store, { _id, cle, tagId, taille, type, auteur = 'Inconnu', maintenant = new Date() }) {
  const st = clone(store);
  const item = st.items[_id];
  if (!item) return st;
  const quand = (maintenant instanceof Date ? maintenant : new Date(maintenant)).toISOString();
  const cible = cle || (tagId === 'etiquette' ? `etiquette|${taille || ''}|${type || ''}` : tagId);
  const vises = new Set(affectationsParCle(item.tags, cible).map((a) => cleAffectation(a)));
  item.tags = item.tags.map((a) => (vises.has(cleAffectation(a)) ? { ...a, retire: true, majLe: quand, auteur } : a));
  item.majLe = quand;
  return st;
}

export function cocherFaitTag(store, { _id, cle, fait, auteur = 'Inconnu', maintenant = new Date() }) {
  const st = clone(store);
  const item = st.items[_id];
  if (!item) return st;
  const permanents = new Set(st.definitions.filter((d) => d.permanent).map((d) => d.id));
  if (affectationsParCle(item.tags, cle).every((a) => permanents.has(a.tagId))) return st; // tag permanent : jamais « fait »
  const quand = (maintenant instanceof Date ? maintenant : new Date(maintenant)).toISOString();
  const vises = new Set(affectationsParCle(item.tags, cle).map((a) => cleAffectation(a)));
  item.tags = item.tags.map((a) => (vises.has(cleAffectation(a)) && !a.retire)
    ? { ...a, fait: !!fait, faitLe: quand, majLe: quand, auteur } : a);
  item.majLe = quand;
  return st;
}

export function creerTagPerso(store, { nom, emoji = '🏷️', couleur = '#37474f', auteur = 'Inconnu', maintenant = new Date() }) {
  const st = clone(store);
  const quand = (maintenant instanceof Date ? maintenant : new Date(maintenant)).toISOString();
  const n = String(nom || '').trim();
  if (!n) throw new Error('Donne un nom au tag.');
  const id = 't_' + quand.replace(/[^0-9]/g, '').slice(0, 14) + Math.random().toString(36).slice(2, 6);
  st.definitions.push({ id, nom: n, emoji: emoji || '🏷️', couleur: couleur || '#37474f', systeme: false, auteur, creeLe: quand, majLe: quand, supprime: false });
  return { store: st, id };
}

export function modifierTagPerso(store, { id, nom, emoji, couleur, auteur = 'Inconnu', maintenant = new Date() }) {
  const st = clone(store);
  const d = st.definitions.find((x) => x.id === id);
  if (!d) return st;
  if (d.systeme) throw new Error('Les tags de base ne peuvent pas être renommés ici.');
  const quand = (maintenant instanceof Date ? maintenant : new Date(maintenant)).toISOString();
  if (nom != null && String(nom).trim()) d.nom = String(nom).trim();
  if (emoji != null) d.emoji = emoji;
  if (couleur != null) d.couleur = couleur;
  d.auteur = auteur; d.majLe = quand;
  return st;
}

export function supprimerTagPerso(store, { id, auteur = 'Inconnu', maintenant = new Date() }) {
  const st = clone(store);
  const d = st.definitions.find((x) => x.id === id);
  if (!d) return st;
  if (d.systeme) throw new Error('Les tags de base ne peuvent pas être supprimés.');
  const quand = (maintenant instanceof Date ? maintenant : new Date(maintenant)).toISOString();
  d.supprime = true; d.auteur = auteur; d.majLe = quand;
  for (const item of Object.values(st.items)) {
    item.tags = (item.tags || []).map((a) => (a.tagId === id && !a.retire) ? { ...a, retire: true, majLe: quand, auteur } : a);
    item.majLe = quand;
  }
  return st;
}

export function produitDe(_id, P = [], disparus = []) {
  const p = (P || []).find((x) => x && x._id === _id);
  if (p) return { _id, nom: p.n, plu: p.p || null, cup: p.c || null, cat: p.cat || null, disparu: false, p };
  const d = (disparus || []).find((x) => x && x._id === _id);
  if (d) return { _id, nom: d.nom || d.n || 'Produit disparu', plu: d.plu || d.p || null, cup: d.cup || d.c || null, cat: d.cat || null, disparu: true, p: null };
  return { _id, nom: 'Produit', plu: null, cup: null, cat: null, disparu: false, p: null };
}

// ---------- 3.0.3 : tâches (historique) et identifications d'information
// Seules deux tâches à faire alimentent l'historique ; cupping et filles sont des identifications du produit (pastilles d'info, jamais « faites »).
export const TACHES_HISTORIQUE = ['inventaire', 'etiquette'];
export const IDENTIFICATIONS_INFO = ['cupping', 'filles'];
export const estTacheHistorique = (tagId) => TACHES_HISTORIQUE.includes(tagId);
export const estIdentificationInfo = (tagId) => IDENTIFICATIONS_INFO.includes(tagId);

export function listerLignes(store, P = [], disparus = []) {
  const st = normaliserStore(store);
  const lignes = [];
  for (const item of Object.values(st.items)) {
    const prod = produitDe(item._id, P, disparus);
    for (const a of item.tags || []) {
      if (a.retire) continue;
      const def = definitionDe(st, a.tagId);
      if (!def) continue;
      const info = estIdentificationInfo(a.tagId);
      lignes.push({
        _id: item._id,
        cle: cleAffectation(a),
        tagId: a.tagId,
        taille: a.taille || null,
        type: a.type || null,
        note: a.note || '',
        fait: (def.permanent || info) ? false : !!a.fait,
        permanent: !!def.permanent,
        info,
        identification: !!def.identification,
        cleProduit: a.cleProduit || null,
        faitLe: a.faitLe || null,
        auteur: a.auteur || null,
        creePar: createurDe(a),
        majLe: a.majLe || item.majLe,
        nom: prod.nom,
        plu: prod.plu,
        cup: prod.cup,
        cat: prod.cat,
        disparu: prod.disparu,
        def,
        libelle: libelleAffectation(a, st),
      });
    }
  }
  lignes.sort((x, y) => (x.fait - y.fait) || String(x.nom).localeCompare(String(y.nom), 'fr') || String(x.libelle).localeCompare(String(y.libelle), 'fr'));
  return lignes;
}

export function filtrerLignes(lignes, { tags = [], vue = 'afaire', q = '' } = {}) {
  const qn = String(q || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const sel = (tags || []).filter(Boolean);
  const tailles = sel.filter((f) => f.startsWith('taille:')).map((f) => f.slice(7));
  const types = sel.filter((f) => f.startsWith('type:')).map((f) => f.slice(5));
  const main = sel.filter((f) => !f.startsWith('taille:') && !f.startsWith('type:'));
  const sous = tailles.length + types.length > 0;
  let L = (lignes || []).filter((it) => {
    if (vue === 'afaire' && it.fait) return false;
    if (vue === 'faits' && !it.fait) return false;
    if (sel.length || sous) {
      // Tags principaux : OU. Sous-filtres (Étiquette à remplacer seulement) : la taille est l'axe principal ; ET entre taille et type, OU dans un groupe.
      const subOk = (!tailles.length || tailles.includes(it.taille)) && (!types.length || types.includes(it.type));
      if (main.length) { if (!main.includes(it.tagId)) return false; if (it.tagId === 'etiquette' && !subOk) return false; }
      else if (it.tagId !== 'etiquette' || !subOk) return false;
    }
    if (!qn) return true;
    const blob = [it.nom, it.plu, it.cup, it.cat, it.note, it.libelle, it.tagId].filter(Boolean).join(' ')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return blob.includes(qn);
  });
  if (vue === 'tous') L = [...L.filter((x) => !x.fait), ...L.filter((x) => x.fait)];
  return L;
}

export function compteur(lignes) {
  const util = (lignes || []).filter((x) => !x.permanent && !x.info);
  const total = util.length;
  const faits = util.filter((x) => x.fait).length;
  return { total, faits, afaire: total - faits };
}

export function badgesProduit(store, _id) {
  const st = normaliserStore(store);
  const item = st.items[_id];
  if (!item) return [];
  return (item.tags || []).filter((a) => !a.retire && !a.fait).map((a) => ({
    cle: cleAffectation(a),
    tagId: a.tagId,
    libelle: libelleAffectation(a, st),
    couleur: (definitionDe(st, a.tagId) || {}).couleur || '#37474f',
    emoji: (definitionDe(st, a.tagId) || {}).emoji || '',
    fait: !!a.fait,
    note: a.note || '',
  }));
}

export function tagsDuProduit(store, _id) {
  const st = normaliserStore(store);
  const item = st.items[_id];
  return item ? (item.tags || []).filter((a) => !a.retire) : [];
}

/** Affectations encore à faire (hors historique des faits). */
export function tagsActifsDuProduit(store, _id) {
  return tagsDuProduit(store, _id).filter((a) => !a.fait);
}

/** Un import de bottin ne doit pas toucher au magasin de tags : on le renvoie tel quel. */
export function conserverTagsApresImport(storeTags) {
  return normaliserStore(storeTags);
}

// ---------- Suppression TOTALE d'un tag posé (3.0) : aucune trace dans le fichier ; la clé va dans la liste de suppression partagée.
/** Créateur d'une affectation : creePar (3.0), sinon auteur (données plus anciennes). */
export function createurDe(a) { return (a && (a.creePar || a.auteur)) || null; }
export function cleSuppressionTag(_id, a) { return `${_id}|${typeof a === 'string' ? a : cleAffectation(a)}`; }
/** Peut-on supprimer ? Son propre tag (créateur = son nom), ou l'administrateur (NIP). */
export function peutSupprimerTag(a, utilisateur, admin = false) {
  if (admin) return true;
  if (a && a.identification) return false; // 3.0.1 : une identification permanente (cupping, étiquette, filles) ne se retire qu'avec le NIP, même pour son créateur
  const c = createurDe(a);
  return !!(c && utilisateur && c === utilisateur);
}
/** Retire complètement l'affectation (et son historique « fait ») ; renvoie { store, cles } (clés pour la liste de suppression). */
export function supprimerAffectation(store, { _id, cle }) {
  const st = clone(store);
  const item = st.items[_id];
  if (!item) return { store: st, cles: [] };
  const vises = (item.tags || []).filter((a) => cleAffectation(a) === cle);
  const viser = vises.length ? vises : (item.tags || []).filter((a) => cleBase(a) === cle);
  const set = new Set(viser.map((a) => cleAffectation(a)));
  item.tags = (item.tags || []).filter((a) => !set.has(cleAffectation(a)));
  if (!item.tags.length) delete st.items[_id];
  return { store: st, cles: [...set].map((k) => cleSuppressionTag(_id, k)) };
}
/** Filtre les tags supprimés (liste partagée) : après chaque fusion, rien ne réapparaît. */
export function appliquerSuppressionsTags(store, tagsSupp) {
  const st = normaliserStore(store);
  const supp = tagsSupp || {};
  if (!Object.keys(supp).length) return st;
  for (const [id, item] of Object.entries(st.items)) {
    item.tags = (item.tags || []).filter((a) => !supp[cleSuppressionTag(id, a)]);
    if (!item.tags.length) delete st.items[id];
  }
  return st;
}

// ---------- 3.0.1 : identifications PERMANENTES du produit (cupping, étiquette à remplacer, produits pour les filles)
// Ancrées sur une clé stable (cleProduit : plu: / cup:), jamais retirées par un processus automatique (import, synchro, fusion, purge, disparition).
// 3.0.2 : « Étiquette à remplacer » s'ajoute et se retire sans NIP (appliqué par l'interface). Cupping et « Produits pour les filles » : le NIP reste requis pour ajouter et retirer. Cocher « fait » ne retire pas l'identification. Supprimer l'historique exige le NIP.
export function idsIdentification(store) { return normaliserStore(store).definitions.filter((d) => d.identification && !d.supprime).map((d) => d.id); }
/** Ensemble des identifications du produit : affectations non retirées (« fait » comprises : l'historique garde l'identification). */
export function identificationsDe(store, _id) {
  const st = normaliserStore(store), ids = new Set(idsIdentification(st));
  const item = st.items[_id];
  return new Set(((item && item.tags) || []).filter((a) => !a.retire && ids.has(a.tagId)).map((a) => a.tagId));
}
/** Différence d'identifications pour un produit entre deux états : { ajoutees, retirees } (tagIds). */
export function changementIdentifications(avant, apres, _id) {
  const a = identificationsDe(avant, _id), b = identificationsDe(apres, _id);
  return { ajoutees: [...b].filter((x) => !a.has(x)), retirees: [...a].filter((x) => !b.has(x)) };
}
/**
 * Ré-ancrage par clé stable : une identification dont le produit n'existe plus sous cet _id (import qui regroupe / change l'_id)
 * est rattachée au produit actuel de même PLU / CUP (clé unique seulement). Remplit aussi cleProduit des identifications plus anciennes.
 * N'enlève JAMAIS une identification : elle change seulement d'adresse. Renvoie { store, changed }.
 */
export function reancrerParCle(store, P) {
  const st = clone(store);
  if (!Array.isArray(P) || !P.length) return { store: st, changed: false };
  const ids = new Set(idsIdentification(st));
  const parId = new Map(P.filter((p) => p && p._id).map((p) => [p._id, p]));
  const parCle = new Map();
  for (const p of parId.values()) { const k = cleDefautEtiquette(p); if (k) parCle.set(k, (parCle.get(k) || []).concat(p._id)); }
  let changed = false;
  for (const [id, item] of Object.entries(st.items)) {
    if (parId.has(id)) { // produit présent : compléter l'ancrage des identifications plus anciennes
      const k = cleDefautEtiquette(parId.get(id));
      if (k) for (const a of item.tags || []) if (ids.has(a.tagId) && !a.cleProduit) { a.cleProduit = k; changed = true; }
      continue;
    }
    const gardees = [];
    for (const a of item.tags || []) {
      const cibles = ids.has(a.tagId) && a.cleProduit ? (parCle.get(a.cleProduit) || []) : [];
      if (cibles.length !== 1) { gardees.push(a); continue; }
      const cible = st.items[cibles[0]] || (st.items[cibles[0]] = { _id: cibles[0], tags: [], majLe: item.majLe || null });
      const k = cleAffectation(a), ex = cible.tags.findIndex((x) => cleAffectation(x) === k);
      if (ex < 0) cible.tags.push({ ...a }); else if (t(a) > t(cible.tags[ex])) cible.tags[ex] = { ...a };
      cible.majLe = [cible.majLe, item.majLe].filter(Boolean).sort().slice(-1)[0] || null;
      changed = true;
    }
    if (gardees.length !== (item.tags || []).length) { if (gardees.length) item.tags = gardees; else delete st.items[id]; }
  }
  return { store: st, changed };
}
