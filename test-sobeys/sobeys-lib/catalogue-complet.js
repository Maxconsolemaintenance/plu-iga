/* PLU IGA V12.1 — Catalogue fournisseurs complet + index unifié 2 537 articles (actifs + catalogue, 0 doublon),
   barre de filtres visible dans Recherche, et règle de datation jeudi→mercredi. */
(function () {
  'use strict';
  if (window.CatalogueComplet) return;
  var TEST = window.SOBEYS_TEST || {};
  var PREFIX = TEST.racinePage || '';
  var CACHE_KEY = (TEST.prefixe || '') + 'catalogue_complet_v3';
  var GH = 'https://maxconsolemaintenance.github.io/plu-iga/sobeys/catalogue-complet.json';
  var etat = {
    lignes: [], prets: [], pret: false, source: '',
    indexProduits: null,
    dateCatalogue: '', dateListe: '', semaineDebut: '', semaineFin: '',
    bottin: null, bottinDate: '', tags: null,
    filtreFournisseur: '', filtreCategorie: '', filtrePlantes: false
  };

  function digits(s) { return String(s == null ? '' : s).replace(/\D/g, ''); }
  function store() { try { return window.LS || window.localStorage; } catch (e) { return null; } }
  function fold(s) {
    s = String(s == null ? '' : s);
    try { if (window.PLUv10 && PLUv10.fold) return PLUv10.fold(s); } catch (e) {}
    return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------- Dates & semaine Sobeys (jeudi -> mercredi) ---------- */
  var MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  function aujourdhuiIso() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function parseIso(s) {
    var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(s || ''));
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
  }
  function toIso(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function dateCourte(s) {
    var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(s || ''));
    if (!m) return String(s || '');
    return Number(m[3]) + ' ' + (MOIS[Number(m[2]) - 1] || m[2]);
  }
  function dateFr(s) {
    var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(s || ''));
    return m ? m[3] + '/' + m[2] + '/' + m[1] : String(s || '');
  }
  function semaineSobeys(iso) {
    var d = parseIso(iso);
    if (!d) return null;
    var dow = d.getDay();
    var delta = (dow - 4 + 7) % 7;
    var debut = new Date(d.getTime() - delta * 86400000);
    var fin = new Date(debut.getTime() + 6 * 86400000);
    return { debut: toIso(debut), fin: toIso(fin) };
  }
  function statutSpecial(isoDate, refIso) {
    var sem = semaineSobeys(isoDate);
    if (!sem) return null;
    var ref = refIso || aujourdhuiIso();
    if (ref > sem.fin) return { etat: 'expire', actif: false, label: 'Spécial expiré (fin ' + dateCourte(sem.fin) + ')', debut: sem.debut, fin: sem.fin };
    if (ref < sem.debut) return { etat: 'futur', actif: false, label: 'Spécial à venir (' + dateCourte(sem.debut) + '–' + dateCourte(sem.fin) + ')', debut: sem.debut, fin: sem.fin };
    return { etat: 'actif', actif: true, label: 'Spécial actif (jusqu\'au ' + dateCourte(sem.fin) + ')', debut: sem.debut, fin: sem.fin };
  }
  function comparerDates(a, b) {
    var sa = String(a || '').slice(0, 10), sb = String(b || '').slice(0, 10);
    if (sa === sb) return 0;
    if (!sa) return -1;
    if (!sb) return 1;
    return sa > sb ? 1 : -1;
  }

  /* ---------- Codes PLU / CUP ---------- */
  function paddedPlu(cup) {
    var d = digits(cup);
    return (d.length === 12 || d.length === 13) && /^0000000/.test(d) && d.replace(/^0+/, '') ? d.replace(/^0+/, '') : '';
  }
  function pluDeCode(code) {
    var s = String(code == null ? '' : code).trim();
    var m = /^(\d\d)-(\d{5})-(\d{5})$/.exec(s);
    if (m) return m[1] === '02' && m[3] === '00000' ? m[2].replace(/^0+/, '') : '';
    var d = digits(s);
    if (d.length === 14 && d[0] === '0') d = d.slice(1);
    if (d.length === 13 && d[0] === '0') d = d.slice(1);
    if (d.length === 12 && d.slice(0, 2) === '02' && d.slice(-5) === '00000') return d.slice(2, 7).replace(/^0+/, '');
    if (d.length === 12 && d[0] === '2' && d.slice(-5) === '00000') return d.slice(1, 6).replace(/^0+/, '');
    return paddedPlu(d);
  }
  function cupKeys(code) {
    var out = [];
    var d = digits(code);
    if (!d || paddedPlu(d)) return out;
    var a = d.replace(/^0+/, '');
    if (a) out.push(a);
    if (d.length === 14 && d[0] === '0') d = d.slice(1);
    if (d.length === 13 && d[0] === '0') { var b = d.slice(1).replace(/^0+/, ''); if (b) out.push(b); }
    if (d.length === 13 || d.length === 12) { var c = d.slice(0, -1).replace(/^0+/, ''); if (c.length >= 6) out.push(c); }
    return out;
  }
  function plusEffectifs(x) {
    var s = [];
    var p = String(x.plu == null ? '' : x.plu).trim().replace(/^0+/, '');
    if (p) s.push(p);
    var q = pluDeCode(x.cup);
    if (q && s.indexOf(q) < 0) s.push(q);
    return s;
  }
  function sapKey(s) { return String(s == null ? '' : s).trim().replace(/^0+/, ''); }

  function estPlante(x) {
    if (!x) return false;
    var sc = String(x.sousCategorie || '');
    if (/^05[23]/.test(sc)) return true;
    var c = fold(x.categorie || '');
    return c.indexOf('plant') >= 0 || c.indexOf('fleur') >= 0 || c.indexOf('jardin') >= 0 || c.indexOf('floral') >= 0;
  }
  function categorieLisible(x) {
    if (x && x.categorie && !/^\d{6,}$/.test(String(x.categorie))) return x.categorie;
    var sc = String((x && x.sousCategorie) || '');
    if (sc.indexOf('052') === 0) return 'Plantes & fleurs';
    if (sc.indexOf('053') === 0) return 'Jardin & plantes';
    if (sc.indexOf('051') === 0) return 'Aliments en vrac';
    if (sc.indexOf('030') === 0) return 'Animaux';
    return 'Fruits & légumes';
  }

  /* ---------- Résolution unifiée des produits ACTIFS (plu_data.json) via indexProduits ---------- */
  var PREPARES_RE = /\b(prepare|prepares|filles|crudite|crudites|brochette|brochettes|meli-melo|salade de fruits|coupe de fruits|plateau de fruits|plateau de legumes)\b/i;
  var PLANTES_P_RE = /\b(plant|plante|plantes|fleur|fleurs|floral|jardin|horti|bambou|orchid|cactus|tulip|rosier|poinsettia|bouquet|succulent|geranium|begonia|hydrangea|chrysantheme|anthurium)\b/i;

  function getP() {
    try { return (0, eval)('typeof P !== "undefined" && Array.isArray(P) ? P : []'); } catch (e) { return []; }
  }
  var idxLignesCache = null;
  var idxLignesSource = null;
  function indexDepuisLignes() {
    if (idxLignesCache && idxLignesSource === etat.lignes) return idxLignesCache;
    var plu = {}, cup = {}, sap = {};
    (etat.lignes || []).forEach(function (x) {
      if (!x) return;
      plusEffectifs(x).forEach(function (k) { if (k && !plu[k]) plu[k] = x; });
      var pl = String(x.plu == null ? '' : x.plu).trim().replace(/^0+/, '');
      if (pl && !plu[pl]) plu[pl] = x;
      cupKeys(x.cup).forEach(function (k) { if (k && !cup[k]) cup[k] = x; });
      var sk = sapKey(x.sap);
      if (sk && !sap[sk]) sap[sk] = x;
    });
    idxLignesCache = { plu: plu, cup: cup, sap: sap };
    idxLignesSource = etat.lignes;
    return idxLignesCache;
  }
  function lignePourProduitP(p) {
    if (!p || !etat.lignes || !etat.lignes.length) return null;
    var ix = indexDepuisLignes();
    var cmds = (p.sobeys && p.sobeys.cmd) || [];
    for (var j = 0; j < cmds.length; j++) {
      var sk = sapKey(cmds[j]);
      if (sk && ix.sap[sk]) return ix.sap[sk];
    }
    var pp = String(p.p || '').trim().replace(/^0+/, '');
    if (pp && ix.plu[pp]) return ix.plu[pp];
    var cks = cupKeys(p.c);
    for (var i = 0; i < cks.length; i++) { if (ix.cup[cks[i]]) return ix.cup[cks[i]]; }
    return null;
  }

  function infoProduitP(p) {
    if (!p) return { fournisseur: '', categorie: '' };
    var f = '', c = '';
    var ligne = lignePourProduitP(p);
    if (ligne) {
      f = ligne.fournisseur || '';
      c = categorieLisible(ligne) || '';
    }
    var ix = etat.indexProduits;
    if (!f && ix) {
      var hit = null;
      var pp = String(p.p || '').trim().replace(/^0+/, '');
      if (pp && ix.plu && ix.plu[pp]) hit = ix.plu[pp];
      if (!hit && ix.cup) {
        var cks = cupKeys(p.c);
        for (var i = 0; i < cks.length; i++) { if (ix.cup[cks[i]]) { hit = ix.cup[cks[i]]; break; } }
      }
      if (!hit && ix.sap && p.sobeys && p.sobeys.cmd) {
        for (var j = 0; j < p.sobeys.cmd.length; j++) {
          var sk = sapKey(p.sobeys.cmd[j]);
          if (sk && ix.sap[sk]) { hit = ix.sap[sk]; break; }
        }
      }
      if (hit) {
        if (hit[0] >= 0 && ix.fournisseurs && ix.fournisseurs[hit[0]]) f = ix.fournisseurs[hit[0]];
        if (hit[1] >= 0 && ix.categories && ix.categories[hit[1]]) c = ix.categories[hit[1]];
      }
    }
    // Fallback intelligent pour plantes et F&L préparés dans plu_data.json
    var pTxt = fold((p.cat || '') + ' ' + (p.n || '') + ' ' + ((p.tags || []).join(' ')));
    if (!c) {
      if (PLANTES_P_RE.test(fold(p.cat || ''))) c = 'Plantes & fleurs';
      else if (PREPARES_RE.test(pTxt)) c = 'F&L préparés';
    }
    return { fournisseur: f, categorie: c };
  }
  function pPasseFiltresV12(p) {
    var info = infoProduitP(p);
    var pTxt = fold((p.cat || '') + ' ' + (p.n || '') + ' ' + ((p.tags || []).join(' ')));
    if (etat.filtreFournisseur) {
      if (info.fournisseur !== etat.filtreFournisseur) return false;
    }
    if (etat.filtrePlantes) {
      var isChouFleur = /chou[\s-]?fleur/.test(pTxt);
      var isPl = !isChouFleur && (info.categorie === 'Plantes & fleurs' || info.categorie === 'Jardin & plantes' || PLANTES_P_RE.test(fold(p.cat || '')));
      if (!isPl) return false;
    }
    if (etat.filtreCategorie) {
      if (etat.filtreCategorie === 'F&L préparés') {
        var tagFilles = false;
        try {
          var tagsArr = (window.SobeysUI && window.etat && false) || (p.tags || []);
          var tTxt = fold(tagsArr.join(' '));
          if (tTxt.indexOf('filles') >= 0 || tTxt.indexOf('prepare') >= 0) tagFilles = true;
          if (!tagFilles && etat.tags && etat.tags.affectations) {
            var k1 = p.p ? 'plu:' + String(p.p).replace(/^0+/, '') : '';
            var aff = (k1 && etat.tags.affectations[k1]) || etat.tags.affectations['id:' + p._id] || null;
            if (aff && JSON.stringify(aff).toLowerCase().indexOf('filles') >= 0) tagFilles = true;
          }
        } catch (e) {}
        if (info.categorie !== 'F&L préparés' && !tagFilles && !PREPARES_RE.test(pTxt)) return false;
      } else if (etat.filtreCategorie === 'Plantes & fleurs') {
        if (info.categorie !== 'Plantes & fleurs' && !PLANTES_P_RE.test(fold(p.cat || ''))) return false;
      } else if (info.categorie !== etat.filtreCategorie) {
        return false;
      }
    }
    return true;
  }

  /* ---------- Index des produits existants (0 doublon) ---------- */
  var idxCache = null, idxSig = '';
  function existants() {
    var P = getP();
    var b = etat.bottin || null;
    var tags = etat.tags || null;
    var sig = [P.length, b && b.lignes ? b.lignes.length : 0, tags ? 1 : 0].join('|');
    if (idxCache && idxSig === sig) return idxCache;
    var plus = {}, cups = {}, saps = {}, catIds = {};
    function addCode(code) {
      if (!code) return;
      var p = pluDeCode(code); if (p) plus[p] = 1;
      cupKeys(code).forEach(function (k) { cups[k] = 1; });
    }
    (P || []).forEach(function (p) {
      if (!p) return;
      var pp = String(p.p || '').trim().replace(/^0+/, ''); if (pp) plus[pp] = 1;
      addCode(p.c);
      if (p.catId) catIds[String(p.catId)] = 1;
      var sb = p.sobeys || {};
      (sb.codes || []).forEach(addCode);
      (sb.cmd || []).forEach(function (c) { var k = sapKey(c); if (k) saps[k] = 1; });
    });
    ((b && b.lignes) || []).forEach(function (x) {
      if (!x) return;
      if (x.plu) plus[String(x.plu).trim().replace(/^0+/, '')] = 1;
      var v = x.vente || {};
      if (v.plu) plus[String(v.plu).trim().replace(/^0+/, '')] = 1;
      [x.cup, x.cupAlt, v.pluCup, v.upc].forEach(addCode);
      if (x.cmd) { var k = sapKey(x.cmd); if (k) saps[k] = 1; }
    });
    var cs = (tags && tags.codesSupplementaires) || {};
    Object.keys(cs).forEach(function (k) {
      if (k.indexOf('plu:') === 0) plus[k.slice(4).replace(/^0+/, '')] = 1;
      if (k.indexOf('cup:') === 0) addCode(k.slice(4));
      ((cs[k] && cs[k].codes) || []).forEach(function (c) { if (c && !c.retire) { addCode(c.code); addCode(c.chiffres); } });
    });
    idxCache = { plus: plus, cups: cups, saps: saps, catIds: catIds };
    idxSig = sig;
    return idxCache;
  }
  function doublonExistant(x, ex) {
    if (x.id && ex.catIds && ex.catIds[String(x.id)]) return true;
    if (plusEffectifs(x).some(function (p) { return ex.plus[p]; })) return true;
    if (cupKeys(x.cup).some(function (k) { return ex.cups[k]; })) return true;
    var s = sapKey(x.sap); if (s && ex.saps[s]) return true;
    return false;
  }
  function rang(x) { return x.section === 'Entrepot' ? 0 : 1; }
  function recalculer() {
    var ex = existants();
    var ordre = etat.lignes.map(function (x, i) { return i; }).sort(function (a, b) {
      return rang(etat.lignes[a]) - rang(etat.lignes[b]) || a - b;
    });
    var vusP = {}, vusC = {}, vusId = {}, vusSap = {}, out = [], bloques = 0, internes = 0;
    ordre.forEach(function (i) {
      var x = etat.lignes[i];
      if (doublonExistant(x, ex)) { bloques++; return; }
      var ps = plusEffectifs(x), ck = cupKeys(x.cup);
      var idk = x.id ? String(x.id) : '';
      var sapk = sapKey(x.sap);
      if (ps.some(function (p) { return vusP[p]; }) || ck.some(function (k) { return vusC[k]; }) || (idk && vusId[idk]) || (sapk && vusSap[sapk])) { internes++; return; }
      ps.forEach(function (p) { vusP[p] = 1; });
      ck.forEach(function (k) { vusC[k] = 1; });
      if (idk) vusId[idk] = 1;
      if (sapk) vusSap[sapk] = 1;
      out.push(x);
    });
    etat.prets = out;
    etat.stats = { total: etat.lignes.length, bloquesExistants: bloques, doublonsInternes: internes, affichables: out.length };
    remplirFiltres();
  }

  function trouverDansCatalogue(p) {
    if (!etat.pret || !p) return null;
    var pPlu = String(p.p || '').trim().replace(/^0+/, '');
    var pCups = cupKeys(p.c);
    var pSaps = ((p.sobeys && p.sobeys.cmd) || []).map(sapKey).filter(Boolean);
    for (var i = 0; i < etat.lignes.length; i++) {
      var x = etat.lignes[i];
      if (pPlu && plusEffectifs(x).indexOf(pPlu) >= 0) return x;
      if (pCups.length && cupKeys(x.cup).some(function (k) { return pCups.indexOf(k) >= 0; })) return x;
      var xs = sapKey(x.sap);
      if (xs && pSaps.indexOf(xs) >= 0) return x;
    }
    return null;
  }

  /* ---------- Chargement non bloquant ---------- */
  function lireJson(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (j) {
      if (!j || !Array.isArray(j.lignes)) throw new Error('format');
      return j;
    });
  }
  function chargerCatalogue() {
    var urls = [PREFIX + 'sobeys/catalogue-complet.json'];
    if (location.protocol !== 'file:' && location.hostname !== 'appassets.local' && location.hostname !== 'maxconsolemaintenance.github.io') urls.push(GH);
    if (location.hostname === 'appassets.local') urls.push(GH);
    var i = 0;
    function suivant() {
      if (i >= urls.length) {
        try {
          var st = store(); var c = st && st.getItem(CACHE_KEY);
          if (c) { var j = JSON.parse(c); if (j && Array.isArray(j.lignes)) return Promise.resolve({ j: j, src: 'cache' }); }
        } catch (e) {}
        return Promise.resolve(null);
      }
      var u = urls[i++];
      return lireJson(u).then(function (j) { return { j: j, src: u }; }, suivant);
    }
    return suivant().then(function (r) {
      if (!r) return;
      etat.lignes = r.j.lignes;
      etat.indexProduits = r.j.indexProduits || null;
      etat.dateCatalogue = r.j.dateCatalogue || r.j.dateListe || '2026-12-22';
      etat.dateListe = r.j.dateListe || r.j.dateCatalogue || '2026-12-22';
      var sem = semaineSobeys(etat.dateListe);
      etat.semaineDebut = r.j.semaineDebut || (sem ? sem.debut : '');
      etat.semaineFin = r.j.semaineFin || (sem ? sem.fin : '');
      etat.source = r.src;
      etat.pret = true;
      if (r.src !== 'cache') { try { var st = store(); if (st) st.setItem(CACHE_KEY, JSON.stringify(r.j)); } catch (e) {} }
      idxCache = null;
      recalculer();
      rafraichirRecherche();
    });
  }
  function chargerAnnexes() {
    var t = Date.now();
    return Promise.all([
      fetch(PREFIX + 'sobeys/catalogue.json?t=' + t, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
      fetch(PREFIX + 'sobeys/tags.json?t=' + t, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
      fetch(PREFIX + 'sobeys/meta.json?t=' + t, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
    ]).then(function (a) {
      if (a[0] && Array.isArray(a[0].lignes)) etat.bottin = a[0];
      if (a[1]) etat.tags = a[1];
      if (a[2] && a[2].dateEffective) etat.bottinDate = String(a[2].dateEffective).slice(0, 10);
      idxCache = null;
      if (etat.pret) { recalculer(); rafraichirRecherche(); }
    });
  }

  /* ---------- Filtres V13.1 — Intégrés dans #s .header (100 % cachables) + catégories unifiées dans #catF ---------- */
  var catCatalogueSet = {};
  var catHooked = false;

  function majBadgeV63() {
    try {
      if (window.SobeysUI && typeof window.SobeysUI.appliquerFiltresV63 === 'function') {
        window.SobeysUI.appliquerFiltresV63('search');
      }
    } catch (e) {}
  }

  function majUI() {
    var rBtn = document.getElementById('v12ResetF');
    var pBtn = document.getElementById('v12PlantesBtn');
    var prBtn = document.getElementById('v12PreparesBtn');
    var catF = document.getElementById('catF');
    var tagF = document.getElementById('tagF');
    var actif = filtreV12Actif() || !!(catF && catF.value) || !!(tagF && tagF.value);
    if (rBtn) rBtn.hidden = !actif;
    if (pBtn) {
      pBtn.classList.toggle('on', !!etat.filtrePlantes);
      pBtn.setAttribute('aria-pressed', etat.filtrePlantes ? 'true' : 'false');
    }
    if (prBtn) {
      prBtn.classList.toggle('on', etat.filtreCategorie === 'F&L préparés');
      prBtn.setAttribute('aria-pressed', etat.filtreCategorie === 'F&L préparés' ? 'true' : 'false');
    }
    majBadgeV63();
  }

  function syncCatFOptions() {
    var catF = document.getElementById('catF');
    if (!catF) return;
    var curVal = catF.value || etat.filtreCategorie || '';
    var oldGrp = document.getElementById('v12CatOptGroup');
    if (oldGrp && oldGrp.parentNode) oldGrp.parentNode.removeChild(oldGrp);
    var exist = {};
    Array.prototype.forEach.call(catF.options, function (o) {
      if (o.value) exist[fold(o.value)] = o.value;
    });
    var extra = Object.keys(catCatalogueSet)
      .filter(function (c) { return !exist[fold(c)]; })
      .sort(function (a, b) { return a.localeCompare(b, 'fr'); });
    if (extra.length) {
      var grp = document.createElement('optgroup');
      grp.id = 'v12CatOptGroup';
      grp.label = 'Catalogue Sobeys';
      extra.forEach(function (c) {
        var o = document.createElement('option');
        o.value = c;
        o.textContent = c + ' (' + catCatalogueSet[c] + ')';
        grp.appendChild(o);
      });
      catF.appendChild(grp);
    }
    if (curVal) {
      var has = Array.prototype.some.call(catF.options, function (o) { return o.value === curVal; });
      if (has) catF.value = curVal;
    }
  }

  function injecterFiltresUI() {
    // Nettoyer toute ancienne barre hors .header si présente
    var oldBar = document.getElementById('v12FiltresBar');
    if (oldBar && oldBar.parentNode) oldBar.parentNode.removeChild(oldBar);

    var hdr = document.querySelector('#s .home-sticky > .header');
    if (!hdr) return;

    if (!document.getElementById('v12FournF')) {
      var fSel = document.createElement('select');
      fSel.id = 'v12FournF';
      fSel.className = 'v12-sel';
      fSel.setAttribute('aria-label', 'Filtrer par fournisseur');
      fSel.innerHTML = '<option value="">🚚 Fournisseur…</option>';
      var catFEl = document.getElementById('catF');
      if (catFEl && catFEl.parentNode === hdr) catFEl.insertAdjacentElement('afterend', fSel);
      else hdr.appendChild(fSel);

      fSel.addEventListener('change', function () {
        etat.filtreFournisseur = fSel.value || '';
        majUI();
        if (typeof renderMain === 'function') renderMain();
      });
    }

    if (!document.getElementById('v12QuickPills')) {
      var pills = document.createElement('div');
      pills.id = 'v12QuickPills';
      pills.className = 'v12-pills-in';
      pills.innerHTML =
        '<button type="button" id="v12PlantesBtn" class="v12-pill" aria-pressed="false">🌿 Plantes</button>' +
        '<button type="button" id="v12PreparesBtn" class="v12-pill" aria-pressed="false">🥗 F&amp;L préparés</button>' +
        '<span id="v12CountBadge" class="v12-cnt" hidden></span>' +
        '<button type="button" id="v12ResetF" class="v12-reset" hidden title="Effacer les filtres">✕ Effacer</button>';
      var fBtn = hdr.querySelector(':scope > .v63-filtres-b');
      if (fBtn) hdr.insertBefore(pills, fBtn);
      else hdr.appendChild(pills);

      var pBtn = document.getElementById('v12PlantesBtn');
      var prBtn = document.getElementById('v12PreparesBtn');
      var rBtn = document.getElementById('v12ResetF');
      var catF = document.getElementById('catF');

      pBtn.addEventListener('click', function () {
        etat.filtrePlantes = !etat.filtrePlantes;
        if (etat.filtrePlantes) {
          etat.filtreCategorie = '';
          if (catF && catCatalogueSet[catF.value]) catF.value = '';
        }
        majUI();
        if (typeof renderMain === 'function') renderMain();
      });
      prBtn.addEventListener('click', function () {
        if (etat.filtreCategorie === 'F&L préparés') {
          etat.filtreCategorie = '';
          if (catF && catF.value === 'F&L préparés') catF.value = '';
        } else {
          etat.filtreCategorie = 'F&L préparés';
          etat.filtrePlantes = false;
          if (catF) {
            syncCatFOptions();
            catF.value = 'F&L préparés';
          }
        }
        majUI();
        if (typeof renderMain === 'function') renderMain();
      });
      rBtn.addEventListener('click', function () {
        etat.filtreFournisseur = '';
        etat.filtreCategorie = '';
        etat.filtrePlantes = false;
        var fs = document.getElementById('v12FournF');
        if (fs) fs.value = '';
        if (catF) catF.value = '';
        var tf = document.getElementById('tagF');
        if (tf) tf.value = '';
        majUI();
        if (typeof renderMain === 'function') renderMain();
      });
    }

    // Unifier #catF avec les catégories du catalogue Sobeys (sans double menu)
    if (!catHooked) {
      catHooked = true;
      var tagEl = document.getElementById('tagF');
      if (tagEl) tagEl.addEventListener('change', function () { majUI(); });
      var catEl = document.getElementById('catF');
      if (catEl) {
        catEl.addEventListener('change', function () {
          var v = catEl.value || '';
          if (v && catCatalogueSet[v]) {
            etat.filtreCategorie = v;
            etat.filtrePlantes = false;
          } else {
            etat.filtreCategorie = '';
          }
          majUI();
        });
      }
      if (typeof window.updateCatFilter === 'function') {
        var origUpdateCat = window.updateCatFilter;
        window.updateCatFilter = updateCatFilter = function () {
          origUpdateCat.apply(this, arguments);
          syncCatFOptions();
        };
      }
    }
  }

  function remplirFiltres() {
    injecterFiltresUI();
    var fSel = document.getElementById('v12FournF');
    if (!fSel) return;
    var fCounts = {}, cCounts = {};
    var addF = function (f) { if (f) fCounts[f] = (fCounts[f] || 0) + 1; };
    var addC = function (c) { if (c) cCounts[c] = (cCounts[c] || 0) + 1; };
    etat.prets.forEach(function (x) {
      addF(x.fournisseur);
      addC(categorieLisible(x));
    });
    (getP() || []).forEach(function (p) {
      if (!p || p.__catComplet) return;
      var info = infoProduitP(p);
      addF(info.fournisseur);
      addC(info.categorie);
    });
    var fourns = Object.keys(fCounts).sort(function (a, b) { return a.localeCompare(b, 'fr'); });
    var curF = etat.filtreFournisseur;
    fSel.innerHTML = '<option value="">🚚 Fournisseur (' + fourns.length + ')</option>' +
      fourns.map(function (f) { return '<option value="' + esc(f) + '">' + esc(f) + ' (' + fCounts[f] + ')</option>'; }).join('');
    if (curF && fCounts[curF]) fSel.value = curF;
    catCatalogueSet = cCounts;
    syncCatFOptions();
    majUI();
  }

  /* ---------- Recherche & filtres unifiés ---------- */
  function pluAffiche(x) { var ps = plusEffectifs(x); return ps.length ? ps[0] : ''; }
  function correspond(x, q, qf, qd, numerique) {
    if (numerique && String(x.sousCategorie || '') === qd) return true;
    if (numerique) {
      var s = qd.replace(/^0+/, '');
      if (!s) return false;
      var ps = plusEffectifs(x);
      if (ps.some(function (p) { return p === s || p.indexOf(s) === 0; })) return true;
      if (sapKey(x.sap) && (sapKey(x.sap) === s || (qd.length >= 3 && sapKey(x.sap).indexOf(qd) === 0))) return true;
      var cupD = digits(x.cup).replace(/^0+/, '');
      if (qd.length >= 6 && cupD && (cupD === s || cupD.indexOf(s) === 0 || cupD === s.slice(0, -1))) return true;
      if (qd.length >= 7) {
        var sansCtrl = qd.slice(0, -1);
        if (digits(x.cup) && digits(x.cup).replace(/^0+/, '') === sansCtrl.replace(/^0+/, '')) return true;
        var m = /^0?2(\d{5})\d{5}\d?$/.exec(qd.length === 11 ? '0' + qd : qd);
        if (m && ps.indexOf(m[1].replace(/^0+/, '')) >= 0) return true;
      }
      return fold(x.nom).indexOf(qf) >= 0;
    }
    var mots = qf.split(/\s+/).filter(Boolean);
    var texte = fold(x.nom) + ' ' + fold(categorieLisible(x)) + ' ' + fold(x.fournisseur || '') + ' ' +
      fold(x.section === 'Entrepot' ? 'entrepot entrepôt' : 'direct') + ' ' + fold(x.format);
    return mots.length > 0 && mots.every(function (w) { return texte.indexOf(w) >= 0; });
  }
  function passeFiltresV12(x) {
    if (etat.filtreFournisseur && x.fournisseur !== etat.filtreFournisseur) return false;
    if (etat.filtrePlantes && !estPlante(x)) return false;
    if (etat.filtreCategorie && categorieLisible(x) !== etat.filtreCategorie) return false;
    return true;
  }
  function filtreV12Actif() {
    return !!(etat.filtreFournisseur || etat.filtreCategorie || etat.filtrePlantes);
  }
  function objetProduit(x) {
    if (x.__obj) return x.__obj;
    var plu = pluAffiche(x);
    var cupTxt = digits(x.cup) && !pluDeCode(x.cup) ? digits(x.cup) : '';
    var o = { n: x.nom, p: plu, c: cupTxt, cat: categorieLisible(x), tags: [], notes: '', img: '', _id: 'cc_' + x.id + '_' + (x.section || ''), __catComplet: x };
    if (x.photo) o.photo = x.photo;
    x.__obj = o;
    return o;
  }
  function resultatsCatalogue(query) {
    if (!etat.pret) return [];
    var q = String(query || '').trim();
    var v12On = filtreV12Actif();
    if (!q && !v12On) return [];
    var cat = (document.getElementById('catF') || {}).value || '';
    var tag = (document.getElementById('tagF') || {}).value || '';
    if ((cat || tag) && !v12On) return [];
    recalculer();
    var liste = etat.prets.filter(passeFiltresV12);
    if (!q) return liste.map(objetProduit);
    var numerique = /^\d[\d\s-]*$/.test(q);
    var qd = digits(q), qf = fold(q);
    return liste.filter(function (x) { return correspond(x, q, qf, qd, numerique); }).map(objetProduit);
  }
  function correspondCode(x, code) {
    var d = digits(code); if (d.length < 4) return false;
    var s = d.replace(/^0+/, '');
    var ps = plusEffectifs(x);
    if (ps.indexOf(s) >= 0) return true;
    if (sapKey(x.sap) && sapKey(x.sap) === s) return true;
    var ck = digits(x.cup);
    if (ck) {
      var a = ck.replace(/^0+/, '');
      if (a === s) return true;
      var c12 = (ck.length === 13 && ck[0] === '0') ? ck.slice(1) : ck;
      var u = c12.length === 12 ? codeUniteCentral(c12) : null;
      if (u && u.scan && u.scan.replace(/^0+/, '') === s) return true;
      if (d.length >= 8 && ck.length >= 8 && (a === s.slice(0, -1) || a.slice(0, -1) === s)) return true;
    }
    var dd = d.length === 11 ? '0' + d : d;
    var m = /^02(\d{5})00000\d?$/.exec(dd);
    if (m && ps.indexOf(m[1].replace(/^0+/, '')) >= 0) return true;
    return false;
  }
  function resultatsCode(code) {
    if (!etat.pret) return [];
    recalculer();
    return etat.prets.filter(function (x) { return correspondCode(x, code); }).map(objetProduit);
  }

  var branche = false;
  function brancher() {
    if (branche) return true;
    if (typeof window.filterList !== 'function' || typeof window.renderList !== 'function') return false;
    branche = true;
    injecterFiltresUI();
    var origFilter = window.filterList;
    window.filterList = filterList = function (query) {
      var q = String(query || '').trim();
      var v12On = filtreV12Actif();
      var cb = document.getElementById('v12CountBadge');

      if (v12On && etat.pret) {
        var qf = fold(q);
        var mots = qf ? qf.split(/\s+/).filter(Boolean) : [];
        // 1. Produits ACTIFS dans plu_data.json correspondant aux filtres V12 (en premier!)
        var catFVal = (document.getElementById('catF') || {}).value || '';
        var tagFVal = (document.getElementById('tagF') || {}).value || '';
        var actifs = (getP() || []).filter(function (p) {
          if (!p || p.__catComplet) return false;
          if (!pPasseFiltresV12(p)) return false;
          if (catFVal && !etat.filtreCategorie && p.cat !== catFVal) return false;
          if (tagFVal && !(p.tags || []).includes(tagFVal)) return false;
          if (!mots.length) return true;
          var info = infoProduitP(p);
          var txt = fold((p.n || '') + ' ' + (p.p || '') + ' ' + (p.c || '') + ' ' + (p.cat || '') + ' ' + info.fournisseur + ' ' + info.categorie);
          return mots.every(function (w) { return txt.indexOf(w) >= 0; });
        });
        // 2. Produits catalogue-complet hors bottin (0 doublon grâce à etat.prets!)
        var catOnly = resultatsCatalogue(q);
        var res = actifs.concat(catOnly);
        window.__v63TotalRes = res.length;
        if (cb) { cb.textContent = res.length + ' produit' + (res.length > 1 ? 's' : ''); cb.hidden = false; }
        return res;
      }

      if (cb) cb.hidden = true;
      var base = origFilter.apply(this, arguments) || [];
      try {
        if (!q || !etat.pret) return base;
        // Aussi inclure les produits ACTIFS dont le fournisseur/catégorie indexé correspond à la recherche (ex: "charbonneau", "préparé")
        var qf2 = fold(q);
        var mots2 = qf2.split(/\s+/).filter(Boolean);
        if (mots2.length && !/^\d+$/.test(q)) {
          var seenIds = {};
          base.forEach(function (p) { if (p && p._id) seenIds[p._id] = 1; });
          (getP() || []).forEach(function (p) {
            if (!p || p.__catComplet || seenIds[p._id]) return;
            var info = infoProduitP(p);
            if (!info.fournisseur && !info.categorie) return;
            var txt = fold((p.n || '') + ' ' + info.fournisseur + ' ' + info.categorie);
            if (mots2.every(function (w) { return txt.indexOf(w) >= 0; })) {
              seenIds[p._id] = 1;
              base.push(p);
            }
          });
        }
        var ajout = resultatsCatalogue(q);
        if (!ajout.length) return base;
        var ids = {};
        base.forEach(function (p) { if (p && p.__catComplet) ids[p._id] = 1; });
        ajout = ajout.filter(function (p) { return !ids[p._id]; });
        var out = base.concat(ajout);
        if (typeof window.__v63TotalRes === 'number' && window.__v63TotalRes >= base.length) window.__v63TotalRes = out.length;
        return out;
      } catch (e) { console.warn('catalogue complet', e); return base; }
    };
    var origRender = window.renderList;
    window.renderList = renderList = function (container, items) {
      origRender.apply(this, arguments);
      try { decorer(container, items); } catch (e) { console.warn('catalogue complet rendu', e); }
    };
    return true;
  }

  function sectionLabel(x) { return x.section === 'Entrepot' ? 'Entrepôt' : 'Direct'; }
  function decorer(container, items) {
    if (!container || !items || !items.length) return;
    var rows = container.querySelectorAll('.item');
    Array.prototype.forEach.call(rows, function (row, i) {
      var p = items[i];
      if (!p) return;
      var info = row.querySelector('.info') || row;
      // Si un filtre V12 est actif sur un produit ACTIF (P), afficher un discret badge fournisseur/catégorie
      if (!p.__catComplet) {
        if (filtreV12Actif() && !info.querySelector('.cc-badges')) {
          var meta = infoProduitP(p);
          if (meta.fournisseur || meta.categorie) {
            var bp = document.createElement('div');
            bp.className = 'cc-badges';
            bp.innerHTML = '<span class="cc-badge cc-actif">✓ En magasin</span>' +
              (meta.fournisseur ? ' <span class="cc-badge cc-fourn">🚚 ' + esc(meta.fournisseur) + '</span>' : '') +
              (meta.categorie ? ' <span class="cc-badge cc-cat">' + esc(meta.categorie) + '</span>' : '');
            info.appendChild(bp);
          }
        }
        return;
      }
      var x = p.__catComplet;
      row.classList.add('cc-item');
      row.setAttribute('data-cc', '1');
      if (!info.querySelector('.cc-badges')) {
        var b = document.createElement('div');
        b.className = 'cc-badges';
        var fournBadge = x.fournisseur
          ? '<span class="cc-badge cc-fourn">🚚 ' + esc(x.fournisseur) + '</span>'
          : '<span class="cc-badge cc-sec">' + esc(sectionLabel(x)) + '</span>';
        var catBadge = '<span class="cc-badge cc-cat">' + esc(categorieLisible(x)) + '</span>';
        var speBadge = '';
        if (x.special) {
          var st = statutSpecial(x.dateListe || etat.dateListe);
          if (st) {
            speBadge = st.actif
              ? ' <span class="cc-badge cc-spe-on">🔥 ' + esc(st.label) + '</span>'
              : ' <span class="cc-badge cc-spe-off">⏳ ' + esc(st.label) + '</span>';
          }
        }
        b.innerHTML = fournBadge + ' ' + catBadge + speBadge +
          (x.sap ? ' <span class="cc-sap">SAP ' + esc(x.sap) + '</span>' : '');
        info.appendChild(b);
      }
      row.onclick = function (ev) { ev.preventDefault(); ev.stopPropagation(); ouvrirFiche(x); };
    });
  }
  function rafraichirRecherche() {
    try {
      var s = document.getElementById('s');
      var qEl = document.getElementById('q');
      if (s && !s.classList.contains('active')) return;
      if (((qEl && qEl.value.trim()) || filtreV12Actif()) && typeof renderMain === 'function') renderMain();
    } catch (e) {}
  }

  /* ---------- Codes-barres unifiés V14.0 (via SobeysUI.codeUnite) ---------- */
  function controle(d12ouMoins) {
    if (window.SobeysUI && typeof window.SobeysUI.gtinControle === 'function') return window.SobeysUI.gtinControle(d12ouMoins);
    var t = 0;
    for (var i = 0; i < d12ouMoins.length; i++) {
      var v = Number(d12ouMoins[d12ouMoins.length - 1 - i]);
      t += (i % 2 === 0) ? v * 3 : v;
    }
    return String((10 - t % 10) % 10);
  }
  function codeUniteCentral(cup12) {
    if (window.SobeysUI && typeof window.SobeysUI.codeUnite === 'function') return window.SobeysUI.codeUnite(cup12);
    var d = digits(cup12);
    if (d.length !== 12) return null;
    if (d[0] === '0') { var u = d.slice(1); return { scan: u + controle(u), type: 'UPC-A', format: 'UPC' }; }
    return { scan: d + controle(d), type: 'EAN-13', format: 'EAN13' };
  }
  function codesBarres(x) {
    var out = [], vus = {};
    function ajout(o) { if (!o || !o.valeur || vus[o.valeur]) return; vus[o.valeur] = 1; out.push(o); }
    var cup = digits(x.cup);
    var cupEstPlu = !!pluDeCode(x.cup);
    if (cup && !cupEstPlu) {
      var d = cup;
      if (d.length === 14 && d[0] === '0') d = d.slice(1);
      if (d.length === 13 && d[0] === '0') d = d.slice(1);
      var u = d.length === 12 ? codeUniteCentral(d) : null;
      if (u && u.scan) {
        ajout({ type: 'cup', titre: '🏷️ CUP unitaire (' + u.type + ')', valeur: u.scan, format: u.format, texte: u.scan });
      } else if (d.length === 13) {
        var u13 = codeUniteCentral(d.slice(0, 12));
        var v13 = (u13 && u13.scan) ? u13.scan : d;
        ajout({ type: 'cup', titre: '🏷️ CUP unitaire (EAN-13)', valeur: v13, format: 'EAN13', texte: v13 });
      } else if (d.length === 8) {
        ajout({ type: 'cup', titre: '🏷️ CUP unitaire (EAN-8)', valeur: d, format: 'EAN8', texte: d });
      } else if (d.length >= 6) {
        ajout({ type: 'cup', titre: '🏷️ CUP unitaire', valeur: d, format: 'CODE128', texte: d });
      }
    }
    var plu = pluAffiche(x);
    if (plu && /^\d{4,5}$/.test(plu)) {
      var cp = (window.SobeysUI && typeof window.SobeysUI.cupBalancePourPlu === 'function')
        ? window.SobeysUI.cupBalancePourPlu(plu)
        : ('02-' + plu.padStart(5, '0') + '-00000');
      var uPlu = codeUniteCentral(cp);
      if (uPlu && uPlu.scan) {
        ajout({ type: 'plu-upc', titre: '🍋 Code PLU UPC-A', valeur: uPlu.scan, format: uPlu.format, texte: uPlu.scan, sous: cp });
      }
      ajout({ type: 'plu', titre: 'PLU', valeur: 'PLU:' + plu, format: 'CODE128', barcode: plu, texte: plu });
    }
    return out.slice(0, 3);
  }

  /* ---------- Fiche lecture seule (z-index: 10150 au-dessus de #v113Top) ---------- */
  function argent(v) { return v == null || v === '' ? '—' : Number(v).toFixed(2).replace('.', ',') + ' $'; }
  function ouvrirFiche(x) {
    var ov = document.getElementById('ccFiche');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'ccFiche';
      ov.className = 'cc-fiche';
      ov.setAttribute('role', 'dialog');
      document.body.appendChild(ov);
    }
    var plu = pluAffiche(x);
    var cupTxt = digits(x.cup) && !pluDeCode(x.cup) ? digits(x.cup) : '';
    var dateIso = x.dateListe || etat.dateListe || etat.dateCatalogue || '2026-12-22';
    var sem = semaineSobeys(dateIso);
    var semTxt = sem ? (dateCourte(sem.debut) + ' → ' + dateCourte(sem.fin)) : '';
    var speHtml = '';
    if (x.special) {
      var st = statutSpecial(dateIso);
      if (st) {
        speHtml = '<div class="cc-spe-banner ' + (st.actif ? 'actif' : 'expire') + '">' +
          (st.actif ? '🔥 ' : '⏳ ') + esc(st.label) +
          (!st.actif ? '<div class="cc-spe-sub">Le prix indiqué provenait d\'un spécial du catalogue du ' + esc(dateCourte(dateIso)) + ' — vérifier le prix régulier en magasin.</div>' : '') +
          '</div>';
      }
    }
    var ligne = function (t, v) { return v == null || v === '' ? '' : '<tr><td>' + t + '</td><td>' + v + '</td></tr>'; };
    var codes = codesBarres(x).map(function (c, i) {
      return '<div class="cc-code" data-kind="' + c.type + '"><div class="cc-code-t">' + c.titre + '</div><svg class="cc-bc" id="ccBc' + i + '"></svg>' +
        '<div class="cc-scan">' + esc(c.texte) + '</div>' + (c.sous ? '<div class="cc-muted">' + esc(c.sous) + '</div>' : '') + '</div>';
    }).join('');
    ov.innerHTML = '<div class="cc-top"><button type="button" class="btn back" id="ccRetour">← Retour</button></div>' +
      '<div class="cc-detail">' +
      '<div class="cc-badges cc-badges-fiche">' +
        (x.fournisseur ? '<span class="cc-badge cc-fourn">🚚 ' + esc(x.fournisseur) + '</span>' : '<span class="cc-badge cc-sec">' + esc(sectionLabel(x)) + '</span>') +
        ' <span class="cc-badge cc-cat">' + esc(categorieLisible(x)) + '</span>' +
        (function(){var auj=aujourdhuiIso();var d10=String(dateIso||'').slice(0,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(d10))return '';if(d10>auj)return ' <span class="v132-statut-pill v132-statut-futur">📅 À venir jeudi '+esc(dateCourte(d10))+'</span>';if(sem&&auj<=sem.fin)return ' <span class="v132-statut-pill v132-statut-vigueur">🟢 En vigueur · '+esc(dateCourte(d10))+'</span>';return ' <span class="v132-statut-pill v132-statut-passe">⏳ Semaine passée · '+esc(dateCourte(d10))+'</span>';})() +
      '</div>' +
      '<div id="ccPhoto" style="margin:8px 0 10px;text-align:center"></div>' +
      '<div class="dname cc-nom">' + esc(x.nom) + '</div>' +
      '<div class="cc-muted">Catalogue du ' + esc(dateFr(dateIso)) + (semTxt ? ' (sem. ' + esc(semTxt) + ')' : '') + '</div>' +
      speHtml +
      '<table class="sob-t cc-t">' +
      ligne('PLU', plu ? '<b>' + esc(plu) + '</b>' : '—') +
      ligne('CUP', cupTxt ? esc(cupTxt) : '—') +
      ligne('SAP (# commande)', x.sap ? '<b>' + esc(x.sap) + '</b>' : '—') +
      ligne('Fournisseur', esc(x.fournisseur || 'Entrepôt Sobeys')) +
      ligne('Catégorie', esc(categorieLisible(x))) +
      ligne('Format', esc(x.format || '—')) +
      ligne('Coût unitaire', '<b>' + argent(x.coutUnitaire) + '</b>') +
      ligne('Coûtant (caisse)', argent(x.coutCaisse)) +
      ligne('Vendant', '<b>' + esc(x.vendantTexte || argent(x.vendant)) + '</b>') +
      ligne('Marge', x.marge == null || x.marge === '' ? '—' : esc(String(x.marge).replace('.', ',')) + ' %') +
      ligne('Durée de vie', x.dureeVie ? esc(x.dureeVie) + ' j' : '') +
      ligne('Page du catalogue', x.page) +
      '</table>' +
      '<div class="cc-codes">' + (codes || '<div class="cc-muted">Aucun code-barres disponible</div>') + '</div>' +
      '<div style="margin-top:14px;display:flex;gap:6px;justify-content:center;flex-wrap:wrap"><button type="button" class="btn" id="ccEditB">Modifier</button></div>' +
      '</div>';
    ov.hidden = false;
    document.body.classList.add('cc-ouvert');
    document.getElementById('ccRetour').onclick = fermerFiche;
    codesBarres(x).forEach(function (c, i) {
      var svg = document.getElementById('ccBc' + i);
      if (!svg || !window.JsBarcode) return;
      if (window.SobeysUI && typeof window.SobeysUI.dessinerBarcode === 'function') {
        window.SobeysUI.dessinerBarcode(svg, c.barcode || c.valeur, c.format, { height: 44 });
      } else {
        try {
          var val = c.barcode || ((c.format === 'UPC' || c.format === 'EAN13' || c.format === 'EAN8') ? c.valeur.slice(0, -1) : c.valeur);
          JsBarcode(svg, val, { format: c.format, width: 2, height: 44, displayValue: true, fontSize: 14, margin: 6, background: '#fff', flat: true });
        } catch (e) { console.warn('code-barres catalogue', e); }
      }
    });
    var ccPhotoEl = document.getElementById('ccPhoto');
    if (ccPhotoEl && x.photo && typeof window.loadPhoto === 'function') {
      window.loadPhoto({ _id: 'cc_' + x.id + '_' + (x.section || ''), photo: x.photo }).then(function (data) {
        if (!data || !document.getElementById('ccPhoto')) return;
        ccPhotoEl.innerHTML = '<img src="' + data + '" class="ph-thumb" alt="Photo">';
        var im = ccPhotoEl.querySelector('img');
        if (im) im.onclick = function () { im.classList.toggle('ph-big'); };
      }).catch(function () {});
    }
    var editBtn = document.getElementById('ccEditB');
    if (editBtn) {
      editBtn.onclick = function () {
        if (typeof window.openForm !== 'function') return;
        var listeP = Array.isArray(window.P) ? window.P : [];
        var normTxt = function (s) { return String(s || '').trim().toUpperCase().replace(/\s+/g, ' '); };
        var normDig = function (s) { return String(s || '').replace(/\D/g, ''); };
        var sapStr = x.sap ? String(x.sap).trim() : '';
        var pluNorm = normTxt(plu);
        var cupDig = normDig(cupTxt);
        var nomNorm = normTxt(x.nom);
        var existIdx = -1;
        for (var k = 0; k < listeP.length; k++) {
          var cand = listeP[k];
          if (!cand) continue;
          if (sapStr && cand.sobeys && Array.isArray(cand.sobeys.cmd) && cand.sobeys.cmd.map(String).indexOf(sapStr) >= 0) { existIdx = k; break; }
        }
        if (existIdx < 0 && pluNorm) {
          for (var k2 = 0; k2 < listeP.length; k2++) {
            var c2 = listeP[k2];
            if (c2 && normTxt(c2.p) === pluNorm) { existIdx = k2; break; }
          }
        }
        if (existIdx < 0 && cupDig.length >= 8 && !/^02\d{5}00000$/.test(cupDig)) {
          for (var k3 = 0; k3 < listeP.length; k3++) {
            var c3 = listeP[k3];
            if (!c3) continue;
            if (normDig(c3.c) === cupDig) { existIdx = k3; break; }
            if (c3.sobeys && Array.isArray(c3.sobeys.codes) && c3.sobeys.codes.some(function (cd) { return normDig(cd) === cupDig; })) { existIdx = k3; break; }
          }
        }
        if (existIdx < 0 && nomNorm) {
          for (var k4 = 0; k4 < listeP.length; k4++) {
            var c4 = listeP[k4];
            if (c4 && normTxt(c4.n) === nomNorm) { existIdx = k4; break; }
          }
        }
        if (existIdx >= 0) {
          window.__editCatSource = null;
          fermerFiche();
          window.openForm(listeP[existIdx], existIdx);
          return;
        }
        var pObj = {
          n: x.nom || '',
          p: plu || '',
          c: cupTxt || '',
          cat: categorieLisible(x),
          tags: [],
          notes: '',
          img: '',
          _id: 'cc_' + x.id + '_' + (x.section || ''),
          catId: x.id,
          sobeys: {
            cmd: x.sap ? [String(x.sap)] : [],
            codes: cupTxt ? [cupTxt] : []
          },
          __fromCatComplet: true
        };
        if (x.photo) pObj.photo = x.photo;
        window.__editCatSource = pObj;
        fermerFiche();
        window.openForm(pObj, -1);
      };
    }
    try { ov.scrollTop = 0; } catch (e) {}
  }
  function fermerFiche() {
    var ov = document.getElementById('ccFiche');
    if (ov) ov.hidden = true;
    document.body.classList.remove('cc-ouvert');
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') fermerFiche(); });

  function surveillerAssoc() {
    if (!window.MutationObserver || !document.body) return;
    new MutationObserver(function () {
      var m = document.getElementById('sobAssocModal');
      if (!m || !etat.pret) return;
      if (m.hidden) { m.dataset.ccTraite = ''; return; }
      if (m.dataset.ccTraite === '1') return;
      var s = document.getElementById('s');
      if (!s || !s.classList.contains('active')) return;
      var codeEl = document.getElementById('sobAssocCode');
      var code = codeEl ? codeEl.value : '';
      var hits = resultatsCode(code);
      if (!hits.length) { m.dataset.ccTraite = '1'; return; }
      m.dataset.ccTraite = '1';
      var fermer = document.getElementById('sobAssocFermerB');
      if (fermer) fermer.click(); else m.hidden = true;
      var qEl = document.getElementById('q');
      if (qEl && qEl.value !== String(code)) { qEl.value = String(code); }
      try { if (typeof renderMain === 'function') renderMain(); } catch (e) {}
      if (hits.length === 1) ouvrirFiche(hits[0].__catComplet);
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  }

  function style() {
    var css =
      '.v12-sel{flex:1 1 100%;width:100%;min-width:0;max-width:100%;background:#222;color:#eee;border:1px solid #444;border-radius:8px;padding:9px 8px;font-size:14px}' +
      '.v12-pills-in{flex:1 1 100%;display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding-top:2px}' +
      '.v12-pill{flex:0 0 auto;background:#1f2a22;color:#cde8cd;border:1px solid #3b6e3b;border-radius:999px;padding:5px 10px;font-size:12px;font-weight:600;white-space:nowrap;cursor:pointer;min-height:30px}' +
      '.v12-pill.on{background:#2e7d32;color:#fff;border-color:#66bb6a}' +
      '.v12-cnt{font-size:11.5px;color:#9ccc65;font-weight:700;margin-left:auto;white-space:nowrap}' +
      '.v12-reset{flex:0 0 auto;background:#3a2222;color:#ffcdd2;border:1px solid #e57373;border-radius:999px;padding:4px 9px;font-size:11.5px;font-weight:600;cursor:pointer;min-height:28px}' +
      '.cc-badges{margin-top:3px;display:flex;gap:4px;flex-wrap:wrap;align-items:center}' +
      '.cc-badge{font-size:11px;padding:1px 6px;border-radius:8px;border:1px solid #777;color:#bbb;line-height:1.5}' +
      '.cc-badge.cc-actif{border-color:#66bb6a;color:#c8e6c9;background:rgba(46,125,50,.22);font-weight:600}' +
      '.cc-badge.cc-nd{border-color:#8d6e63;color:#bcaaa4}.cc-badge.cc-sec{border-color:#546e7a;color:#b0bec5}' +
      '.cc-badge.cc-fourn{border-color:#4fc3f7;color:#b3e5fc;background:rgba(79,195,247,.1)}' +
      '.cc-badge.cc-cat{border-color:#81c784;color:#c8e6c9;background:rgba(129,199,132,.08)}' +
      '.cc-badge.cc-date{border-color:#78909c;color:#cfd8dc;background:rgba(120,144,156,.12)}' +
      '.cc-badge.cc-spe-on{border-color:#ff7043;color:#ffccbc;background:rgba(255,112,67,.18);font-weight:600}' +
      '.cc-badge.cc-spe-off{border-color:#ffb74d;color:#ffe0b2;background:rgba(255,183,77,.12)}' +
      '.cc-spe-banner{margin:10px 0;padding:8px 10px;border-radius:8px;font-size:.88em;font-weight:700;text-align:left}' +
      '.cc-spe-banner.actif{background:#3e1c14;border:1px solid #ff7043;color:#ffccbc}' +
      '.cc-spe-banner.expire{background:#2c2416;border:1px solid #ffb74d;color:#ffe0b2}' +
      '.cc-spe-sub{font-weight:400;font-size:.85em;margin-top:3px;color:#ddd}' +
      '.cc-sap{font-size:11px;color:#888}' +
      '.cc-fiche{position:fixed;inset:0;background:#111;color:#eee;z-index:10150;overflow:auto;padding:env(safe-area-inset-top,0px) 0 40px}' +
      '.cc-fiche[hidden]{display:none}.cc-top{padding:8px 10px 0}.cc-detail{max-width:520px;margin:0 auto;padding:12px;text-align:center}' +
      '.cc-badges-fiche{justify-content:center;margin-bottom:8px}.cc-nom{font-size:1.3em;font-weight:700;margin:6px 0}' +
      '.cc-muted{color:#999;font-size:.8em;margin:4px 0}.cc-t{margin:12px auto;text-align:left;width:100%}' +
      '.cc-t td{padding:4px 6px;border-bottom:1px solid #333}.cc-t td:first-child{color:#aaa;width:45%}' +
      '.cc-codes{display:flex;flex-direction:column;gap:10px;align-items:center;margin-top:12px}' +
      '.cc-code{background:#fff;color:#111;border-radius:8px;padding:6px 10px;max-width:100%}.cc-code-t{font-size:.8em;font-weight:700}.cc-scan{font-size:.85em}' +
      '.cc-code .cc-muted{color:#555}';
    var st = document.createElement('style'); st.id = 'ccStyle'; st.textContent = css; document.head.appendChild(st);
  }

  function demarrer() {
    style();
    var essais = 0;
    (function attente() { if (brancher() || essais++ > 100) { rafraichirRecherche(); return; } setTimeout(attente, 100); })();
    surveillerAssoc();
    chargerAnnexes();
    chargerCatalogue();
  }
  window.CatalogueComplet = {
    etat: etat,
    resultats: resultatsCatalogue,
    resultatsCode: resultatsCode,
    codesBarres: codesBarres,
    ouvrir: ouvrirFiche,
    fermer: fermerFiche,
    recalculer: function () { idxCache = null; recalculer(); return etat.stats; },
    trouverDansCatalogue: trouverDansCatalogue,
    infoProduitP: infoProduitP,
    semaineSobeys: semaineSobeys,
    statutSpecial: statutSpecial,
    dateCourte: dateCourte,
    comparerDates: comparerDates,
    categorieLisible: categorieLisible,
    estPlante: estPlante
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();
})();
