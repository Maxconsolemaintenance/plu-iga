// Comparaison des prix entre deux bottins (coûtant, vendant régulier, vendant spécial, marge).
// Une entrée = une ligne de commande (# cmd) déjà présente dans les deux catalogues.
// Les produits nouveaux ou disparus ne sont pas des « prix changés ».

const pv = (p) => (p ? (p.prix != null ? p.prix : p.parKg) : null);

export function valeurPrix(p) { return pv(p); }

export function ecartPrix(avant, apres) {
  if (avant == null && apres == null) return null;
  if (avant == null || apres == null) {
    return { avant, apres, ecart: apres == null ? null : apres, pct: null };
  }
  const ecart = apres - avant;
  const pct = avant !== 0 ? Math.round((ecart / avant) * 1000) / 10 : null;
  return { avant, apres, ecart, pct };
}

function aChange(av, ap) { return (av ?? null) !== (ap ?? null); }

function nomCategorie(catalogue, code) {
  const c = (catalogue.categories || []).find((x) => x.code === code);
  return (c && c.nom) || code || '';
}

function badgeSpecial(av, ap) {
  const a = pv(av) != null, b = pv(ap) != null;
  if (!a && b) return 'nouveau-special';
  if (a && !b) return 'special-termine';
  return null;
}

/** Construit la liste des lignes dont le vendant régulier a changé par rapport au bottin précédent. Les spéciaux restent dans l'onglet Spéciaux ; un changement de coûtant ou de spécial seul n'apparaît pas ici. */
export function listerPrixChanges({ ancienCatalogue, nouveauCatalogue, nouveauP = [], dateEffective = null, dateEffectiveAvant = null, importId = null, pdfSha256 = null, importIdAvant = null, pdfSha256Avant = null, importeLe = null }) {
  const parCmdVente = new Map();
  for (const p of nouveauP) {
    for (const c of (p.sobeys && p.sobeys.cmd) || []) parCmdVente.set(String(c), p);
  }
  const ancien = new Map((ancienCatalogue.lignes || []).map((L) => [String(L.cmd), L]));
  const lignes = [];
  for (const L of nouveauCatalogue.lignes || []) {
    const A = ancien.get(String(L.cmd));
    if (!A) continue; // nouveau : pas un prix changé
    const cout = aChange(A.cout && A.cout.caisse, L.cout && L.cout.caisse) ? ecartPrix(A.cout && A.cout.caisse, L.cout && L.cout.caisse) : null;
    const regulier = aChange(pv(A.vendant && A.vendant.regulier), pv(L.vendant && L.vendant.regulier))
      ? { ...ecartPrix(pv(A.vendant && A.vendant.regulier), pv(L.vendant && L.vendant.regulier)), unite: (L.vendant && L.vendant.regulier && L.vendant.regulier.prix == null && L.vendant.regulier.parKg != null) || (A.vendant && A.vendant.regulier && A.vendant.regulier.prix == null && A.vendant.regulier.parKg != null) ? 'kg' : 'unite' }
      : null;
    const special = aChange(pv(A.vendant && A.vendant.special), pv(L.vendant && L.vendant.special))
      ? { ...ecartPrix(pv(A.vendant && A.vendant.special), pv(L.vendant && L.vendant.special)), unite: (L.vendant && L.vendant.special && L.vendant.special.prix == null && L.vendant.special.parKg != null) || (A.vendant && A.vendant.special && A.vendant.special.prix == null && A.vendant.special.parKg != null) ? 'kg' : 'unite' }
      : null;
    if (!regulier) continue; // onglet Prix changés : seulement le vendant régulier
    const margeAv = (A.vendant && ((A.vendant.special && A.vendant.special.marge) ?? (A.vendant.regulier && A.vendant.regulier.marge))) ?? null;
    const margeAp = (L.vendant && ((L.vendant.special && L.vendant.special.marge) ?? (L.vendant.regulier && L.vendant.regulier.marge))) ?? null;
    const margeReg = {
      avant: A.vendant && A.vendant.regulier ? A.vendant.regulier.marge ?? null : null,
      apres: L.vendant && L.vendant.regulier ? L.vendant.regulier.marge ?? null : null,
    };
    const margeSpe = {
      avant: A.vendant && A.vendant.special ? A.vendant.special.marge ?? null : null,
      apres: L.vendant && L.vendant.special ? L.vendant.special.marge ?? null : null,
    };
    const badge = badgeSpecial(A.vendant && A.vendant.special, L.vendant && L.vendant.special);
    const prod = parCmdVente.get(String(L.cmd));
    const ecarts = [cout, regulier, special].filter(Boolean).map((e) => Math.abs(e.ecart || 0));
    const maxAbs = ecarts.length ? Math.max(...ecarts) : 0;
    const pcts = [cout, regulier, special].filter((e) => e && e.pct != null).map((e) => Math.abs(e.pct));
    const maxPct = pcts.length ? Math.max(...pcts) : (badge ? 100 : 0);
    lignes.push({
      cmd: String(L.cmd),
      nom: L.nomSobeys || L.nom || (prod && prod.n) || '',
      plu: L.plu || (prod && prod.p) || null,
      cup: L.cup || L.cupAlt || (prod && prod.c) || null,
      cat: nomCategorie(nouveauCatalogue, L.categorie),
      catCode: L.categorie || '',
      format: (L.format && L.format.brut) || '',
      venteId: L.venteId || (prod && prod.sobeys && prod.sobeys.venteId) || null,
      _id: (prod && prod._id) || null,
      cout, regulier, special: null,
      marge: (margeReg.avant != null || margeReg.apres != null) ? { avant: margeReg.avant, apres: margeReg.apres, ecart: (margeReg.avant != null && margeReg.apres != null) ? Math.round((margeReg.apres - margeReg.avant) * 100) / 100 : null } : null,
      margeRegulier: margeReg, margeSpecial: { avant: null, apres: null },
      badge: null,
      maxAbs: Math.abs((regulier && regulier.ecart) || 0),
      maxPct: (regulier && regulier.pct != null) ? Math.abs(regulier.pct) : 0,
    });
    lignes[lignes.length - 1].signature = signatureLigne(lignes[lignes.length - 1], dateEffective);
  }
  lignes.sort((a, b) => (b.maxAbs - a.maxAbs) || (b.maxPct - a.maxPct) || a.nom.localeCompare(b.nom, 'fr'));
  const compte = compterTypes(lignes);
  return {
    dateEffective: dateEffective || null,
    dateEffectiveAvant: dateEffectiveAvant || null,
    importId: importId || null,
    pdfSha256: pdfSha256 || null,
    compareA: { dateEffective: dateEffectiveAvant || null, importId: importIdAvant || null, pdfSha256: pdfSha256Avant || null },
    importeLe: importeLe || null,
    lignes, compte, faits: {}, vide: false, raison: 'compare',
  };
}

