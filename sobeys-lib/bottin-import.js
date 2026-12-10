import { deciderPrixChanges } from './bottin-prix-changes.js';
// J3 — préparation d'un import : nouvelle base PLU (format plu_data.json), historique des disparus, notes par code.
// Pur JavaScript, sans dépendance : utilisé par l'app (navigateur) et par les tests Node.

const normNom = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\ufffd/g, '').replace(/[^a-z0-9]+/g, '');

/** Clés de code d'un produit (vue ventes), du plus fiable au moins fiable. */
export function clesProduit(p) {
  const k = [];
  if (p.p && String(p.p).trim()) k.push('plu:' + String(p.p).trim());
  const cups = (p.sobeys && p.sobeys.codes && p.sobeys.codes.length) ? p.sobeys.codes : (p.c ? [p.c] : []);
  for (const c of cups) if (c && !k.includes('cup:' + c)) k.push('cup:' + c);
  const cmds = (p.sobeys && p.sobeys.cmd) ? p.sobeys.cmd : (/^p_(\d+)$/.test(p._id || '') ? [p._id.slice(2)] : []);
  for (const c of cmds) if (!k.includes('cmd:' + c)) k.push('cmd:' + c);
  return k;
}
/** Clé principale (celle sous laquelle une nouvelle note est rangée). */
export const clePrincipale = (p) => clesProduit(p)[0] || ('id:' + p._id);

function uniqueId(base, used) { let id = base, n = 2; while (used.has(id)) id = base + '_' + n++; used.add(id); return id; }

/**
 * @param resultat   sortie de parseBottin (meta, catalogue, ventes, rapport)
 * @param ancienP    base PLU actuelle (tableau plu_data.json)
 * @param ancienCatalogue  sobeys/catalogue.json précédent (ou null)
 * @param notesStore sobeys/notes.json précédent (ou null)
 * @param histIndex  sobeys/historique/index.json précédent (ou null)
 */
