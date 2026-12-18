/* PLU-IGA v9 — logique pure (navigateur + Node). Aucune donnée d'usage n'entre dans le fichier GitHub. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.PLUv9 = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var NON_CAT = "Non catégorisé";
  var CONFIRM_CODE = "Êtes-vous sûr que c'est le bon produit ?";
  var DB_VERSION = 9;
  var PAGE_SIZE = 36;
  var ECOUTE_MS = 8000;
  var USAGE_KEY = "plu_usage_v9";
  var USAGE_CAP = 10000;
  var HALF_LIFE_MS = 10 * 86400000;
  var DECAY_EVERY_MS = 86400000;
  var PIN_KEY = "plu_v9_pin_sha256";
  var META_KEY = "plu_v9_meta";
  var FORMAT = "plu-iga-db";

  var DISTINCT = [["cortland", "kirkland", "portland"]];
  var GARDER_S = { mais: 1, ananas: 1, radis: 1, pois: 1, express: 1 };

  /* Remplacements du plus long au plus court. Le texte est déjà sans accents. */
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
    [/\bwatermelons?\b/g, " pasteque "]
  ];

  var REMPLISSEURS = { de: 1, des: 1, du: 1, la: 1, le: 1, les: 1, un: 1, une: 1, et: 1, ou: 1, d: 1, l: 1, au: 1, aux: 1, the: 1, of: 1, a: 1, with: 1, pour: 1, en: 1, sur: 1 };

  var EMOJI = [
    [/pasteque|melon d eau|watermelon/, "🍉"],
    [/patate|pomme de terre|potato/, "🥔"],
    [/pomme|apple/, "🍎"],
    [/banane|banana|plantain/, "🍌"],
    [/orange/, "🍊"],
    [/citron|lemon|lime|limon/, "🍋"],
    [/raisin|grape/, "🍇"],
    [/fraise|strawberry/, "🍓"],
    [/framboise|raspberry/, "🍓"],
    [/cerise|cherry/, "🍒"],
    [/poire|pear/, "🍐"],
    [/peche|nectarine|peach/, "🍑"],
    [/abricot|apricot/, "🍑"],
    [/melon|cantaloup/, "🍈"],
    [/ananas|pineapple/, "🍍"],
    [/mangue|mango/, "🥭"],
    [/kiwi/, "🥝"],
    [/avocat|avocado/, "🥑"],
    [/coco|coconut/, "🥥"],
    [/bleuet|myrtille|blueberry/, "🫐"],
    [/mure|blackberry/, "🫐"],
    [/grenade|pomegranate/, "🔴"],
    [/figue|fig\b/, "🍈"],
    [/datte|date\b/, "🌴"],
    [/prune|plum/, "🟣"],
    [/tomate|tomato/, "🍅"],
    [/carotte|carrot/, "🥕"],
    [/mais|corn|ble d inde/, "🌽"],
    [/poivron|piment|pepper|chili|jalapeno/, "🌶️"],
    [/concombre|cucumber/, "🥒"],
    [/laitue|salade|lettuce|romaine|iceberg|roquette/, "🥬"],
    [/brocoli|broccoli|rapini/, "🥦"],
    [/chou.?fleur|cauliflower/, "🥦"],
    [/oignon|ail|echalote|shallot|garlic|onion/, "🧅"],
    [/champignon|mushroom/, "🍄"],
    [/aubergine|eggplant/, "🍆"],
    [/courge|citrouille|squash|pumpkin|zucchini|courgette/, "🎃"],
    [/betterave|beet/, "🟣"],
    [/epinard|spinach/, "🥬"],
    [/chou/, "🥬"],
    [/asperge|asparagus/, "🥦"],
    [/haricot|bean|feve|edamame/, "🫛"],
    [/pois|pea\b/, "🫛"],
    [/radis|radish/, "🔴"],
    [/navet|turnip/, "⚪"],
    [/celeri|celery/, "🥬"],
    [/persil|coriandre|basilic|menthe|aneth|herbe|herb|cilantro/, "🌿"],
    [/gingembre|ginger/, "🟡"],
    [/noix|amande|noisette|walnut|almond|pecan|pistache/, "🌰"]
  ];

  function fold(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/œ/g, "oe")
      .replace(/æ/g, "ae")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[’']/g, " ")
      .replace(/[^a-z0-9]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function canoniser(s) {
    var t = " " + fold(s) + " ";
    for (var i = 0; i < PHRASES.length; i++) t = t.replace(PHRASES[i][0], PHRASES[i][1]);
    var parts = t.split(/\s+/).filter(Boolean);
    var out = [];
    for (var j = 0; j < parts.length; j++) {
      var w = parts[j];
      if (REMPLISSEURS[w]) continue;
      if (w.length > 4 && w.charAt(w.length - 1) === "s" && !GARDER_S[w]) w = w.slice(0, -1);
      if (w.length) out.push(w);
    }
    return out;
  }

  function chiffres(s) {
    return String(s || "").replace(/\D/g, "");
  }

  function upc(p) {
    var d = chiffres(p && (p.upc || p.c));
    if (d.length < 8 || d.length > 14) return "";
    return d;
  }

  function upcEgal(a, b) {
    if (!a || !b) return false;
    if (a === b) return true;
    if (a.length === 13 && a.charAt(0) === "0" && a.slice(1) === b) return true;
    if (b.length === 13 && b.charAt(0) === "0" && b.slice(1) === a) return true;
    return false;
  }

  function infoPlu(p) {
    var plu = String(p && p.p != null ? p.p : "").trim();
    var ok = /^\d{4,5}$/.test(plu);
    var bio = /^9\d{4}$/.test(plu);
    return { plu: ok ? plu : "", valide: ok, bio: bio, base: bio ? plu.slice(1) : (ok && plu.length === 4 ? plu : "") };
  }

  function aPlu(p) {
    return infoPlu(p).valide;
  }

  function sha256(str) {
    var msg = unescape(encodeURIComponent(String(str)));
    var bytes = [];
    for (var i = 0; i < msg.length; i++) bytes.push(msg.charCodeAt(i));
    var bitLen = bytes.length * 8;
    bytes.push(0x80);
    while ((bytes.length % 64) !== 56) bytes.push(0);
    var hi = Math.floor(bitLen / 0x100000000);
    var lo = bitLen >>> 0;
    for (var s = 24; s >= 0; s -= 8) bytes.push((hi >>> s) & 0xff);
    for (var t = 24; t >= 0; t -= 8) bytes.push((lo >>> t) & 0xff);
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
    function rr(n, x) { return (x >>> n) | (x << (32 - n)); }
    for (var off = 0; off < bytes.length; off += 64) {
      var W = [];
      for (var i2 = 0; i2 < 16; i2++) {
        W[i2] = (bytes[off + i2 * 4] << 24) | (bytes[off + i2 * 4 + 1] << 16) | (bytes[off + i2 * 4 + 2] << 8) | bytes[off + i2 * 4 + 3];
      }
      for (var j = 16; j < 64; j++) {
        var s0 = rr(7, W[j - 15]) ^ rr(18, W[j - 15]) ^ (W[j - 15] >>> 3);
        var s1 = rr(17, W[j - 2]) ^ rr(19, W[j - 2]) ^ (W[j - 2] >>> 10);
        W[j] = (W[j - 16] + s0 + W[j - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (var k = 0; k < 64; k++) {
        var S1 = rr(6, e) ^ rr(11, e) ^ rr(25, e);
        var ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + K[k] + W[k]) | 0;
        var S0 = rr(2, a) ^ rr(13, a) ^ rr(22, a);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    var hex = "";
    for (var z = 0; z < 8; z++) hex += ("00000000" + (H[z] >>> 0).toString(16)).slice(-8);
    return hex;
  }

  function idStable(p) {
    return "id_" + sha256(fold(p && p.n) + "|" + fold(p && p.cat)).slice(0, 12);
  }

  function assurerIdentite(p) {
    var out = {};
    if (p) for (var k in p) if (Object.prototype.hasOwnProperty.call(p, k)) out[k] = p[k];
    if (!out._id) out._id = idStable(out);
    return out;
  }

  function clePrimaire(p) {
    var u = upc(p);
    if (u) return "upc:" + u;
    var id = String(p && p._id || "").trim();
    if (id) return "id:" + id;
    return "id:" + idStable(p);
  }

  function estParasite(p) {
    var n = fold(p && p.n);
    if (!n) return false;
    if (n.indexOf("adg catch all") >= 0) return true;
    if (n.indexOf("pos inbound") >= 0) return true;
    if (n.indexOf("internal ab article") >= 0) return true;
    if (/^bacs d affichage\b/.test(n)) return true;
    if (/\bcatch all\b/.test(n) && /\b(pos|inbound|adg)\b/.test(n)) return true;
    return false;
  }

  function resumeProduit(p, raison) {
    return {
      _id: p && p._id || "",
      n: p && p.n || "",
      p: p && p.p || "",
      c: p && p.c || "",
      cat: p && p.cat || "",
      upc: upc(p),
      raison: raison || "parasite"
    };
  }

  function nettoyerListe(products) {
    var removed = [];
    var kept = [];
    var seen = {};
    var list = products || [];
    for (var i = 0; i < list.length; i++) {
      var raw = list[i];
      if (estParasite(raw)) {
        removed.push(resumeProduit(raw, "parasite"));
        continue;
      }
      var p = assurerIdentite(raw);
      if (!String(p.cat || "").trim()) p.cat = NON_CAT;
      var cle = clePrimaire(p);
      if (seen[cle]) {
        removed.push(resumeProduit(p, "doublon"));
        continue;
      }
      seen[cle] = 1;
      kept.push(p);
    }
    return { products: kept, removed: removed };
  }

  function sontFauxDoublonsBio(a, b) {
    var pa = infoPlu(a), pb = infoPlu(b);
    if (!pa.valide || !pb.valide || pa.plu === pb.plu) return false;
    if (pa.bio && pb.plu === pa.base) return true;
    if (pb.bio && pa.plu === pb.base) return true;
    return false;
  }

  function classifyScan(code) {
    var d = chiffres(code);
    if (d.length >= 4 && d.length <= 5) return "plu";
    if (d.length >= 8 && d.length <= 14) return "upc";
    return "inconnu";
  }

  function extrairePluVariable(code) {
    var d = chiffres(code);
    var m = d.match(/^0?2(\d{4,5})0{4,}$/);
    if (!m) return "";
    var plu = m[1].replace(/^0+/, "") || "0";
    return /^\d{4,5}$/.test(plu) ? plu : "";
  }

  function trouverParScan(products, code) {
    var kind = classifyScan(code);
    var d = chiffres(code);
    var out = [];
    var list = products || [];
    if (kind === "plu") {
      for (var i = 0; i < list.length; i++) if (String(list[i].p || "").trim() === d) out.push(list[i]);
      return out;
    }
    if (kind === "upc") {
      for (var j = 0; j < list.length; j++) if (upcEgal(upc(list[j]), d)) out.push(list[j]);
      if (out.length) return out;
      var plu = extrairePluVariable(code);
      if (plu) {
        for (var k = 0; k < list.length; k++) if (String(list[k].p || "").trim() === plu) out.push(list[k]);
      }
      return out;
    }
    return out;
  }

  function conflient(a, b) {
    if (a === b) return false;
    for (var i = 0; i < DISTINCT.length; i++) {
      var g = DISTINCT[i];
      if (g.indexOf(a) >= 0 && g.indexOf(b) >= 0) return true;
    }
    return false;
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    var prev = [];
    var cur = [];
    for (var j = 0; j <= b.length; j++) prev[j] = j;
    for (var i = 1; i <= a.length; i++) {
      cur[0] = i;
      for (var k = 1; k <= b.length; k++) {
        var cout = a.charAt(i - 1) === b.charAt(k - 1) ? 0 : 1;
        var v = prev[k] + 1;
        if (cur[k - 1] + 1 < v) v = cur[k - 1] + 1;
        if (prev[k - 1] + cout < v) v = prev[k - 1] + cout;
        cur[k] = v;
      }
      var tmp = prev; prev = cur; cur = tmp;
    }
    return prev[b.length];
  }

  function tokenProche(q, t) {
    if (!q || !t || conflient(q, t)) return 0;
    if (q === t) return 1;
    if (q.length >= 4 && t.length >= 4 && (t.indexOf(q) === 0 || q.indexOf(t) === 0) && Math.abs(q.length - t.length) <= 2) return 0.9;
    if (q.length >= 5 && t.length >= 5 && Math.abs(q.length - t.length) <= 1) {
      var dist = levenshtein(q, t);
      if (dist <= 1) return 0.75;
    }
    return 0;
  }

  function evaluer(p, query) {
    var kind = classifyScan(query);
    if (kind === "plu" || kind === "upc") {
      var hits = trouverParScan([p], query);
      if (hits.length) return { tier: 0, score: 1000 };
    }
    var qt = canoniser(query);
    if (!qt.length) return null;
    var pt = canoniser((p && p.n || "") + " " + (p && p.cat || ""));
    if (!pt.length) return null;
    var exact = 0;
    var fuzzy = 0;
    for (var i = 0; i < qt.length; i++) {
      var best = 0;
      for (var j = 0; j < pt.length; j++) {
        var s = tokenProche(qt[i], pt[j]);
        if (s > best) best = s;
      }
      if (best >= 1) exact++;
      else if (best > 0) fuzzy += best;
      else return null;
    }
    if (exact === qt.length) return { tier: 1, score: 100 + exact };
    return { tier: 2, score: exact * 40 + fuzzy * 20 };
  }

  function usageId(p) {
    return String(p && (p._id || clePrimaire(p)) || "");
  }

  function lireUsage(store) {
    var vide = { decayAt: 0, items: {} };
    if (!store) return vide;
    try {
      var raw = store.getItem(USAGE_KEY);
      if (!raw) return vide;
      var o = JSON.parse(raw);
      if (!o || typeof o !== "object") return vide;
      if (!o.items || typeof o.items !== "object") o.items = {};
      o.decayAt = o.decayAt || 0;
      return o;
    } catch (e) {
      return vide;
    }
  }

  function ecrireUsage(store, data) {
    if (!store) return;
    store.setItem(USAGE_KEY, JSON.stringify({ decayAt: data.decayAt || 0, items: data.items || {} }));
  }

  function effectif(item, now) {
    if (!item || !item.c) return 0;
    var age = Math.max(0, (now || 0) - (item.t || 0));
    return item.c * Math.pow(0.5, age / HALF_LIFE_MS);
  }

  function decayUsage(data, now) {
    var items = {};
    var keys = Object.keys(data.items || {});
    for (var i = 0; i < keys.length; i++) {
      var it = data.items[keys[i]];
      var v = effectif(it, now);
      if (v >= 0.5) items[keys[i]] = { c: Math.min(USAGE_CAP, Math.round(v * 1000) / 1000), t: now };
    }
    return { decayAt: now, items: items };
  }

  function usageToucher(store, p, now) {
    now = now || Date.now();
    var data = lireUsage(store);
    if (!data.decayAt || now - data.decayAt >= DECAY_EVERY_MS) data = decayUsage(data, now);
    var id = usageId(p);
    if (!id) return data;
    var cur = effectif(data.items[id], now);
    var next = Math.min(USAGE_CAP, cur + 1);
    data.items[id] = { c: next, t: now };
    data.decayAt = data.decayAt || now;
    ecrireUsage(store, data);
    return data;
  }

  function usageScore(store, p, now) {
    now = now || Date.now();
    var data = lireUsage(store);
    return effectif(data.items[usageId(p)], now);
  }

  function comparerRang(a, b, store, now) {
    if (a.tier !== b.tier) return a.tier - b.tier;
    if (a.tier !== 0) {
      var ap = aPlu(a.p) ? 1 : 0;
      var bp = aPlu(b.p) ? 1 : 0;
      if (ap !== bp) return bp - ap;
    }
    var ua = usageScore(store, a.p, now);
    var ub = usageScore(store, b.p, now);
    if (ua !== ub) return ub - ua;
    if (a.score !== b.score) return b.score - a.score;
    return String(a.p.n || "").localeCompare(String(b.p.n || ""), "fr");
  }

  function search(products, query, opts) {
    opts = opts || {};
    var store = opts.usageStore || null;
    var now = opts.now || Date.now();
    var list = products || [];
    var q = String(query || "").trim();
    var rows = [];
    if (!q) {
      for (var i = 0; i < list.length; i++) rows.push({ p: list[i], tier: 3, score: 0 });
    } else if (classifyScan(q) === "plu" || classifyScan(q) === "upc") {
      var exact = trouverParScan(list, q);
      if (exact.length) {
        for (var e = 0; e < exact.length; e++) rows.push({ p: exact[e], tier: 0, score: 1000 });
        var exactIds = {};
        for (var z = 0; z < exact.length; z++) exactIds[exact[z]._id || clePrimaire(exact[z])] = 1;
        for (var j = 0; j < list.length; j++) {
          var id = list[j]._id || clePrimaire(list[j]);
          if (exactIds[id]) continue;
          var ev = evaluer(list[j], q);
          if (ev && ev.tier > 0) rows.push({ p: list[j], tier: ev.tier, score: ev.score });
        }
      } else {
        for (var k = 0; k < list.length; k++) {
          var ev2 = evaluer(list[k], q);
          if (ev2) rows.push({ p: list[k], tier: ev2.tier, score: ev2.score });
        }
      }
    } else {
      for (var n = 0; n < list.length; n++) {
        var ev3 = evaluer(list[n], q);
        if (ev3) rows.push({ p: list[n], tier: ev3.tier, score: ev3.score });
      }
    }
    rows.sort(function (a, b) { return comparerRang(a, b, store, now); });
    return rows.map(function (r) { return r.p; });
  }

  function emojiNom(name) {
    var n = fold(name);
    if (!n) return null;
    if (/\bpomme\b/.test(n) && /terre|patate/.test(n)) return "🥔";
    for (var i = 0; i < EMOJI.length; i++) if (EMOJI[i][0].test(n)) return EMOJI[i][1];
    return null;
  }

  function estPhotoUtilisateur(p) {
    if (!p) return false;
    var ph = p.photo;
    if (typeof ph === "string" && ph) return true;
    if (ph && typeof ph === "object" && (ph.path || ph.data)) return true;
    var img = p.img || "";
    if (!img || img.indexOf("svg+xml") >= 0) return false;
    if (img.indexOf("data:image/") === 0) return true;
    if (/\.(jpe?g|png|webp|gif)(\?|$)/i.test(img)) return true;
    return false;
  }

  function visualPour(p) {
    if (estPhotoUtilisateur(p)) {
      var src = "";
      var ph = p.photo;
      if (ph && typeof ph === "object" && ph.path) src = ph.path;
      else if (typeof ph === "string") src = ph;
      else if (ph && ph.data) src = ph.data;
      else if (p.img && p.img.indexOf("svg+xml") < 0) src = p.img;
      return { kind: "photo", src: src };
    }
    var em = emojiNom(p && p.n);
    if (em) return { kind: "emoji", emoji: em };
    return { kind: "categorie", emoji: null };
  }

  function cloner(o) {
    return JSON.parse(JSON.stringify(o));
  }

  function categoriesDe(products, extra) {
    var set = {};
    (extra || []).forEach(function (c) { if (c) set[c] = 1; });
    (products || []).forEach(function (p) { if (p && p.cat) set[p.cat] = 1; });
    set[NON_CAT] = 1;
    return Object.keys(set).sort(function (a, b) { return a.localeCompare(b, "fr"); });
  }

  function renommerCategorie(products, categories, from, to) {
    from = String(from || "").trim();
    to = String(to || "").trim();
    if (!from || !to || from === to) return { products: products || [], categories: categoriesDe(products, categories), n: 0 };
    var n = 0;
    var out = (products || []).map(function (p) {
      if (String(p.cat || "") === from) {
        n++;
        var c = cloner(p);
        c.cat = to;
        return c;
      }
      return p;
    });
    var cats = (categories || []).map(function (c) { return c === from ? to : c; });
    return { products: out, categories: categoriesDe(out, cats), n: n };
  }

  function supprimerCategorie(products, categories, name) {
    name = String(name || "").trim();
    var out = (products || []).map(function (p) {
      if (String(p.cat || "") !== name) return p;
      var c = cloner(p);
      c.cat = NON_CAT;
      return c;
    });
    var cats = (categories || []).filter(function (c) { return c !== name; });
    return { products: out, categories: categoriesDe(out, cats) };
  }

  function ajouterCategorie(categories, name, products) {
    name = String(name || "").trim();
    var cats = (categories || []).slice();
    if (name && cats.indexOf(name) < 0) cats.push(name);
    return categoriesDe(products, cats);
  }

  function codeModifie(avant, apres) {
    if (!avant || !apres) return false;
    var c1 = upc(avant) || chiffres(avant.c);
    var c2 = upc(apres) || chiffres(apres.c);
    if (c1 !== c2) return true;
    return String(avant.p || "").trim() !== String(apres.p || "").trim();
  }

  function pinValide(store, pin) {
    var saved = store && store.getItem(PIN_KEY);
    if (!saved) return String(pin) === "0000";
    return sha256(String(pin)) === saved;
  }

  function pinEstDefaut(store) {
    return !(store && store.getItem(PIN_KEY));
  }

  function changerPin(store, actuel, nouveau) {
    if (!pinValide(store, actuel)) return { ok: false, erreur: "Code actuel incorrect" };
    if (!/^\d{4,8}$/.test(String(nouveau || ""))) return { ok: false, erreur: "Le nouveau code doit avoir 4 à 8 chiffres" };
    store.setItem(PIN_KEY, sha256(String(nouveau)));
    return { ok: true };
  }

  function metaVide() {
    return { format: FORMAT, dbVersion: DB_VERSION, revision: DB_VERSION, updatedAt: null, categories: [NON_CAT], tombstones: [] };
  }

  function normaliserMeta(m) {
    var base = metaVide();
    if (!m || typeof m !== "object") return base;
    base.dbVersion = m.dbVersion || DB_VERSION;
    base.revision = m.revision || m.dbVersion || DB_VERSION;
    base.updatedAt = m.updatedAt || null;
    base.categories = categoriesDe([], m.categories || []);
    var ts = [];
    var seen = {};
    (m.tombstones || []).forEach(function (t) {
      if (!t) return;
      var id = t.id || "";
      var u = chiffres(t.upc || "");
      var plu = String(t.plu || "").trim();
      var key = id + "|" + u + "|" + plu;
      if (seen[key]) return;
      seen[key] = 1;
      ts.push({ id: id, upc: u, plu: plu, at: t.at || "", n: t.n || "" });
    });
    base.tombstones = ts;
    return base;
  }

  var _meta = null;
  var _metaDist = null;

  function metaCourante() {
    return _meta ? normaliserMeta(_meta) : metaVide();
  }

  function adopterMeta(m) {
    _meta = normaliserMeta(m);
    return metaCourante();
  }

  function metaDistante() {
    return _metaDist ? normaliserMeta(_metaDist) : null;
  }

  function noterMetaDistante(m) {
    _metaDist = normaliserMeta(m);
    return metaDistante();
  }

  function ecrireMeta(store, m) {
    _meta = normaliserMeta(m);
    if (store) store.setItem(META_KEY, JSON.stringify(_meta));
    return metaCourante();
  }

  function lireMeta(store) {
    if (!store) return null;
    try {
      var t = store.getItem(META_KEY);
      if (!t) return null;
      _meta = normaliserMeta(JSON.parse(t));
      return metaCourante();
    } catch (e) {
      return null;
    }
  }

  function ouvrirFichier(data) {
    if (Array.isArray(data)) return { products: data, meta: metaVide() };
    if (data && data.format === FORMAT && Array.isArray(data.products)) {
      return { products: data.products, meta: normaliserMeta(data) };
    }
    return null;
  }

  function pourGitHub(products, meta) {
    var m = normaliserMeta(meta || metaCourante());
    var clean = (products || []).map(function (p) {
      var o = {};
      for (var k in p) if (Object.prototype.hasOwnProperty.call(p, k)) o[k] = p[k];
      delete o.usage;
      delete o.compteur;
      delete o._vu;
      delete o.plu_usage;
      delete o[USAGE_KEY];
      return o;
    });
    return {
      format: FORMAT,
      dbVersion: DB_VERSION,
      revision: m.revision || DB_VERSION,
      updatedAt: m.updatedAt,
      categories: m.categories,
      tombstones: m.tombstones,
      products: clean
    };
  }

  function indexer(list) {
    var map = new Map();
    (list || []).forEach(function (p) {
      var c = assurerIdentite(p);
      var k = clePrimaire(c);
      if (!map.has(k)) map.set(k, c);
    });
    return map;
  }

  function trouverTombstone(tomb, p) {
    if (!p || !tomb) return null;
    var id = p._id || "";
    var u = upc(p);
    var plu = String(p.p || "").trim();
    for (var i = 0; i < tomb.length; i++) {
      var t = tomb[i];
      if (id && t.id && t.id === id) return t;
      if (u && t.upc && upcEgal(u, chiffres(t.upc))) return t;
      if (!u && !t.upc && plu && t.plu && plu === String(t.plu).trim()) return t;
    }
    return null;
  }

  function pendingA(pending, p) {
    if (!p || !pending) return false;
    if (typeof pending.has !== "function") return false;
    return pending.has(p._id) || pending.has(clePrimaire(p));
  }

  function bloqueParTombstone(tomb, pending, p) {
    var t = trouverTombstone(tomb, p);
    if (!t) return false;
    if (!pendingA(pending, p)) return true;
    var mod = Date.parse(p.modifieLe || "") || 0;
    var at = Date.parse(t.at || "") || 0;
    if (!mod || mod <= at) return true;
    return false;
  }

  function unionTomb() {
    var all = [];
    for (var i = 0; i < arguments.length; i++) {
      var m = arguments[i];
      if (m && m.tombstones) all = all.concat(m.tombstones);
    }
    return normaliserMeta({ tombstones: all }).tombstones;
  }

  function remoteAutoritaire(remoteMeta, embeddedMeta) {
    var rt = Date.parse(remoteMeta && remoteMeta.updatedAt || "") || 0;
    var et = Date.parse(embeddedMeta && embeddedMeta.updatedAt || "") || 0;
    if (!rt && !et) return true;
    if (!rt) return false;
    if (!et) return true;
    return rt >= et;
  }

  function fusionner(opts) {
    opts = opts || {};
    var local = opts.local || [];
    var remote = opts.remote;
    var pending = opts.pending || new Set();
    var localMeta = normaliserMeta(opts.localMeta);
    var remoteMeta = remote ? normaliserMeta(opts.remoteMeta) : null;
    var embeddedMeta = normaliserMeta(opts.embeddedMeta);
    var tomb = unionTomb(localMeta, remoteMeta, embeddedMeta);

    function filtrer(list) {
      return (list || []).map(assurerIdentite).filter(function (p) { return !bloqueParTombstone(tomb, pending, p); });
    }

    if (!remote || !remote.length) {
      return { products: filtrer(local), meta: normaliserMeta(Object.assign({}, localMeta, { tombstones: tomb })), localWins: 0, remoteNew: 0, source: "local" };
    }

    var remotePlusRecent = remoteAutoritaire(remoteMeta, embeddedMeta);
    var pendingListe = [];
    pending.forEach ? pending.forEach(function (id) { pendingListe.push(id); }) : null;

    if (!opts.hasBase && (!pending || pending.size === 0)) {
      var src = remotePlusRecent ? remote : local;
      var metaChoix = remotePlusRecent ? remoteMeta : localMeta;
      return {
        products: filtrer(src),
        meta: normaliserMeta(Object.assign({}, metaChoix, { tombstones: tomb })),
        localWins: 0,
        remoteNew: remotePlusRecent ? (remote || []).length : 0,
        source: remotePlusRecent ? "remote" : "embedded"
      };
    }

    if (!opts.hasBase) {
      var baseSet = (remotePlusRecent ? remote : local).map(assurerIdentite);
      var connus = {};
      baseSet.forEach(function (p) { connus[clePrimaire(p)] = 1; connus[p._id] = 1; });
      var extras = [];
      local.forEach(function (p) {
        var c = assurerIdentite(p);
        if (!pendingA(pending, c)) return;
        if (connus[clePrimaire(c)] || connus[c._id]) return;
        extras.push(c);
      });
      return {
        products: filtrer(baseSet.concat(extras)),
        meta: normaliserMeta(Object.assign({}, remotePlusRecent ? remoteMeta : localMeta, { tombstones: tomb })),
        localWins: extras.length,
        remoteNew: 0,
        source: "remote+pending"
      };
    }

    var B = indexer(opts.base || []);
    var L = indexer(local);
    var R = indexer(remote);
    var ordre = [];
    var vu = {};
    function ajouterCle(k) { if (!vu[k]) { vu[k] = 1; ordre.push(k); } }
    L.forEach(function (_v, k) { ajouterCle(k); });
    R.forEach(function (_v, k) { ajouterCle(k); });
    var out = [];
    var localWins = 0;
    var remoteNew = 0;
    for (var i = 0; i < ordre.length; i++) {
      var k = ordre[i];
      var b = B.get(k) || null;
      var l = L.get(k) || null;
      var r = R.get(k) || null;
      var sujet = l || r || b;
      if (sujet && bloqueParTombstone(tomb, pending, sujet)) continue;
      if (l && bloqueParTombstone(tomb, pending, l) && !(r && !bloqueParTombstone(tomb, pending, r))) continue;
      var localChanged;
      if (l && pendingA(pending, l)) localChanged = !r || JSON.stringify(l) !== JSON.stringify(r);
      else if (b) localChanged = !!(l && JSON.stringify(l) !== JSON.stringify(b));
      else localChanged = !!(l && !r);
      if (localChanged) {
        if (l && !bloqueParTombstone(tomb, pending, l)) {
          out.push(l);
          localWins++;
        }
        continue;
      }
      if (r && !bloqueParTombstone(tomb, pending, r)) {
        if (!b || JSON.stringify(r) !== JSON.stringify(b)) remoteNew++;
        out.push(r);
        continue;
      }
      if (l && !r && !b && !bloqueParTombstone(tomb, pending, l)) {
        out.push(l);
        localWins++;
      }
    }
    var metaFin = normaliserMeta(Object.assign({}, remoteMeta || localMeta, { tombstones: tomb, updatedAt: (remoteMeta && remoteMeta.updatedAt) || localMeta.updatedAt }));
    return { products: out, meta: metaFin, localWins: localWins, remoteNew: remoteNew, source: "merge" };
  }

  function supprimerProduits(products, meta, ids, at) {
    var set = {};
    (ids || []).forEach(function (id) { set[id] = 1; });
    var m = normaliserMeta(meta);
    var kept = [];
    var gone = [];
    (products || []).forEach(function (p) {
      if (p && set[p._id]) {
        gone.push(p);
        m.tombstones.push({ id: p._id || "", upc: upc(p), plu: String(p.p || "").trim(), at: at || "", n: p.n || "" });
      } else kept.push(p);
    });
    m.tombstones = normaliserMeta(m).tombstones;
    m.updatedAt = at || m.updatedAt;
    m.dbVersion = DB_VERSION;
    return { products: kept, meta: m, removed: gone };
  }

  function formatsCode(p) {
    var plu = infoPlu(p).plu;
    var u = upc(p);
    var format = "CODE128";
    if (u.length === 8) format = "EAN8";
    else if (u.length === 12) format = "UPC";
    else if (u.length === 13) format = "EAN13";
    return {
      plu: plu ? { valeur: plu, format: "CODE128" } : null,
      upc: u ? { valeur: u, format: format } : null
    };
  }

  function tranche(items, page, size) {
    var s = size || PAGE_SIZE;
    var n = Math.max(1, page || 1);
    var list = items || [];
    var end = n * s;
    return { items: list.slice(0, end), total: list.length, reste: Math.max(0, list.length - end), taille: s };
  }

  function estIOS(nav) {
    nav = nav || (typeof navigator !== "undefined" ? navigator : null);
    if (!nav) return false;
    var ua = String(nav.userAgent || "");
    if (/iPhone|iPad|iPod/.test(ua)) return true;
    return nav.platform === "MacIntel" && nav.maxTouchPoints > 1;
  }

  return {
    NON_CAT: NON_CAT,
    CONFIRM_CODE: CONFIRM_CODE,
    DB_VERSION: DB_VERSION,
    PAGE_SIZE: PAGE_SIZE,
    ECOUTE_MS: ECOUTE_MS,
    USAGE_KEY: USAGE_KEY,
    USAGE_CAP: USAGE_CAP,
    PIN_KEY: PIN_KEY,
    META_KEY: META_KEY,
    FORMAT: FORMAT,
    HALF_LIFE_MS: HALF_LIFE_MS,
    fold: fold,
    canoniser: canoniser,
    sha256: sha256,
    upc: upc,
    upcEgal: upcEgal,
    infoPlu: infoPlu,
    aPlu: aPlu,
    clePrimaire: clePrimaire,
    assurerIdentite: assurerIdentite,
    estParasite: estParasite,
    nettoyerListe: nettoyerListe,
    sontFauxDoublonsBio: sontFauxDoublonsBio,
    classifyScan: classifyScan,
    trouverParScan: trouverParScan,
    search: search,
    emojiNom: emojiNom,
    estPhotoUtilisateur: estPhotoUtilisateur,
    visualPour: visualPour,
    renommerCategorie: renommerCategorie,
    supprimerCategorie: supprimerCategorie,
    ajouterCategorie: ajouterCategorie,
    categoriesDe: categoriesDe,
    codeModifie: codeModifie,
    pinValide: pinValide,
    pinEstDefaut: pinEstDefaut,
    changerPin: changerPin,
    metaVide: metaVide,
    normaliserMeta: normaliserMeta,
    metaCourante: metaCourante,
    adopterMeta: adopterMeta,
    metaDistante: metaDistante,
    noterMetaDistante: noterMetaDistante,
    ecrireMeta: ecrireMeta,
    lireMeta: lireMeta,
    ouvrirFichier: ouvrirFichier,
    pourGitHub: pourGitHub,
    fusionner: fusionner,
    supprimerProduits: supprimerProduits,
    formatsCode: formatsCode,
    tranche: tranche,
    estIOS: estIOS,
    lireUsage: lireUsage,
    usageToucher: usageToucher,
    usageScore: usageScore,
    decayUsage: decayUsage,
    effectif: effectif
  };
});
