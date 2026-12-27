/* PLU IGA V10 — logique pure (recherche multilingue FR/FR-QC/EN, priorisation locale, catégories, anti-écrasement, vignettes).
   Aucune donnée d'usage n'est jamais écrite dans plu_data.json ni envoyée sur GitHub. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.PLUv10 = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var NON_CAT = "Non catégorisé";
  var USAGE_KEY = "plu_usage_v10";
  var USAGE_CAP = 10000;
  var HALF_LIFE_MS = 10 * 86400000;
  var DECAY_EVERY_MS = 86400000;
  var DISTINCT = [["cortland", "kirkland", "portland"]];
  var GARDER_S = { mais: 1, ananas: 1, radis: 1, pois: 1, express: 1 };

  var PHRASES = [
    [/\bmelons? d eau\b|\bmelon deau\b|\bpasteques?\b|\bwatermelons?\b/g, " pasteque "],
    [/\bpommes? de terre\b|\bpatates?\b|\bpotatoes?\b|\bpotato\b/g, " patate "],
    [/\bchoux? fleurs?\b|\bchoufleurs?\b|\bcauliflowers?\b/g, " choufleur "],
    [/\bhoney ?crisps?\b/g, " honeycrisp "],
    [/\bmac ?intoch\b|\bmacintosh\b|\bmc ?intosh\b/g, " mcintosh "],
    [/\bgranny smith\b|\bgran+y smith\b/g, " grannysmith "],
    [/\bble d inde\b|\bbledinde\b|\bble dinde\b|\bmais\b|\bcorn\b/g, " mais "],
    [/\bstrawberr(?:y|ies)\b|\bfraises?\b/g, " fraise "],
    [/\bblueberr(?:y|ies)\b|\bmyrtilles?\b|\bbleuets?\b/g, " bleuet "],
    [/\braspberr(?:y|ies)\b|\bframboises?\b/g, " framboise "],
    [/\bpineapples?\b/g, " ananas "],
    [/\bblackberr(?:y|ies)\b|\bmures?\b/g, " mure "],
    [/\bbananas?\b|\bbananes?\b/g, " banane "],
    [/\blemons?\b|\bcitrons?\b/g, " citron "],
    [/\blimes?\b/g, " lime "],
    [/\boranges?\b/g, " orange "],
    [/\btomatoes?\b|\btomates?\b/g, " tomate "],
    [/\bonions?\b|\boignons?\b/g, " oignon "],
    [/\bcucumbers?\b|\bconcombres?\b/g, " concombre "],
    [/\bmushrooms?\b|\bchampignons?\b/g, " champignon "],
    [/\bgrapes?\b|\braisins?\b/g, " raisin "],
    [/\bpears?\b|\bpoires?\b/g, " poire "],
    [/\bpeaches?\b|\bpeches?\b/g, " peche "],
    [/\bapricots?\b|\babricots?\b/g, " abricot "],
    [/\bplums?\b|\bprunes?\b/g, " prune "],
    [/\bcherries\b|\bcherry\b|\bcerises?\b/g, " cerise "],
    [/\bavocados?\b|\bavocats?\b/g, " avocat "],
    [/\bmango(?:es|s)?\b|\bmangues?\b/g, " mangue "],
    [/\bkiwis?\b/g, " kiwi "],
    [/\bcarrots?\b|\bcarottes?\b/g, " carotte "],
    [/\bbroccoli\b|\bbrocolis?\b/g, " brocoli "],
    [/\blettuces?\b|\blaitues?\b/g, " laitue "],
    [/\bspinaches?\b|\bepinards?\b/g, " epinard "],
    [/\bgarlics?\b|\bail\b/g, " ail "],
    [/\bturnips?\b|\bnavets?\b/g, " navet "],
    [/\bradish(?:es)?\b|\bradis\b/g, " radis "],
    [/\bceleries?\b|\bceleris?\b/g, " celeri "],
    [/\bparsley\b|\bpersils?\b/g, " persil "],
    [/\bcilantros?\b|\bcorianders?\b|\bcoriandres?\b/g, " coriandre "],
    [/\bbasils?\b|\bbasilics?\b/g, " basilic "],
    [/\bmints?\b|\bmenthes?\b/g, " menthe "],
    [/\bgingers?\b|\bgingembres?\b/g, " gingembre "],
    [/\bapples?\b|\bpommes?\b/g, " pomme "],
    [/\bcantaloupes?\b|\bcantaloups?\b/g, " cantaloup "],
    [/\bpeppers?\b|\bpoivrons?\b/g, " poivron "],
    [/\bcabbages?\b|\bchoux?\b/g, " chou "],
    [/\bsquash(?:es)?\b|\bcourges?\b/g, " courge "],
    [/\bpumpkins?\b|\bcitrouilles?\b/g, " citrouille "],
    [/\bsweet potatoes?\b|\bpatates? douces?\b/g, " patatedouce "],
    [/\bgrapefruits?\b|\bpamplemousses?\b/g, " pamplemousse "],
    [/\bclementines?\b/g, " clementine "],
    [/\bmandarins?\b|\bmandarines?\b/g, " mandarine "],
    [/\bnectarines?\b/g, " nectarine "],
    [/\bpomegranates?\b|\bgrenades?\b/g, " grenade "],
    [/\bcranberr(?:y|ies)\b|\bcanneberges?\b/g, " canneberge "],
    [/\basparagus\b|\basperges?\b/g, " asperge "],
    [/\beggplants?\b|\baubergines?\b/g, " aubergine "],
    [/\bbeets?\b|\bbetteraves?\b/g, " betterave "],
    [/\bleeks?\b|\bpoireaux?\b|\bpoireau\b/g, " poireau "],
    [/\bpeanuts?\b|\barachides?\b/g, " arachide "],
    [/\bwalnuts?\b|\bnoix\b/g, " noix "],
    [/\borganic\b|\bbiologiques?\b|\bbio\b/g, " bio "]
  ];

  var REMPLISSEURS = { de: 1, des: 1, du: 1, la: 1, le: 1, les: 1, un: 1, une: 1, et: 1, ou: 1, d: 1, l: 1, au: 1, aux: 1, the: 1, of: 1, a: 1, with: 1, pour: 1, en: 1, sur: 1 };

  function fold(s) {
    return String(s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[’'\-_/.,()]+/g, " ")
      .replace(/[^a-z0-9\s]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function singulier(w) {
    if (!w || w.length < 4 || GARDER_S[w]) return w;
    if (/eaux$/.test(w)) return w.slice(0, -1);
    if (/s$/.test(w) && !/ss$/.test(w)) return w.slice(0, -1);
    return w;
  }

  function canoniser(s) {
    var t = " " + fold(s) + " ";
    for (var i = 0; i < PHRASES.length; i++) {
      t = t.replace(PHRASES[i][0], PHRASES[i][1]);
    }
    var words = t.trim().split(/\s+/).filter(Boolean).map(singulier).filter(function (w) {
      return !REMPLISSEURS[w];
    });
    return { text: words.join(" "), words: words };
  }

  function conflitDistinct(qWords, nWords) {
    for (var g = 0; g < DISTINCT.length; g++) {
      var grp = DISTINCT[g];
      var qIn = [];
      var nIn = [];
      for (var i = 0; i < grp.length; i++) {
        if (qWords.indexOf(grp[i]) >= 0) qIn.push(grp[i]);
        if (nWords.indexOf(grp[i]) >= 0) nIn.push(grp[i]);
      }
      if (qIn.length && nIn.length) {
        var overlap = qIn.some(function (w) { return nIn.indexOf(w) >= 0; });
        if (!overlap) return true;
      }
    }
    return false;
  }

  function digitsOnly(s) { return String(s || "").replace(/\D/g, ""); }
  function aPlu(p) { return !!(p && /^\d{4,5}$/.test(String(p.p || "").trim())); }

  function lireUsage(storage) {
    try {
      var raw = storage && storage.getItem ? storage.getItem(USAGE_KEY) : null;
      var o = raw ? JSON.parse(raw) : null;
      if (!o || typeof o !== "object" || !o.items) return { items: {}, lastDecay: Date.now() };
      return o;
    } catch (e) {
      return { items: {}, lastDecay: Date.now() };
    }
  }

  function decayUsage(u, now) {
    now = now || Date.now();
    if (!u || !u.items) return { items: {}, lastDecay: now };
    var dt = now - (u.lastDecay || now);
    if (dt < DECAY_EVERY_MS) return u;
    var factor = Math.pow(0.5, dt / HALF_LIFE_MS);
    var out = {};
    var keys = Object.keys(u.items);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var e = u.items[k];
      var score = (typeof e === "number" ? e : Number(e && e.s || 0)) * factor;
      if (score >= 0.05) out[k] = { s: Math.round(score * 1000) / 1000, t: (e && e.t) || now };
    }
    return { items: out, lastDecay: now };
  }

  function usageKeyFor(p) {
    if (!p) return "";
    return p._id || (p.p ? "plu:" + String(p.p).trim() : "") || p.n || "";
  }

  function usageToucher(storage, p, now) {
    now = now || Date.now();
    var k = typeof p === "string" ? p : usageKeyFor(p);
    if (!k) return 0;
    var u = decayUsage(lireUsage(storage), now);
    var cur = u.items[k];
    var prev = typeof cur === "number" ? cur : Number(cur && cur.s || 0);
    var next = Math.min(USAGE_CAP, Math.round((prev + 1) * 1000) / 1000);
    u.items[k] = { s: next, t: now };
    try { if (storage && storage.setItem) storage.setItem(USAGE_KEY, JSON.stringify(u)); } catch (e) {}
    return next;
  }

  function usageScore(u, p, now) {
    if (!u || !u.items || !p) return 0;
    var k = usageKeyFor(p);
    var e = u.items[k] || (p.n ? u.items[p.n] : null);
    if (!e) return 0;
    var s = typeof e === "number" ? e : Number(e.s || 0);
    if (e && e.t && now && now > e.t) {
      s = s * Math.pow(0.5, (now - e.t) / HALF_LIFE_MS);
    }
    return s;
  }

  function search(products, query, opts) {
    opts = opts || {};
    var now = opts.now || Date.now();
    var u = opts.usage || (opts.storage ? lireUsage(opts.storage) : { items: {} });
    var rawQ = String(query || "").trim();
    var qDigits = digitsOnly(rawQ);
    var isNumeric = rawQ.length > 0 && /^\d[\d\s-]*$/.test(rawQ);
    var isUpcQuery = isNumeric && qDigits.length >= 6;
    var cq = canoniser(rawQ);
    var qFold = fold(rawQ);

    var scored = [];
    for (var i = 0; i < (products || []).length; i++) {
      var p = products[i];
      if (!p) continue;
      if (opts.filter && !opts.filter(p)) continue;

      var hasPlu = aPlu(p);
      var pluStr = String(p.p || "").trim();
      var cupStr = String(p.c || "");
      var cupDigits = digitsOnly(cupStr);
      var nFold = fold(p.n);
      var cn = canoniser(p.n);

      var score = 0;
      if (!rawQ) {
        score = (hasPlu ? 1000 : 100) + Math.min(500, usageScore(u, p, now) * 10);
        scored.push({ p: p, score: score, hasPlu: hasPlu, use: usageScore(u, p, now) });
        continue;
      }

      var matched = false;
      var preciseNonPlu = false;

      if (isNumeric) {
        if (pluStr && pluStr === qDigits) { score += 5000; matched = true; }
        else if (pluStr && pluStr.indexOf(qDigits) === 0) { score += 3500; matched = true; }
        else if (pluStr && pluStr.indexOf(qDigits) >= 0) { score += 2000; matched = true; }
        if (cupDigits && qDigits.length >= 4 && cupDigits.indexOf(qDigits) >= 0) {
          score += isUpcQuery ? 4800 : 1200;
          matched = true;
          if (isUpcQuery) preciseNonPlu = true;
        }
        if (nFold.indexOf(qFold) >= 0) { score += 600; matched = true; }
      } else {
        if (conflitDistinct(cq.words, cn.words)) continue;
        var direct = qFold && nFold.indexOf(qFold) >= 0;
        var allCanon = cq.words.length > 0 && cq.words.every(function (w) {
          return cn.words.indexOf(w) >= 0 || cn.text.indexOf(w) >= 0 || nFold.indexOf(w) >= 0;
        });
        if (!direct && !allCanon) {
          // Also allow exact prefix match on PLU/CUP if user typed mixed
          if (!(qDigits.length >= 3 && (pluStr.indexOf(qDigits) >= 0 || cupDigits.indexOf(qDigits) >= 0))) continue;
          score += 900;
          matched = true;
        } else {
          matched = true;
          if (nFold === qFold) { score += 3000; preciseNonPlu = true; }
          else if (nFold.indexOf(qFold) === 0) { score += 2200; if (cq.words.length >= 2) preciseNonPlu = true; }
          else if (direct) { score += 1600; if (cq.words.length >= 3) preciseNonPlu = true; }
          var exactWords = 0;
          for (var w = 0; w < cq.words.length; w++) {
            if (cn.words.indexOf(cq.words[w]) >= 0) exactWords++;
          }
          score += exactWords * 400;
        }
      }

      if (!matched) continue;
      // PLU priority unless UPC query or very precise multi-word name match
      if (hasPlu) score += 1800;
      else if (preciseNonPlu) score += 1500;
      var uScore = usageScore(u, p, now);
      score += Math.min(600, uScore * 25);
      scored.push({ p: p, score: score, hasPlu: hasPlu, use: uScore });
    }

    scored.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      if (a.hasPlu !== b.hasPlu) return a.hasPlu ? -1 : 1;
      if (b.use !== a.use) return b.use - a.use;
      return String(a.p.n || "").localeCompare(String(b.p.n || ""), "fr");
    });
    return scored.map(function (x) { return x.p; });
  }

  function categoriesDe(products, extras) {
    var set = {};
    (products || []).forEach(function (p) {
      var c = String(p && p.cat || "").trim();
      if (c) set[c] = 1;
    });
    (extras || []).forEach(function (c) {
      var s = String(c || "").trim();
      if (s) set[s] = 1;
    });
    return Object.keys(set).sort(function (a, b) { return a.localeCompare(b, "fr"); });
  }

  function renommerCategorie(products, oldName, newName) {
    var o = String(oldName || "").trim();
    var n = String(newName || "").trim();
    if (!o || !n || o === n) return { changed: 0 };
    var changed = 0;
    (products || []).forEach(function (p) {
      if (p && String(p.cat || "").trim() === o) {
        p.cat = n;
        changed++;
      }
    });
    return { changed: changed };
  }

  function supprimerCategorie(products, catName) {
    var c = String(catName || "").trim();
    if (!c || c === NON_CAT) return { changed: 0 };
    var changed = 0;
    (products || []).forEach(function (p) {
      if (p && String(p.cat || "").trim() === c) {
        p.cat = NON_CAT;
        changed++;
      }
    });
    return { changed: changed };
  }

  function evaluerEcrasement(localList, remoteList, hasBase) {
    var lCount = Array.isArray(localList) ? localList.length : 0;
    var rCount = Array.isArray(remoteList) ? remoteList.length : 0;
    if (rCount > 0 && lCount === 0) {
      return { risque: true, raison: "Liste locale vide alors que GitHub contient " + rCount + " produits." };
    }
    if (!hasBase && rCount >= 50 && lCount < Math.floor(rCount * 0.7)) {
      return { risque: true, raison: "Appareil sans base synchronisée (" + lCount + " produits locaux vs " + rCount + " sur GitHub)." };
    }
    return { risque: false, raison: "" };
  }

  function extraireProduitsJson(parsed) {
    if (Array.isArray(parsed)) return parsed;
    if (parsed && typeof parsed === "object" && Array.isArray(parsed.products)) return parsed.products;
    return null;
  }

  function resoudreUrlPhoto(p, owner, repo) {
    if (!p) return null;
    if (p.img && typeof p.img === "string" && p.img.indexOf("data:image") === 0 && p.img.indexOf("svg+xml") < 0) {
      return { src: p.img, inline: true };
    }
    if (p.photo && (p.photo.path || p._id)) {
      var path = p.photo.path || ("images/" + p._id + ".jpg");
      var v = p.photo.v ? ("?v=" + encodeURIComponent(String(p.photo.v))) : "";
      var pfx = (typeof window !== "undefined" && window.SOBEYS_TEST && window.SOBEYS_TEST.racinePage) ? window.SOBEYS_TEST.racinePage : "";
      if (path.indexOf("images/ref_") === 0) {
        return { src: pfx + path + v, inline: false, path: path, v: p.photo.v || 0 };
      }
      var ow = owner || "maxconsolemaintenance";
      var rp = repo || "plu-iga";
      return { src: "https://raw.githubusercontent.com/" + ow + "/" + rp + "/main/" + path + v, inline: false, path: path, v: p.photo.v || 0 };
    }
    return null;
  }

  return {
    NON_CAT: NON_CAT,
    USAGE_KEY: USAGE_KEY,
    USAGE_CAP: USAGE_CAP,
    HALF_LIFE_MS: HALF_LIFE_MS,
    DISTINCT: DISTINCT,
    fold: fold,
    canoniser: canoniser,
    lireUsage: lireUsage,
    decayUsage: decayUsage,
    usageToucher: usageToucher,
    usageScore: usageScore,
    search: search,
    categoriesDe: categoriesDe,
    renommerCategorie: renommerCategorie,
    supprimerCategorie: supprimerCategorie,
    evaluerEcrasement: evaluerEcrasement,
    extraireProduitsJson: extraireProduitsJson,
    resoudreUrlPhoto: resoudreUrlPhoto
  };
});