export function preparerImport({ resultat, ancienP = [], ancienCatalogue = null, notesStore = null, histIndex = null, auteur = 'Inconnu', maintenant = new Date(), prixChangesExistant = null, memePdf = false, ancienMeta = null }) {
  const quand = maintenant.toISOString();
  const ventes = resultat.ventes;
  // ---- 1. appariement ancien -> nouveau
  const parCle = new Map();
  ventes.forEach((v, i) => { for (const k of clesProduit(v)) if (!parCle.has(k)) parCle.set(k, i); });
  const parNom = new Map(); ventes.forEach((v, i) => { const k = normNom(v.n); if (!parNom.has(k)) parNom.set(k, i); });
  const versNouveau = new Map(); // i nouveau -> [indices anciens]
  const disparusAnciens = [];
  ancienP.forEach((o, j) => {
    let i = null;
    for (const k of clesProduit(o)) if (parCle.has(k)) { i = parCle.get(k); break; }
    if (i == null && parNom.has(normNom(o.n))) i = parNom.get(normNom(o.n));
    if (i == null) { disparusAnciens.push(o); return; }
    if (!versNouveau.has(i)) versNouveau.set(i, []);
    versNouveau.get(i).push(j);
  });
  // ---- 2. nouvelle base
  const usedIds = new Set();
  const nouveauP = []; const nouveaux = []; const fusionnes = []; const changes = [];
  ventes.forEach((v, i) => {
    const anc = (versNouveau.get(i) || []).map((j) => ancienP[j]);
    anc.sort((a, b) => (normNom(b.n) === normNom(v.n)) - (normNom(a.n) === normNom(v.n)) || (!!b.photo) - (!!a.photo));
    const prim = anc[0];
    const item = { n: v.n, p: v.p, c: v.c, cat: v.cat, tags: [], notes: '', img: '', _id: null, sobeys: v.sobeys };
    if (prim) {
      item.tags = [...new Set(anc.flatMap((a) => a.tags || []))];
      item.img = prim.img || '';
      item._id = uniqueId(prim._id, usedIds);
      const ph = anc.find((a) => a.photo); if (ph) item.photo = JSON.parse(JSON.stringify(ph.photo));
      if (anc.some((a) => a.stock === 'utilise')) item.stock = 'utilise'; else if (prim.stock) item.stock = prim.stock;
      for (const a of anc.slice(1)) fusionnes.push({ ancienId: a._id, ancienNom: a.n, dans: item._id, nom: v.n, cles: clesProduit(a) });
      const ch = {};
      for (const f of ['n', 'p', 'c', 'cat']) if ((prim[f] || '') !== (item[f] || '')) ch[f] = [prim[f] || '', item[f] || ''];
      if (Object.keys(ch).length) changes.push({ _id: item._id, nom: v.n, ch });
    } else {
      // Produit revenu : réutiliser le _id (et le stock) de l'historique, sinon photos et notes se détachent.
      const ks = new Set(clesProduit(item));
      const ancienDisparu = ((histIndex && histIndex.disparusActifs) || []).find((d) => (d.cles || []).some((k) => ks.has(k)));
      if (ancienDisparu && ancienDisparu._id) {
        item._id = uniqueId(ancienDisparu._id, usedIds);
        if (ancienDisparu.stock) item.stock = ancienDisparu.stock;
      } else {
        item._id = uniqueId('p_' + v.sobeys.cmd[0], usedIds);
        nouveaux.push({ _id: item._id, nom: v.n, cles: clesProduit(item) });
      }
    }
    nouveauP.push(item);
  });
  // ---- 3. notes par code
  const store = { notes: JSON.parse(JSON.stringify((notesStore && notesStore.notes) || [])) };
  const parCleNote = new Map(store.notes.map((n) => [n.cle, n]));
  let migrees = 0;
  for (const o of ancienP) {
    const t = (o.notes || '').trim(); if (!t) continue;
    const ks = clesProduit(o); if (ks.some((k) => parCleNote.has(k) && parCleNote.get(k).texte === t)) continue;
    const cle = ks[0] || ('id:' + o._id);
    const n = { cle, texte: t, auteur: 'migration', creeLe: quand, modifieLe: quand, etat: 'active' };
    if (parCleNote.has(cle)) Object.assign(parCleNote.get(cle), { texte: t, modifieLe: quand });
    else { store.notes.push(n); parCleNote.set(cle, n); }
    migrees++;
  }
  const notesAttachees = new Set();
  for (const item of nouveauP) {
    const ks = clesProduit(item);
    const txt = [];
    for (const k of ks) { const n = parCleNote.get(k); if (n && n.texte && !txt.includes(n.texte)) { txt.push(n.texte); notesAttachees.add(n); } }
    item.notes = txt.join(' · ');
  }
  let orphelines = 0;
  for (const n of store.notes) { const e = notesAttachees.has(n) ? 'active' : 'orpheline'; if (e === 'orpheline') orphelines++; n.etat = e; }
  // ---- 4. historique
  const importId = resultat.meta.importId;
  const cataAncien = ancienCatalogue ? new Map(ancienCatalogue.lignes.map((L) => [L.cmd, L])) : null;
  const lignesChangees = []; const lignesNouvelles = []; const lignesDisparues = [];
  if (cataAncien) {
    const pv = (p) => (p ? (p.prix != null ? p.prix : p.parKg) : null);
    const cataNouveau = new Map(resultat.catalogue.lignes.map((L) => [L.cmd, L]));
    for (const L of resultat.catalogue.lignes) {
      const A = cataAncien.get(L.cmd);
      if (!A) { lignesNouvelles.push({ cmd: L.cmd, nom: L.nomSobeys }); continue; }
      const ch = {};
      const cmp = { nom: [A.nomSobeys, L.nomSobeys], format: [A.format.brut, L.format.brut], cout: [A.cout.caisse, L.cout.caisse], coutParKg: [A.cout.parKg, L.cout.parKg],
        regulier: [pv(A.vendant.regulier), pv(L.vendant.regulier)], special: [pv(A.vendant.special), pv(L.vendant.special)], plu: [A.plu, L.plu], cup: [A.cup, L.cup] };
      for (const [k, [a, b]] of Object.entries(cmp)) if ((a ?? null) !== (b ?? null)) ch[k] = [a ?? null, b ?? null];
      if (Object.keys(ch).length) lignesChangees.push({ cmd: L.cmd, nom: L.nomSobeys, ch });
    }
    for (const A of ancienCatalogue.lignes) if (!cataNouveau.has(A.cmd))
      lignesDisparues.push({ cmd: A.cmd, nom: A.nomSobeys, plu: A.plu, cup: A.cup, dernierCout: A.cout.caisse, dernierVendant: pv(A.vendant.regulier) });
  }
  const notesDe = (o) => clesProduit(o).map((k) => parCleNote.get(k)).filter(Boolean).map((n) => n.texte);
  const disparus = disparusAnciens.map((o) => ({ _id: o._id, nom: o.n, plu: o.p || null, cup: o.c || null, cat: o.cat || null, cles: clesProduit(o),
    photo: o.photo ? o.photo.path : null, stock: o.stock || null, notes: notesDe(o) }));
  const ancienIndex = histIndex || { imports: [], disparusActifs: [] };
  const clesNouvelles = new Set(nouveauP.flatMap(clesProduit));
  const revenus = ancienIndex.disparusActifs.filter((d) => d.cles.some((k) => clesNouvelles.has(k)));
  const restants = ancienIndex.disparusActifs.filter((d) => !d.cles.some((k) => clesNouvelles.has(k)));
  const dateFichier = (resultat.meta.dateEffective || quand.slice(0, 10));
  const fichier = `${dateFichier}-${String(importId).replace(/[^0-9A-Za-z-]/g, '')}.json`;
  const historique = {
    importId, dateEffective: resultat.meta.dateEffective, importeLe: quand, importePar: auteur,
    remplace: ancienIndex.imports.length ? ancienIndex.imports[ancienIndex.imports.length - 1].importId : null,
    disparus, fusionnes, nouveaux, revenus, changes, lignesNouvelles, lignesDisparues, lignesChangees,
  };
  const resume = {
    produitsAvant: ancienP.length, produitsApres: nouveauP.length, nouveaux: nouveaux.length, disparus: disparus.length,
    fusionnes: fusionnes.length, revenus: revenus.length, modifies: changes.length,
    lignesNouvelles: lignesNouvelles.length, lignesDisparues: lignesDisparues.length, lignesChangees: lignesChangees.length,
    prixChanges: lignesChangees.filter((l) => l.ch.regulier).length,
    notesMigrees: migrees, notesActives: store.notes.length - orphelines, notesOrphelines: orphelines,
    photosGardees: nouveauP.filter((p) => p.photo).length, photosAvant: ancienP.filter((p) => p.photo).length,
    comparaisonPrix: !!cataAncien,
  };
  historique.resume = resume;
  const index = {
    imports: [...ancienIndex.imports, { importId, dateEffective: resultat.meta.dateEffective, importeLe: quand, importePar: auteur, fichier, resume }],
    disparusActifs: [...restants, ...disparus.map((d) => ({ ...d, depuis: resultat.meta.dateEffective, importId }))],
  };
  const meta = { ...resultat.meta, importePar: auteur, importeLe: quand, resume,
    // pour la synchro des autres téléphones : ces _id ne doivent pas être « ressuscités »
    retiresIds: [...disparus.map((d) => d._id), ...fusionnes.map((f) => f.ancienId)] };
  const prixChanges = deciderPrixChanges({
    nouveauMeta: resultat.meta, ancienMeta, ancienCatalogue,
    nouveauCatalogue: resultat.catalogue, nouveauP,
    existant: prixChangesExistant, memePdf, importeLe: quand,
  });
  return { nouveauP, notes: store, historique, historiqueFichier: 'sobeys/historique/' + fichier, index, meta, resume, prixChanges };

}

