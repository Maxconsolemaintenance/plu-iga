// Lecteur du BOTTIN DE COMMANDE Sobeys — cœur partagé (navigateur et Node). J2.
// Entrée : pages = [{n, w, h, words:[{x, y, x2, t}]}] avec y = 0 en haut (même repère que pdftotext -bbox).
// Logique identique à parseur/parse_bottin.py (J1).

const FFFD = '\ufffd';
const r2 = (v) => Math.round(v * 100) / 100;
const r1 = (v) => Math.round(v * 10) / 10;
const fx = (v, d) => v.toFixed(d);

// Type de vente d'une ligne : 'vrac' (vendu à l'unité ou au poids avec le PLU) ou 'emballe' (emballage avec son propre CUP/UPC).
// 'ambigu' = indices contradictoires (🟠) ; 'affiche' = le code montré en 2e sur la fiche.
const RE_PLU_CUP = /^02-(\d{5})-00000$/;
const RE_TAILLE = /(?<![\d/.])\d+(?:[.,]\d+)?\s?(?:LBS?|G|KG|OZ|ML|L)\b/i;
const RE_MOT_EMB = /\b(?:SAC|SACS|CASSEAU|CASSEAUX|BOITE|BTE|BOX|CAISSE|CLAM|CLAMSHELL|FILET|PQT|PAQUET|BARQUETTE|PANIER|POT|COMP|EMBALL\w*|PINTE|CHOP|CHOPINE|BOUQUET)\b/i;
const GRAMMES = { KG: 1000, G: 1, LB: 453.6, LBS: 453.6, OZ: 28.35, ML: 1, L: 1000 };
export function classerVente(L) {
  const codes = [L.cup, L.cupAlt].filter(Boolean);
  const pluCups = codes.filter((c) => RE_PLU_CUP.test(c)), upcs = codes.filter((c) => !RE_PLU_CUP.test(c));
  const plu = L.plu || (pluCups.length ? String(Number(RE_PLU_CUP.exec(pluCups[0])[1])) : null);
  const reg = (L.vendant && L.vendant.regulier) || {};
  const auPoids = reg.parKg != null || reg.parLb != null;
  const f = L.format || {}, u = String(f.unite || '').toUpperCase(), q = f.qteParCaisse || 0, t = f.taille;
  const g = t == null ? null : t * (GRAMMES[u] || 0);
  const embT = RE_TAILLE.test(L.nom || '') || (q > 1 && g > 0 && g <= 5000) || (u === 'UN' && t > 1);
  const embM = RE_MOT_EMB.test(L.nom || '');
  const vracF = (u === 'UN' && !(t > 1)) || (u === 'KG' && q <= 1) || !!f.auKg;
  let type, raison;
  if (!plu && !upcs.length) [type, raison] = [null, 'ni PLU ni CUP'];
  else if (plu && !upcs.length) [type, raison] = (embT || embM) && !auPoids && !vracF ? ['ambigu', "PLU seul mais nom ou format d'emballage"] : ['vrac', 'PLU seul'];
  else if (!plu) [type, raison] = ['emballe', 'CUP seul'];
  else if (embT && !auPoids) [type, raison] = ['emballe', "PLU et CUP, taille d'emballage"];
  else if (embM) [type, raison] = ['ambigu', "PLU et CUP, mot d'emballage mais vendu à l'unité ou au poids"];
  else if (auPoids || vracF) [type, raison] = ['vrac', "PLU et CUP, vendu à l'unité ou au poids"];
  else [type, raison] = ['ambigu', 'PLU et CUP sans indice'];
  const affiche = type === 'ambigu' ? (plu && (auPoids || vracF || !upcs.length) ? 'vrac' : 'emballe') : type;
  return { type, raison, affiche, plu, pluCup: pluCups[0] || null, upc: upcs[0] || null };
}

