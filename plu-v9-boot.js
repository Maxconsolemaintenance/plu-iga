/* PLU-IGA v9 — branchement de l'interface sur plu-v9-core.js. Écoute : 8000 ms. */
(function () {
  if (!window.PLUv9) return;
  var V = PLUv9;
  var store = window.LS || localStorage;

  if (!V.lireMeta(store) && window.PLU_EMBED_META) V.adopterMeta(window.PLU_EMBED_META);
  else if (window.PLU_EMBED_META && !(V.metaCourante().tombstones || []).length) {
    var courant = V.metaCourante();
    courant.tombstones = (window.PLU_EMBED_META.tombstones || []).slice();
    if (!courant.updatedAt) courant.updatedAt = window.PLU_EMBED_META.updatedAt;
    V.ecrireMeta(store, courant);
  }

  var css = document.createElement("style");
  css.textContent = [
    "body.mic-on #s.screen.active{height:100dvh;max-height:100dvh;overflow:hidden}",
    "#s .home-sticky{flex:0 0 auto}",
    "#s .mode-tabs{min-height:0}",
    "#s .mode-tab{min-height:34px!important;padding:2px 1px 1px!important}",
    "#s .mode-tab .mode-ico{width:22px;height:20px}",
    "#s .header{padding:4px 6px!important;gap:4px!important}",
    "#s .header input,#s .header select{padding:6px 8px!important;font-size:14px!important}",
    "#s .header .btn{padding:6px 8px!important;font-size:12px!important}",
    "#syncStatus{padding:0 8px!important;line-height:1.2}",
    "#s .results{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:4px 6px calc(8px + env(safe-area-inset-bottom,0px))}",
    "body.mic-on #s .results{padding-bottom:calc(52px + env(safe-area-inset-bottom,0px))}",
    "#s .item{padding:6px 8px;margin-bottom:4px;min-height:48px}",
    "#micBar{height:calc(44px + env(safe-area-inset-bottom,0px))!important;font-size:15px!important}",
    "#v9More{padding:10px;color:#888}",
    "#invSupprB{background:#c62828}"
  ].join("");
  document.head.appendChild(css);

  var ancienDel = document.getElementById("fdelB");
  if (ancienDel) ancienDel.remove();

  if (typeof saveLocal === "function") {
    var _saveLocal = saveLocal;
    saveLocal = function (entrant) {
      var r = _saveLocal(entrant);
      try { V.ecrireMeta(store, V.metaCourante()); } catch (e) {}
      return r;
    };
  }

  if (typeof mergeData === "function") {
    mergeData = function (base, local, remote) {
      var pending = typeof idsEnAttente === "function" ? idsEnAttente() : new Set();
      var fusion = V.fusionner({
        hasBase: !!base,
        base: base || [],
        local: local || [],
        remote: remote,
        pending: pending,
        localMeta: V.metaCourante(),
        remoteMeta: V.metaDistante() || V.metaVide(),
        embeddedMeta: window.PLU_EMBED_META || V.metaVide()
      });
      if (remote && remote.length) V.adopterMeta(fusion.meta);
      return { data: fusion.products, localWins: fusion.localWins || 0, remoteNew: fusion.remoteNew || 0 };
    };
  }

  if (typeof getCategories === "function") {
    var _getCategories = getCategories;
    getCategories = function () {
      var s = _getCategories();
      return V.categoriesDe(P, (V.metaCourante().categories || []).concat(s));
    };
  }

  function baseRecherche(query) {
    var kind = V.classifyScan(query);
    var catEl = document.getElementById("catF");
    var tagEl = document.getElementById("tagF");
    var cat = catEl ? catEl.value : "";
    var tag = tagEl ? tagEl.value : "";
    var pool = P.filter(function (p) {
      if (kind !== "plu" && kind !== "upc" && !isStockUsed(p)) return false;
      if (cat && p.cat !== cat) return false;
      if (tag && !(p.tags || []).includes(tag)) return false;
      return true;
    });
    if (kind === "plu" || kind === "upc") {
      var hits = V.trouverParScan(pool, query);
      if (!hits.length) hits = V.trouverParScan(P, query);
      if (hits.length) return hits;
    }
    try {
      if (window.SobeysUI && String(query || "").trim() && kind !== "plu") {
        var t = SobeysUI.trouverParCode(query, "caisse");
        if (t && t.length) {
          var mapped = t.map(function (x) { return x.p; }).filter(function (p) {
            return kind === "upc" || isStockUsed(p);
          });
          if (mapped.length) return mapped;
        }
      }
    } catch (e) {}
    return V.search(pool, query, { usageStore: store, now: Date.now() });
  }

  filterList = function (query) {
    var items = baseRecherche(query);
    window.__v63TotalRes = items.length;
    return items;
  };

  if (typeof findByCode === "function") {
    findByCode = function (code) {
      var hits = V.trouverParScan(P, code);
      if (hits.length) return hits[0];
      try {
        if (window.SobeysUI) {
          var t = SobeysUI.trouverParCode(code);
          if (t && t.length) return t[0].p;
        }
      } catch (e) {}
      return null;
    };
  }

  trackUsage = function (name) {
    var p = (typeof cur !== "undefined" && cur && cur.n === name) ? cur : null;
    if (!p) {
      for (var i = 0; i < P.length; i++) if (P[i] && P[i].n === name) { p = P[i]; break; }
    }
    if (p) V.usageToucher(store, p, Date.now());
  };

  productThumbHtml = function (p) {
    var v = V.visualPour(p);
    if (v.kind === "photo" && v.src) return '<img src="' + esc(v.src) + '" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:6px">';
    if (v.kind === "emoji") return '<span class="thumb-ico" aria-hidden="true">' + v.emoji + "</span>";
    var m = categoryVisual(String(p && p.cat || ""));
    return '<span class="thumb-ico" style="background:' + (m.bg || "#2a2a2a") + '" aria-hidden="true">' + (m.svg || m.e || "🛒") + "</span>";
  };

  if (typeof renderDetail === "function") {
    var _renderDetail = renderDetail;
    renderDetail = function (p) {
      _renderDetail(p);
      var vis = V.visualPour(p);
      var emoji = document.getElementById("demoji");
      if (emoji) {
        if (vis.kind === "photo" && vis.src) emoji.innerHTML = '<img src="' + esc(vis.src) + '" alt="" class="ph-big">';
        else if (vis.kind === "emoji") emoji.textContent = vis.emoji;
        else emoji.innerHTML = productThumbHtml(p);
      }
      var f = V.formatsCode(p);
      if (f.plu && window.JsBarcode) {
        try {
          document.getElementById("pluBox").style.display = "block";
          JsBarcode("#bcPlu", f.plu.valeur, { format: "CODE128", width: 1.6, height: 42, displayValue: true, fontSize: 14, margin: 4, text: f.plu.valeur });
        } catch (e) {}
      }
      if (f.upc && window.JsBarcode) {
        var box = document.getElementById("cupBox");
        box.style.display = "block";
        document.getElementById("cupText").textContent = p.c || f.upc.valeur;
        try {
          JsBarcode("#bcCup", f.upc.valeur, { format: f.upc.format, width: 1.5, height: 42, displayValue: true, fontSize: 13, margin: 4 });
        } catch (e) {
          try { JsBarcode("#bcCup", f.upc.valeur, { format: "CODE128", width: 1.5, height: 42, displayValue: true, fontSize: 12, margin: 4 }); } catch (e2) {}
        }
      }
    };
  }

  renderMain = function () {
    var cf = document.getElementById("catF");
    var tf = document.getElementById("tagF");
    var cle = (typeof q !== "undefined" ? q : "") + "|" + (cf ? cf.value : "") + "|" + (tf ? tf.value : "");
    if (window.__v9Cle != null && window.__v9Cle !== cle) window.__v63Lim = V.PAGE_SIZE;
    window.__v9Cle = cle;
    window.__v63Lim = window.__v63Lim || V.PAGE_SIZE;
    var all = filterList(q);
    var r = document.getElementById("res");
    var e = document.getElementById("emp");
    var pages = Math.max(1, Math.ceil(window.__v63Lim / V.PAGE_SIZE));
    var page = V.tranche(all, pages, V.PAGE_SIZE);
    if (!all.length) {
      r.innerHTML = "";
      e.style.display = "block";
      e.textContent = String(q || "").trim() ? "Aucun résultat dans le stock utilisé" : "Aucun produit dans le stock utilisé";
      if (typeof updateMultiChrome === "function") updateMultiChrome();
      return;
    }
    e.style.display = "none";
    renderList(r, page.items);
    if (page.reste > 0) r.insertAdjacentHTML("beforeend", '<div class="empty" id="v9More">Défilez pour la suite — ' + page.reste + " autre" + (page.reste > 1 ? "s" : "") + "</div>");
    if (typeof updateMultiChrome === "function") updateMultiChrome();
  };

  var res = document.getElementById("res");
  if (res) {
    res.addEventListener("scroll", function () {
      if (res.scrollTop + res.clientHeight < res.scrollHeight - 120) return;
      var total = window.__v63TotalRes || 0;
      var lim = window.__v63Lim || V.PAGE_SIZE;
      if (lim >= total) return;
      window.__v63Lim = lim + V.PAGE_SIZE;
      var y = res.scrollTop;
      renderMain();
      res.scrollTop = y;
    });
  }

  var qd = document.getElementById("qd");
  if (qd) qd.oninput = function (e) {
    var items = filterList(e.target.value).slice(0, V.PAGE_SIZE);
    renderList(document.getElementById("resd"), items);
  };

  var saveBtn = document.getElementById("fsaveB");
  if (saveBtn && saveBtn.onclick) {
    var origSave = saveBtn.onclick;
    saveBtn.onclick = async function (ev) {
      var idx = editIdx;
      var oldP = idx >= 0 ? P[idx] : null;
      var prochain = {
        n: document.getElementById("fn").value.trim(),
        p: document.getElementById("fp").value.trim(),
        c: document.getElementById("fc").value.trim(),
        cat: document.getElementById("fcat").value === "__new__" ? document.getElementById("fcatNew").value.trim() : document.getElementById("fcat").value.trim()
      };
      if (prochain.p && !/^\d{4,5}$/.test(prochain.p)) {
        alert("Le PLU doit avoir 4 ou 5 chiffres.");
        return;
      }
      if (V.codeModifie(oldP, prochain)) {
        if (!confirm("Êtes-vous sûr que c'est le bon produit ?")) return;
      }
      if (prochain.cat) {
        var meta = V.metaCourante();
        meta.categories = V.ajouterCategorie(meta.categories, prochain.cat, P);
        V.ecrireMeta(store, meta);
      }
      return origSave.call(this, ev);
    };
  }

  if (V.estIOS()) {
    var mic = document.getElementById("micBar");
    if (mic) {
      mic.title = "Sur iPhone, dites le produit : Safari limite l'écoute continue.";
      var lab = mic.querySelector(".mic-label");
      if (lab) lab.textContent = "Recherche vocale";
    }
  }
  if (typeof startVoice === "function") {
    var _startVoice = startVoice;
    startVoice = function (input, after, pool) {
      var recDelai = V.ECOUTE_MS;
      if (V.estIOS() && typeof setStatus === "function") setStatus("iPhone : une écoute à la fois (Safari).");
      var ret = _startVoice(input, after, pool);
      return ret === undefined ? recDelai : ret;
    };
  }

  function demanderPin(titre, message) {
    return new Promise(function (resolve) {
      var ov = document.createElement("div");
      ov.className = "sob-part";
      var def = V.pinEstDefaut(store);
      ov.innerHTML = '<div class="sob-part-card"><h3></h3><p></p><input type="password" inputmode="numeric" autocomplete="new-password" id="v9PinIn"><div class="sob-err" id="v9PinErr"></div><button class="btn p" type="button" id="v9PinOk">Continuer</button><button class="btn" type="button" id="v9PinNo">Annuler</button></div>';
      ov.querySelector("h3").textContent = titre;
      ov.querySelector("p").textContent = (message || "") + (def ? " Le code par défaut est 0000 tant qu'il n'est pas changé." : " Le code personnalisé n'est pas affiché.");
      document.body.appendChild(ov);
      var input = ov.querySelector("#v9PinIn");
      input.focus();
      function fin(v) { ov.remove(); resolve(v); }
      ov.querySelector("#v9PinNo").onclick = function () { fin(null); };
      ov.querySelector("#v9PinOk").onclick = function () {
        if (!V.pinValide(store, input.value)) {
          ov.querySelector("#v9PinErr").textContent = "Code incorrect.";
          input.value = "";
          return;
        }
        fin(input.value);
      };
    });
  }

  var invSel = new Set();
  var lot = document.querySelector("#inv .inv-lot");
  if (lot && !document.getElementById("invSupprB")) {
    var selB = document.createElement("button");
    selB.type = "button";
    selB.className = "btn";
    selB.id = "invSelB";
    selB.textContent = "Sélectionner la liste";
    var supB = document.createElement("button");
    supB.type = "button";
    supB.className = "btn";
    supB.id = "invSupprB";
    supB.textContent = "Supprimer";
    lot.appendChild(selB);
    lot.appendChild(supB);
    selB.onclick = function () {
      document.querySelectorAll("#invList input[data-v9sel]").forEach(function (inp) {
        inp.checked = true;
        invSel.add(inp.getAttribute("data-v9sel"));
      });
    };
    supB.onclick = supprimerSelection;
  }

  function lignesInventaire() {
    var qEl = document.getElementById("invQ");
    var catEl = document.getElementById("invCat");
    var etat = (document.getElementById("invEtat") || {}).value || "";
    var query = (qEl && qEl.value || "").trim();
    var nq = (typeof norm === "function" ? norm(query) : query.toLowerCase());
    var cat = (catEl && catEl.value || "").trim();
    var items = [];
    for (var i = 0; i < P.length; i++) {
      var p = P[i];
      if (cat && String(p.cat || "").trim() !== cat) continue;
      if (etat === "on" && !isStockUsed(p)) continue;
      if (etat === "off" && isStockUsed(p)) continue;
      if (etat === "absent" && !p.sobeysAbsent) continue;
      if (p.aRemettre ? etat !== "remettre" : etat === "remettre") continue;
      if (nq && norm(p.n).indexOf(nq) < 0 && String(p.p || "").indexOf(query) < 0 && String(p.c || "").indexOf(query) < 0) continue;
      items.push(i);
    }
    items.sort(function (a, b) { return String(P[a].n || "").localeCompare(String(P[b].n || ""), "fr", { sensitivity: "base" }); });
    return items;
  }

  renderInventoryScreen = function () {
    var box = document.getElementById("invList");
    if (!box) return;
    if (typeof updateInvCatFilter === "function") {
      var sel = document.getElementById("invCat");
      if (sel) {
        var current = sel.value;
        var cats = getCategories();
        sel.innerHTML = '<option value="">Toutes catégories</option>' + cats.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + "</option>"; }).join("");
        if (cats.indexOf(current) >= 0) sel.value = current;
      }
    }
    var hint = document.getElementById("invHint");
    if (hint) hint.textContent = "Inventaire complet · " + P.length + " produits. Cochez le stock utilisé pour l'afficher dans la recherche. La colonne de sélection sert à Supprimer (code requis).";
    var items = lignesInventaire();
    if (!items.length) {
      box.innerHTML = '<div class="empty">Aucun produit</div>';
      return;
    }
    var html = new Array(items.length);
    for (var k = 0; k < items.length; k++) {
      var i = items[k];
      var p = P[i];
      var used = isStockUsed(p);
      var plu = p.p ? '<span class="plu">PLU ' + esc(p.p) + "</span>" : "";
      var cup = p.c ? '<span> ' + esc(p.c) + "</span>" : "";
      html[k] = '<div class="item inv-row" data-i="' + i + '"><label class="inv-ck"><input type="checkbox" data-v9sel="' + esc(p._id) + '"' + (invSel.has(p._id) ? " checked" : "") + ' aria-label="Sélectionner ' + esc(p.n) + '"></label>' +
        (isFruitsLegumes(p) ? '<label class="inv-ck"><input type="checkbox" data-stock-i="' + i + '"' + (used ? " checked" : "") + ' aria-label="Stock utilisé pour ' + esc(p.n) + '"></label>' : "") +
        '<div class="info"><div class="name">' + esc(p.n) + "</div><div class=\"meta\">" + esc(p.cat || V.NON_CAT) + " " + plu + cup + "</div></div></div>";
    }
    box.innerHTML = html.join("");
  };

  var invList = document.getElementById("invList");
  if (invList) invList.addEventListener("change", function (e) {
    var selInp = e.target && e.target.matches && e.target.matches("input[data-v9sel]") ? e.target : null;
    if (!selInp) return;
    var id = selInp.getAttribute("data-v9sel");
    if (selInp.checked) invSel.add(id); else invSel.delete(id);
  });

  async function supprimerSelection() {
    var ids = [];
    invSel.forEach(function (id) { ids.push(id); });
    if (!ids.length) {
      alert("Sélectionnez au moins un produit.");
      return;
    }
    var pin = await demanderPin("Supprimer des produits", "La suppression est définitive et se synchronise.");
    if (pin == null) return;
    if (!confirm("Supprimer " + ids.length + " produit(s) ? Ils ne seront pas réinjectés sur les autres téléphones.")) return;
    var partis = P.filter(function (p) { return ids.indexOf(p._id) >= 0; });
    var at = new Date().toISOString();
    var resu = V.supprimerProduits(P, V.metaCourante(), ids, at);
    partis.forEach(function (p) { try { if (typeof logChange === "function") logChange("suppr", p, null); } catch (e) {} });
    P = resu.products;
    V.ecrireMeta(store, resu.meta);
    invSel = new Set();
    if (typeof saveLocal === "function") saveLocal();
    if (typeof renderInventoryScreen === "function") renderInventoryScreen();
    if (typeof updateCatFilter === "function") updateCatFilter();
    if (typeof renderMain === "function") renderMain();
    try { if (typeof getGitHubToken === "function" && getGitHubToken() && typeof saveToGitHub === "function") saveToGitHub({ quiet: true }); } catch (e) {}
    if (typeof setStatus === "function") setStatus(partis.length + " produit(s) supprimé(s).");
  }

  function bloc(titre) {
    var h = document.createElement("h3");
    h.textContent = titre;
    return h;
  }
  var setp = document.querySelector("#set .setp");
  if (setp) {
    setp.appendChild(bloc("Catégories"));
    var aide = document.createElement("p");
    aide.style.cssText = "font-size:.85em;color:#aaa;line-height:1.35;margin-bottom:8px";
    aide.textContent = "Renommer met à jour tous les produits liés. Supprimer les déplace vers « Non catégorisé ».";
    setp.appendChild(aide);
    var liste = document.createElement("div");
    liste.id = "v9CatList";
    setp.appendChild(liste);
    var addL = document.createElement("div");
    addL.style.cssText = "display:flex;gap:6px;margin:8px 0";
    addL.innerHTML = '<input id="v9CatNom" placeholder="Nouvelle catégorie" style="flex:1;padding:10px;border-radius:8px;border:1px solid #444;background:#222;color:#fff"><button type="button" class="btn p" id="v9CatAdd">Ajouter</button>';
    setp.appendChild(addL);
    setp.appendChild(bloc("Code de suppression"));
    var pinInfo = document.createElement("p");
    pinInfo.id = "v9PinInfo";
    pinInfo.style.cssText = "font-size:.85em;color:#aaa;margin-bottom:8px";
    setp.appendChild(pinInfo);
    var pinBox = document.createElement("div");
    pinBox.innerHTML = '<input type="password" id="v9PinActuel" inputmode="numeric" autocomplete="new-password" placeholder="Code actuel"><input type="password" id="v9PinNouveau" inputmode="numeric" autocomplete="new-password" placeholder="Nouveau code (4 à 8 chiffres)"><button type="button" class="btn" id="v9PinChg">Changer le code</button>';
    setp.appendChild(pinBox);
    setp.appendChild(bloc("Sauvegarde locale"));
    var exp = document.createElement("button");
    exp.type = "button";
    exp.className = "btn p";
    exp.textContent = "Exporter JSON";
    exp.onclick = exporter;
    var imp = document.createElement("button");
    imp.type = "button";
    imp.className = "btn";
    imp.textContent = "Importer / restaurer";
    imp.style.marginLeft = "6px";
    var file = document.createElement("input");
    file.type = "file";
    file.accept = "application/json,.json";
    file.hidden = true;
    imp.onclick = function () { file.click(); };
    file.onchange = function () { if (file.files && file.files[0]) importer(file.files[0]); file.value = ""; };
    setp.appendChild(exp);
    setp.appendChild(imp);
    setp.appendChild(file);
    document.getElementById("v9CatAdd").onclick = function () {
      var nom = document.getElementById("v9CatNom").value.trim();
      if (!nom) return;
      var meta = V.metaCourante();
      meta.categories = V.ajouterCategorie(meta.categories, nom, P);
      V.ecrireMeta(store, meta);
      document.getElementById("v9CatNom").value = "";
      if (typeof updateCatFilter === "function") updateCatFilter();
      dessinerCats();
    };
    document.getElementById("v9PinChg").onclick = function () {
      var r = V.changerPin(store, document.getElementById("v9PinActuel").value, document.getElementById("v9PinNouveau").value);
      document.getElementById("v9PinActuel").value = "";
      document.getElementById("v9PinNouveau").value = "";
      if (!r.ok) { alert(r.erreur); return; }
      majPinInfo();
      alert("Code modifié. Il ne sera plus affiché.");
    };
    dessinerCats();
    majPinInfo();
  }

  function majPinInfo() {
    var el = document.getElementById("v9PinInfo");
    if (!el) return;
    el.textContent = V.pinEstDefaut(store)
      ? "Code actuel : 0000. Changez-le ici. Une fois changé, il n'est plus affiché."
      : "Code personnalisé enregistré. Il n'est pas affiché.";
  }

  function dessinerCats() {
    var liste = document.getElementById("v9CatList");
    if (!liste) return;
    var cats = getCategories();
    liste.innerHTML = cats.map(function (c) {
      return '<div class="item" style="cursor:default"><div class="info"><div class="name">' + esc(c) + '</div></div><button type="button" class="btn" data-ren="' + esc(c) + '">Renommer</button><button type="button" class="btn" data-sup="' + esc(c) + '">Retirer</button></div>';
    }).join("");
    liste.querySelectorAll("[data-ren]").forEach(function (b) {
      b.onclick = function () {
        var from = b.getAttribute("data-ren");
        var to = prompt("Nouveau nom pour « " + from + " »", from);
        if (!to || !to.trim() || to.trim() === from) return;
        var meta = V.metaCourante();
        var r = V.renommerCategorie(P, meta.categories, from, to.trim());
        P = r.products;
        meta.categories = r.categories;
        V.ecrireMeta(store, meta);
        if (typeof saveLocal === "function") saveLocal();
        if (typeof updateCatFilter === "function") updateCatFilter();
        dessinerCats();
        if (typeof renderMain === "function") renderMain();
      };
    });
    liste.querySelectorAll("[data-sup]").forEach(function (b) {
      b.onclick = function () {
        var name = b.getAttribute("data-sup");
        if (name === V.NON_CAT) { alert("« Non catégorisé » reste disponible pour les produits sans catégorie."); return; }
        var meta = V.metaCourante();
        var r = V.supprimerCategorie(P, meta.categories, name);
        P = r.products;
        meta.categories = r.categories;
        V.ecrireMeta(store, meta);
        if (typeof saveLocal === "function") saveLocal();
        if (typeof updateCatFilter === "function") updateCatFilter();
        dessinerCats();
        if (typeof renderMain === "function") renderMain();
        if (typeof setStatus === "function") setStatus("Les produits de « " + name + " » sont dans Non catégorisé.");
      };
    });
  }

  function exporter() {
    var payload = V.pourGitHub(P, V.metaCourante());
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "plu-iga-sauvegarde.json";
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  function importer(fichier) {
    var reader = new FileReader();
    reader.onload = async function () {
      var data;
      try { data = JSON.parse(String(reader.result || "")); } catch (e) { alert("Fichier JSON illisible."); return; }
      var up = V.ouvrirFichier(data);
      if (!up || !up.products) { alert("Cette sauvegarde n'est pas reconnue."); return; }
      var pin = await demanderPin("Restaurer la sauvegarde", "L'inventaire de cet appareil sera remplacé.");
      if (pin == null) return;
      var at = new Date().toISOString();
      P = up.products.map(function (p) { var c = V.assurerIdentite(p); c.modifieLe = at; return c; });
      var meta = up.meta;
      meta.updatedAt = at;
      meta.categories = V.categoriesDe(P, meta.categories);
      V.ecrireMeta(store, meta);
      try { if (typeof ecrireIdsEnAttente === "function") ecrireIdsEnAttente(new Set(P.map(function (p) { return p._id; }))); } catch (e) {}
      if (typeof saveLocal === "function") saveLocal();
      if (typeof setBase === "function") setBase(P);
      if (typeof updateCatFilter === "function") updateCatFilter();
      if (typeof updateTagFilter === "function") updateTagFilter();
      if (typeof renderMain === "function") renderMain();
      alert("Sauvegarde restaurée : " + P.length + " produits.");
    };
    reader.readAsText(fichier);
  }

  var essais = 0;
  var minuteur = setInterval(function () {
    essais++;
    if (window.SobeysUI && !SobeysUI.__v9 && typeof SobeysUI.trouverParCode === "function") {
      var orig = SobeysUI.trouverParCode.bind(SobeysUI);
      SobeysUI.trouverParCode = function (saisie, priorite) {
        if (V.classifyScan(saisie) === "plu") {
          var hits = V.trouverParScan(P, saisie);
          if (hits.length) return hits.map(function (p) { return { p: p, sorte: "PLU", code: String(p.p || "") }; });
        }
        return orig(saisie, priorite);
      };
      SobeysUI.__v9 = true;
    }
    if ((window.SobeysUI && window.SobeysUI.__v9) || essais > 40) clearInterval(minuteur);
  }, 250);

  window.__v63Lim = V.PAGE_SIZE;
  try { if (typeof renderMain === "function") renderMain(); } catch (e) {}
  try { if (typeof updateCatFilter === "function") updateCatFilter(); } catch (e) {}
})();
