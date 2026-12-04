// Tags de suivi (inventaire, étiquettes, cupping, tags perso) — liés au produit par _id.
// Fichier séparé sobeys/tags.json : un import de bottin ne les efface pas.
// Fusion par date (majLe) pour la synchro entre collègues.

// Icône du tag système « cupping » (barquette de plastique transparente) : dessinée en SVG par l'interface ; ce marqueur la remplace dans les libellés.
export const ICONE_CUPPING = '⟦cupping⟧';
export const TAGS_SYSTEME = [
  { id: 'inventaire', nom: "Vérifier l'inventaire", emoji: '📦', couleur: '#1565c0', systeme: true },
  { id: 'etiquette', nom: 'Étiquette à remplacer', emoji: '🏷️', couleur: '#e65100', systeme: true,
    sousOptions: { taille: ['grosse', 'petite'], type: ['regulier', 'special'] } },
  { id: 'cupping', nom: 'Emballé en cupping', emoji: ICONE_CUPPING, couleur: '#6a1b9a', systeme: true },
];

export const LIBELLES_SOUS = { grosse: 'Grosse', petite: 'Petite', regulier: 'Régulier', special: 'Spécial' };

const t = (x) => Date.parse((x && (x.majLe || x.modifieLe || x.faitLe || x.creeLe)) || 0) || 0;

export function storeVide() {
  return { version: 1, definitions: TAGS_SYSTEME.map((d) => ({ ...d, majLe: null })), items: {} };
}

export function normaliserStore(st) {
  const out = storeVide();
  if (!st || typeof st !== 'object') return out;
  const vues = new Map(out.definitions.map((d) => [d.id, d]));
  for (const d of st.definitions || []) {
    if (!d || !d.id) continue;
    const sys = TAGS_SYSTEME.find((x) => x.id === d.id);
    if (sys) vues.set(d.id, { ...sys, ...d, id: sys.id, systeme: true, supprime: false, sousOptions: sys.sousOptions, ...(sys.id === 'cupping' ? { emoji: sys.emoji } : {}) }); // migration à l'affichage : ancien 🧁 / 🍱 stocké → icône barquette (tag système seulement)
    else vues.set(d.id, { ...d, systeme: false });
  }
  out.definitions = [...vues.values()];
  out.items = {};
  for (const [id, it] of Object.entries(st.items || {})) {
    if (!it) continue;
    out.items[id] = { _id: it._id || id, tags: Array.isArray(it.tags) ? it.tags.map((a) => ({ ...a })) : [], majLe: it.majLe || null };
  }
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
    defs.set(sys.id, { ...sys, ...cur, id: sys.id, systeme: true, supprime: false, sousOptions: sys.sousOptions });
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
        if (!prev || t(aff) >= t(prev)) map.set(k, { ...aff });
      }
    }
    const majLe = [ia && ia.majLe, ib && ib.majLe].filter(Boolean).sort().slice(-1)[0] || null;
    items[id] = { _id: id, tags: [...map.values()], majLe };
  }
  return { version: 1, definitions: [...defs.values()], items };
}


function clone(st) { return JSON.parse(JSON.stringify(normaliserStore(st))); }

export function appliquerTag(store, { _id, tagId, taille = null, type = null, note = '', auteur = 'Inconnu', maintenant = new Date() }) {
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
  if (i >= 0) {
    const ancien = item.tags[i];
    if (ancien.instanceId) aff.instanceId = ancien.instanceId;
    if (note == null) aff.note = ancien.note || '';
    item.tags[i] = aff;
  } else {
    aff.instanceId = nouvelInstanceId(quand);
    item.tags.push(aff);
  }
  item.majLe = quand;
  st.items[_id] = item;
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

export function listerLignes(store, P = [], disparus = []) {
  const st = normaliserStore(store);
  const lignes = [];
  for (const item of Object.values(st.items)) {
    const prod = produitDe(item._id, P, disparus);
    for (const a of item.tags || []) {
      if (a.retire) continue;
      const def = definitionDe(st, a.tagId);
      if (!def) continue;
      lignes.push({
        _id: item._id,
        cle: cleAffectation(a),
        tagId: a.tagId,
        taille: a.taille || null,
        type: a.type || null,
        note: a.note || '',
        fait: !!a.fait,
        faitLe: a.faitLe || null,
        auteur: a.auteur || null,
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
  let L = (lignes || []).filter((it) => {
    if (vue === 'afaire' && it.fait) return false;
    if (vue === 'faits' && !it.fait) return false;
    if (sel.length) {
      const ok = sel.some((f) => {
        if (f === 'taille:grosse' || f === 'taille:petite') return it.tagId === 'etiquette' && it.taille === f.slice(7);
        if (f === 'type:regulier' || f === 'type:special') return it.tagId === 'etiquette' && it.type === f.slice(5);
        return it.tagId === f;
      });
      if (!ok) return false;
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
  const total = (lignes || []).length;
  const faits = (lignes || []).filter((x) => x.fait).length;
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