/** Met à jour le magasin de notes à partir du champ « notes » des fiches (après une modification dans l'app). */
export function majNotesDepuisP(store, P, auteur = 'Inconnu', maintenant = new Date()) {
  const quand = maintenant.toISOString();
  const s = { notes: JSON.parse(JSON.stringify((store && store.notes) || [])) };
  const parCle = new Map(s.notes.map((n) => [n.cle, n]));
  let n = 0;
  for (const p of P) {
    const ks = clesProduit(p);
    const existantes = ks.map((k) => parCle.get(k)).filter(Boolean);
    const avant = [...new Set(existantes.map((e) => e.texte))].join(' · ');
    const apres = (p.notes || '').trim();
    if (avant === apres) continue;
    const retirer = (e) => { s.notes = s.notes.filter((x) => x !== e); parCle.delete(e.cle); };
    if (!apres) { existantes.forEach(retirer); n++; continue; }
    const e = existantes[0];
    if (e) { Object.assign(e, { texte: apres, auteur, modifieLe: quand, etat: 'active' }); existantes.slice(1).forEach(retirer); }
    else { const ne = { cle: ks[0] || ('id:' + p._id), texte: apres, auteur, creeLe: quand, modifieLe: quand, etat: 'active' }; s.notes.push(ne); parCle.set(ne.cle, ne); }
    n++;
  }
  return { store: s, changees: n };
}