export function luhnOk(digits) {
  let t = 0; const body = digits.slice(0, -1).split('').reverse();
  body.forEach((ch, i) => { let v = +ch; if (i % 2 === 0) { v *= 2; if (v > 9) v -= 9; } t += v; });
  return (10 - (t % 10)) % 10 === +digits.slice(-1);
}
const cents = (s) => Math.round(parseFloat(s.replace(/,/g, '')) * 100);
function parsePrix(s) {
  if (s == null) return null;
  s = s.replace(/^\$/, '');
  if (s.includes('/')) { const [a, b] = s.split('/'); return { prix: null, parKg: cents(a), parLb: cents(b) }; }
  return { prix: cents(s), parKg: null, parLb: null };
}
const UNITS = { K: 'KG', KG: 'KG', G: 'G', GR: 'G', ML: 'ML', M: 'ML', L: 'L', UN: 'UN', U: 'UN', EA: 'UN', LB: 'LB', LBS: 'LB' };
const NUM = String.raw`\d+(?:[.,]\d+)?`;
const FMT_RE = new RegExp(
  '(' +
  String.raw`(?:\d+\s?X\s?)?(?:` + NUM + String.raw`\s?KG|\d+[.,]\d+)\s?/\s?1\s?KG` +
  String.raw`|\d+(?:-\d+)?\s?[/X]\s?\d+\s?[/X]\s?` + NUM + String.raw`\s?(?:KG|K|GR|G|ML|M|L|UN|U|EA)?` +
  String.raw`|\d+(?:-\d+)?\s?[/X]\s?` + NUM + String.raw`\s?(?:KG|K|GR|G|ML|M|L|UN|U|EA)?` +
  '|' + NUM + String.raw`\s?(?:KG|GR|G|ML|L|UN)` +
  String.raw`)\s*$`, 'i');
const full = (re, s) => { const m = new RegExp('^(?:' + re + ')$').exec(s); return m; };

export function parseFormat(name) {
  const m = FMT_RE.exec(name); const start = m ? m.index : -1;  // 1re position, comme re.search en Python
  const res = { brut: null, qteParCaisse: null, sousUnites: null, taille: null, unite: null, auKg: false };
  if (!m) return [name.trim(), res];
  const brut = m[1].trim();
  const nom = name.slice(0, start).replace(/[ -]+$/, '');
  res.brut = brut;
  const f = brut.toUpperCase().replace(/\s+/g, '').replace(/,/g, '.');
  let mm = full(String.raw`(?:(\d+)X)?(` + NUM + String.raw`KG|\d+\.\d+)/1KG`, f);
  if (mm) { Object.assign(res, { qteParCaisse: mm[1] ? +mm[1] : 1, taille: parseFloat(mm[2].replace('KG', '')), unite: 'KG', auKg: true }); return [nom, res]; }
  mm = full(String.raw`(\d+(?:-\d+)?)([/X])(\d+)([/X])(` + NUM + String.raw`)([A-Z]*)`, f);
  if (mm) {
    const q = mm[1];
    Object.assign(res, { qteParCaisse: q.includes('-') ? null : +q, sousUnites: +mm[3], taille: parseFloat(mm[5]), unite: UNITS[mm[6]] ?? null });
    if (q.includes('-')) res.calibre = q;
    return [nom, res];
  }
  mm = full(String.raw`(\d+(?:-\d+)?)[/X](` + NUM + String.raw`)([A-Z]*)`, f);
  if (mm) {
    const q = mm[1];
    Object.assign(res, { qteParCaisse: q.includes('-') ? null : +q, taille: parseFloat(mm[2]), unite: UNITS[mm[3]] ?? null });
    if (q.includes('-')) res.calibre = q;
    return [nom, res];
  }
  mm = full('(' + NUM + ')([A-Z]+)', f);
  if (mm) { Object.assign(res, { taille: parseFloat(mm[1]), unite: UNITS[mm[2]] ?? null }); return [nom, res]; }
  return [nom, res];
}

const isAlpha = (c) => /\p{L}/u.test(c);
const isLower = (c) => isAlpha(c) && c === c.toLowerCase() && c !== c.toUpperCase();
export function repareAccents(s) {
  if (!s.includes(FFFD)) return s;
  const a = [...s]; let out = '';
  a.forEach((ch, i) => {
    if (ch !== FFFD) { out += ch; return; }
    const prev = i > 0 ? a[i - 1] : ' ', nxt = i + 1 < a.length ? a[i + 1] : ' ';
    if (!isAlpha(prev) && !isAlpha(nxt)) { out += 'À'; return; }
    out += (isLower(prev) || isLower(nxt)) ? 'é' : 'É';
  });
  return out;
}
function tailleKg(f) {
  if (f.taille == null) return null;
  return f.unite === 'KG' ? f.taille : f.unite === 'G' ? f.taille / 1000 : f.unite === 'LB' ? f.taille / 2.20462 : null;
}

