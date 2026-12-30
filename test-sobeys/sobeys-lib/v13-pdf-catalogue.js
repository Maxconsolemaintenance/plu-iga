/* PLU IGA V13.0 — Module PDF Sobeys 200 pages (hybride chiffres + ML Kit OCR natif Android + mode rapide Web/iOS),
   protégé par le NIP administrateur existant (window.SobeysUI.exigerNipAdmin). */
(function () {
  'use strict';
  if (window.V13PdfCatalogue) return;

  var GH_OWNER = 'maxconsolemaintenance';
  var GH_REPO = 'plu-iga';
  var GH_PATH = 'sobeys/catalogue-complet.json';
  var TEST = window.SOBEYS_TEST || {};
  var PREFIX = TEST.racinePage || '';

  var state = {
    ouvert: false,
    enCours: false,
    annule: false,
    modeCompletOcr: false,
    fichierNom: '',
    fichierTaille: 0,
    dateListe: '',
    resultat: null,
    catalogue: null,
    diff: null,
    filtreApercu: 'tous',
    rechercheApercu: ''
  };

  function $(id) { return document.getElementById(id); }
  function store() { try { return window.LS || window.localStorage; } catch (e) { return null; } }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function digits(s) { return String(s == null ? '' : s).replace(/\D/g, ''); }
  function normId(s) { return digits(s).replace(/^0+/, ''); }
  function cleanNumSpaces(s) {
    return String(s == null ? '' : s).replace(/(\d)\s+(?=[\d.,])/g, '$1').replace(/\s+/g, ' ').trim();
  }
  function parsePrice(s) {
    var c = cleanNumSpaces(s).replace(/,/g, '.');
    // Sobeys format: "1 / 6.99 $" or "2 / 5.00 $" -> take the dollar amount after "/"
    var mSlash = /\/\s*(\d+(?:\.\d{1,2})?)/.exec(c);
    if (mSlash) {
      var vs = parseFloat(mSlash[1]);
      return isFinite(vs) ? Math.round(vs * 100) / 100 : null;
    }
    var mDec = /(\d+\.\d{1,2})/.exec(c);
    if (mDec) {
      var vd = parseFloat(mDec[1]);
      return isFinite(vd) ? Math.round(vd * 100) / 100 : null;
    }
    var mInt = /(\d+)\s*\$/.exec(c);
    if (mInt) {
      var vi = parseFloat(mInt[1]);
      return isFinite(vi) ? Math.round(vi * 100) / 100 : null;
    }
    return null;
  }
  function parseMargin(s) {
    var c = cleanNumSpaces(s).replace(/,/g, '.');
    var m = /(-?\d+(?:\.\d{1,2})?)\s*%/.exec(c);
    return m ? parseFloat(m[1]) : null;
  }
  function aujourdhuiIso() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function parsePdfCreationDate(raw) {
    var m = /D:(\d{4})(\d{2})(\d{2})/.exec(String(raw || ''));
    return m ? (m[1] + '-' + m[2] + '-' + m[3]) : '';
  }
  function semaineJeudiMercredi(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    var d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0) : new Date();
    var dow = d.getDay(); // 0=dim..4=jeu..6=sam
    var diffToThu = (dow >= 4) ? (dow - 4) : (dow + 3);
    var debut = new Date(d.getTime() - diffToThu * 86400000);
    var fin = new Date(debut.getTime() + 6 * 86400000);
    function toIso(x) {
      return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
    }
    return { debut: toIso(debut), fin: toIso(fin) };
  }
  function estModeNatif() {
    try {
      return !!(window.AndroidPdfOcr && typeof window.AndroidPdfOcr.isAvailable === 'function' && window.AndroidPdfOcr.isAvailable());
    } catch (e) { return false; }
  }
  function estAdminOuvert() {
    try {
      return !!(window.SobeysUI && typeof window.SobeysUI.adminOuvert === 'function' && window.SobeysUI.adminOuvert());
    } catch (e) { return false; }
  }
  async function chargerPdfJs() {
    if (window.__v13PdfJsMod) return window.__v13PdfJsMod;
    var base = PREFIX + 'sobeys-lib/';
    var mod = await import('./pdf.min.js').catch(function () { return import(base + 'pdf.min.js'); });
    try {
      if (mod && mod.GlobalWorkerOptions) {
        mod.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.js';
      }
    } catch (e) {}
    window.__v13PdfJsMod = mod;
    return mod;
  }

  /* =====================================================================
     1. PARSEUR HYBRIDE PDF SOBEYS 200 PAGES (CHIFFRES + COORDONNÉES OCR)
     ===================================================================== */
  function extraireLignesPage(items, pageNo, totalPages) {
    var anchors = items
      .filter(function (i) { return i.s.indexOf('%') >= 0 && i.y >= 110 && i.y <= 160 && i.x >= 145; })
      .sort(function (a, b) { return a.x - b.x; });

    var section = (totalPages >= 150) ? (pageNo <= 102 ? 'Entrepot' : 'Direct') : 'Entrepot';
    var rows = [];
    for (var k = 0; k < anchors.length; k++) {
      var ax = anchors[k].x;
      var l1 = [], l2 = [], l3 = [];
      for (var j = 0; j < items.length; j++) {
        var it = items[j];
        if (it.x >= ax - 13 && it.x <= ax - 4) l1.push(it);
        else if (it.x >= ax - 3 && it.x <= ax + 3) l2.push(it);
        else if (it.x >= ax + 6 && it.x <= ax + 16) l3.push(it);
      }
      function pick(arr, yMin, yMax) {
        return arr
          .filter(function (i) { return i.y >= yMin && i.y < yMax; })
          .sort(function (a, b) { return a.y - b.y; })
          .map(function (i) { return i.s; })
          .join(' ');
      }
      var subcat = digits(pick(l1, 140, 210));
      var fmt = cleanNumSpaces(pick(l2, 0, 65));
      var vendTxt = cleanNumSpaces(pick(l2, 65, 115));
      var margeVal = parseMargin(anchors[k].s);
      var coutUnTxt = cleanNumSpaces(pick(l2, 155, 210));
      var pluRaw = digits(pick(l3, 0, 65));
      var plu = '';
      if (pluRaw) {
        var stripped = pluRaw.replace(/^0+/, '');
        if (stripped.length >= 4 && stripped.length <= 5) plu = stripped;
      }
      var coutCseTxt = cleanNumSpaces(pick(l3, 65, 115));
      var durTxt = cleanNumSpaces(pick(l3, 115, 155));
      var cup = digits(pick(l3, 195, 300));
      var sap = digits(pick(l3, 700, 795));
      var sapNorm = sap.replace(/^0+/, '');
      var vendant = parsePrice(vendTxt);
      var coutUn = parsePrice(coutUnTxt);
      var coutCse = parsePrice(coutCseTxt);

      rows.push({
        page: pageNo,
        ax: Math.round(ax * 10) / 10,
        section: section,
        sousCategorie: subcat,
        format: fmt,
        vendant: vendant,
        vendantTexte: vendTxt,
        marge: margeVal,
        coutUnitaire: coutUn,
        coutCaisse: coutCse,
        dureeVie: durTxt,
        plu: plu,
        pluRaw: pluRaw,
        cup: cup,
        sap: sapNorm || sap,
        sapBrut: sap,
        // Coordonnées PDF (pts, page 612x792) de la bande du nom produit (pour ML Kit OCR natif)
        ocrRect: {
          x: Math.max(0, Math.round(ax - 12)),
          y: 295,
          w: 28,
          h: 405
        }
      });
    }
    return rows;
  }

  async function analyserPdf(source, opts) {
    opts = opts || {};
    var pdfjs = opts.pdfjs || await chargerPdfJs();
    var onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : function () {};
    var docParams = (typeof source === 'string')
      ? { url: source, isEvalSupported: false }
      : { data: source, isEvalSupported: false, useWorkerFetch: false };
    var doc = await pdfjs.getDocument(docParams).promise;
    var numPages = doc.numPages;
    var meta = await doc.getMetadata().catch(function () { return null; });
    var dateDetectee = parsePdfCreationDate(meta && meta.info && (meta.info.CreationDate || meta.info.ModDate));

    var lignes = [];
    for (var pno = 1; pno <= numPages; pno++) {
      if (opts.shouldCancel && opts.shouldCancel()) {
        try { await doc.destroy(); } catch (e) {}
        throw new Error('Analyse annulée.');
      }
      var page = await doc.getPage(pno);
      var tc = await page.getTextContent();
      var items = [];
      for (var i = 0; i < tc.items.length; i++) {
        var it = tc.items[i];
        if (!it.str || !it.str.trim()) continue;
        items.push({ s: it.str.trim(), x: it.transform[4], y: it.transform[5] });
      }
      var pageRows = extraireLignesPage(items, pno, numPages);
      for (var r = 0; r < pageRows.length; r++) lignes.push(pageRows[r]);
      page.cleanup();
      if (pno === 1 || pno % 5 === 0 || pno === numPages) {
        onProgress({ phase: 'chiffres', page: pno, total: numPages, count: lignes.length });
      }
    }
    try { await doc.destroy(); } catch (e) {}
    return {
      numPages: numPages,
      dateDetectee: dateDetectee || aujourdhuiIso(),
      lignes: lignes
    };
  }

  /* =====================================================================
     2. FUSION AVEC LE CATALOGUE CONNU + OCR ML KIT + DIFF
     ===================================================================== */
  function indexerConnus(existingCat, pluList, bottinCat) {
    var bySap = new Map(), byPlu = new Map(), byCup = new Map();
    var oldLignes = (existingCat && existingCat.lignes) || [];
    for (var i = 0; i < oldLignes.length; i++) {
      var x = oldLignes[i];
      if (!x) continue;
      if (x.sap) bySap.set(normId(x.sap), x);
      if (x.plu) byPlu.set(normId(x.plu), x);
      if (x.cup) byCup.set(normId(x.cup), x);
    }
    var byPluP = new Map(), byCupP = new Map(), byCmdP = new Map();
    var pArr = Array.isArray(pluList) ? pluList : [];
    for (var j = 0; j < pArr.length; j++) {
      var p = pArr[j];
      if (!p) continue;
      if (p.p) byPluP.set(normId(p.p), p);
      if (p.c) byCupP.set(normId(p.c), p);
      var cmds = (p.sobeys && p.sobeys.cmd) || [];
      for (var c = 0; c < cmds.length; c++) byCmdP.set(normId(cmds[c]), p);
    }
    var byCmdB = new Map();
    var bArr = (bottinCat && bottinCat.lignes) || [];
    for (var b = 0; b < bArr.length; b++) {
      var bl = bArr[b];
      if (bl && bl.cmd) byCmdB.set(normId(bl.cmd), bl);
    }
    return { bySap: bySap, byPlu: byPlu, byCup: byCup, byPluP: byPluP, byCupP: byCupP, byCmdP: byCmdP, byCmdB: byCmdB, oldLignes: oldLignes };
  }

  function devinerCategorieParSubcat(subcat, section) {
    var s = String(subcat || '');
    if (s.indexOf('050001') === 0) return 'Fruits frais';
    if (s.indexOf('050002') === 0) return 'Légumes frais';
    if (s.indexOf('050003') === 0 || s.indexOf('050004') === 0) return 'F&L préparés';
    if (s.indexOf('050005') === 0) return 'F&L valeur ajoutée';
    if (s.indexOf('052') === 0 || s.indexOf('053') === 0) return 'Plantes & fleurs';
    if (s.indexOf('030') === 0) return 'Aliments en vrac';
    return section === 'Direct' ? 'Fournisseur Direct' : 'Fruits & Légumes';
  }

  function construireCatalogueComplet(parsed, existingCat, pluList, bottinCat, ocrMap, dateForce) {
    var dateListe = dateForce || parsed.dateDetectee || aujourdhuiIso();
    var sem = semaineJeudiMercredi(dateListe);
    var idx = indexerConnus(existingCat, pluList, bottinCat);
    ocrMap = ocrMap || {};

    var lignesOut = [];
    var nouveaux = [];
    var prixChanges = [];
    var sansNom = [];
    var connus = 0;
    var ocrUtilises = 0;
    var vusSap = new Set();

    for (var i = 0; i < parsed.lignes.length; i++) {
      var r = parsed.lignes[i];
      var kSap = normId(r.sap);
      var kPlu = normId(r.plu);
      var kCup = normId(r.cup);
      if (kSap) vusSap.add(kSap);

      var prev = (kSap && idx.bySap.get(kSap)) || (kCup && idx.byCup.get(kCup)) || (kPlu && idx.byPlu.get(kPlu)) || null;
      var prodP = (kSap && idx.byCmdP.get(kSap)) || (kPlu && idx.byPluP.get(kPlu)) || (kCup && idx.byCupP.get(kCup)) || null;
      var prodB = (kSap && idx.byCmdB.get(kSap)) || null;

      var ocrKey = r.page + '_' + i;
      var ocrNom = (ocrMap[ocrKey] || '').replace(/\s+/g, ' ').trim();
      var nom = '';
      if (ocrNom && ocrNom.length >= 3) {
        nom = ocrNom;
        ocrUtilises++;
      } else if (prev && prev.nom) {
        nom = prev.nom;
        connus++;
      } else if (prodB && (prodB.nomSobeys || prodB.nom)) {
        nom = prodB.nomSobeys || prodB.nom;
        connus++;
      } else if (prodP && prodP.n) {
        nom = prodP.n;
        connus++;
      } else {
        nom = 'Produit #' + (r.sap || r.plu || r.cup || ('p' + r.page));
        sansNom.push(r);
      }

      var cat = (prev && prev.categorie) || devinerCategorieParSubcat(r.sousCategorie, r.section);
      var fourn = (prev && prev.fournisseur) || '';
      var id = 'cat_' + (r.sap || r.plu || r.cup || (r.page + '_' + i));

      var ligne = {
        id: id,
        nom: nom,
        plu: r.plu || (prev && prev.plu) || '',
        cup: r.cup || (prev && prev.cup) || '',
        sap: r.sap || '',
        ax: String(r.ax),
        section: r.section,
        sousCategorie: r.sousCategorie,
        format: r.format,
        vendant: r.vendant,
        vendantTexte: r.vendantTexte,
        coutUnitaire: r.coutUnitaire,
        coutCaisse: r.coutCaisse,
        marge: r.marge,
        dureeVie: r.dureeVie,
        page: r.page,
        horsBottinHebdo: !prodB,
        categorie: cat,
        fournisseur: fourn,
        dateListe: dateListe
      };
      lignesOut.push(ligne);

      if (!prev) {
        nouveaux.push(ligne);
      } else if (prev.vendant != null && r.vendant != null && Math.abs(prev.vendant - r.vendant) >= 0.01) {
        prixChanges.push({
          id: id,
          nom: nom,
          sap: r.sap,
          plu: ligne.plu,
          avant: prev.vendant,
          apres: r.vendant,
          ecart: Math.round((r.vendant - prev.vendant) * 100) / 100
        });
      }
    }

    var disparus = [];
    for (var d = 0; d < idx.oldLignes.length; d++) {
      var old = idx.oldLignes[d];
      var os = normId(old && old.sap);
      if (os && !vusSap.has(os)) disparus.push(old);
    }

    var catalogue = {
      version: 2,
      source: 'Import PDF Sobeys V13 (' + parsed.numPages + ' pages)',
      dateCatalogue: dateListe,
      dateListe: dateListe,
      semaineDebut: sem.debut,
      semaineFin: sem.fin,
      importId: 'v13_' + dateListe + '_' + Date.now(),
      stats: {
        total: lignesOut.length,
        pages: parsed.numPages,
        entrepot: lignesOut.filter(function (x) { return x.section === 'Entrepot'; }).length,
        direct: lignesOut.filter(function (x) { return x.section === 'Direct'; }).length,
        avecPlu: lignesOut.filter(function (x) { return !!x.plu; }).length,
        avecCup: lignesOut.filter(function (x) { return !!x.cup; }).length
      },
      lignes: lignesOut
    };

    return {
      catalogue: catalogue,
      diff: {
        total: lignesOut.length,
        pages: parsed.numPages,
        connus: connus,
        ocrUtilises: ocrUtilises,
        sansNom: sansNom.length,
        nouveaux: nouveaux,
        disparus: disparus,
        prixChanges: prixChanges,
        dateListe: dateListe,
        semaineDebut: sem.debut,
        semaineFin: sem.fin
      }
    };
  }

  /* =====================================================================
     3. EXPORTS TEXTE RECHERCHABLE / CSV / PDF TEXTE NATIF
     ===================================================================== */
  function genererTexteRecherchable(catalogue) {
    var lignes = (catalogue && catalogue.lignes) || [];
    var out = [
      'CATALOGUE SOBEYS — VERSION TEXTE RECHERCHABLE (PLU IGA V13.0)',
      'Date de liste : ' + (catalogue.dateListe || '') + ' | Semaine : ' + (catalogue.semaineDebut || '') + ' → ' + (catalogue.semaineFin || ''),
      'Total produits : ' + lignes.length + ' (' + ((catalogue.stats && catalogue.stats.pages) || 0) + ' pages)',
      '========================================================================',
      ''
    ];
    for (var i = 0; i < lignes.length; i++) {
      var x = lignes[i];
      var prix = x.vendant != null ? x.vendant.toFixed(2) + ' $' : (x.vendantTexte || '—');
      var cout = x.coutCaisse != null ? x.coutCaisse.toFixed(2) + ' $' : '—';
      var marge = x.marge != null ? x.marge.toFixed(1) + ' %' : '—';
      out.push(
        '[p.' + x.page + '] ' + x.nom +
        (x.plu ? ' | PLU ' + x.plu : '') +
        (x.sap ? ' | #' + x.sap : '') +
        (x.cup ? ' | CUP ' + x.cup : '') +
        (x.format ? ' | ' + x.format : '') +
        ' | Vend: ' + prix + ' | Cse: ' + cout + ' | Marge: ' + marge +
        (x.fournisseur ? ' | ' + x.fournisseur : '')
      );
    }
    return out.join('\n');
  }

  function genererCsv(catalogue) {
    var lignes = (catalogue && catalogue.lignes) || [];
    function q(v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; }
    var out = ['Page,Section,Categorie,Fournisseur,Nom,SAP,PLU,CUP,Format,Vendant,CoutUnitaire,CoutCaisse,MargePct,DateListe'];
    for (var i = 0; i < lignes.length; i++) {
      var x = lignes[i];
      out.push([
        x.page, x.section, x.categorie, x.fournisseur, x.nom, x.sap, x.plu, x.cup,
        x.format, x.vendant != null ? x.vendant : '', x.coutUnitaire != null ? x.coutUnitaire : '',
        x.coutCaisse != null ? x.coutCaisse : '', x.marge != null ? x.marge : '', x.dateListe
      ].map(q).join(','));
    }
    return '\uFEFF' + out.join('\n');
  }

  function telechargerFichierWeb(nom, mime, contenu) {
    if (estModeNatif() && typeof window.AndroidPdfOcr.exportTextFile === 'function') {
      window.AndroidPdfOcr.exportTextFile(nom, mime, contenu);
      return;
    }
    var blob = new Blob([contenu], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = nom;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
  }

  async function publierSurGithub(catalogue) {
    var s = store();
    var tok = (s && s.getItem('github_token') || '').trim();
    if (!tok) throw new Error('Token GitHub manquant dans Réglages. Configure-le pour publier.');
    var apiUrl = 'https://api.github.com/repos/' + GH_OWNER + '/' + GH_REPO + '/contents/' + GH_PATH;
    var headers = {
      'Authorization': 'Bearer ' + tok,
      'Accept': 'application/vnd.github+json',
      'Content-Type': 'application/json'
    };
    var sha = null;
    try {
      var g = await fetch(apiUrl, { headers: headers });
      if (g.ok) {
        var j = await g.json();
        sha = j && j.sha || null;
      }
    } catch (e) {}

    var jsonStr = JSON.stringify(catalogue);
    var bytes = new TextEncoder().encode(jsonStr);
    var bin = '';
    for (var i = 0; i < bytes.length; i += 8192) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    }
    var b64 = btoa(bin);
    var body = {
      message: 'Mise à jour catalogue-complet.json (PDF Sobeys ' + (catalogue.dateListe || '') + ' — ' + catalogue.lignes.length + ' produits)',
      content: b64
    };
    if (sha) body.sha = sha;
    var put = await fetch(apiUrl, { method: 'PUT', headers: headers, body: JSON.stringify(body) });
    if (!put.ok) {
      var txt = await put.text().catch(function () { return ''; });
      throw new Error('Échec GitHub (' + put.status + ') : ' + txt.slice(0, 140));
    }
    try {
      if (s) s.setItem((TEST.prefixe || '') + 'catalogue_complet_v3', jsonStr);
    } catch (e) {}
    return true;
  }

  /* =====================================================================
     4. PONT NATIF ANDROID ML KIT OCR (ASYNC + ZERO OOM)
     ===================================================================== */
  var _ocrResolve = null;
  var _ocrReject = null;

  window.__v13PdfProgress = function (info) {
    try {
      majProgression(info || {});
    } catch (e) {}
  };

  window.__v13PdfOcrDone = async function (res) {
    if (!_ocrResolve) return;
    var ok = _ocrResolve, ko = _ocrReject;
    _ocrResolve = null; _ocrReject = null;
    if (!res || !res.ok) {
      ko(new Error((res && res.error) || 'Erreur OCR ML Kit'));
      return;
    }
    try {
      if (res.url) {
        var r = await fetch(res.url + '?t=' + Date.now());
        var map = await r.json();
        ok(map || {});
      } else {
        ok(res.results || {});
      }
    } catch (e) {
      ko(e);
    }
  };

  window.__v13PdfSelected = function (info) {
    if (!info || !info.ok) {
      if (info && info.error && info.error !== 'cancelled') afficherStatut('Erreur : ' + info.error, true);
      return;
    }
    state.fichierNom = info.name || 'sobeys-200p.pdf';
    state.fichierTaille = info.size || 0;
    lancerTraitementPdf('/__v13_local_pdf__/input.pdf', true);
  };

  function lancerOcrNatif(regions) {
    return new Promise(function (resolve, reject) {
      if (!estModeNatif() || !regions.length) { resolve({}); return; }
      _ocrResolve = resolve;
      _ocrReject = reject;
      try {
        window.AndroidPdfOcr.ocrRegions(JSON.stringify({ regions: regions }));
      } catch (e) {
        _ocrResolve = null; _ocrReject = null;
        reject(e);
      }
    });
  }

  /* =====================================================================
     5. PIPELINE COMPLET + UI MOBILE (VERROUILLÉE PAR NIP ADMIN)
     ===================================================================== */
  function majProgression(info) {
    var box = $('v13PdfProg');
    var bar = $('v13PdfBar');
    var txt = $('v13PdfProgTxt');
    if (!box) return;
    box.hidden = false;
    var pct = info.total ? Math.min(100, Math.round((info.page / info.total) * 100)) : 0;
    if (bar) bar.style.width = pct + '%';
    if (txt) {
      if (info.phase === 'ocr') {
        txt.textContent = '🤖 OCR ML Kit hors ligne : zone ' + info.page + ' / ' + info.total + ' (' + pct + ' %)';
      } else {
        txt.textContent = '⚡ Lecture rapide des chiffres : page ' + info.page + ' / ' + info.total + ' (' + (info.count || 0) + ' produits)…';
      }
    }
  }

  function afficherStatut(msg, err) {
    var el = $('v13PdfMsg');
    if (!el) return;
    el.textContent = msg || '';
    el.style.color = err ? '#ef9a9a' : '#a5d6a7';
  }

  async function chargerCatalogueActuel() {
    try {
      if (window.CatalogueComplet && typeof window.CatalogueComplet.etat === 'function') {
        var e = window.CatalogueComplet.etat();
        if (e && e.lignes && e.lignes.length) return { lignes: e.lignes, dateListe: e.dateListe };
      }
    } catch (e) {}
    try {
      var r = await fetch(PREFIX + 'sobeys/catalogue-complet.json?t=' + Date.now());
      if (r.ok) return await r.json();
    } catch (e) {}
    return { lignes: [] };
  }

  async function lancerTraitementPdf(source, depuisNatif) {
    if (state.enCours) return;
    state.enCours = true;
    state.annule = false;
    state.resultat = null;
    state.catalogue = null;
    state.diff = null;
    afficherStatut('Ouverture du PDF ' + state.fichierNom + '…');
    var resEl = $('v13PdfRes');
    if (resEl) resEl.hidden = true;
    var cancelBtn = $('v13PdfCancelBtn');
    if (cancelBtn) cancelBtn.hidden = false;

    try {
      var parsed = await analyserPdf(source, {
        onProgress: majProgression,
        shouldCancel: function () { return state.annule; }
      });
      state.resultat = parsed;
      var dateIn = $('v13PdfDate');
      var dateChoisie = (dateIn && dateIn.value) || parsed.dateDetectee || aujourdhuiIso();
      if (dateIn && !dateIn.value) dateIn.value = dateChoisie;

      var existingCat = await chargerCatalogueActuel();
      var pluList = Array.isArray(window.P) ? window.P : [];
      var bottinCat = (window.SobeysUI && window.SobeysUI.etat && window.SobeysUI.etat.catalogue) || null;

      // Identifier les zones qui ont besoin d'OCR ML Kit (sur Android uniquement)
      var ocrMap = {};
      if (depuisNatif && estModeNatif()) {
        var idx = indexerConnus(existingCat, pluList, bottinCat);
        var regions = [];
        for (var i = 0; i < parsed.lignes.length; i++) {
          var r = parsed.lignes[i];
          var kSap = normId(r.sap), kPlu = normId(r.plu), kCup = normId(r.cup);
          var connu = (kSap && idx.bySap.has(kSap)) || (kCup && idx.byCup.has(kCup)) || (kPlu && idx.byPlu.has(kPlu)) || (kSap && idx.byCmdB.has(kSap));
          if (state.modeCompletOcr || !connu) {
            regions.push({
              id: r.page + '_' + i,
              page: r.page,
              x: r.ocrRect.x,
              y: r.ocrRect.y,
              w: r.ocrRect.w,
              h: r.ocrRect.h
            });
          }
        }
        if (regions.length > 0 && !state.annule) {
          afficherStatut('🤖 OCR ML Kit hors ligne sur ' + regions.length + ' produit' + (regions.length > 1 ? 's' : '') + '…');
          ocrMap = await lancerOcrNatif(regions);
        }
      }

      var built = construireCatalogueComplet(parsed, existingCat, pluList, bottinCat, ocrMap, dateChoisie);
      state.catalogue = built.catalogue;
      state.diff = built.diff;
      afficherStatut('✅ Analyse terminée : ' + built.diff.total + ' produits lus sur ' + built.diff.pages + ' pages.');
      rendreApercu();
    } catch (e) {
      afficherStatut('❌ ' + (e && e.message ? e.message : String(e)), true);
    } finally {
      state.enCours = false;
      if (cancelBtn) cancelBtn.hidden = true;
    }
  }

  function rendreApercu() {
    var box = $('v13PdfRes');
    if (!box || !state.diff || !state.catalogue) return;
    box.hidden = false;
    var d = state.diff;
    var natif = estModeNatif();
    var summary = $('v13PdfStats');
    if (summary) {
      summary.innerHTML =
        '<div class="v13-kpis">' +
          '<div class="v13-kpi"><b>' + d.total + '</b><span>Produits lus (' + d.pages + ' p.)</span></div>' +
          '<div class="v13-kpi"><b>' + d.connus + '</b><span>Reconnus instant.</span></div>' +
          '<div class="v13-kpi"><b>' + d.ocrUtilises + '</b><span>Lus par ML Kit OCR</span></div>' +
          '<div class="v13-kpi"><b>' + d.prixChanges.length + '</b><span>Prix changés</span></div>' +
          '<div class="v13-kpi"><b>' + d.nouveaux.length + '</b><span>Nouveaux</span></div>' +
          '<div class="v13-kpi"><b>' + d.disparus.length + '</b><span>Disparus</span></div>' +
        '</div>' +
        '<div class="v13-sem-note">📅 Liste du <b>' + esc(d.dateListe) + '</b> · Semaine jeudi → mercredi : <b>' + esc(d.semaineDebut) + ' → ' + esc(d.semaineFin) + '</b>' +
        (d.sansNom > 0 && !natif ? '<br><span style="color:#ffb74d">ℹ️ ' + d.sansNom + ' produit(s) inconnu(s) sans nom — ouvre ce PDF dans l\'APK Android pour les lire avec ML Kit OCR hors ligne.</span>' : '') +
        '</div>';
    }

    var listEl = $('v13PdfPreviewList');
    if (!listEl) return;
    var q = (state.rechercheApercu || '').toLowerCase().trim();
    var src = state.catalogue.lignes;
    if (state.filtreApercu === 'nouveaux') src = d.nouveaux;
    else if (state.filtreApercu === 'prix') src = d.prixChanges;
    else if (state.filtreApercu === 'sansnom') src = state.catalogue.lignes.filter(function (x) { return x.nom.indexOf('Produit #') === 0; });

    var filtered = q ? src.filter(function (x) {
      var blob = ((x.nom || '') + ' ' + (x.sap || '') + ' ' + (x.plu || '') + ' ' + (x.cup || '')).toLowerCase();
      return blob.indexOf(q) >= 0;
    }) : src;

    var shown = filtered.slice(0, 60);
    if (!shown.length) {
      listEl.innerHTML = '<div style="padding:12px;color:#aaa;text-align:center">Aucun élément dans ce filtre.</div>';
      return;
    }
    listEl.innerHTML = shown.map(function (x) {
      if (state.filtreApercu === 'prix') {
        var sign = x.ecart > 0 ? '+' : '';
        return '<div class="v13-row"><b>' + esc(x.nom) + '</b><div class="v13-sub">#' + esc(x.sap) + (x.plu ? ' · PLU ' + esc(x.plu) : '') + ' · ' + x.avant.toFixed(2) + ' $ → <b>' + x.apres.toFixed(2) + ' $</b> (' + sign + x.ecart.toFixed(2) + ' $)</div></div>';
      }
      return '<div class="v13-row"><b>' + esc(x.nom) + '</b><div class="v13-sub">p.' + x.page + (x.sap ? ' · #' + esc(x.sap) : '') + (x.plu ? ' · PLU ' + esc(x.plu) : '') + (x.format ? ' · ' + esc(x.format) : '') + (x.vendant != null ? ' · <b>' + x.vendant.toFixed(2) + ' $</b>' : '') + '</div></div>';
    }).join('') + (filtered.length > 60 ? '<div style="padding:8px;text-align:center;color:#90caf9;font-size:12px">… et ' + (filtered.length - 60) + ' autres produits.</div>' : '');
  }

  function injecterStyles() {
    if ($('v13PdfCss')) return;
    var css =
      '#v13PdfCard{margin:14px 0;padding:12px;border-radius:12px;background:#16222f;border:1px solid #2b4a68}' +
      '#v13PdfCard h3{margin:0 0 6px;font-size:15px;color:#90caf9}' +
      '#v13PdfCard p{margin:0 0 10px;font-size:12.5px;color:#cfd8dc;line-height:1.4}' +
      '.v13-badge{display:inline-block;font-size:11.5px;padding:3px 8px;border-radius:999px;background:#1e354d;color:#90caf9;border:1px solid #355d85;margin:0 6px 8px 0}' +
      '.v13-badge.ok{background:#1b3320;color:#a5d6a7;border-color:#2e7d32}' +
      '#v13PdfModal{position:fixed;inset:0;z-index:10300;background:#0e141b;color:#f5f5f5;display:flex;flex-direction:column;overflow:hidden}' +
      '#v13PdfModal[hidden]{display:none}' +
      '.v13-hdr{display:flex;align-items:center;gap:10px;padding:12px 14px;background:#16222f;border-bottom:1px solid #29435c}' +
      '.v13-hdr h2{margin:0;font-size:16px;flex:1}' +
      '.v13-body{flex:1;overflow-y:auto;padding:14px;-webkit-overflow-scrolling:touch}' +
      '.v13-box{background:#161f29;border:1px solid #2a3b4d;border-radius:12px;padding:12px;margin-bottom:12px}' +
      '.v13-prog-wrap{height:10px;background:#263238;border-radius:999px;overflow:hidden;margin:8px 0}' +
      '#v13PdfBar{height:100%;width:0;background:linear-gradient(90deg,#29b6f6,#66bb6a);transition:width .2s}' +
      '.v13-kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px}' +
      '.v13-kpi{background:#1c2938;border:1px solid #2d465e;border-radius:10px;padding:8px;text-align:center}' +
      '.v13-kpi b{display:block;font-size:18px;color:#fff}' +
      '.v13-kpi span{font-size:11px;color:#b0bec5}' +
      '.v13-sem-note{font-size:12.5px;color:#cfd8dc;margin-bottom:10px;line-height:1.4}' +
      '.v13-actions{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}' +
      '.v13-tabs{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}' +
      '.v13-tab{padding:6px 10px;border-radius:999px;border:1px solid #35506b;background:#182430;color:#cfd8dc;font-size:12px;cursor:pointer}' +
      '.v13-tab.on{background:#1976d2;color:#fff;border-color:#42a5f5}' +
      '.v13-row{padding:8px 10px;border-bottom:1px solid #243342;font-size:13px}' +
      '.v13-sub{font-size:11.5px;color:#90a4ae;margin-top:2px}';
    var st = document.createElement('style');
    st.id = 'v13PdfCss';
    st.textContent = css;
    document.head.appendChild(st);
  }

  function creerModale() {
    if ($('v13PdfModal')) return;
    var natif = estModeNatif();
    var m = document.createElement('div');
    m.id = 'v13PdfModal';
    m.hidden = true;
    m.setAttribute('role', 'dialog');
    m.setAttribute('aria-modal', 'true');
    m.innerHTML =
      '<div class="v13-hdr">' +
        '<h2>📄 Module PDF Sobeys (200 pages)</h2>' +
        '<button type="button" class="btn" id="v13PdfCloseBtn">✕ Fermer</button>' +
      '</div>' +
      '<div class="v13-body">' +
        '<div class="v13-box">' +
          '<div>' +
            '<span class="v13-badge ok">🔓 Accès admin vérifié (NIP)</span>' +
            '<span class="v13-badge">' + (natif ? '🤖 Android ML Kit OCR hors ligne' : '🌐 Mode Rapide Web / iOS') + '</span>' +
          '</div>' +
          '<p style="margin:6px 0 10px;font-size:13px;color:#cfd8dc">Lit les ~200 pages du PDF Sobeys en quelques secondes (chiffres, prix, PLU, CUP, #cmd) et complète les nouveaux produits' + (natif ? ' par OCR ML Kit hors ligne sur ton téléphone.' : ' avec ton catalogue existant.') + '</p>' +
          '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px">' +
            '<label for="v13PdfDate" style="font-size:13px;color:#b0bec5">Date de liste :</label>' +
            '<input type="date" id="v13PdfDate" style="padding:8px;border-radius:8px;background:#101820;color:#fff;border:1px solid #35506b">' +
          '</div>' +
          (natif ? '<label style="display:flex;gap:8px;align-items:center;font-size:13px;margin-bottom:10px;color:#cfd8dc"><input type="checkbox" id="v13PdfFullOcr"> Scan OCR complet de tous les noms (plus long, utile pour un PDF tout neuf)</label>' : '') +
          '<div class="v13-actions">' +
            '<button type="button" class="btn p" id="v13PdfPickBtn">📂 Choisir le PDF Sobeys (200 pages)</button>' +
            '<input type="file" id="v13PdfFileIn" accept="application/pdf,.pdf" hidden>' +
            '<button type="button" class="btn" id="v13PdfCancelBtn" hidden style="background:#c62828">⏹ Annuler</button>' +
          '</div>' +
          '<div id="v13PdfProg" hidden>' +
            '<div class="v13-prog-wrap"><div id="v13PdfBar"></div></div>' +
            '<div id="v13PdfProgTxt" style="font-size:12.5px;color:#90caf9"></div>' +
          '</div>' +
          '<div id="v13PdfMsg" style="font-size:13px;margin-top:6px"></div>' +
        '</div>' +
        '<div id="v13PdfRes" class="v13-box" hidden>' +
          '<div id="v13PdfStats"></div>' +
          '<div class="v13-actions">' +
            '<button type="button" class="btn p" id="v13PdfPushBtn">☁️ Publier sur GitHub (catalogue-complet.json)</button>' +
            '<button type="button" class="btn" id="v13PdfExpPdfBtn">📄 Exporter PDF texte recherchable</button>' +
            '<button type="button" class="btn" id="v13PdfExpTxtBtn">📝 Exporter Texte (.txt)</button>' +
            '<button type="button" class="btn" id="v13PdfExpCsvBtn">📊 Exporter CSV</button>' +
            '<button type="button" class="btn" id="v13PdfExpJsonBtn">💾 JSON</button>' +
          '</div>' +
          '<div class="v13-tabs" id="v13PdfTabs">' +
            '<button type="button" class="v13-tab on" data-f="tous">Tous</button>' +
            '<button type="button" class="v13-tab" data-f="prix">Prix changés</button>' +
            '<button type="button" class="v13-tab" data-f="nouveaux">Nouveaux</button>' +
            '<button type="button" class="v13-tab" data-f="sansnom">Sans nom</button>' +
          '</div>' +
          '<input type="search" id="v13PdfSearch" placeholder="Filtrer l\'aperçu (nom, PLU, #cmd, CUP)…" style="width:100%;box-sizing:border-box;padding:9px;border-radius:8px;background:#101820;color:#fff;border:1px solid #35506b;margin-bottom:8px">' +
          '<div id="v13PdfPreviewList" style="max-height:300px;overflow-y:auto;background:#101820;border-radius:8px;border:1px solid #243342"></div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(m);

    $('v13PdfCloseBtn').onclick = fermer;
    var fullChk = $('v13PdfFullOcr');
    if (fullChk) fullChk.onchange = function () { state.modeCompletOcr = !!fullChk.checked; };

    $('v13PdfPickBtn').onclick = function () {
      if (estModeNatif()) {
        window.AndroidPdfOcr.pickPdf();
      } else {
        var inp = $('v13PdfFileIn');
        if (inp) { inp.value = ''; inp.click(); }
      }
    };
    $('v13PdfFileIn').onchange = async function (ev) {
      var file = ev.target && ev.target.files && ev.target.files[0];
      if (!file) return;
      state.fichierNom = file.name;
      state.fichierTaille = file.size;
      var buf = await file.arrayBuffer();
      lancerTraitementPdf(new Uint8Array(buf), false);
    };
    $('v13PdfCancelBtn').onclick = function () {
      state.annule = true;
      try { if (estModeNatif()) window.AndroidPdfOcr.cancelOcr(); } catch (e) {}
      afficherStatut('Annulation en cours…', true);
    };
    $('v13PdfPushBtn').onclick = async function () {
      if (!state.catalogue) return;
      if (!confirm('Publier ' + state.catalogue.lignes.length + ' produits dans sobeys/catalogue-complet.json sur GitHub ? (Ne touche PAS à plu_data.json.)')) return;
      try {
        afficherStatut('☁️ Publication sur GitHub en cours…');
        await publierSurGithub(state.catalogue);
        afficherStatut('✅ Publié sur GitHub ! Les iPhone et APK recevront le nouveau catalogue.');
      } catch (e) {
        afficherStatut('❌ ' + (e && e.message ? e.message : String(e)), true);
      }
    };
    $('v13PdfExpTxtBtn').onclick = function () {
      if (!state.catalogue) return;
      telechargerFichierWeb('Catalogue-Sobeys-' + (state.catalogue.dateListe || 'export') + '.txt', 'text/plain;charset=utf-8', genererTexteRecherchable(state.catalogue));
    };
    $('v13PdfExpCsvBtn').onclick = function () {
      if (!state.catalogue) return;
      telechargerFichierWeb('Catalogue-Sobeys-' + (state.catalogue.dateListe || 'export') + '.csv', 'text/csv;charset=utf-8', genererCsv(state.catalogue));
    };
    $('v13PdfExpJsonBtn').onclick = function () {
      if (!state.catalogue) return;
      telechargerFichierWeb('catalogue-complet-' + (state.catalogue.dateListe || 'export') + '.json', 'application/json;charset=utf-8', JSON.stringify(state.catalogue, null, 2));
    };
    $('v13PdfExpPdfBtn').onclick = function () {
      if (!state.catalogue) return;
      if (estModeNatif() && typeof window.AndroidPdfOcr.exportSearchablePdf === 'function') {
        afficherStatut('📄 Génération du PDF texte recherchable…');
        var payload = JSON.stringify({
          dateListe: state.catalogue.dateListe,
          semaineDebut: state.catalogue.semaineDebut,
          semaineFin: state.catalogue.semaineFin,
          lignes: state.catalogue.lignes.map(function (x) {
            return {
              p: x.page, n: x.nom, sap: x.sap, plu: x.plu, cup: x.cup,
              fmt: x.format, v: x.vendant, c: x.coutCaisse, m: x.marge, f: x.fournisseur
            };
          })
        });
        window.AndroidPdfOcr.exportSearchablePdf(payload);
        afficherStatut('✅ PDF texte prêt dans le menu de partage Android.');
      } else {
        telechargerFichierWeb('Catalogue-Sobeys-recherchable-' + (state.catalogue.dateListe || 'export') + '.txt', 'text/plain;charset=utf-8', genererTexteRecherchable(state.catalogue));
      }
    };
    $('v13PdfTabs').onclick = function (ev) {
      var b = ev.target && ev.target.closest && ev.target.closest('[data-f]');
      if (!b) return;
      state.filtreApercu = b.getAttribute('data-f');
      $('v13PdfTabs').querySelectorAll('.v13-tab').forEach(function (t) { t.classList.toggle('on', t === b); });
      rendreApercu();
    };
    $('v13PdfSearch').oninput = function (ev) {
      state.rechercheApercu = ev.target.value || '';
      rendreApercu();
    };
  }

  function injecterCarteReglages() {
    if ($('v13PdfCard')) return;
    var setScreen = $('set') || document.querySelector('#v10ExportB')?.closest('.screen');
    if (!setScreen) return;
    var card = document.createElement('div');
    card.id = 'v13PdfCard';
    var natif = estModeNatif();
    card.innerHTML =
      '<h3>🔒 📄 Module PDF Sobeys (200 pages)</h3>' +
      '<div>' +
        '<span class="v13-badge" id="v13LockBadge">' + (estAdminOuvert() ? '🔓 Session admin ouverte' : '🔒 Verrouillé (NIP admin requis)') + '</span>' +
        '<span class="v13-badge">' + (natif ? '🤖 ML Kit OCR hors ligne' : '🌐 Mode Rapide Web/iOS') + '</span>' +
      '</div>' +
      '<p>Convertit le PDF Sobeys de 200 pages en texte/catalogue recherchable, met à jour les prix &amp; nouveaux produits et synchronise sur GitHub.</p>' +
      '<button type="button" class="btn p" id="v13PdfOpenBtn">🔒 Ouvrir le module PDF 200 pages</button>';
    // Insérer juste sous la barre Nom / Déverrouiller (NIP) dans Paramètres (bien visible au-dessus de Recherche vocale)
    var nameBtn = setScreen.querySelector('#saveNameB, button');
    var rowParent = nameBtn && nameBtn.parentNode;
    if (rowParent && rowParent.parentNode && rowParent !== setScreen) {
      rowParent.parentNode.insertBefore(card, rowParent.nextSibling);
    } else {
      setScreen.appendChild(card);
    }

    $('v13PdfOpenBtn').onclick = function () { ouvrir(); };
  }

  async function ouvrir() {
    if (!window.SobeysUI || typeof window.SobeysUI.exigerNipAdmin !== 'function') {
      alert('Module admin non prêt — réessaie dans une seconde.');
      return false;
    }
    var ok = await window.SobeysUI.exigerNipAdmin('pdf200');
    if (!ok) return false;
    var badge = $('v13LockBadge');
    if (badge) { badge.textContent = '🔓 Session admin ouverte'; badge.classList.add('ok'); }
    creerModale();
    var m = $('v13PdfModal');
    if (m) m.hidden = false;
    state.ouvert = true;
    return true;
  }

  function fermer() {
    var m = $('v13PdfModal');
    if (m) m.hidden = true;
    state.ouvert = false;
  }

  function init() {
    injecterStyles();
    injecterCarteReglages();
  }

  window.V13PdfCatalogue = {
    ouvrir: ouvrir,
    fermer: fermer,
    estModeNatif: estModeNatif,
    analyserPdf: analyserPdf,
    construireCatalogueComplet: construireCatalogueComplet,
    genererTexteRecherchable: genererTexteRecherchable,
    genererCsv: genererCsv,
    state: function () { return state; }
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
    window.addEventListener('load', function () { setTimeout(init, 150); });
  }
})();
