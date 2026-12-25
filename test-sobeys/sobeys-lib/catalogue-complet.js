/* PLU IGA — Catalogue fournisseurs complet (PDF 199 pages du 22 déc. 2026), recherche seulement.
   Lecture seule : n'écrit jamais dans plu_data.json, ne déclenche aucune sauvegarde GitHub.
   Priorité : plu_data.json / bottin hebdo > catalogue complet. Aucun doublon PLU / CUP / SAP affiché. */
(function () {
  'use strict';
  if (window.CatalogueComplet) return;
  var TEST = window.SOBEYS_TEST || {};
  var PREFIX = TEST.racinePage || '';
  var CACHE_KEY = (TEST.prefixe || '') + 'catalogue_complet_v1';
  var GH = 'https://maxconsolemaintenance.github.io/plu-iga/sobeys/catalogue-complet.json';
  var etat = { lignes: [], prets: [], pret: false, source: '' };

  function digits(s) { return String(s == null ? '' : s).replace(/\D/g, ''); }
  function store() { try { return window.LS || window.localStorage; } catch (e) { return null; } }
  function fold(s) {
    s = String(s == null ? '' : s);
    try { if (window.PLUv10 && PLUv10.fold) return PLUv10.fold(s); } catch (e) {}
    return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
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
    // sans chiffre de contrôle (scan / CUP à 12 chiffres)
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

  /* ---------- Index des produits existants (plu_data + bottin hebdo + codes supplémentaires) ---------- */
  var idxCache = null, idxSig = '';
  function bottin() {
    try {
      if (window.SobeysUI && typeof SobeysUI.etatV5 === 'function') { /* rien */ }
    } catch (e) {}
    return etat.bottin || null;
  }
  function existants() {
    var P = [];
    try { if (typeof window.P !== 'undefined' && Array.isArray(window.P)) P = window.P; } catch (e) {}
    if (!P.length) { try { if (typeof P !== 'undefined') {} } catch (e) {} }
    try { P = (0, eval)('typeof P !== "undefined" && Array.isArray(P) ? P : []'); } catch (e) { P = []; }
    var b = bottin();
    var tags = etat.tags || null;
    var sig = [P, P.length, b, tags].join('|') + '|' + (b && b.lignes ? b.lignes.length : 0);
    if (idxCache && idxSig === sig) return idxCache;
    var plus = {}, cups = {}, saps = {};
    function addCode(code) {
      if (!code) return;
      var p = pluDeCode(code); if (p) plus[p] = 1;
      cupKeys(code).forEach(function (k) { cups[k] = 1; });
    }
    (P || []).forEach(function (p) {
      if (!p) return;
      var pp = String(p.p || '').trim().replace(/^0+/, ''); if (pp) plus[pp] = 1;
      addCode(p.c);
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
    idxCache = { plus: plus, cups: cups, saps: saps };
    idxSig = sig;
    return idxCache;
  }
  function doublonExistant(x, ex) {
    if (plusEffectifs(x).some(function (p) { return ex.plus[p]; })) return true;
    if (cupKeys(x.cup).some(function (k) { return ex.cups[k]; })) return true;
    var s = sapKey(x.sap); if (s && ex.saps[s]) return true;
    return false;
  }
  function rang(x) { return x.section === 'Entrepot' ? 0 : 1; }
  function recalculer() {
    var ex = existants();
    var ordre = etat.lignes.map(function (x, i) { return i; }).sort(function (a, b) { return rang(etat.lignes[a]) - rang(etat.lignes[b]) || a - b; });
    var vusP = {}, vusC = {}, out = [], bloques = 0, internes = 0;
    ordre.forEach(function (i) {
      var x = etat.lignes[i];
      if (doublonExistant(x, ex)) { bloques++; return; }
      var ps = plusEffectifs(x), ck = cupKeys(x.cup);
      if (ps.some(function (p) { return vusP[p]; }) || ck.some(function (k) { return vusC[k]; })) { internes++; return; }
      ps.forEach(function (p) { vusP[p] = 1; });
      ck.forEach(function (k) { vusC[k] = 1; });
      out.push(x);
    });
    etat.prets = out;
    etat.stats = { total: etat.lignes.length, bloquesExistants: bloques, doublonsInternes: internes, affichables: out.length };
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
        try { var st = store(); var c = st && st.getItem(CACHE_KEY); if (c) { var j = JSON.parse(c); if (j && Array.isArray(j.lignes)) return Promise.resolve({ j: j, src: 'cache' }); } } catch (e) {}
        return Promise.resolve(null);
      }
      var u = urls[i++];
      return lireJson(u).then(function (j) { return { j: j, src: u }; }, suivant);
    }
    return suivant().then(function (r) {
      if (!r) return;
      etat.lignes = r.j.lignes; etat.dateCatalogue = r.j.dateCatalogue || ''; etat.source = r.src; etat.pret = true;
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
      fetch(PREFIX + 'sobeys/tags.json?t=' + t, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
    ]).then(function (a) {
      if (a[0] && Array.isArray(a[0].lignes)) etat.bottin = a[0];
      if (a[1]) etat.tags = a[1];
      idxCache = null;
      if (etat.pret) { recalculer(); rafraichirRecherche(); }
    });
  }

  /* ---------- Recherche ---------- */
  function pluAffiche(x) { var ps = plusEffectifs(x); return ps.length ? ps[0] : ''; }
  function correspond(x, q, qf, qd, numerique) {
    if (numerique && String(x.sousCategorie || '') === qd) return true;
    if (numerique) {
      var s = qd.replace(/^0+/, '');
      if (!s) return false;
      var ps = plusEffectifs(x);
      if (ps.some(function (p) { return p === s || p.indexOf(s) === 0; })) return true;
      var all = digits(x.cup) + ' ' + digits(x.sap) + ' ' + digits(x.ax);
      if (sapKey(x.sap) && (sapKey(x.sap) === s || (qd.length >= 3 && sapKey(x.sap).indexOf(qd) === 0))) return true;
      var cupD = digits(x.cup).replace(/^0+/, '');
      if (qd.length >= 6 && cupD && (cupD === s || cupD.indexOf(s) === 0 || cupD === s.slice(0, -1))) return true;
      if (qd.length >= 7) { var sansCtrl = qd.slice(0, -1); if (digits(x.cup) && digits(x.cup).replace(/^0+/, '') === sansCtrl.replace(/^0+/, '')) return true; }
      if (qd.length >= 7) {
        var m = /^0?2(\d{5})\d{5}\d?$/.exec(qd.length === 11 ? '0' + qd : qd);
        if (m && ps.indexOf(m[1].replace(/^0+/, '')) >= 0) return true;
      }
      return fold(x.nom).indexOf(qf) >= 0;
    }
    var mots = qf.split(/\s+/).filter(Boolean);
    var texte = fold(x.nom) + ' ' + fold(x.sousCategorie) + ' ' + fold(x.section === 'Entrepot' ? 'entrepot entrepôt' : 'direct') + ' ' + fold(x.format);
    return mots.length > 0 && mots.every(function (w) { return texte.indexOf(w) >= 0; });
  }
  function objetProduit(x) {
    if (x.__obj) return x.__obj;
    var plu = pluAffiche(x);
    var o = { n: x.nom, p: plu, c: '', cat: '', tags: [], notes: '', img: '', _id: 'cc_' + x.id + '_' + (x.section || ''), __catComplet: x };
    x.__obj = o;
    return o;
  }
  function resultatsCatalogue(query) {
    if (!etat.pret) return [];
    var q = String(query || '').trim();
    if (!q) return [];
    var cat = (document.getElementById('catF') || {}).value || '';
    var tag = (document.getElementById('tagF') || {}).value || '';
    if (cat || tag) return [];
    recalculer();
    var numerique = /^\d[\d\s-]*$/.test(q);
    var qd = digits(q), qf = fold(q);
    return etat.prets.filter(function (x) { return correspond(x, q, qf, qd, numerique); }).map(objetProduit);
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
    var origFilter = window.filterList;
    window.filterList = filterList = function (query) {
      var base = origFilter.apply(this, arguments) || [];
      try {
        var q = String(query || '').trim();
        if (!q || !etat.pret) return base;
        var ajout = resultatsCatalogue(q);
        if (!ajout.length) return base;
        // sécurité : jamais un objet catalogue déjà présent
        var ids = {};
        base.forEach(function (p) { if (p && p.__catComplet) ids[p._id] = 1; });
        ajout = ajout.filter(function (p) { return !ids[p._id]; });
        var out = base.concat(ajout);
        if (typeof window.__v63TotalRes === 'number' && window.__v63TotalRes >= base.length) window.__v63TotalRes = window.__v63TotalRes + ajout.length;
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
      if (!p || !p.__catComplet) return;
      var x = p.__catComplet;
      row.classList.add('cc-item');
      row.setAttribute('data-cc', '1');
      var info = row.querySelector('.info') || row;
      if (!info.querySelector('.cc-badges')) {
        var b = document.createElement('div');
        b.className = 'cc-badges';
        b.innerHTML = '<span class="cc-badge cc-nd">Non dispo chez Sobeys</span> <span class="cc-badge cc-sec">' + esc(sectionLabel(x)) + '</span>' +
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
      if (qEl && qEl.value.trim() && typeof renderMain === 'function') renderMain();
    } catch (e) {}
  }

  /* ---------- Codes-barres (max 3 uniques : CUP unitaire, UPC-A PLU 02-XXXXX-00000, PLU simple) ---------- */
  function controle(d12ouMoins) {
    var t = 0;
    for (var i = 0; i < d12ouMoins.length; i++) {
      var v = Number(d12ouMoins[d12ouMoins.length - 1 - i]);
      t += (i % 2 === 0) ? v * 3 : v;
    }
    return String((10 - t % 10) % 10);
  }
  function codesBarres(x) {
    var out = [], vus = {};
    function ajout(o) { if (!o || !o.valeur || vus[o.valeur]) return; vus[o.valeur] = 1; out.push(o); }
    var cup = digits(x.cup);
    var cupEstPlu = !!pluDeCode(x.cup);
    if (cup && !cupEstPlu) {
      var d = cup;
      if (d.length === 14 && d[0] === '0') d = d.slice(1);
      if (d.length === 13) {
        if (d[0] === '0') ajout({ type: 'cup', titre: '🏷️ CUP unitaire (UPC-A)', valeur: d.slice(1), format: 'UPC', texte: d.slice(1) });
        else ajout({ type: 'cup', titre: '🏷️ CUP unitaire (EAN-13)', valeur: d, format: 'EAN13', texte: d });
      } else if (d.length === 12) {
        ajout({ type: 'cup', titre: '🏷️ CUP unitaire (UPC-A)', valeur: d, format: 'UPC', texte: d });
      } else if (d.length === 8) {
        ajout({ type: 'cup', titre: '🏷️ CUP unitaire (EAN-8)', valeur: d, format: 'EAN8', texte: d });
      } else if (d.length >= 6) {
        ajout({ type: 'cup', titre: '🏷️ CUP unitaire', valeur: d, format: 'CODE128', texte: d });
      }
    }
    var plu = pluAffiche(x);
    if (plu && /^\d{4,5}$/.test(plu)) {
      var corps = '02' + plu.padStart(5, '0') + '00000';
      var upc = corps + controle(corps);
      ajout({ type: 'plu-upc', titre: '🍋 Code PLU UPC-A', valeur: upc, format: 'UPC', texte: upc, sous: '02-' + plu.padStart(5, '0') + '-00000' });
      ajout({ type: 'plu', titre: 'PLU', valeur: 'PLU:' + plu, format: 'CODE128', barcode: plu, texte: plu });
    }
    return out.slice(0, 3);
  }

  /* ---------- Fiche lecture seule ---------- */
  function argent(v) { return v == null || v === '' ? '—' : Number(v).toFixed(2).replace('.', ',') + ' $'; }
  function dateFr(s) { var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(s || '')); return m ? m[3] + '/' + m[2] + '/' + m[1] : String(s || ''); }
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
    var ligne = function (t, v) { return v == null || v === '' ? '' : '<tr><td>' + t + '</td><td>' + v + '</td></tr>'; };
    var codes = codesBarres(x).map(function (c, i) {
      return '<div class="cc-code" data-kind="' + c.type + '"><div class="cc-code-t">' + c.titre + '</div><svg class="cc-bc" id="ccBc' + i + '"></svg>' +
        '<div class="cc-scan">' + esc(c.texte) + '</div>' + (c.sous ? '<div class="cc-muted">' + esc(c.sous) + '</div>' : '') + '</div>';
    }).join('');
    ov.innerHTML = '<div class="cc-top"><button type="button" class="btn back" id="ccRetour">Retour</button></div>' +
      '<div class="cc-detail">' +
      '<div class="cc-badges cc-badges-fiche"><span class="cc-badge cc-nd">Non dispo chez Sobeys</span> <span class="cc-badge cc-sec">' + esc(sectionLabel(x)) + '</span></div>' +
      '<div class="dname cc-nom">' + esc(x.nom) + '</div>' +
      '<div class="cc-muted">Catalogue fournisseurs du ' + esc(dateFr(etat.dateCatalogue || '2026-12-22')) + ' — lecture seule</div>' +
      '<table class="sob-t cc-t">' +
      ligne('PLU', plu ? '<b>' + esc(plu) + '</b>' : '—') +
      ligne('CUP', cupTxt ? esc(cupTxt) : '—') +
      ligne('SAP (# commande)', x.sap ? '<b>' + esc(x.sap) + '</b>' : '—') +
      ligne('Format', esc(x.format || '—')) +
      ligne('Coût unitaire', '<b>' + argent(x.coutUnitaire) + '</b>') +
      ligne('Coûtant (caisse)', argent(x.coutCaisse)) +
      ligne('Vendant', '<b>' + esc(x.vendantTexte || argent(x.vendant)) + '</b>') +
      ligne('Marge', x.marge == null || x.marge === '' ? '—' : esc(String(x.marge).replace('.', ',')) + ' %') +
      ligne('Type fournisseur', esc(sectionLabel(x))) +
      ligne('Sous-catégorie', esc(x.sousCategorie || '—')) +
      ligne('Durée de vie', x.dureeVie ? esc(x.dureeVie) + ' j' : '') +
      ligne('Page du catalogue', x.page) +
      '</table>' +
      '<div class="cc-codes">' + (codes || '<div class="cc-muted">Aucun code-barres disponible</div>') + '</div>' +
      '</div>';
    ov.hidden = false;
    document.body.classList.add('cc-ouvert');
    document.getElementById('ccRetour').onclick = fermerFiche;
    codesBarres(x).forEach(function (c, i) {
      var svg = document.getElementById('ccBc' + i);
      if (!svg || !window.JsBarcode) return;
      try {
        var val = c.barcode || ((c.format === 'UPC' || c.format === 'EAN13' || c.format === 'EAN8') ? c.valeur.slice(0, -1) : c.valeur);
        if (c.format === 'UPC' && val.length === 12 && val[0] === '0') val = val.slice(1);
        JsBarcode(svg, val, { format: c.format, width: 2, height: 50, displayValue: true, fontSize: 14, margin: 8, background: '#fff' });
      } catch (e) { console.warn('code-barres catalogue', e); }
    });
    try { ov.scrollTop = 0; } catch (e) {}
  }
  function fermerFiche() {
    var ov = document.getElementById('ccFiche');
    if (ov) ov.hidden = true;
    document.body.classList.remove('cc-ouvert');
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') fermerFiche(); });

  /* ---------- Scan : si le code n'existe pas dans plu_data / bottin mais existe au catalogue complet ---------- */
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
      if (!hits.length) return;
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
    var css = '.cc-badges{margin-top:3px;display:flex;gap:4px;flex-wrap:wrap;align-items:center}' +
      '.cc-badge{font-size:11px;padding:1px 6px;border-radius:8px;border:1px solid #777;color:#bbb;line-height:1.5}' +
      '.cc-badge.cc-nd{border-color:#8d6e63;color:#bcaaa4}.cc-badge.cc-sec{border-color:#546e7a;color:#b0bec5}' +
      '.cc-sap{font-size:11px;color:#888}' +
      '.cc-fiche{position:fixed;inset:0;background:#111;color:#eee;z-index:9000;overflow:auto;padding:0 0 40px}' +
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
    recalculer: function () { idxCache = null; recalculer(); return etat.stats; },
    fermer: fermerFiche
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();
})();
