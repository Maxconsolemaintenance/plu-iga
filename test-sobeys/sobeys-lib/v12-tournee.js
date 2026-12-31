/* PLU IGA V12.1 — Tournée d'étiquettes 1 par 1 (prix exacts depuis cents + z-index 10200), photos plantes (052x/053x) & badge de date (jeudi→mercredi). */
(function () {
  'use strict';
  if (window.V12Tournee) return;

  function $(id) { return document.getElementById(id); }
  function store() { try { return window.LS || window.localStorage; } catch (e) { return null; } }
  function digits(s) { return String(s == null ? '' : s).replace(/\D/g, ''); }
  function fold(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  /* Prix en dollars (ex: 5.49 -> "5,49 $") */
  function argentDollars(v) {
    if (v == null || v === '' || isNaN(Number(v))) return '';
    return Number(v).toFixed(2).replace('.', ',') + ' $';
  }
  /* Prix en CENTS entiers Sobeys (ex: 1541, "kg" -> "15,41 $/kg") — identique à sobeys-ui.js */
  function argentCents(c, unite) {
    if (c == null || c === '' || isNaN(Number(c))) return '';
    var suf = unite === 'kg' ? '/kg' : (unite === 'lb' ? '/lb' : '');
    return (Number(c) / 100).toFixed(2).replace('.', ',') + ' $' + suf;
  }
  function vendantVersTxt(v) {
    if (!v) return '';
    if (typeof v === 'string') return v;
    if (typeof v === 'number') return argentCents(v, '');
    if (v.prix != null) return argentCents(v.prix, '');
    if (v.parKg != null) return argentCents(v.parKg, 'kg');
    if (v.parLb != null) return argentCents(v.parLb, 'lb');
    return '';
  }
  function controleUpc(d11) {
    var t = 0;
    for (var i = 0; i < d11.length; i++) {
      var v = Number(d11[d11.length - 1 - i]);
      t += (i % 2 === 0) ? v * 3 : v;
    }
    return String((10 - t % 10) % 10);
  }
  /* V13.6 : conversion CUP Sobeys -> code tapé par le scanneur, identique à la fiche.
     Utilise la fonction de la fiche (sobeys-ui.js) ; copie de secours identique si indisponible. */
  function codeUniteFiche(cup) {
    try {
      if (window.SobeysUI && typeof window.SobeysUI.codeUnite === 'function') return window.SobeysUI.codeUnite(cup);
    } catch (e) {}
    var d = digits(cup);
    if (d.length !== 12) return null;
    function ctrl(corps) {
      var s = 0;
      for (var i = 0; i < corps.length; i++) s += Number(corps[corps.length - 1 - i]) * (i % 2 === 0 ? 3 : 1);
      return String((10 - s % 10) % 10);
    }
    if (d[0] === '0') { var u = d.slice(1); return { scan: u + ctrl(u), type: 'UPC-A', format: 'UPC' }; }
    return { scan: d + ctrl(d), type: 'EAN-13', format: 'EAN13' };
  }
  /* V13.6 : même choix du CUP balance PLU que la fiche (htmlCodesOfficiels de sobeys-ui.js). */
  function estCupBalancePlu(c) {
    var d = digits(c);
    return d.length === 12 && d.slice(0, 2) === '02' && d.slice(-5) === '00000';
  }
  function cupBalanceFiche(item, plu) {
    var cupPlu = null;
    try {
      var P = (0, eval)('typeof P !== "undefined" && Array.isArray(P) ? P : []');
      var prod = trouverProduitP(item.plu, item.cup, item.nom);
      var L = [];
      if (prod && window.SobeysUI && typeof window.SobeysUI.lignesDe === 'function') L = window.SobeysUI.lignesDe(prod) || [];
      for (var i = 0; i < L.length && !cupPlu; i++) {
        var x = L[i] || {}, v = x.vente || {};
        if (v.pluCup) cupPlu = v.pluCup;
        if (!cupPlu) {
          var cs = [x.cup, x.cupAlt];
          for (var j = 0; j < cs.length; j++) if (cs[j] && estCupBalancePlu(cs[j])) { cupPlu = cs[j]; break; }
        }
      }
      if (!cupPlu && prod && prod.c && estCupBalancePlu(prod.c)) cupPlu = prod.c;
    } catch (e) {}
    if (!cupPlu && item.cup && estCupBalancePlu(item.cup)) cupPlu = item.cup;
    return cupPlu || ('02-' + String(plu).padStart(5, '0') + '-00000');
  }
  function lignesFicheProduit(item) {
    try {
      var prod = trouverProduitP(item.plu, item.cup, item.nom);
      if (prod && window.SobeysUI && typeof window.SobeysUI.lignesDe === 'function') return { prod: prod, L: window.SobeysUI.lignesDe(prod) || [] };
      return { prod: prod, L: [] };
    } catch (e) { return { prod: null, L: [] }; }
  }
  function cupEmballageFiche(item) {
    var upcBrut = null;
    var f = lignesFicheProduit(item);
    for (var i = 0; i < f.L.length; i++) {
      var x = f.L[i] || {}, v = x.vente || {};
      var cs = [v.upc, x.cup, x.cupAlt];
      for (var j = 0; j < cs.length; j++) if (cs[j] && !estCupBalancePlu(cs[j])) { upcBrut = cs[j]; break; }
      if (upcBrut) break;
    }
    if (!upcBrut && f.prod && f.prod.c && !estCupBalancePlu(f.prod.c)) upcBrut = f.prod.c;
    if (!upcBrut && item.cup && !estCupBalancePlu(item.cup) && !f.L.length) upcBrut = item.cup;
    return upcBrut || '';
  }
  function pluDeCode(code) {
    var s = String(code == null ? '' : code).trim();
    var m = /^(\d\d)-(\d{5})-(\d{5})$/.exec(s);
    if (m) return m[1] === '02' && m[3] === '00000' ? m[2].replace(/^0+/, '') : '';
    var d = digits(s);
    if (d.length === 14 && d[0] === '0') d = d.slice(1);
    if (d.length === 13 && d[0] === '0') d = d.slice(1);
    if (d.length === 12 && d.slice(0, 2) === '02' && d.slice(-5) === '00000') return d.slice(2, 7).replace(/^0+/, '');
    return '';
  }

  /* =====================================================================
     1. DÉTECTION PLANTES (052x/053x) & PHOTOS DE RÉFÉRENCE
     ===================================================================== */
  var PLANT_RE = /\b(plante|plantes|fleur|fleurs|floral|jardin|horti|orchidee|cactus|bambou|rosier|rose|tulipe|poinsettia|succulent|fougere|palmier|lysimachia|hydrangea|geranium|begonia|chrysantheme|anthurium|spathiphyllum|monstera|ficus|aloes|lavande|lys|bouquet|marguerite|jonquille|jacinthe|cyclamen|azalee|hibiscus|pothos|philodendron|calathea|dracaena|yucca|bonsai|kalanchoe|saintpaulia|amaryllis|crocus|pivoine|tournesol|gerbera|oeillet|lilas|tulipes|violettes)\b/i;

  function estPlanteItem(nom, cat, sousCat) {
    var sc = String(sousCat || '');
    if (/^05[23]/.test(sc)) return true;
    var cf = fold(cat || '');
    if (cf.indexOf('plant') >= 0 || cf.indexOf('fleur') >= 0 || cf.indexOf('floral') >= 0 || cf.indexOf('jardin') >= 0 || cf.indexOf('horti') >= 0) return true;
    var nf = fold(nom || '');
    if (/chou[\s-]?fleur/.test(nf)) return false;
    return PLANT_RE.test(nf);
  }

  function nettoyerNomPlante(nom) {
    var s = String(nom || '')
      .replace(/\b\d+\s*(po|cm|mm|un|ml|l|g|gr|kg|lb|oz|")\b/gi, ' ')
      .replace(/\b\d+\s*[x\/]\s*\d+\w*\b/gi, ' ')
      .replace(/["'()\[\]]/g, ' ')
      .replace(/\b(assorti\w*|mix\w*|pot|pots|panier|suspendu\w*|mini|gros\w*|petit\w*|moyen\w*|varie\w*|couleur\w*|pack|tige\w*|bouquet|bqt|iga|sobeys|quebec|qc|can|canada|bio|en|de|du|des|avec|sans)\b/gi, ' ')
      .replace(/\b\d+\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return s || String(nom || '').trim();
  }

  var PHOTO_CACHE_KEY = 'v12_plant_photo_v1';
  var memPhotoCache = {};
  function lireCachePhoto(cle) {
    if (cle in memPhotoCache) return memPhotoCache[cle];
    try {
      var st = store();
      var raw = st && st.getItem(PHOTO_CACHE_KEY);
      if (raw) {
        var obj = JSON.parse(raw);
        if (obj && cle in obj) { memPhotoCache[cle] = obj[cle]; return obj[cle]; }
      }
    } catch (e) {}
    return undefined;
  }
  function ecrireCachePhoto(cle, val) {
    memPhotoCache[cle] = val;
    try {
      var st = store();
      if (!st) return;
      var raw = st.getItem(PHOTO_CACHE_KEY);
      var obj = raw ? JSON.parse(raw) : {};
      var keys = Object.keys(obj);
      if (keys.length > 120) { keys.slice(0, 40).forEach(function (k) { delete obj[k]; }); }
      obj[cle] = val;
      st.setItem(PHOTO_CACHE_KEY, JSON.stringify(obj));
    } catch (e) {}
  }

  function chercherThumbWiki(requete, lang) {
    var url = 'https://' + lang + '.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=' +
      encodeURIComponent(requete + (lang === 'fr' ? ' plante' : ' plant')) +
      '&gsrlimit=3&prop=pageimages&piprop=thumbnail&pithumbsize=320&format=json&origin=*';
    return fetch(url, { mode: 'cors' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        var pages = j && j.query && j.query.pages;
        if (!pages) return '';
        var list = Object.keys(pages).map(function (k) { return pages[k]; })
          .sort(function (a, b) { return (a.index || 99) - (b.index || 99); });
        for (var i = 0; i < list.length; i++) {
          if (list[i] && list[i].thumbnail && list[i].thumbnail.source) return list[i].thumbnail.source;
        }
        return '';
      })
      .catch(function () { return ''; });
  }

  function injecterPhotoPlante(container, nom, cat, sousCat) {
    if (!container) return;
    container.innerHTML = '';
    if (!estPlanteItem(nom, cat, sousCat)) return;
    var propre = nettoyerNomPlante(nom);
    var gUrl = 'https://www.google.com/search?tbm=isch&q=' + encodeURIComponent(propre + ' plante');
    var box = document.createElement('div');
    box.className = 'v12-plant-box';
    box.innerHTML =
      '<div class="v12-plant-hdr">🌿 Photo de référence — ' + esc(propre) + '</div>' +
      '<div class="v12-plant-imgwrap" hidden><img class="v12-plant-img" alt="' + esc(propre) + '" referrerpolicy="no-referrer"></div>' +
      '<a class="v12-plant-btn" href="' + esc(gUrl) + '" target="_blank" rel="noopener noreferrer">🔍 Voir photos (Google Images)</a>';
    container.appendChild(box);

    var wrap = box.querySelector('.v12-plant-imgwrap');
    var img = box.querySelector('.v12-plant-img');
    function afficherUrl(u) {
      if (!u || !img || !wrap) return;
      img.onload = function () {
        if (img.naturalWidth > 0) wrap.hidden = false;
      };
      img.onerror = function () {
        wrap.hidden = true;
        img.removeAttribute('src');
      };
      img.src = u;
    }

    var cle = fold(propre);
    var cached = lireCachePhoto(cle);
    if (cached !== undefined) {
      if (cached) afficherUrl(cached);
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    chercherThumbWiki(propre, 'fr').then(function (u) {
      if (u) { ecrireCachePhoto(cle, u); afficherUrl(u); return; }
      return chercherThumbWiki(propre, 'en').then(function (u2) {
        ecrireCachePhoto(cle, u2 || '');
        if (u2) afficherUrl(u2);
      });
    });
  }

  /* =====================================================================
     2. RÈGLE DE TAILLE D'ÉTIQUETTE (V13.7 — MÉMOIRE PARTAGÉE PAR PRODUIT)
     ===================================================================== */
  function calculerEtiquette(item, mode) {
    var tagTypeChoisi = item.tagType ? (fold(item.tagType).indexOf('special') >= 0 ? 'Spécial' : (fold(item.tagType).indexOf('regulier') >= 0 ? 'Régulier' : '')) : '';
    var estSpe = tagTypeChoisi ? (tagTypeChoisi === 'Spécial') : (mode === 'speciaux' || !!item.special || (item.tagSousType && fold(item.tagSousType).indexOf('special') >= 0));
    var typeKey = estSpe ? 'special' : 'regulier';
    var res = null;
    try {
      if (window.SobeysUI && typeof window.SobeysUI.tailleEtiquette === 'function') {
        res = window.SobeysUI.tailleEtiquette(item, typeKey);
      }
    } catch (e) {}
    var tailleKey, source;
    if (res && (res.taille === 'grosse' || res.taille === 'petite')) {
      tailleKey = res.taille;
      source = res.source || 'defaut';
    } else {
      var plante = estPlanteItem(item.nom, item.cat, item.sousCategorie);
      tailleKey = plante ? 'grosse' : (estSpe ? 'grosse' : 'petite');
      source = plante ? 'plante' : 'defaut';
    }
    var t = tailleKey === 'grosse' ? 'Grosse' : 'Petite';
    var ty = estSpe ? 'Spécial' : 'Régulier';
    var note = source === 'memoire'
      ? 'Taille mémorisée pour ce produit'
      : (source === 'plante'
        ? 'Plantes & fleurs (grosse par défaut)'
        : (estSpe
          ? 'Spécial de la semaine'
          : (mode === 'fins' ? 'Fin de spécial → retour au régulier' : 'Changement de prix régulier')));
    return {
      taille: t,
      tailleKey: tailleKey,
      type: ty,
      typeKey: typeKey,
      source: source,
      label: t + ' · ' + ty,
      note: note,
      classe: t === 'Grosse' ? (estSpe ? 'grosse-spe' : 'grosse-reg') : (estSpe ? 'petite-spe' : 'petite-reg')
    };
  }

  /* =====================================================================
     3. CODES-BARRES PROPRES (MAX 3 UNIQUES, JAMAIS CODE CAISSE)
     ===================================================================== */
  function codesBarresItem(item) {
    var out = [], vus = {};
    function ajout(o) {
      if (!o || !o.valeur || vus[o.valeur]) return;
      vus[o.valeur] = 1;
      out.push(o);
    }
    /* V13.6 : même CUP d'emballage que la fiche (vente.upc, cup, cupAlt non balance), même si
       l'article de la tournée ne porte que le CUP balance 02-XXXXX-00000. */
    var cupRaw = cupEmballageFiche(item);
    var cupD = digits(cupRaw);
    var cupEstPlu = !!pluDeCode(cupRaw);
    if (cupD && !cupEstPlu) {
      /* V13.6 : même conversion que la fiche produit (SobeysUI.codeUnite), pour que le
         scanneur tape exactement le même code dans la tournée et dans la fiche. */
      var u = codeUniteFiche(cupRaw);
      if (u && u.scan) {
        if (u.format === 'EAN13') ajout({ type: 'cup', titre: '🏷️ CUP unitaire (EAN-13)', valeur: u.scan, format: 'EAN13', texte: u.scan });
        else ajout({ type: 'cup', titre: '🏷️ CUP unitaire (UPC-A)', valeur: u.scan, format: 'UPC', texte: u.scan });
      } else if (cupD.length >= 6) {
        ajout({ type: 'cup', titre: '🏷️ CUP unitaire', valeur: cupD, format: 'CODE128', texte: cupD });
      }
    }
    var plu = String(item.plu || '').trim();
    if (!plu) {
      /* V13.6 : même PLU que la fiche (vente.plu / plu de la ligne du bottin), sinon celui du CUP balance. */
      var fPlu = lignesFicheProduit(item);
      for (var ip = 0; ip < fPlu.L.length && !plu; ip++) {
        var xp = fPlu.L[ip] || {}, vp = xp.vente || {};
        if (vp.plu || xp.plu) plu = String(vp.plu || xp.plu).trim();
      }
      if (!plu && fPlu.prod && fPlu.prod.p) plu = String(fPlu.prod.p).trim();
    }
    if (!plu) plu = String(pluDeCode(item.cup) || pluDeCode(cupRaw) || '').trim();
    plu = plu.replace(/^0+/, '');
    if (plu && /^\d{4,5}$/.test(plu)) {
      /* V13.6 : le code PLU UPC-A vient du CUP balance officiel (vente.pluCup / cup 02-XXXXX-00000),
         comme sur la fiche ; le PLU de caisse peut être différent (ex. PLU 4012, CUP 02-03154-00000). */
      var cp = cupBalanceFiche(item, plu);
      var uPlu = codeUniteFiche(cp);
      var sous = cp;
      if (!uPlu) {
        var corps = '02' + plu.padStart(5, '0') + '00000';
        uPlu = { scan: corps + controleUpc(corps), format: 'UPC' };
        sous = '02-' + plu.padStart(5, '0') + '-00000';
      }
      ajout({ type: 'plu-upc', titre: '🍋 Code PLU UPC-A', valeur: uPlu.scan, format: uPlu.format || 'UPC', texte: uPlu.scan, sous: sous });
      ajout({ type: 'plu', titre: 'PLU', valeur: 'PLU:' + plu, barcode: plu, format: 'CODE128', texte: plu });
    }
    return out.slice(0, 3);
  }

  /* =====================================================================
     4. EXTRACTION UNIFIÉE DES LISTES POUR LA TOURNÉE 1 PAR 1 (PRIX EN CENTS!)
     ===================================================================== */
  function trouverProduitP(plu, cup, nom) {
    var P = [];
    try { P = (0, eval)('typeof P !== "undefined" && Array.isArray(P) ? P : []'); } catch (e) { return null; }
    var pKey = String(plu || '').trim().replace(/^0+/, '');
    var cKey = digits(cup).replace(/^0+/, '');
    for (var i = 0; i < P.length; i++) {
      var p = P[i];
      if (!p) continue;
      if (pKey && String(p.p || '').trim().replace(/^0+/, '') === pKey) return p;
      if (cKey && digits(p.c).replace(/^0+/, '') === cKey) return p;
    }
    var nf = fold(nom);
    if (nf) {
      for (var j = 0; j < P.length; j++) {
        if (P[j] && fold(P[j].n) === nf) return P[j];
      }
    }
    return null;
  }

  function prixBottinPourProduit(p) {
    var out = { reg: '', spe: '' };
    if (!p) return out;
    try {
      if (window.SobeysUI && typeof window.SobeysUI.lignesDe === 'function') {
        var ls = window.SobeysUI.lignesDe(p);
        if (ls && ls.length && ls[0].vendant) {
          out.reg = vendantVersTxt(ls[0].vendant.regulier);
          out.spe = vendantVersTxt(ls[0].vendant.special);
        }
      }
      if (p.prixManuel && p.prixManuel.inStore && p.prixManuel.prixSpecial != null) {
        var u = p.prixManuel.uniteSpecial === 'kg' ? '/kg' : (p.prixManuel.uniteSpecial === 'lb' ? '/lb' : '');
        out.spe = argentDollars(p.prixManuel.prixSpecial) + u;
      }
    } catch (e) {}
    return out;
  }

  function construireListeTournee(mode) {
    var lists = window.__v12Lists || {};
    var items = [];
    var weekKey = (lists.meta && lists.meta.dateEffective) || lists.prixDate || 'courant';
    var titre = mode === 'fins' ? 'Fins de spéciaux' : (mode === 'prix' ? 'Prix changés' : (mode === 'speciaux' ? 'Spéciaux' : 'Tags étiquettes'));

    if (mode === 'prix') {
      var estSpec = (window.SobeysUI && typeof window.SobeysUI.estEnSpecialActifPrix === 'function') ? window.SobeysUI.estEnSpecialActifPrix : null;
      (lists.prix || []).forEach(function (x, i) {
        if (estSpec && estSpec(x)) return;
        var prod = trouverProduitP(x.plu, x.cup, x.nom);
        var reg = x.regulier || {};
        var unite = reg.unite || '';
        items.push({
          key: x.signature || ('prix_' + (x.plu || x.cup || x.cmd || i)),
          signature: x.signature || '',
          cmd: x.cmd || '',
          nom: x.nom || (prod && prod.n) || 'Produit',
          cat: x.cat || (prod && prod.cat) || '',
          sousCategorie: x.catCode || x.sousCategorie || '',
          plu: x.plu || (prod && prod.p) || '',
          cup: x.cup || (prod && prod.c) || '',
          format: (x.format && x.format.brut) || (typeof x.format === 'string' ? x.format : ''),
          special: false,
          prixAncien: reg.avant != null ? argentCents(reg.avant, unite) : '',
          prixReg: reg.apres != null ? argentCents(reg.apres, unite) : '',
          prixSpe: (x.special && x.special.apres != null) ? argentCents(x.special.apres, x.special.unite || unite) : ''
        });
      });
    } else if (mode === 'fins') {
      (lists.fins || []).forEach(function (x, i) {
        var prod = trouverProduitP(x.plu, x.cup, x.nom);
        var regAp = x.regApres || {};
        var regAv = x.regAvant || {};
        var spAv = x.specialAvant || {};
        items.push({
          key: x.key || ('fin_' + (x.plu || x.cup || x.cmd || i)),
          nom: x.nom || (prod && prod.n) || 'Produit',
          cat: x.cat || (prod && prod.cat) || '',
          sousCategorie: x.catCode || x.sousCategorie || '',
          plu: x.plu || (prod && prod.p) || '',
          cup: x.cup || (prod && prod.c) || '',
          format: (x.format && x.format.brut) || (typeof x.format === 'string' ? x.format : ''),
          special: false,
          ancienSpecial: spAv.val != null ? argentCents(spAv.val, spAv.unite || '') : (x.specialAvantTxt || ''),
          prixAncien: (x.regChanged && regAv.val != null) ? argentCents(regAv.val, regAv.unite || '') : '',
          prixReg: regAp.val != null ? argentCents(regAp.val, regAp.unite || '') : (x.regApresTxt || ''),
          prixSpe: ''
        });
      });
    } else if (mode === 'speciaux') {
      (lists.speciaux || []).forEach(function (x, i) {
        var prod = trouverProduitP(x.plu, x.cup, x.nom);
        var uSpe = x.uniteSpecial || x.unite || '';
        var uReg = x.uniteReg || x.unite || '';
        // Si prixReg / prixSpecial sont absents, fallback sur le bottin
        var bp = (x.prixReg == null && x.prixSpecial == null) ? prixBottinPourProduit(prod) : { reg: '', spe: '' };
        items.push({
          key: 'spe_' + (x.plu || x.cup || x.cmd || i),
          nom: x.nom || (prod && prod.n) || 'Produit',
          cat: x.cat || (prod && prod.cat) || '',
          sousCategorie: x.catCode || x.sousCategorie || '',
          plu: x.plu || (prod && prod.p) || '',
          cup: x.cup || (prod && prod.c) || '',
          format: (x.format && x.format.brut) || (typeof x.format === 'string' ? x.format : ''),
          special: true,
          instore: !!x.instore,
          prixReg: x.prixReg != null ? argentCents(x.prixReg, uReg) : bp.reg,
          prixSpe: x.prixSpecial != null ? argentCents(x.prixSpecial, uSpe) : bp.spe,
          prixAncien: ''
        });
      });
    } else if (mode === 'tags') {
      (lists.tags || []).forEach(function (x, i) {
        if (x.permanent || x.info) return;
        var p = x.produit || trouverProduitP(x.plu, x.cup, x.nom);
        var sous = String(x.sous || x.sousType || x.libelleSous || '');
        var tailleRaw = String(x.taille || '').toLowerCase();
        var typeRaw = String(x.type || '').toLowerCase();
        var tagTaille = tailleRaw === 'grosse' ? 'Grosse' : (tailleRaw === 'petite' ? 'Petite' : (/grosse/i.test(sous) ? 'Grosse' : (/petite/i.test(sous) ? 'Petite' : '')));
        var tagType = typeRaw === 'special' ? 'Spécial' : (typeRaw === 'regulier' ? 'Régulier' : (/special|spécial/i.test(sous) ? 'Spécial' : (/regulier|régulier/i.test(sous) ? 'Régulier' : '')));
        var tagNom = String((x.def && x.def.nom) || x.tagNom || '');
        var bp = prixBottinPourProduit(p);
        var formatChip = (x.tagId === 'etiquette') ? '' : tagNom;
        items.push({
          key: 'tag_' + (x._id || '') + '_' + (x.cle || x.plu || x.cup || i),
          _id: x._id || '',
          cle: x.cle || '',
          tagId: x.tagId || '',
          note: x.note || '',
          nom: x.nom || (p && p.n) || 'Produit',
          cat: (p && p.cat) || x.cat || '',
          sousCategorie: '',
          plu: (p && p.p) || x.plu || '',
          cup: (p && p.c) || x.cup || '',
          format: formatChip,
          special: tagType ? (tagType === 'Spécial') : (/special|spécial|instore|in-store/i.test(sous + ' ' + tagNom) || !!bp.spe),
          tagTaille: tagTaille,
          tagType: tagType,
          tagSousType: tagType || sous,
          prixReg: bp.reg,
          prixSpe: bp.spe,
          prixAncien: ''
        });
      });
    }
    return { mode: mode, titre: titre, weekKey: String(weekKey).slice(0, 10), items: items };
  }

  /* =====================================================================
     5. UI MODE « TOURNÉE D'ÉTIQUETTES » 1 PAR 1 (z-index 10200, 1 MAIN)
     ===================================================================== */
  var state = {
    ouvert: false, mode: '', titre: '', weekKey: '',
    items: [], filtre: 'afaire', index: 0, faits: {}
  };

  function cleStorage(mode, weekKey) { return 'v12_tournee_done_' + mode + '_' + weekKey; }
  function chargerFaits(mode, weekKey) {
    try {
      var st = store();
      var raw = st && st.getItem(cleStorage(mode, weekKey));
      return raw ? JSON.parse(raw) : {};
    } catch (e) { return {}; }
  }
  function sauverFaits() {
    try {
      var st = store();
      if (st) st.setItem(cleStorage(state.mode, state.weekKey), JSON.stringify(state.faits));
      if (state.mode === 'fins' && window.SobeysUI && typeof window.SobeysUI.renderPrixChanges === 'function') {
        window.SobeysUI.renderPrixChanges();
      }
    } catch (e) {}
  }
  function vibrer() {
    try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(25); } catch (e) {}
  }

  function estModePartage(mode) {
    return mode === 'tags' || mode === 'prix';
  }
  function estLectureSeule() {
    if (state.mode === 'prix' && window.SobeysUI && typeof window.SobeysUI.estLectureSeulePrix === 'function') {
      return !!window.SobeysUI.estLectureSeulePrix();
    }
    return false;
  }
  function estItemFait(it) {
    if (!it) return false;
    if (state.mode === 'tags' && window.SobeysUI && typeof window.SobeysUI.estFaitTag === 'function') {
      return !!window.SobeysUI.estFaitTag(it._id, it.cle);
    }
    if (state.mode === 'prix' && window.SobeysUI && typeof window.SobeysUI.estFaitPrix === 'function') {
      return !!window.SobeysUI.estFaitPrix(it.signature || it.cmd);
    }
    return !!state.faits[it.key];
  }
  function rafraichirListeSousJacente(mode) {
    try {
      if (!window.SobeysUI) return;
      if (mode === 'tags' && typeof window.SobeysUI.renderTags === 'function') window.SobeysUI.renderTags();
      else if ((mode === 'prix' || mode === 'fins') && typeof window.SobeysUI.renderPrixChanges === 'function') window.SobeysUI.renderPrixChanges();
    } catch (e) {}
  }

  function listeFiltree() {
    return state.items.filter(function (it) {
      var f = estItemFait(it);
      if (state.filtre === 'afaire') return !f;
      if (state.filtre === 'faits') return f;
      return true;
    });
  }

  function ouvrirTournee(mode, customItems) {
    var data = customItems ? { mode: mode || 'custom', titre: 'Tournée', weekKey: 'custom', items: customItems } : construireListeTournee(mode);
    if (!data.items.length) {
      try { if (typeof window.toast === 'function') window.toast('Aucun article dans cette liste pour la tournée.'); } catch (e) {}
      return false;
    }
    state.ouvert = true;
    state.mode = data.mode;
    state.titre = data.titre;
    state.weekKey = data.weekKey;
    state.items = data.items;
    state.faits = estModePartage(data.mode) ? {} : chargerFaits(data.mode, data.weekKey);
    state.filtre = 'afaire';
    if (!listeFiltree().length) state.filtre = 'tous';
    state.index = 0;
    assurerOverlay();
    rendreTournee();
    return true;
  }

  function fermerTournee() {
    var prevMode = state.mode;
    state.ouvert = false;
    var ov = $('v12TourneeOverlay');
    if (ov) ov.hidden = true;
    document.body.classList.remove('v12-t-open');
    rafraichirListeSousJacente(prevMode);
  }

  function marquerFaitEtSuivant() {
    if (estLectureSeule()) {
      try { if (typeof window.toast === 'function') window.toast('Consultation seule : les cases se cochent sur le bottin actif.'); } catch (e) {}
      return;
    }
    var L = listeFiltree();
    if (!L.length) return;
    var it = L[Math.min(state.index, L.length - 1)];
    if (!it) return;
    var dejaFait = estItemFait(it);
    var nouveauFait = !dejaFait;

    if (state.mode === 'tags' && window.SobeysUI && typeof window.SobeysUI.cocherFaitTagTournee === 'function') {
      window.SobeysUI.cocherFaitTagTournee(it._id, it.cle, nouveauFait);
    } else if (state.mode === 'prix' && window.SobeysUI && typeof window.SobeysUI.cocherFaitPrixTournee === 'function') {
      window.SobeysUI.cocherFaitPrixTournee(it.signature || it.cmd, nouveauFait);
    } else {
      if (nouveauFait) state.faits[it.key] = Date.now();
      else delete state.faits[it.key];
      sauverFaits();
    }
    vibrer();
    var L2 = listeFiltree();
    if (state.filtre === 'afaire' || state.filtre === 'faits') {
      if (state.index >= L2.length) state.index = Math.max(0, L2.length - 1);
    } else {
      if (nouveauFait && state.index < L2.length - 1) state.index++;
    }
    rendreTournee();
  }

  function precedent() { if (state.index > 0) { state.index--; rendreTournee(); } }
  function passer() { var L = listeFiltree(); if (state.index < L.length - 1) { state.index++; rendreTournee(); } }
  function reinitialiserFaits() {
    if (estLectureSeule()) {
      try { if (typeof window.toast === 'function') window.toast('Consultation seule : impossible de réinitialiser une autre semaine.'); } catch (e) {}
      return;
    }
    var nFaits = state.items.filter(estItemFait).length;
    if (!nFaits) return;
    var msg = estModePartage(state.mode)
      ? 'Remettre ' + nFaits + ' étiquette' + (nFaits > 1 ? 's' : '') + ' à faire ? Cela se synchronisera aussi avec tes collègues.'
      : 'Remettre ' + nFaits + ' étiquette' + (nFaits > 1 ? 's' : '') + ' à faire dans cette tournée ?';
    if (typeof window.confirm === 'function' && !window.confirm(msg)) return;
    if (state.mode === 'tags' && window.SobeysUI && typeof window.SobeysUI.reinitialiserFaitsTagsTournee === 'function') {
      window.SobeysUI.reinitialiserFaitsTagsTournee(state.items);
    } else if (state.mode === 'prix' && window.SobeysUI && typeof window.SobeysUI.reinitialiserFaitsPrixTournee === 'function') {
      window.SobeysUI.reinitialiserFaitsPrixTournee(state.items.map(function (it) { return it.signature || it.cmd; }));
    } else {
      state.faits = {};
      sauverFaits();
    }
    state.filtre = 'afaire';
    state.index = 0;
    rendreTournee();
  }

  function assurerOverlay() {
    var ov = $('v12TourneeOverlay');
    if (ov) return ov;
    ov = document.createElement('div');
    ov.id = 'v12TourneeOverlay';
    ov.className = 'v12-t-ov';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-label', 'Tournée d\'étiquettes 1 par 1');
    ov.hidden = true;
    ov.innerHTML =
      '<div class="v12-t-top">' +
        '<button type="button" class="v12-t-close" id="v12TClose">← Retour</button>' +
        '<div class="v12-t-title" id="v12TTitle"></div>' +
        '<div class="v12-t-prog" id="v12TProg">0 / 0</div>' +
      '</div>' +
      '<div class="v12-t-tabs">' +
        '<button type="button" class="v12-t-tab on" data-f="afaire" id="v12TabAfaire">À faire</button>' +
        '<button type="button" class="v12-t-tab" data-f="faits" id="v12TabFaits">Faits</button>' +
        '<button type="button" class="v12-t-tab" data-f="tous" id="v12TabTous">Tous</button>' +
        '<button type="button" class="v12-t-reset" id="v12TReset" title="Remettre la tournée à zéro">↺</button>' +
      '</div>' +
      '<div class="v12-t-stage" id="v12TStage"></div>' +
      '<div class="v12-t-foot">' +
        '<div class="v12-t-nav">' +
          '<button type="button" class="v12-t-sec" id="v12TPrev">← Précédent</button>' +
          '<button type="button" class="v12-t-sec" id="v12TSkip">Passer →</button>' +
        '</div>' +
        '<button type="button" class="v12-t-done" id="v12TDone">✓ Fait → Suivant</button>' +
      '</div>';
    document.body.appendChild(ov);

    $('v12TClose').onclick = fermerTournee;
    $('v12TPrev').onclick = precedent;
    $('v12TSkip').onclick = passer;
    $('v12TDone').onclick = marquerFaitEtSuivant;
    $('v12TReset').onclick = reinitialiserFaits;
    ov.querySelectorAll('.v12-t-tab').forEach(function (btn) {
      btn.onclick = function () {
        state.filtre = btn.dataset.f || 'afaire';
        state.index = 0;
        rendreTournee();
      };
    });

    // Swipe-left fluide sur la carte
    var stage = $('v12TStage');
    var sx = 0, sy = 0, dx = 0, tracking = false;
    stage.addEventListener('touchstart', function (e) {
      if (!e.touches || !e.touches.length) return;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
      dx = 0;
      tracking = true;
    }, { passive: true });
    stage.addEventListener('touchmove', function (e) {
      if (!tracking || !e.touches || !e.touches.length) return;
      var cx = e.touches[0].clientX - sx;
      var cy = e.touches[0].clientY - sy;
      if (Math.abs(cy) > Math.abs(cx) && Math.abs(dx) < 10) { tracking = false; return; }
      dx = cx;
      var card = stage.querySelector('.v12-t-card');
      if (card && dx < 0) {
        card.style.transition = 'none';
        card.style.transform = 'translateX(' + Math.max(dx, -160) + 'px)';
        card.style.opacity = String(Math.max(0.45, 1 + dx / 260));
      }
    }, { passive: true });
    stage.addEventListener('touchend', function () {
      if (!tracking) return;
      tracking = false;
      var card = stage.querySelector('.v12-t-card');
      if (dx <= -70 && !estLectureSeule()) {
        if (card) {
          card.style.transition = 'transform .16s ease, opacity .16s ease';
          card.style.transform = 'translateX(-110%)';
          card.style.opacity = '0';
        }
        setTimeout(marquerFaitEtSuivant, 130);
      } else if (card) {
        card.style.transition = 'transform .18s ease, opacity .18s ease';
        card.style.transform = '';
        card.style.opacity = '';
      }
      dx = 0;
    }, { passive: true });

    document.addEventListener('keydown', function (e) {
      if (!state.ouvert) return;
      if (e.key === 'Escape') fermerTournee();
      else if (e.key === 'ArrowRight') passer();
      else if (e.key === 'ArrowLeft') precedent();
    });
    window.addEventListener('popstate', function () {
      if (state.ouvert) fermerTournee();
    });
    return ov;
  }

  function rendreTournee() {
    var ov = assurerOverlay();
    ov.hidden = false;
    document.body.classList.add('v12-t-open');

    var total = state.items.length;
    var nFaits = state.items.filter(estItemFait).length;
    var lectureSeule = estLectureSeule();
    var nAfaire = total - nFaits;
    var L = listeFiltree();
    if (state.index >= L.length) state.index = Math.max(0, L.length - 1);

    $('v12TTitle').textContent = '🏷️ ' + state.titre;
    $('v12TProg').textContent = L.length ? ((state.index + 1) + ' / ' + L.length) : (nFaits + ' / ' + total);
    $('v12TabAfaire').textContent = 'À faire (' + nAfaire + ')';
    $('v12TabFaits').textContent = 'Faits (' + nFaits + ')';
    $('v12TabTous').textContent = 'Tous (' + total + ')';
    ov.querySelectorAll('.v12-t-tab').forEach(function (b) {
      b.classList.toggle('on', b.dataset.f === state.filtre);
    });

    var stage = $('v12TStage');
    var doneBtn = $('v12TDone');
    var prevBtn = $('v12TPrev');
    var skipBtn = $('v12TSkip');
    var resetBtn = $('v12TReset');
    if (resetBtn) resetBtn.disabled = lectureSeule || nFaits === 0;

    if (!L.length) {
      stage.innerHTML =
        '<div class="v12-t-empty">' +
          '<div class="v12-t-empty-ic">' + (state.filtre === 'afaire' ? '🎉' : '📋') + '</div>' +
          '<div class="v12-t-empty-t">' + (state.filtre === 'afaire' ? 'Tournée terminée !' : 'Aucun article dans cette vue.') + '</div>' +
          '<div class="v12-t-empty-s">' + nFaits + ' / ' + total + ' étiquettes faites.</div>' +
        '</div>';
      doneBtn.disabled = true;
      prevBtn.disabled = true;
      skipBtn.disabled = true;
      return;
    }

    var it = L[state.index];
    var etiq = calculerEtiquette(it, state.mode);
    var peutChangerTaille = !lectureSeule && (!window.SobeysUI || typeof window.SobeysUI.peutModifierTailleEtiquette !== "function" || window.SobeysUI.peutModifierTailleEtiquette(state.mode));
    var codes = codesBarresItem(it);
    var estF = estItemFait(it);

    var prixHtml = '';
    if (it.ancienSpecial) {
      prixHtml += '<div class="v12-t-exspe">Ex-spécial : <s>' + esc(it.ancienSpecial) + '</s> → retour au régulier</div>';
    }
    if (it.prixSpe) {
      prixHtml += '<div class="v12-t-prix-spe">🔥 Spécial : <b>' + esc(it.prixSpe) + '</b>' + (it.instore ? ' <span class="v12-t-instore">IN-STORE*</span>' : '') + '</div>';
    }
    if (it.prixAncien && it.prixReg) {
      prixHtml += '<div class="v12-t-prix-reg"><span class="v12-t-old">' + esc(it.prixAncien) + '</span> → <b>' + esc(it.prixReg) + '</b></div>';
    } else if (it.prixReg) {
      prixHtml += '<div class="v12-t-prix-reg">Régulier : <b>' + esc(it.prixReg) + '</b></div>';
    }

    var codesHtml = codes.length
      ? codes.map(function (c, i) {
          return '<div class="v12-t-bcbox" data-kind="' + c.type + '">' +
            '<div class="v12-t-bct">' + c.titre + '</div>' +
            '<svg class="v12-t-bc" id="v12TBc' + i + '"></svg>' +
            (c.sous ? '<div class="v12-t-bcs">' + esc(c.sous) + '</div>' : '') +
            '</div>';
        }).join('')
      : '<div class="v12-t-nobc">Aucun code-barres disponible' + (it.plu ? ' — PLU ' + esc(it.plu) : '') + '</div>';

    stage.innerHTML =
      '<div class="v12-t-card' + (estF ? ' fait' : '') + '">' +
        '<div class="v12-t-banner ' + etiq.classe + (peutChangerTaille ? ' v12-t-banner-edit' : '') + '" id="v12TBanner"' + (peutChangerTaille ? ' role="button" tabindex="0" title="Toucher pour basculer Petite / Grosse"' : '') + '>' +
          '<div class="v12-t-blab">🏷️ ' + esc(etiq.label) + (peutChangerTaille ? ' <span class="v12-t-bsw">⇄</span>' : '') + '</div>' +
          '<div class="v12-t-bnote">' + esc(etiq.note) + (peutChangerTaille ? ' · Touche pour changer' : '') + '</div>' +
        '</div>' +
        '<div class="v12-t-nom">' + esc(it.nom) + '</div>' +
        '<div class="v12-t-meta">' +
          (it.cat ? '<span class="v12-t-chip">' + esc(it.cat) + '</span>' : '') +
          (it.format ? '<span class="v12-t-chip">' + esc(it.format) + '</span>' : '') +
          (it.plu ? '<span class="v12-t-chip v12-t-plu">PLU ' + esc(it.plu) + '</span>' : '') +
        '</div>' +
        (it.note ? '<div class="v12-t-note">📝 ' + esc(it.note) + '</div>' : '') +
        (prixHtml ? '<div class="v12-t-prix">' + prixHtml + '</div>' : '') +
        '<div class="v12-t-codes">' + codesHtml + '</div>' +
        '<div class="v12-t-hint">← Glisse vers la gauche ou touche le bouton du bas</div>' +
      '</div>';

    var bannerEl = $('v12TBanner');
    if (bannerEl && peutChangerTaille) {
      bannerEl.addEventListener('click', function () {
        if (window.SobeysUI && typeof window.SobeysUI.changerTailleEtiquette === 'function') {
          window.SobeysUI.changerTailleEtiquette(it, etiq.typeKey, null, { mode: state.mode }).then(function () {
            rendreTournee();
          });
        }
      });
    }
    codes.forEach(function (c, i) {
      var svg = $('v12TBc' + i);
      if (!svg || !window.JsBarcode) return;
      try {
        var val = c.barcode || ((c.format === 'UPC' || c.format === 'EAN13' || c.format === 'EAN8') ? c.valeur.slice(0, -1) : c.valeur);
        if (c.format === 'UPC' && val.length === 12 && val[0] === '0') val = val.slice(1);
        JsBarcode(svg, val, { format: c.format, width: 2, height: 50, displayValue: true, fontSize: 15, margin: 6, background: '#fff' });
      } catch (e) { console.warn('V12 Tournee barcode', e); }
    });

    doneBtn.disabled = lectureSeule;
    doneBtn.textContent = lectureSeule ? '🔒 Consultation seule' : (estF ? '↩ Remettre à faire' : '✓ Fait → Suivant');
    prevBtn.disabled = state.index <= 0;
    skipBtn.disabled = state.index >= L.length - 1;
    stage.scrollTop = 0;
  }

  /* =====================================================================
     6. INJECTION DES BOUTONS « TOURNÉE 1 PAR 1 » SUR LES 3 ÉCRANS
     ===================================================================== */
  function injecterBoutonsTournee() {
    var configs = [
      { screenId: 'sobprix', btnId: 'v12TourneePrixBtn', mode: 'prix', anchor: 'sobPrixInfo' },
      { screenId: 'sobspe', btnId: 'v12TourneeSpeBtn', mode: 'speciaux', anchor: 'sobSpeInfo' },
      { screenId: 'sobtags', btnId: 'v12TourneeTagsBtn', mode: 'tags', anchor: 'sobTagsInfo' }
    ];
    configs.forEach(function (cfg) {
      if ($(cfg.btnId)) return;
      var scr = $(cfg.screenId);
      if (!scr) return;
      var anchor = $(cfg.anchor) || scr.querySelector('.header');
      if (!anchor) return;
      var target = (anchor.closest && anchor.closest('.sob-tags-ligne')) || anchor;
      var wrap = document.createElement('div');
      wrap.className = 'v12-t-launch-wrap';
      wrap.innerHTML = '<button type="button" class="v12-t-launch" id="' + cfg.btnId + '">🏷️ Tournée 1 par 1</button>';
      target.insertAdjacentElement('afterend', wrap);
      $(cfg.btnId).addEventListener('click', function () {
        var m = cfg.mode;
        if (m === 'prix' && window.__v12Lists && window.__v12Lists.prixMode === 'fins') m = 'fins';
        ouvrirTournee(m);
      });
    });
  }

  /* =====================================================================
     7. HOOK FICHE #d : PHOTOS PLANTES + BADGE DATE & RÈGLE CHEVAUCHEMENT
     ===================================================================== */
  function trouverProduitCourantD() {
    try {
      var nomEl = $('dName') || document.querySelector('#d .dname');
      var nom = nomEl ? nomEl.textContent.trim() : '';
      var pluEl = $('dPlu') || document.querySelector('#d .dplu');
      var plu = pluEl ? digits(pluEl.textContent) : '';
      return trouverProduitP(plu, '', nom);
    } catch (e) { return null; }
  }

  function decorerFicheD() {
    var d = $('d');
    if (!d || !d.classList.contains('active')) return;
    var p = trouverProduitCourantD();
    var nom = (p && p.n) || (($('dName') || document.querySelector('#d .dname') || {}).textContent || '').trim();
    var cat = (p && p.cat) || (($('dCat') || {}).textContent || '').trim();
    var sousCat = '';
    try {
      if (p && window.SobeysUI && typeof window.SobeysUI.lignesDe === 'function') {
        var ls = window.SobeysUI.lignesDe(p);
        if (ls && ls.length && ls[0].categorie) sousCat = String(ls[0].categorie);
      }
    } catch (e) {}

    var photoSlot = $('v12DPhotoPlante');
    if (photoSlot) { photoSlot.innerHTML = ''; photoSlot.hidden = true; }

    var sobFiche = $('sobFiche');
    if (!sobFiche || sobFiche.querySelector('.v12-date-wrap')) return;
    var CC = window.CatalogueComplet;
    if (!CC) return;

    var meta = (window.SobeysUI && typeof window.SobeysUI.metaActuel === 'function') ? window.SobeysUI.metaActuel() : null;
    var bottinDate = (meta && meta.dateEffective ? String(meta.dateEffective).slice(0, 10) : '') || (CC.etat && CC.etat.bottinDate) || '';
    var catDate = (CC.etat && CC.etat.dateListe) || '';
    var catMatch = p ? CC.trouverDansCatalogue(p) : null;

    var html = '';
    var stFn = (window.SobeysUI && typeof window.SobeysUI.statutDateEffective === 'function') ? window.SobeysUI.statutDateEffective : null;
    if (bottinDate) {
      var stB = stFn ? stFn(bottinDate) : null;
      var sem = CC.semaineSobeys(bottinDate);
      var semTxt = sem ? (' · sem. ' + CC.dateCourte(sem.debut) + '–' + CC.dateCourte(sem.fin)) : '';
      if (stB) {
        html += '<span class="v132-statut-pill ' + esc(stB.cls) + '">' + esc(stB.txt) + '</span> ';
      }
      html += '<span class="v12-date-badge">📅 Bottin ' + esc(CC.dateCourte(bottinDate)) + esc(semTxt) + '</span>';
    }
    if (catMatch && catDate && bottinDate) {
      var stCat = stFn ? stFn(catDate) : null;
      var stBot = stFn ? stFn(bottinDate) : null;
      if (stBot && stBot.etat === 'futur' && stCat && stCat.etat === 'vigueur') {
        html += '<div class="v12-newer-box">🟢 <b>En vigueur aujourd\'hui</b> (Catalogue ' + esc(CC.dateCourte(catDate)) + ') : ' +
          '<b>' + esc(catMatch.vendantTexte || argentDollars(catMatch.vendant)) + '</b>' +
          (catMatch.coutCaisse ? ' · Coûtant ' + esc(argentDollars(catMatch.coutCaisse)) : '') + '</div>';
      } else if (CC.comparerDates(catDate, bottinDate) > 0) {
        html += '<div class="v12-newer-box">🆕 <b>Prix plus récent</b> (Catalogue ' + esc(CC.dateCourte(catDate)) + ') : ' +
          '<b>' + esc(catMatch.vendantTexte || argentDollars(catMatch.vendant)) + '</b>' +
          (catMatch.coutCaisse ? ' · Coûtant ' + esc(argentDollars(catMatch.coutCaisse)) : '') + '</div>';
      }
    }
    if (html) {
      var wrap = document.createElement('div');
      wrap.className = 'v12-date-wrap';
      wrap.innerHTML = html;
      sobFiche.insertAdjacentElement('afterbegin', wrap);
    }
  }

  function surveillerFicheD() {
    if (!window.MutationObserver) return;
    var d = $('d');
    if (d) {
      new MutationObserver(function () { setTimeout(decorerFicheD, 30); })
        .observe(d, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true });
    }
  }

  /* =====================================================================
     8. STYLES V12.1 (z-index: 10200 AU-DESSUS DE #v113Top 10010!)
     ===================================================================== */
  function injecterStyles() {
    if ($('v12TourneeCss')) return;
    var css =
      '.sob-tags-ligne{flex-wrap:wrap;row-gap:6px}' +
      '.v12-t-launch-wrap{padding:4px 10px 6px;display:flex;justify-content:flex-start;flex-shrink:0}' +
      '.v12-t-launch{width:100%;background:linear-gradient(135deg,#1e6f5c,#289672);color:#fff;border:none;border-radius:10px;padding:9px 14px;font-size:14px;font-weight:700;line-height:1.2;white-space:nowrap;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px;box-shadow:0 2px 6px rgba(0,0,0,.35)}' +
      '.v12-t-reset:disabled{opacity:.38;cursor:not-allowed}' +
      '.v12-t-note{font-size:13px;color:#cfd8dc;text-align:center;margin-bottom:8px;padding:4px 8px;background:#222;border-radius:8px}' +
      '.v12-t-launch:active{transform:scale(.98)}' +
      '.v12-t-ov{position:fixed;inset:0;background:#0e0e0e;color:#f1f1f1;z-index:10200;display:flex;flex-direction:column;overflow:hidden;touch-action:pan-y;padding-top:env(safe-area-inset-top,0px)}' +
      '.v12-t-ov[hidden]{display:none}' +
      '.v12-t-top{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;background:#181818;border-bottom:1px solid #2a2a2a;flex-shrink:0}' +
      '.v12-t-close{background:#2a2a2a;color:#fff;border:1px solid #4a4a4a;border-radius:8px;padding:7px 12px;font-size:13.5px;font-weight:700;cursor:pointer;white-space:nowrap}' +
      '.v12-t-title{font-weight:700;font-size:15px;flex:1;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.v12-t-prog{font-size:13px;font-weight:800;background:#1b3a3a;color:#80cbc4;padding:5px 10px;border-radius:999px;white-space:nowrap;border:1px solid #2e6b6b}' +
      '.v12-t-tabs{display:flex;gap:6px;padding:8px 12px;background:#141414;border-bottom:1px solid #242424;flex-shrink:0}' +
      '.v12-t-tab{flex:1;background:#222;color:#bbb;border:1px solid #333;border-radius:8px;padding:7px 6px;font-size:12.5px;font-weight:600;cursor:pointer}' +
      '.v12-t-tab.on{background:#1e6f5c;color:#fff;border-color:#4db6ac}' +
      '.v12-t-reset{background:#2a2222;color:#ef9a9a;border:1px solid #5a3333;border-radius:8px;padding:7px 11px;font-size:14px;cursor:pointer}' +
      '.v12-t-stage{flex:1;overflow-y:auto;padding:10px 12px;display:flex;flex-direction:column;align-items:center}' +
      '.v12-t-card{width:100%;max-width:460px;background:#1a1a1a;border:1px solid #303030;border-radius:14px;padding:12px 14px;box-shadow:0 4px 18px rgba(0,0,0,.45)}' +
      '.v12-t-card.fait{opacity:.78;border-color:#2e7d32}' +
      '.v12-t-banner{border-radius:10px;padding:9px 12px;margin-bottom:10px;text-align:center}' +
      '.v12-t-banner-edit{cursor:pointer;user-select:none}.v12-t-banner-edit:active{transform:scale(.99)}.v12-t-bsw{font-size:.82em;opacity:.85} .v12-t-banner.grosse-spe{background:linear-gradient(135deg,#b71c1c,#e53935);color:#fff;border:1px solid #ff8a80}' +
      '.v12-t-banner.petite-spe{background:linear-gradient(135deg,#e65100,#f57c00);color:#fff;border:1px solid #ffcc80}' +
      '.v12-t-banner.petite-reg{background:linear-gradient(135deg,#1565c0,#1976d2);color:#fff;border:1px solid #90caf9}' +
      '.v12-t-banner.grosse-reg{background:linear-gradient(135deg,#2e7d32,#388e3c);color:#fff;border:1px solid #a5d6a7}' +
      '.v12-t-blab{font-size:18px;font-weight:800;letter-spacing:.2px}' +
      '.v12-t-bnote{font-size:12px;opacity:.92;margin-top:2px}' +
      '.v12-t-nom{font-size:19px;font-weight:800;text-align:center;line-height:1.25;margin-bottom:8px}' +
      '.v12-t-meta{display:flex;gap:6px;flex-wrap:wrap;justify-content:center;margin-bottom:10px}' +
      '.v12-t-chip{background:#262626;color:#ccc;border:1px solid #3a3a3a;border-radius:999px;padding:3px 9px;font-size:12px}' +
      '.v12-t-plu{background:#1b2e26;color:#80cbc4;border-color:#2e7d32;font-weight:700}' +
      '.v12-t-prix{background:#121212;border:1px solid #2c2c2c;border-radius:10px;padding:8px 12px;text-align:center;margin-bottom:10px}' +
      '.v12-t-prix-spe{font-size:18px;color:#ffab91}' +
      '.v12-t-prix-reg{font-size:16px;color:#e0e0e0;margin-top:2px}' +
      '.v12-t-old{text-decoration:line-through;color:#888;margin-right:4px}' +
      '.v12-t-instore{background:#ff5252;color:#fff;font-size:11px;padding:2px 6px;border-radius:6px;vertical-align:middle}' +
      '.v12-t-codes{display:flex;flex-direction:column;gap:8px;align-items:center}' +
      '.v12-t-bcbox{background:#fff;color:#111;border-radius:10px;padding:6px 10px;width:100%;max-width:340px;text-align:center}' +
      '.v12-t-bct{font-size:11.5px;font-weight:700;color:#222}' +
      '.v12-t-bcs{font-size:11px;color:#555}' +
      '.v12-t-bc{max-width:100%;height:auto}' +
      '.v12-t-nobc{color:#999;font-size:13px;padding:12px;text-align:center}' +
      '.v12-t-hint{font-size:11.5px;color:#777;text-align:center;margin-top:10px}' +
      '.v12-t-foot{padding:10px 12px calc(12px + env(safe-area-inset-bottom,0px));background:#161616;border-top:1px solid #2a2a2a;display:flex;flex-direction:column;gap:8px;flex-shrink:0}' +
      '.v12-t-nav{display:flex;gap:8px}' +
      '.v12-t-sec{flex:1;background:#262626;color:#eee;border:1px solid #3d3d3d;border-radius:10px;padding:10px;font-size:14px;font-weight:600;cursor:pointer}' +
      '.v12-t-sec:disabled{opacity:.4}' +
      '.v12-t-done{width:100%;min-height:56px;background:linear-gradient(135deg,#2e7d32,#43a047);color:#fff;border:none;border-radius:12px;font-size:17px;font-weight:800;cursor:pointer;letter-spacing:.2px;box-shadow:0 3px 10px rgba(46,125,50,.45)}' +
      '.v12-t-done:active{transform:scale(.985)}' +
      '.v12-t-done:disabled{opacity:.4}' +
      '.v12-t-empty{text-align:center;padding:40px 16px}.v12-t-empty-ic{font-size:48px}.v12-t-empty-t{font-size:20px;font-weight:700;margin-top:8px}.v12-t-empty-s{color:#aaa;margin-top:6px}' +
      '.v12-plant-box{margin:10px auto;max-width:460px;background:#18211b;border:1px solid #2e5938;border-radius:10px;padding:10px;text-align:center}' +
      '.v12-plant-hdr{font-size:12.5px;font-weight:700;color:#a5d6a7;margin-bottom:6px}' +
      '.v12-plant-imgwrap{margin:6px 0 8px}' +
      '.v12-plant-img{max-width:100%;max-height:190px;border-radius:8px;object-fit:cover;border:1px solid #2e5938}' +
      '.v12-plant-btn{display:inline-block;background:#2e7d32;color:#fff;text-decoration:none;font-size:13px;font-weight:700;padding:8px 14px;border-radius:8px}' +
      '.v12-date-wrap{margin:4px 0 8px;text-align:center}' +
      '.v12-date-badge{display:inline-block;font-size:11.5px;padding:2px 8px;border-radius:999px;background:rgba(120,144,156,.16);border:1px solid #546e7a;color:#cfd8dc}' +
      '.v12-newer-box{margin-top:6px;padding:8px 10px;border-radius:8px;background:#1b2e1b;border:1px solid #66bb6a;color:#c8e6c9;font-size:12.5px;text-align:left}' +
      '.v132-statut-pill{display:inline-flex;align-items:center;gap:4px;font-size:11.5px;font-weight:700;padding:2px 8px;border-radius:999px;line-height:1.35;vertical-align:middle;white-space:nowrap}' +
      '.v132-statut-vigueur{background:rgba(102,187,106,.18);border:1px solid #66bb6a;color:#c8e6c9}' +
      '.v132-statut-futur{background:rgba(255,183,77,.18);border:1px solid #ffb74d;color:#ffe0b2}' +
      '.v132-statut-passe{background:rgba(144,164,174,.16);border:1px solid #78909c;color:#cfd8dc}' +
      '#sobSemStatut{margin-top:3px;font-size:11px;padding:1px 7px}' +
      '.sob-prix-mode-bar{display:flex;gap:8px;padding:8px 10px 4px;flex-wrap:nowrap}' +
      '.sob-prix-mode-btn{flex:1;padding:9px 10px;border-radius:10px;border:1px solid #3c4650;background:#1b2128;color:#cfd8dc;font-size:13px;font-weight:700;cursor:pointer;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.sob-prix-mode-btn.on{background:#1565c0;border-color:#42a5f5;color:#fff}' +
      '.sob-fin-badge{display:inline-block;margin-left:6px;padding:1px 6px;border-radius:6px;font-size:11px;font-weight:700;background:rgba(66,165,245,.18);border:1px solid #42a5f5;color:#bbdefb;vertical-align:middle}' +
      '.sob-fin-regchg{margin-top:5px;padding:5px 8px;border-radius:7px;background:rgba(255,183,77,.14);border:1px solid #ffb74d;color:#ffe0b2;font-size:12.5px;font-weight:600}' +
      '.v12-t-exspe{font-size:13px;color:#ffb74d;margin-bottom:4px;font-weight:600}';
    var st = document.createElement('style');
    st.id = 'v12TourneeCss';
    st.textContent = css;
    document.head.appendChild(st);
  }

  function init() {
    injecterStyles();
    injecterBoutonsTournee();
    surveillerFicheD();
  }

  window.V12Tournee = {
    ouvrir: ouvrirTournee,
    fermer: fermerTournee,
    calculerEtiquette: calculerEtiquette,
    estPlante: estPlanteItem,
    injecterPhotoPlante: injecterPhotoPlante,
    codesBarres: codesBarresItem,
    argentCents: argentCents,
    marquerFaitEtSuivant: marquerFaitEtSuivant,
    state: function () { return state; }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.addEventListener('load', function () { setTimeout(init, 100); });
})();