function isoLocal(d) {
  const off = -d.getTimezoneOffset(), sg = off >= 0 ? '+' : '-', p = (x) => String(Math.floor(Math.abs(x))).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${sg}${p(off / 60)}:${p(off % 60)}`;
}

export function parseBottin({ pages, gabarit: G, pdfSha256 = null, lecteur = 'bottin-core.mjs (J2)', maintenant = new Date() }) {
  const TYPES = Object.fromEntries(Object.entries(G.types).map(([k, v]) => [k, new RegExp(v)]));
  const items = [];
  const add = (niveau, code, message, o = {}) => items.push({ niveau, code, message, page: o.page ?? null, cmd: o.cmd ?? null, nom: o.nom ?? null });

  function pageSansTableau(page) {
    const mots = page.words.map((w) => w.t).join(' ');
    const aDoc = mots.includes(G.identification.titre) || G.identification.motsPage1.some((m) => mots.includes(m.replace(/:$/, '')));
    const aProduit = /<\d+>/.test(mots) || mots.includes('Categorie:');
    const aTableau = Object.values(G.entete.ancres).some((mot) => mots.includes(mot));
    return aDoc && !aProduit && !aTableau;
  }
  function columns(page) {
    const hdr = page.words.filter((w) => w.y < G.entete.basMaxY);
    const anc = {}, manquants = [];
    for (const [key, mot] of Object.entries(G.entete.ancres)) {
      const c = hdr.filter((w) => w.t === mot).map((w) => w.x);
      if (!c.length) manquants.push(mot); else anc[key] = Math.min(...c);
    }
    if (manquants.length) {
      if (pageSansTableau(page)) { add('info', 'page_vide', `Page ${page.n} sans tableau ni produit (page finale vide) — ignorée, ça ne bloque pas.`, { page: page.n }); return null; }
      add('rouge', 'entete_absente', `En-tête « ${manquants[0]} » introuvable`, { page: page.n }); return null;
    }
    const cols = {};
    for (const [k, c] of Object.entries(G.entete.colonnes)) cols[k] = [anc[c.de] + c.decalDe, anc[c.a] + c.decalA];
    cols._fin = anc[G.entete.ignorerADroiteDe] - 2;
    return cols;
  }
  const colof = (x, cols) => { for (const [k, [a, b]] of Object.entries(cols)) if (k !== '_fin' && a <= x && x < b) return k; return null; };

  const state = { cats: [], cat: null, catOrdre: 0 };
  function parsePage(page) {
    const cols = columns(page); if (!cols) return [];
    const tol = G.lignes.toleranceMemeLigne;
    const body = page.words.filter((w) => w.y >= G.entete.basMaxY && w.x < cols._fin);
    const [dx0, dx1] = G.lignes.descriptionX;
    const starts = [...new Set(body.filter((w) => dx0 <= w.x && w.x < dx1).map((w) => r2(w.y)))].sort((a, b) => a - b);
    const rows = [];
    for (const y of starts) { if (rows.length && y - rows[rows.length - 1] < tol) continue; rows.push(y); }
    const used = new Set(); const events = [];
    for (const y of rows) {
      let line = body.filter((w) => Math.abs(w.y - y) < tol && w.x < cols.num[0]).sort((a, b) => a.x - b.x);
      if (line.length && line[0].t === G.lignes.categorie.mot) {
        line = body.filter((w) => Math.abs(w.y - y) < tol).sort((a, b) => a.x - b.x);
        const cre = new RegExp(G.lignes.categorie.codeRegex);
        const code = (line.find((w) => cre.test(w.t)) || {}).t ?? null;
        const nom = line.slice(1).filter((w) => w.t !== code).map((w) => w.t).join(' ');
        line.forEach((w) => used.add(w));
        events.push([y, 'cat', { code, nom }]);
      } else events.push([y, 'desc', line]);
    }
    const out = [];
    const [bx0, bx1] = G.lignes.codeBarreCommande.x; const bre = new RegExp(G.lignes.codeBarreCommande.regex);
    const nbBarcodes = body.filter((w) => bx0 <= w.x && w.x < bx1 && bre.test(w.t)).length;
    events.forEach(([y, kind, data], i) => {
      if (kind === 'cat') {
        if ((state.cat || {}).code !== data.code) { state.catOrdre += 1; state.cats.push({ code: data.code, nom: data.nom, ordre: state.catOrdre }); }
        state.cat = data; return;
      }
      const ny = i + 1 < events.length ? events[i + 1][0] : 1e9;
      const blk = body.filter((w) => y - 3 <= w.y && w.y < ny - 3 && !used.has(w));
      const descWords = blk.filter((w) => Math.abs(w.y - y) < tol && w.x < cols.num[0] && !(bx0 <= w.x && w.x < bx1 && bre.test(w.t)));
      descWords.forEach((w) => used.add(w));
      const wrap = blk.filter((w) => !used.has(w) && w.x < cols.num[0] && !bre.test(w.t));
      const rec = { page: page.n, categorie: state.cat ? state.cat.code : null, y: r1(y) };
      let nomSobeys = [...descWords].sort((a, b) => a.x - b.x).map((w) => w.t).join(' ');
      if (wrap.length) {
        nomSobeys += ' ' + [...wrap].sort((a, b) => Math.round(a.y) - Math.round(b.y) || a.x - b.x).map((w) => w.t).join(' ');
        wrap.forEach((w) => used.add(w));
        add('orange', 'texte_replie', "Description sur plus d'une ligne (recollée)", { page: page.n, nom: nomSobeys });
      }
      rec.nomSobeys = nomSobeys.normalize('NFC');
      const bcs = blk.filter((w) => bx0 <= w.x && w.x < bx1 && bre.test(w.t));
      bcs.forEach((w) => used.add(w));
      rec.codeBarreCmd = bcs.length ? bre.exec(bcs[0].t)[1] : null;
      if (bcs.length > 1) add('rouge', 'plusieurs_codes_barres', 'Plus d’un code-barres de commande dans le bloc', { page: page.n, nom: nomSobeys });
      const vals = {};
      for (const [fname, f] of Object.entries(G.champs)) {
        const [a, b] = G.rangees[f.rangee]; const [ca, cb] = cols[f.col];
        const hits = blk.filter((w) => !used.has(w) && ca <= w.x && w.x < cb && a <= w.y - y && w.y - y < b && TYPES[f.type].test(w.t));
        if (hits.length > 1) add('rouge', 'champ_multiple', `Plusieurs valeurs pour ${fname}: ${JSON.stringify(hits.map((h) => h.t))}`, { page: page.n, nom: nomSobeys });
        if (hits.length) { vals[fname] = hits[0].t; used.add(hits[0]); } else vals[fname] = null;
      }
      for (const w of blk.filter((w) => !used.has(w))) {
        add('orange', 'mot_non_classe', `Mot non classé « ${w.t} » (x=${fx(w.x, 0)}, dy=${fx(w.y - y, 1)}, colonne ${colof(w.x, cols)})`, { page: page.n, nom: nomSobeys });
        used.add(w);
      }
      rec._vals = vals; out.push(rec);
    });
    for (const w of body) if (!used.has(w) && !(rows.length && w.y >= rows[0] - 3)) add('orange', 'mot_hors_bloc', `Mot hors bloc « ${w.t} »`, { page: page.n });
    const ndesc = events.filter((e) => e[1] === 'desc').length; const ncmd = out.filter((r) => r._vals.cmd).length;
    if (!(ndesc === nbBarcodes && nbBarcodes === ncmd)) add('rouge', 'compte_page', `Page ${page.n}: ${ndesc} descriptions, ${nbBarcodes} codes-barres, ${ncmd} # commande`, { page: page.n });
    return out;
  }

  function normalise(rec) {
    const v = rec._vals; delete rec._vals;
    let [nom, fmt] = parseFormat(rec.nomSobeys); nom = repareAccents(nom);
    const reg = parsePrix(v.vendReg), spe = parsePrix(v.vendSpecial);
    if (reg) Object.assign(reg, { marge: v.marge ? parseFloat(v.marge.slice(0, -1)) : null, drapeau: v.drapeau });
    if (spe) Object.assign(spe, { marge: v.marge2 ? parseFloat(v.marge2.slice(0, -1)) : null, drapeau: v.drapeauSpecial });
    else if (v.marge2 || v.drapeauSpecial) add('orange', 'marge2_sans_prix', 'MARGE2 sans 2e prix', { page: rec.page, cmd: v.cmd, nom: rec.nomSobeys });
    if (!reg && v.marge) add('orange', 'marge_sans_prix', 'MARGE sans prix vendant', { page: rec.page, cmd: v.cmd, nom: rec.nomSobeys });
    return {
      cmd: v.cmd, codeBarreCmd: rec.codeBarreCmd, noVente: v.noVente, plu: v.plu, cupAlt: v.cupAlt, cup: v.cup,
      nomSobeys: rec.nomSobeys, nom, format: fmt, categorie: rec.categorie,
      cout: { caisse: v.cout ? cents(v.cout.slice(1)) : null, parKg: v.coutParKg ? cents(v.coutParKg.slice(1)) : null },
      vendant: { regulier: reg, special: spe }, source: v.source, vendeur: v.vendeur, page: rec.page,
      interne: G.validation.motifsInternes.some((p) => new RegExp(p).test(rec.nomSobeys)), alertes: [],
    };
  }

  function checkLine(L) {
    const warn = (code, msg, niveau = 'orange') => { L.alertes.push(code); add(niveau, code, msg, { page: L.page, cmd: L.cmd, nom: L.nomSobeys }); };
    if (!L.cmd) warn('cmd_absent', '# commande absent', 'rouge');
    if (L.cmd && L.codeBarreCmd) {
      const bc = L.codeBarreCmd;
      if (bc.slice(0, -1).replace(/^0+/, '') !== L.cmd.replace(/^0+/, '')) warn('code_barre_different', `Code-barres ${bc} ≠ # commande ${L.cmd}`, 'rouge');
      else if (!luhnOk(bc)) warn('chiffre_controle', `Chiffre de contrôle invalide ${bc}`, 'rouge');
    }
    if (L.nomSobeys.includes(FFFD)) warn('caractere_illisible', `Accent perdu dans le PDF; nom réparé: « ${L.nom} »`);
    if (L.interne) return;
    if (L.format.brut == null) warn('format_inconnu', 'Format / quantité par caisse non reconnu');
    if (L.cout.caisse == null) warn('cout_absent', 'Coûtant absent');
    const reg = L.vendant.regulier, spe = L.vendant.special;
    if (!reg) warn('vendant_absent', 'Vendant régulier absent');
    if (!L.plu && !L.cup && !L.cupAlt) warn('aucun_code_vente', 'Ni PLU ni CUP');
    L.vente = classerVente(L);
    if (L.vente.type === 'ambigu' && !L.interne) warn('type_vente_ambigu', `Vrac ou emballé ? ${L.vente.raison} — la fiche montre le code ${L.vente.affiche === 'vrac' ? 'PLU' : 'emballage'}`);
    for (const [lab, p] of [['régulier', reg], ['spécial', spe]]) {
      if (p && p.parKg != null) {
        const exp = p.parKg / G.validation.lbParKg;
        if (Math.abs(exp - p.parLb) > G.validation.toleranceKgLbCents) warn('kg_lb_incoherent', `Vendant ${lab}: ${fx(p.parKg / 100, 2)}/kg ≠ ${fx(p.parLb / 100, 2)}/lb`);
      }
    }
    const val = (p) => (p.prix != null ? p.prix : p.parKg);
    if (reg && spe) {
      if ((reg.prix == null) !== (spe.prix == null)) warn('special_unite_differente', 'Régulier et spécial pas dans la même unité');
      else if (val(spe) >= val(reg)) warn('special_pas_moins_cher', `Spécial ${fx(val(spe) / 100, 2)} ≥ régulier ${fx(val(reg) / 100, 2)}`);
    }
    const q = L.format.qteParCaisse, c = L.cout.caisse, kg = tailleKg(L.format);
    if (c && L.cout.parKg && q && kg) {
      const calc = c / (q * kg);
      if (Math.abs(calc - L.cout.parKg) / L.cout.parKg * 100 > G.validation.toleranceCoutKgPct) warn('cout_kg_incoherent', `Coût/kg imprimé ${fx(L.cout.parKg / 100, 2)} vs calculé ${fx(calc / 100, 2)}`);
    }
    for (const [lab, p] of [['régulier', reg], ['spécial', spe]]) {
      if (!p || p.marge == null || !c) continue;
      const cands = []; let sell;
      if (p.parKg != null) {
        if (L.cout.parKg) cands.push(L.cout.parKg);
        if (q && kg) cands.push(c / (q * kg));
        sell = p.parKg;
      } else {
        sell = p.prix;
        if (q) cands.push(c / q);
        if (q && L.format.sousUnites) cands.push(c / (q * L.format.sousUnites));
        if (L.format.auKg && L.cout.parKg) cands.push(L.cout.parKg);
      }
      if (!q && p.prix && c) {
        const impliedU = sell * (1 - p.marge / 100);
        if (impliedU > 0) {
          const qd = c / impliedU; const rq = Math.round(qd);
          if (qd >= 1.5 && Math.abs(qd - rq) / qd < 0.03 && L.format.qteDeduite == null) {
            L.format.qteDeduite = rq;
            warn('qte_deduite', `Quantité par caisse absente du PDF; déduite du coûtant et de la marge: ${rq}`);
          }
        }
        if (L.format.qteDeduite) cands.push(c / L.format.qteDeduite);
      }
      cands.push(c);
      if (!sell) continue;
      const implied = sell * (1 - p.marge / 100);
      const best = Math.min(...cands.map((u) => Math.abs((sell - u) / sell * 100 - p.marge)));
      const okc = Math.min(...cands.map((u) => Math.abs(implied - u))) <= 1.0;
      p.margeVerifiee = best <= G.validation.toleranceMargePts || okc;
      if (!p.margeVerifiee) warn('marge_incoherente', `Marge ${lab} imprimée ${p.marge}% ne colle pas au coûtant (écart ${fx(best, 1)} pts)`);
    }
  }

  function salesView(lines) {
    const idx = new Map(); lines.forEach((L, i) => { if (L.cmd) idx.set(L.cmd, i); });
    const parent = lines.map((_, i) => i);
    const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
    const union = (a, b) => { parent[find(a)] = find(b); };
    const byplu = new Map();
    lines.forEach((L, i) => {
      if (L.interne) return;
      if (L.plu) { if (!byplu.has(L.plu)) byplu.set(L.plu, []); byplu.get(L.plu).push(i); }
      if (L.noVente && idx.has(L.noVente) && !lines[idx.get(L.noVente)].interne) union(i, idx.get(L.noVente));
    });
    for (const ids of byplu.values()) for (const j of ids.slice(1)) union(j, ids[0]);
    // même code-barres consommateur (CUP) = même produit vendu, peu importe l'emballage de commande
    const bycup = new Map();
    lines.forEach((L, i) => { if (L.interne) return; for (const c of [...new Set([L.cupAlt, L.cup].filter(Boolean))]) { if (!bycup.has(c)) bycup.set(c, []); bycup.get(c).push(i); } });
    for (const [c, ids] of bycup) {
      if (ids.length > 1 && new Set(ids.map(find)).size > 1)
        add('orange', 'fusion_par_cup', `Fusionnés dans la vue ventes (même code-barres ${c}): ` + ids.map((j) => lines[j].nomSobeys).join(' | '), { cmd: ids.map((j) => lines[j].cmd).join(',') });
      for (const j of ids.slice(1)) union(j, ids[0]);
    }
    const groups = new Map();
    lines.forEach((L, i) => { if (!L.interne) { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(i); } });
    const out = [];
    for (const ids of groups.values()) {
      const g = ids.map((i) => lines[i]);
      const plus = [...new Set(g.filter((L) => L.plu).map((L) => L.plu))].sort();
      if (plus.length > 1) add('orange', 'groupe_plusieurs_plu', `Formats liés par # produit vente mais PLU différents ${JSON.stringify(plus)}`, { cmd: g.map((L) => L.cmd).join(','), nom: g[0].nomSobeys });
      const targets = new Set(g.map((L) => L.noVente));
      const rep = g.find((L) => targets.has(L.cmd)) || g.find((L) => L.format.qteParCaisse === 1) || g[0];
      const plu = plus.length ? plus[0] : '';
      const cups = [];
      for (const L of [rep, ...g.filter((x) => x !== rep)]) for (const c of [L.cupAlt, L.cup]) if (c && !cups.includes(c)) cups.push(c);
      const pref = plu ? '02-' + String(parseInt(plu, 10)).padStart(5, '0') + '-' : null;
      const c = cups.find((u) => pref && u.startsWith(pref)) ?? (cups.length ? cups[0] : '');
      const reg = rep.vendant.regulier, spe = rep.vendant.special;
      const unite = reg && reg.parKg != null ? 'kg' : 'unité';
      const names = [...new Set(g.map((L) => L.nomSobeys))].sort();
      if (plu && g.length > 1 && new Set(g.map((L) => L.nom)).size > 1 && !g.some((L) => idx.has(L.noVente)))
        add('orange', 'plu_noms_differents', `PLU ${plu} sur des produits aux noms différents: ${JSON.stringify(names)}`, { nom: names[0] });
      const pv = (p) => (p ? (p.prix != null ? p.prix : p.parKg) : null);
      const v = {
        n: repareAccents(rep.nomSobeys), p: plu, c, cat: rep.categorie,
        sobeys: { venteId: plu ? 'plu:' + plu : c ? 'cup:' + c : 'cmd:' + rep.cmd, cmd: g.map((L) => L.cmd), codes: cups, unite,
          prixReg: pv(reg), prixSpecial: pv(spe), formats: g.map((L) => L.format.brut) },
      };
      out.push(v);
      g.forEach((L) => { L.venteId = v.sobeys.venteId; });
    }
    return out;
  }

  // ---- en-tête page 1
  const p1 = pages[0].words.map((w) => w.t).join(' ');
  if (!p1.includes(G.identification.titre)) add('rouge', 'pas_un_bottin', "Ce PDF n'est pas un BOTTIN DE COMMANDE Sobeys");
  const w0 = [...pages[0].words].sort((a, b) => Math.round(a.y) - Math.round(b.y) || a.x - b.x);
  const dates = w0.filter((w) => /^\d{2}\/\d{2}\/\d{4}$/.test(w.t)).map((w) => w.t);
  const heure = (w0.find((w) => /^\d{1,2}:\d{2}:\d{2}$/.test(w.t)) || {}).t;
  const ampm = (w0.find((w) => w.t === 'AM' || w.t === 'PM') || {}).t || '';
  const mag = (w0.find((w) => /^\d{5}$/.test(w.t) && w.y < 40) || {}).t ?? null;
  const dep = (w0.find((w) => /^\d{3}$/.test(w.t) && w.y > 38 && w.y < 50) || {}).t ?? null;
  const iso = (d) => `${d.slice(6)}-${d.slice(3, 5)}-${d.slice(0, 2)}`;
  let h = null;
  if (heure) { let [hh, mm, ss] = heure.split(':').map(Number); if (ampm === 'PM' && hh < 12) hh += 12; if (ampm === 'AM' && hh === 12) hh = 0; h = [hh, mm, ss].map((x) => String(x).padStart(2, '0')).join(':'); }
  const meta = { magasin: mag, departement: dep, imprimeLe: dates.length && h ? iso(dates[0]) + 'T' + h : null,
    dateEffective: dates.length > 1 ? iso(dates[1]) : null, pages: pages.length, pdfSha256, gabaritVersion: G.version, lecteur,
    genereLe: isoLocal(maintenant) };
  meta.importId = `${meta.imprimeLe}-${mag}`;

  let raw = []; for (const pg of pages) raw = raw.concat(parsePage(pg));
  const lines = raw.map(normalise);
  lines.forEach(checkLine);
  const cc = new Map(); lines.forEach((L) => { if (L.cmd) cc.set(L.cmd, (cc.get(L.cmd) || 0) + 1); });
  for (const [k, v] of cc) if (v > 1) add('rouge', 'cmd_double', `# commande ${k} en double (${v} fois)`, { cmd: k });
  const cupc = new Map();
  for (const L of lines) for (const c of [...new Set([L.cupAlt, L.cup].filter(Boolean))]) { if (!cupc.has(c)) cupc.set(c, []); cupc.get(c).push(L); }
  for (const [k, v] of cupc) if (v.length > 1) {
    add('orange', 'cup_partage', `CUP ${k} sur ${v.length} lignes: ` + v.map((L) => `${L.cmd} ${L.nomSobeys}`).join(' | '), { cmd: v.map((L) => L.cmd).join(',') });
    v.forEach((L) => { if (!L.alertes.includes('cup_partage')) L.alertes.push('cup_partage'); });
  }
  const ventes = salesView(lines);
  const vc = new Map(); ventes.forEach((v) => { if (v.p) vc.set(v.p, (vc.get(v.p) || 0) + 1); });
  for (const [k, n] of vc) if (n > 1) add('rouge', 'plu_double_ventes', `PLU ${k} en double dans la vue ventes`, { nom: k });
  const cc2 = new Map(); ventes.forEach((v) => { if (v.c) cc2.set(v.c, (cc2.get(v.c) || 0) + 1); });
  for (const [k, n] of cc2) if (n > 1) add('rouge', 'cup_double_ventes', `Code-barres ${k} en double dans la vue ventes`, { nom: k });
  const pvals = (L) => Object.values(L.vendant).filter(Boolean);
  const compte = {
    pages: pages.length, lignesCommande: lines.length, internes: lines.filter((L) => L.interne).length,
    categories: new Set(state.cats.map((c) => c.code)).size, produitsVendables: ventes.length,
    avecPLU: lines.filter((L) => L.plu).length, pluDistincts: new Set(lines.filter((L) => L.plu).map((L) => L.plu)).size,
    avecSpecial: lines.filter((L) => L.vendant.special).length,
    prixKgLb: lines.reduce((s, L) => s + pvals(L).filter((p) => p.parKg != null).length, 0),
    drapeauE: lines.reduce((s, L) => s + pvals(L).filter((p) => p.drapeau === 'E').length, 0),
    avecCoutParKg: lines.filter((L) => L.cout.parKg).length, sansCout: lines.filter((L) => L.cout.caisse == null).length,
    multiFormats: ventes.filter((v) => v.sobeys.cmd.length > 1).length,
  };
  meta.compte = compte;
  const niveaux = {}; items.forEach((i) => { niveaux[i.niveau] = (niveaux[i.niveau] || 0) + 1; });
  const parCode = {}; items.forEach((i) => { const k = `${i.niveau}:${i.code}`; parCode[k] = (parCode[k] || 0) + 1; });
  meta.etat = niveaux.rouge ? 'rouge' : niveaux.orange ? 'orange' : 'vert';
  meta.pagesVides = items.filter((i) => i.code === 'page_vide').length;
  const catname = Object.fromEntries(state.cats.map((c) => [c.code, c.nom]));
  ventes.forEach((v) => { v.cat = catname[v.cat] ?? v.cat; });
  return {
    meta,
    catalogue: { importId: meta.importId, gabaritVersion: G.version, categories: state.cats, lignes: lines },
    ventes,
    rapport: { etat: meta.etat, meta, parNiveau: niveaux, parCode, items },
  };
}

// ---- extraction pdf.js → mots (même repère que pdftotext -bbox : y = haut du mot, 0 en haut de page)
export async function extrairePages(pdfjs, data, { onPage } = {}) {
  const doc = await pdfjs.getDocument({ data, disableFontFace: true, verbosity: 0, isEvalSupported: false }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const words = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const size = Math.hypot(it.transform[2], it.transform[3]) || it.height;
      // Ascent fixe : pdf.js donne 1.0 pour certaines polices de repli (accents), ce qui décalerait la ligne.
      const asc = 0.718;
      const yTop = vp.height - it.transform[5] - asc * size;
      const x0 = it.transform[4];
      const len = it.str.length || 1;
      const cw = it.width / len;
      // découper en mots ; x estimé proportionnellement aux caractères
      const re = /\S+/g; let m;
      while ((m = re.exec(it.str))) words.push({ x: x0 + m.index * cw, y: yTop, x2: x0 + (m.index + m[0].length) * cw, t: m[0] });
    }
    pages.push({ n, w: vp.width, h: vp.height, words });
    page.cleanup();
    if (onPage) onPage(n, doc.numPages);
  }
  await doc.destroy();
  return pages;
}