export function signatureLigne(L, dateEffective) {
  const part = (e) => (e ? `${e.avant ?? ''}>${e.apres ?? ''}` : '');
  return `${dateEffective || ''}|${L.cmd}|c:${part(L.cout)}|r:${part(L.regulier)}|s:${part(L.special)}`;
}

export function estFait(L, faits, dateEffective) {
  if (!faits) return false;
  const cle = L.signature || signatureLigne(L, dateEffective);
  const e = faits[cle] || faits[L.cmd];
  if (!e) return false;
  if (e.fait === false) return false;
  return true;
}

export function compterTypes(lignes) {
  const c = { total: lignes.length, cout: 0, regulier: 0, special: 0, nouveauSpecial: 0, specialTermine: 0, hausseCout: 0, baisseCout: 0, hausseVendant: 0, baisseVendant: 0 };
  for (const L of lignes) {
    if (L.cout) { c.cout++; if (L.cout.ecart > 0) c.hausseCout++; else if (L.cout.ecart < 0) c.baisseCout++; }
    if (L.regulier) c.regulier++;
    if (L.special) c.special++;
    if (L.badge === 'nouveau-special') c.nouveauSpecial++;
    if (L.badge === 'special-termine') c.specialTermine++;
    const vend = [L.regulier, L.special].filter((e) => e && e.ecart != null);
    if (vend.some((e) => e.ecart > 0)) c.hausseVendant++;
    if (vend.some((e) => e.ecart < 0)) c.baisseVendant++;
  }
  return c;
}

export function storeVide({ dateEffective = null, importId = null, pdfSha256 = null, importeLe = null, raison = 'premier' } = {}) {
  return { dateEffective, dateEffectiveAvant: null, importId, pdfSha256, compareA: { dateEffective: null, importId: null, pdfSha256: null }, importeLe, lignes: [], compte: compterTypes([]), faits: {}, vide: true, raison };
}

/**
 * Décide si on remplace le fichier des prix changés, ou si on garde l'existant
 * (même bottin relancé, ou bottin plus ancien que la base déjà comparée).
 */
