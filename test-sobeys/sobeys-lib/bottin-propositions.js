// Propositions d'achat et mise en valeur, à partir du bottin + calendrier Mangez Québec + périssabilité.
// Aucune donnée de vente réelle : le « potentiel » vient du spécial, de la saison et des produits d'appel.

export function normTxt(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/['’]/g, "'");
}

function contientMot(nomNorm, mot) {
  const m = normTxt(mot);
  if (m.length < 3) return false;
  const re = new RegExp('(?:^|[^a-z0-9])' + m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + 's?(?:$|[^a-z0-9])');  // pluriel français : fraise → fraises
  return re.test(nomNorm);
}

/** Plus long mot qui matche gagne, pour que « pomme de terre » ne soit pas une « pomme ». */
export function classerPerissabilite(nom, table) {
  const n = normTxt(nom);
  let best = null;
  for (const r of (table && table.regles) || []) {
    for (const mot of r.mots || []) {
      const m = normTxt(mot);
      if (!contientMot(n, m)) continue;
      const niv = r.niveau;
      const etq = (table.niveaux && table.niveaux[niv] && table.niveaux[niv].etiquette) || r.etiquette;
      if (!best || m.length > best.mot.length) best = { niveau: niv, mot: m, etiquette: etq, connu: true };
    }
  }
  const def = (table && table.defaut) || 2;
  const etqDef = (table && table.niveaux && table.niveaux[def] && table.niveaux[def].etiquette) || 'moyen (≈ 3-6 jours)';
  if (!best) return { niveau: def, mot: null, etiquette: etqDef + ' — approximatif, non classé précisément', connu: false };
  return best;
}

export function classerSaison(nom, cal, mois) {
  const n = normTxt(nom);
  const listes = [...((cal && cal.produits) || []), ...((cal && cal.groupesGeneriques) || [])];
  let best = null;
  for (const p of listes) {
    for (const mot of p.mots || []) {
      const m = normTxt(mot);
      if (!contientMot(n, m)) continue;
      if (!best || m.length > best.mot.length) best = { ...p, mot: m };
    }
  }
  if (!best) return { connu: false, saison: null, nomCalendrier: null, mois: [] };
  return { connu: true, saison: (best.mois || []).includes(Number(mois)), nomCalendrier: best.nomCalendrier, mois: best.mois, serre: !!best.serre };
}

const CAT_FRAIS = /^(5001|5005)/;
const CAT_FRAIS_EXTRA = new Set(['501703', '501704']);
const EXCL_NOM = /\b(jus|vinaigrette|trempette|collation|presentoir|presentoirs|affichage|graines oiseaux|orchidee|croustille)\b|bac d[' ]aff/;

export function estProduitFrais(ligne) {
  if (!ligne || ligne.interne) return false;
  const code = String(ligne.categorie || '');
  if (!(CAT_FRAIS.test(code) || CAT_FRAIS_EXTRA.has(code))) return false;
  const n = normTxt(ligne.nom || ligne.nomSobeys || '');
  if (EXCL_NOM.test(n)) return false;
  return true;
}

const APPELS = ['banane', 'pomme de terre', 'patate', 'pomme', 'oignon', 'carotte', 'tomate', 'laitue', 'orange', 'clementine', 'raisin', 'citron'];

export function estProduitAppel(nom) {
  const n = normTxt(nom);
  return APPELS.some((m) => contientMot(n, m));
}

function argent(c) { return c == null ? null : Math.round(c); }

function resumeLignes(lignes) {
  let best = null;
  for (const L of lignes) {
    const reg = (L.vendant && L.vendant.regulier) || {};
    const sp = (L.vendant && L.vendant.special) || null;
    const marge = (sp && sp.marge != null) ? sp.marge : (reg.marge != null ? reg.marge : null);
    const prixReg = reg.prix != null ? reg.prix : (reg.parKg != null ? reg.parKg : null);
    const prixSp = sp ? (sp.prix != null ? sp.prix : sp.parKg) : null;
    const cout = L.cout ? (L.cout.caisse != null ? L.cout.caisse : L.cout.parKg) : null;
    const cand = { L, marge, prixReg, prixSpecial: prixSp, cout, special: !!sp, unite: (reg.parKg != null || (sp && sp.parKg != null)) ? 'kg' : 'unite' };
    if (!best) { best = cand; continue; }
    if (cand.special && !best.special) { best = cand; continue; }
    if (cand.special === best.special && (cand.marge ?? -999) > (best.marge ?? -999)) best = cand;
  }
  if (!best) return null;
  const rabais = (best.prixReg && best.prixSpecial) ? Math.round((1 - best.prixSpecial / best.prixReg) * 1000) / 10 : null;
  return best && { ...best, rabaisPct: rabais };
}

export function noteQuantite({ special, niveau }) {
  if (special && niveau === 3) return 'Commander pour environ 1 à 3 jours (zone fragile, idée générale). Le fournisseur ne réapprovisionne souvent plus.';
  if (special && niveau === 2) return 'Commander pour environ 3 à 6 jours (idée générale).';
  if (niveau === 1) return 'Safe à charger : se garde bien, environ une semaine ou plus (approximatif).';
  return 'Quantité habituelle (durée approximative).';
}

/**
 * Formule (transparente) :
 *   score = marge (points de %)
 *         + 20 si en spécial cette semaine
 *         + 15 si de saison au Québec ce mois-ci (calendrier Mangez Québec)
 *         + 8  si produit d'appel (banane, pomme, patate, oignon, carotte, tomate, laitue, orange, clémentine, raisin, citron)
 *   La périssabilité n'enlève pas de points : un gros spécial fragile peut être dans le top 5,
 *   avec une note « 2-3 jours » et des backups moins fragiles en dessous.
 */
export function scoreProposition({ marge, special, saison, appel }) {
  if (marge == null) return null;
  return Math.round((marge + (special ? 20 : 0) + (saison === true ? 15 : 0) + (appel ? 8 : 0)) * 10) / 10;
}

export function moisDe(iso) {
  if (!iso) return new Date().getMonth() + 1;
  const m = Number(String(iso).slice(5, 7));
  return (m >= 1 && m <= 12) ? m : new Date().getMonth() + 1;
}

export function proposer({ catalogue, ventes = [], perissabilite, saisonCal, grosVolume = null, dateEffective, maintenant = new Date() }) {
  const mois = moisDe(dateEffective || maintenant.toISOString());
  const parCmd = new Map((catalogue.lignes || []).map((L) => [L.cmd, L]));
  const nonClasses = [];
  const items = [];

  const source = ventes.length ? ventes : null;
  const deja = new Set();

  const pousser = (nom, cat, cmds, venteId, p, c, _id) => {
    const lignes = (cmds || []).map((cmd) => parCmd.get(cmd)).filter(Boolean);
    if (!lignes.length) return;
    if (!lignes.some(estProduitFrais)) return;
    const r = resumeLignes(lignes);
    if (!r || r.marge == null || r.cout == null || (r.prixReg == null && r.prixSpecial == null)) return;
    const peri = classerPerissabilite(nom, perissabilite);
    if (!peri.connu) nonClasses.push({ nom, cmd: cmds[0], cat });
    const sai = classerSaison(nom, saisonCal, mois);
    const appel = estProduitAppel(nom);
    const score = scoreProposition({ marge: r.marge, special: r.special, saison: sai.saison, appel });
    const catCode = lignes[0].categorie || '';
    const fam = classerGrosVolume(nom, catCode, cat, grosVolume);
    items.push({
      nom, cat, catCode, plu: p || lignes[0].plu || null, cup: c || lignes[0].cup || lignes[0].cupAlt || null,
      cmd: cmds[0], cmds, venteId: venteId || null, _id: _id || null,
      marge: r.marge, prixReg: r.prixReg, prixSpecial: r.prixSpecial, rabaisPct: r.rabaisPct, cout: r.cout, unite: r.unite,
      special: r.special, saison: sai.saison, saisonConnue: sai.connu, nomSaison: sai.nomCalendrier,
      appel, perissabilite: peri.niveau, periConnue: peri.connu, periMot: peri.mot, periEtiquette: peri.etiquette,
      familleVolume: fam, suggestion: !!(fam && !fam.sur),
      score, noteQte: noteQuantite({ special: r.special, niveau: peri.niveau }),
    });
  };

  if (source) {
    for (const v of source) {
      const id = (v.sobeys && v.sobeys.venteId) || v._id || v.n;
      if (deja.has(id)) continue;
      deja.add(id);
      pousser(v.n, v.cat, (v.sobeys && v.sobeys.cmd) || [], v.sobeys && v.sobeys.venteId, v.p, v.c, v._id);
    }
  } else {
    for (const L of catalogue.lignes || []) {
      if (L.interne) continue;
      const id = L.venteId || L.cmd;
      if (deja.has(id)) continue;
      deja.add(id);
      const cmds = (catalogue.lignes || []).filter((x) => (x.venteId || x.cmd) === id).map((x) => x.cmd);
      pousser(L.nomSobeys || L.nom, (catalogue.categories || []).find((c) => c.code === L.categorie)?.nom || L.categorie, cmds, L.venteId, L.plu, L.cup, null);
    }
  }

  const classés = items.slice().sort((a, b) => (b.score ?? -999) - (a.score ?? -999) || (b.marge ?? 0) - (a.marge ?? 0));
  const top5 = classés.slice(0, 5);
  const fragilesTop = top5.filter((x) => x.special && x.perissabilite === 3);
  const restants = classés.filter((x) => !top5.includes(x));
  const backups = restants.filter((x) => x.perissabilite <= 2).slice(0, 5).map((b) => {
    let note = null;
    if (fragilesTop.length) {
      const cible = fragilesTop.find((f) => f.cat && b.cat && f.cat === b.cat) || fragilesTop[0];
      note = `Alternative moins risquée à ${cible.nom}`;
    }
    return { ...b, noteBackup: note };
  });
  const top100 = items.slice().sort((a, b) => (b.marge ?? -999) - (a.marge ?? -999) || (b.score ?? 0) - (a.score ?? 0)).slice(0, 100);

  const familles = [...new Set(items.map((x) => x.cat).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
  return {
    mois,
    dateEffective: dateEffective || null,
    formule: "score = marge + 20 si spécial + 15 si saison (Mangez Québec) + 8 si produit d'appel. C'est le tri par défaut (« meilleures propositions »). Tu peux aussi trier par meilleure marge, plus gros rabais, ou plus gros volume (familles du fichier gros-volume.json en premier — pas de chiffres de ventes). Un filtre de durabilité (zones approximatives, fichier éditable) se combine avec n'importe quel tri : meilleure = se garde bien (≈ 1 sem.+), moindre = fragile (≈ 1-3 jours). La périssabilité n'enlève pas de points. La section « Gros spéciaux » est à part : elle ne dépend pas de la marge, elle prend les spéciaux des familles à gros volume, triés d'abord par profondeur du rabais (régulier → spécial), puis par marge.",
    top5, backups, top100, tous: items, familles,
    grosSpeciaux: listerGrosSpeciaux(items, { table: grosVolume }),
    compte: { admissibles: items.length, nonClasses: nonClasses.length, speciaux: items.filter((x) => x.special).length },
    nonClasses: nonClasses.sort((a, b) => a.nom.localeCompare(b.nom, 'fr')),
  };
}

export function listeSpeciaux({ catalogue, ventes = [] }) {
  const parCmd = new Map((catalogue.lignes || []).map((L) => [L.cmd, L]));
  const out = [];
  const src = ventes.length ? ventes : null;
  if (src) {
    for (const v of src) {
      const lignes = ((v.sobeys && v.sobeys.cmd) || []).map((c) => parCmd.get(c)).filter(Boolean);
      const r = resumeLignes(lignes);
      if (!r || !r.special) continue;
      out.push({ nom: v.n, cat: v.cat, plu: v.p, cmd: (v.sobeys.cmd || [])[0], marge: r.marge, prixReg: r.prixReg, prixSpecial: r.prixSpecial, rabaisPct: r.rabaisPct, cout: r.cout, venteId: v.sobeys.venteId, _id: v._id });
    }
  } else {
    for (const L of catalogue.lignes || []) {
      if (L.interne || !L.vendant || !L.vendant.special) continue;
      const r = resumeLignes([L]);
      if (!r || !r.special) continue;
      out.push({ nom: L.nom, cat: L.categorie, plu: L.plu, cmd: L.cmd, marge: r.marge, prixReg: r.prixReg, prixSpecial: r.prixSpecial, rabaisPct: r.rabaisPct, cout: r.cout, venteId: L.venteId });
    }
  }
  out.sort((a, b) => (b.rabaisPct ?? -1) - (a.rabaisPct ?? -1) || a.nom.localeCompare(b.nom, 'fr'));
  return out;
}


/** Famille à gros volume (petits fruits sûrs, autres en suggestion). Aucun chiffre de ventes. */
export function classerGrosVolume(nom, catCode, catNom, table) {
  if (!table) return null;
  const n = normTxt(nom);
  for (const ex of table.excluMots || []) {
    if (contientMot(n, ex)) return null;
  }
  let best = null;
  for (const f of table.familles || []) {
    const code = String(catCode || '');
    const nomCat = normTxt(catNom || '');
    const parCat = (f.categories || []).includes(code)
      || (f.nomsCategories || []).some((c) => normTxt(c) === nomCat && nomCat);
    let mot = null;
    for (const m of f.mots || []) {
      if (contientMot(n, m) && (!mot || normTxt(m).length > mot.length)) mot = normTxt(m);
    }
    if (!parCat && !mot) continue;
    if (f.exigerMot && !mot) continue;
    const cand = {
      id: f.id, nom: f.nom, sur: !!f.sur, suggestion: !f.sur || !!f.suggestion,
      note: f.note || '', mot, parCat,
    };
    const score = (cand.sur ? 100 : 0) + (parCat ? 20 : 0) + (mot ? mot.length : 0);
    if (!best || score > best._s) best = { ...cand, _s: score };
  }
  if (!best) return null;
  delete best._s;
  return best;
}

/**
 * Spéciaux des familles à gros volume.
 * Tri : rabais (régulier→spécial), puis marge. Indépendant du score. Pas de chiffres de ventes.
 */
export function listerGrosSpeciaux(items, { table = null } = {}) {
  const out = [];
  for (const it of items || []) {
    if (!it.special) continue;
    const fam = it.familleVolume || classerGrosVolume(it.nom, it.catCode, it.cat, table);
    if (!fam) continue;
    out.push({ ...it, familleVolume: fam, suggestion: !!(fam && !fam.sur) });
  }
  out.sort((a, b) => ((b.rabaisPct ?? -1) - (a.rabaisPct ?? -1))
    || ((b.marge ?? 0) - (a.marge ?? 0))
    || String(a.nom).localeCompare(String(b.nom), 'fr'));
  return out;
}

/** Rang pour le tri « plus gros volume » : familles sûres d'abord, puis suggestions, puis le reste. Pas de chiffres de ventes. */
export function rangVolume(it, table = null) {
  const fam = it && (it.familleVolume || classerGrosVolume(it.nom, it.catCode, it.cat, table));
  if (!fam) return 2;
  return fam.sur ? 0 : 1;
}

/**
 * Tri et filtres empilables pour l'onglet Propositions.
 * tri : 'score' (défaut, formule du top 5) | 'marge' | 'rabais' | 'volume'
 * durabilite : '' | 'meilleure' (zone 1) | 'moindre' (zone 3)
 */
export function trierEtFiltrerPropositions(items, { tri = 'score', durabilite = '', q = '', cat = '', specialSeul = false, tableVolume = null } = {}) {
  const qn = String(q || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  let L = (items || []).slice();
  if (durabilite === 'meilleure') L = L.filter((x) => Number(x.perissabilite) === 1);
  else if (durabilite === 'moindre') L = L.filter((x) => Number(x.perissabilite) === 3);
  if (specialSeul) L = L.filter((x) => x.special);
  if (cat) L = L.filter((x) => x.cat === cat);
  if (qn) L = L.filter((x) => String(x.nom || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(qn) || String(x.plu || '').includes(qn));
  const cmpNom = (a, b) => String(a.nom).localeCompare(String(b.nom), 'fr');
  if (tri === 'marge') L.sort((a, b) => (b.marge ?? -999) - (a.marge ?? -999) || (b.score ?? 0) - (a.score ?? 0) || cmpNom(a, b));
  else if (tri === 'rabais') L.sort((a, b) => (b.rabaisPct ?? -1) - (a.rabaisPct ?? -1) || (b.marge ?? 0) - (a.marge ?? 0) || cmpNom(a, b));
  else if (tri === 'volume') L.sort((a, b) => rangVolume(a, tableVolume) - rangVolume(b, tableVolume) || (b.rabaisPct ?? -1) - (a.rabaisPct ?? -1) || (b.marge ?? 0) - (a.marge ?? 0) || cmpNom(a, b));
  else L.sort((a, b) => (b.score ?? -999) - (a.score ?? -999) || (b.marge ?? 0) - (a.marge ?? 0) || cmpNom(a, b));
  return L;
}