export function deciderPrixChanges({ nouveauMeta, ancienMeta = null, ancienCatalogue = null, nouveauCatalogue = null, nouveauP = [], existant = null, memePdf = false, importeLe = null }) {
  const dateN = nouveauMeta && nouveauMeta.dateEffective;
  const dateA = (ancienMeta && ancienMeta.dateEffective) || (existant && existant.dateEffective) || null;
  if (memePdf || (existant && nouveauMeta && existant.importId && existant.importId === nouveauMeta.importId)) {
    return { ...(existant || storeVide({ dateEffective: dateN, importId: nouveauMeta && nouveauMeta.importId, raison: 'meme-bottin' })), garde: true, raison: 'meme-bottin' };
  }
  if (existant && !existant.vide && dateN && existant.dateEffective && dateN < existant.dateEffective) {
    return { ...existant, garde: true, raison: 'plus-ancien' };
  }
  if (existant && !existant.vide && dateN && dateA && dateN < dateA) {
    return { ...existant, garde: true, raison: 'plus-ancien' };
  }
  if (!ancienCatalogue) return storeVide({ dateEffective: dateN, importId: nouveauMeta && nouveauMeta.importId, pdfSha256: nouveauMeta && nouveauMeta.pdfSha256, importeLe, raison: 'premier' });
  return listerPrixChanges({
    ancienCatalogue, nouveauCatalogue, nouveauP,
    dateEffective: dateN,
    dateEffectiveAvant: (ancienMeta && ancienMeta.dateEffective) || null,
    importId: nouveauMeta && nouveauMeta.importId,
    pdfSha256: nouveauMeta && nouveauMeta.pdfSha256,
    importIdAvant: ancienMeta && ancienMeta.importId,
    pdfSha256Avant: ancienMeta && ancienMeta.pdfSha256,
    importeLe,
  });
}

export function fusionnerFaits(base, apport) {
  const out = { ...((base && (base.faits || base.vus)) || {}) };
  for (const [k, v] of Object.entries((apport && (apport.faits || apport.vus)) || {})) {
    if (!v) continue;
    if (!out[k]) { out[k] = v; continue; }
    const t = (x) => x.faitLe || x.vuLe || '';
    if (t(v) >= t(out[k])) out[k] = v;
  }
  return { faits: out };
}
export const fusionnerVus = fusionnerFaits;

export function filtrerPrixChanges(lignes, { type = '', sens = '', cat = '', seuil = 0, q = '', faits = {}, vus = {}, vue = 'tous', dateEffective = null } = {}) {
  const nq = String(q || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const chiffres = String(q || '').replace(/\D+/g, '');
  const mapFaits = (faits && Object.keys(faits).length) ? faits : (vus || {});
  return (lignes || []).filter((L) => L && L.regulier).filter((L) => {
    const fait = estFait(L, mapFaits, dateEffective);
    if ((vue === 'afaire' || vue === 'atraiter') && fait) return false;
    if ((vue === 'faits' || vue === 'vus') && !fait) return false;
    if (cat && L.cat !== cat && L.catCode !== cat) return false;
    const champs = [L.regulier];
    const actifs = champs.filter(Boolean);
    if (!actifs.length) return false;
    if (seuil > 0) {
      const okSeuil = actifs.some((e) => e.pct != null && Math.abs(e.pct) >= seuil) || (L.badge && (!type || type === 'special') && !actifs.some((e) => e.pct != null));
      if (!okSeuil) return false;
    }
    if (sens === 'hausse' && !actifs.some((e) => e && e.ecart > 0) && !(L.badge === 'nouveau-special' && (!type || type === 'special'))) return false;
    if (sens === 'baisse' && !actifs.some((e) => e && e.ecart < 0) && !(L.badge === 'special-termine' && (!type || type === 'special'))) return false;
    if (nq) {
      const nom = (L.nom || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const codes = [L.plu, L.cup, L.cmd, L.format].filter(Boolean).join(' ');
      if (!nom.includes(nq) && !codes.toLowerCase().includes(nq) && !(chiffres && codes.replace(/\D+/g, '').includes(chiffres))) return false;
    }
    return true;
  });
}

export function plusGrandsEcarts(lignes, champ, n = 5) {
  const L = lignes.filter((x) => x[champ] && x[champ].ecart != null).slice();
  const hausses = L.filter((x) => x[champ].ecart > 0).sort((a, b) => b[champ].ecart - a[champ].ecart).slice(0, n);
  const baisses = L.filter((x) => x[champ].ecart < 0).sort((a, b) => a[champ].ecart - b[champ].ecart).slice(0, n);
  return { hausses, baisses };
}

export function trierFaits(lignes, faits, dateEffective) {
  const a = [], b = [];
  for (const L of lignes) (estFait(L, faits, dateEffective) ? b : a).push(L);
  return a.concat(b);
}
