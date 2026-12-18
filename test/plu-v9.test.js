"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const PLU = require("../plu-v9-core.js");

const root = path.resolve(__dirname, "..");

function mem(init) {
  const m = Object.assign({}, init || {});
  return {
    getItem: k => (Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null),
    setItem: (k, v) => { m[k] = String(v); },
    removeItem: k => { delete m[k]; },
    raw: m
  };
}

function P(partial) {
  return Object.assign({ tags: [], notes: "", img: "", stock: "utilise", cat: "Standard" }, partial);
}

test("sha256 correspond à Node", () => {
  assert.equal(PLU.sha256("0000"), crypto.createHash("sha256").update("0000").digest("hex"));
  assert.equal(PLU.sha256("blé"), crypto.createHash("sha256").update("blé").digest("hex"));
});

test("nettoyage : parasites retirés, bio conservé, identifiants stables", () => {
  const brut = [
    P({ _id: "a", n: "POMME CORTLAND", p: "4100", c: "02-04100-00000" }),
    P({ _id: "b", n: "BANANE", p: "4011", c: "02-04011-00000" }),
    P({ _id: "c", n: "BANANE BIO", p: "94011", c: "02-94011-00000" }),
    P({ _id: "h_10dpwk2", n: "ADG Catch All POS Inbound - GardenCtr", p: "", c: "00-99000-46429", cat: "VENTE CENTR. JARDIN" }),
    P({ _id: "h_1p6l1as", n: "ADG Catch All POS Inbound - Floral", p: "", c: "00-99000-46416" }),
    P({ _id: "h_1m1g7fo", n: "ADG Catch All POS Inbound - Prod", p: "", c: "00-99000-46411" }),
    P({ _id: "p_955002", n: "INTERNAL AB ARTICLE FRUITS ET LEG", p: "", c: "20-50000-14034" }),
    P({ _id: "bac", n: "BACS D'AFFICHAGE FRUIT A NOYAU 1X1EA", p: "", c: "20-50000-57802" }),
    P({ _id: "p_240395", n: "GRENADE 9/11 10/1UN", p: "", c: "" }),
    P({ _id: "photo1", n: "FRAISE", p: "4028", c: "02-04028-00000", photo: { path: "images/fraise.jpg", v: 1 } })
  ];
  const r = PLU.nettoyerListe(brut);
  const noms = r.products.map(p => p.n);
  assert.ok(!noms.some(n => /ADG|INTERNAL|BACS D'AFFICHAGE/i.test(n)));
  assert.equal(r.removed.length, 5);
  assert.deepEqual(r.removed.map(x => x._id).sort(), ["bac", "h_10dpwk2", "h_1m1g7fo", "h_1p6l1as", "p_955002"].sort());
  const banane = r.products.find(p => p.p === "4011");
  const bio = r.products.find(p => p.p === "94011");
  assert.ok(banane && bio);
  assert.equal(PLU.sontFauxDoublonsBio(banane, bio), true);
  assert.notEqual(PLU.clePrimaire(banane), PLU.clePrimaire(bio));
  assert.equal(PLU.infoPlu(bio).bio, true);
  assert.equal(PLU.infoPlu(bio).base, "4011");
  assert.equal(PLU.infoPlu(banane).bio, false);
  const g = r.products.find(p => p._id === "p_240395");
  assert.equal(g._id, "p_240395");
  assert.equal(PLU.upc(g), "");
  assert.equal(PLU.clePrimaire(g), "id:p_240395");
  const fr = r.products.find(p => p._id === "photo1");
  assert.deepEqual(fr.photo, { path: "images/fraise.jpg", v: 1 });
  assert.equal(PLU.visualPour(fr).kind, "photo");
});

test("base publiée : parasites absents, 5 produits sans UPC, tombstones", () => {
  const db = JSON.parse(fs.readFileSync(path.join(root, "plu_data.json"), "utf8"));
  const ouvert = PLU.ouvrirFichier(db);
  assert.ok(ouvert, "enveloppe lisible");
  assert.equal(ouvert.meta.dbVersion, 9);
  assert.ok(ouvert.products.length > 1100);
  const noms = ouvert.products.map(p => p.n);
  for (const interdit of [
    "ADG Catch All POS Inbound - GardenCtr",
    "ADG Catch All POS Inbound - Floral",
    "ADG Catch All POS Inbound - Prod",
    "INTERNAL AB ARTICLE FRUITS ET LEG",
    "BACS D'AFFICHAGE FRUIT A NOYAU 1X1EA"
  ]) {
    assert.equal(noms.includes(interdit), false, interdit);
  }
  const sans = ouvert.products.filter(p => !PLU.upc(p));
  assert.equal(sans.length, 5);
  const ids = sans.map(p => p._id).sort();
  assert.deepEqual(ids, ["h_1o95ga7", "h_1xrn39n", "h_ojunko", "p_137569", "p_240395"].sort());
  sans.forEach(p => {
    assert.ok(p._id);
    assert.equal(PLU.clePrimaire(p), "id:" + p._id);
  });
  const tombNoms = (ouvert.meta.tombstones || []).map(t => t.n);
  assert.ok(tombNoms.some(n => n.indexOf("ADG Catch All") === 0));
  assert.ok(tombNoms.some(n => n.indexOf("INTERNAL AB ARTICLE") === 0));
  const pluInvalides = ouvert.products.filter(p => String(p.p || "").trim() && !PLU.infoPlu(p).valide);
  assert.equal(pluInvalides.length, 0);
  const bio = ouvert.products.filter(p => PLU.infoPlu(p).bio);
  assert.ok(bio.length > 0);
  bio.forEach(p => {
    const jumeau = ouvert.products.find(o => o.p === PLU.infoPlu(p).base);
    if (jumeau) assert.notEqual(PLU.clePrimaire(p), PLU.clePrimaire(jumeau));
  });
});

test("recherche FR / QC / EN, Cortland distinct, priorité PLU et UPC précis", () => {
  const produits = [
    P({ _id: "1", n: "POMME CORTLAND", p: "4100", c: "02-04100-00000", cat: "Pommes" }),
    P({ _id: "2", n: "BARRE KIRKLAND", p: "", c: "111111111111", cat: "Snacks" }),
    P({ _id: "3", n: "CEREALES PORTLAND", p: "1111", c: "02-01111-00000", cat: "Secs" }),
    P({ _id: "4", n: "MAIS SUCRE", p: "4078", c: "02-04078-00000", cat: "Légumes" }),
    P({ _id: "5", n: "MAIS EN CONSERVE", p: "", c: "222222222222", cat: "Conserves" }),
    P({ _id: "6", n: "FRAISE VRAC", p: "4028", c: "02-04028-00000", cat: "Baies" }),
    P({ _id: "7", n: "FRAISE 454G", p: "", c: "333333333333", cat: "Baies" }),
    P({ _id: "8", n: "BLEUET", p: "4240", c: "02-04240-00000", cat: "Baies" }),
    P({ _id: "9", n: "PATATE JAUNE", p: "4727", c: "02-04727-00000", cat: "Pommes de terre" }),
    P({ _id: "10", n: "POMME DE TERRE RUSSET SAC", p: "", c: "444444444444", cat: "Pommes de terre" }),
    P({ _id: "11", n: "MELON D'EAU", p: "4031", c: "02-04031-00000", cat: "Melons" }),
    P({ _id: "12", n: "BANANE", p: "4011", c: "02-04011-00000", cat: "Bananes" }),
    P({ _id: "13", n: "BANANE BIO", p: "94011", c: "02-94011-00000", cat: "Bananes" }),
    P({ _id: "14", n: "POMME HONEYCRISP", p: "3283", c: "02-03283-00000", cat: "Pommes" })
  ];
  function noms(q) { return PLU.search(produits, q).map(p => p.n); }
  const cort = noms("Cortland");
  assert.ok(cort.includes("POMME CORTLAND"));
  assert.equal(cort.includes("BARRE KIRKLAND"), false);
  assert.equal(cort.includes("CEREALES PORTLAND"), false);
  const kirk = noms("Kirkland");
  assert.ok(kirk.includes("BARRE KIRKLAND"));
  assert.equal(kirk.includes("POMME CORTLAND"), false);
  assert.equal(noms("Portland").includes("POMME CORTLAND"), false);
  for (const q of ["maïs", "mais", "blé d'Inde", "ble d'inde", "corn"]) {
    const m = noms(q);
    assert.ok(m.includes("MAIS SUCRE"), q);
    assert.equal(m[0], "MAIS SUCRE", q + " doit prioriser le PLU");
  }
  assert.equal(noms("fraise")[0], "FRAISE VRAC");
  assert.ok(noms("strawberry").includes("FRAISE VRAC"));
  assert.ok(noms("strawberries").includes("FRAISE 454G"));
  assert.ok(noms("fraises").includes("FRAISE VRAC"));
  assert.equal(noms("bleuet")[0], "BLEUET");
  assert.ok(noms("blueberry").includes("BLEUET"));
  assert.ok(noms("bleuets").includes("BLEUET"));
  for (const q of ["patate", "patates", "pomme de terre", "potato", "potatoes"]) {
    const m = noms(q);
    assert.ok(m.includes("PATATE JAUNE"), q);
    assert.ok(m.includes("POMME DE TERRE RUSSET SAC"), q);
    assert.equal(m[0], "PATATE JAUNE", q);
  }
  assert.equal(noms("pomme").includes("POMME DE TERRE RUSSET SAC"), false);
  assert.ok(noms("pomme").includes("POMME CORTLAND"));
  for (const q of ["melon d'eau", "melon d’eau", "pastèque", "pasteque", "watermelon"]) {
    assert.ok(noms(q).includes("MELON D'EAU"), q);
  }
  const upc = noms("333333333333");
  assert.equal(upc[0], "FRAISE 454G");
  assert.equal(noms("4028")[0], "FRAISE VRAC");
  assert.equal(noms("94011")[0], "BANANE BIO");
  assert.notEqual(noms("94011")[0], "BANANE");
  assert.ok(noms("honey crisp").includes("POMME HONEYCRISP"));
});

test("priorisation locale : plafond, décroissance, absente du fichier GitHub", () => {
  const store = mem();
  const vieux = P({ _id: "vieux", n: "COURGE", p: "4750", c: "02-04750-00000" });
  const saison = P({ _id: "saison", n: "FRAISE VRAC", p: "4028", c: "02-04028-00000" });
  const maintenant = Date.UTC(2026, 5, 1);
  const ilYALongtemps = maintenant - 90 * 86400000;
  store.setItem(PLU.USAGE_KEY, JSON.stringify({
    decayAt: ilYALongtemps,
    items: { vieux: { c: 10000, t: ilYALongtemps } }
  }));
  for (let i = 0; i < 30; i++) PLU.usageToucher(store, saison, maintenant);
  const scoreVieux = PLU.usageScore(store, vieux, maintenant);
  const scoreSaison = PLU.usageScore(store, saison, maintenant);
  assert.ok(scoreSaison > scoreVieux, scoreSaison + " > " + scoreVieux);
  const data = PLU.lireUsage(store);
  assert.ok(data.items.vieux.c < 10000);
  const plein = mem();
  plein.setItem(PLU.USAGE_KEY, JSON.stringify({ decayAt: maintenant, items: { vieux: { c: 10000, t: maintenant } } }));
  PLU.usageToucher(plein, vieux, maintenant);
  assert.equal(PLU.lireUsage(plein).items.vieux.c, 10000);
  const rang = PLU.search([vieux, saison], " ", { usageStore: store, now: maintenant });
  assert.equal(rang[0]._id, "saison");
  const payload = PLU.pourGitHub([vieux, saison], PLU.metaVide());
  const texte = JSON.stringify(payload);
  assert.equal(texte.includes("plu_usage"), false);
  assert.equal(texte.includes(PLU.USAGE_KEY), false);
  assert.equal(payload.usage, undefined);
  assert.equal(payload.products[0].usage, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(store.raw, "plu_usage_v9"), true);
});

test("catégories : renommer, supprimer vers Non catégorisé, ajouter", () => {
  const produits = [
    P({ _id: "1", n: "A", cat: "Pommes" }),
    P({ _id: "2", n: "B", cat: "Pommes" }),
    P({ _id: "3", n: "C", cat: "Poires" })
  ];
  const ren = PLU.renommerCategorie(produits, ["Pommes", "Poires"], "Pommes", "Pommes du Québec");
  assert.equal(ren.n, 2);
  assert.ok(ren.products.every(p => p.cat !== "Pommes"));
  assert.equal(ren.products.filter(p => p.cat === "Pommes du Québec").length, 2);
  assert.equal(ren.products.find(p => p._id === "3").cat, "Poires");
  const sup = PLU.supprimerCategorie(ren.products, ren.categories, "Poires");
  assert.equal(sup.products.find(p => p._id === "3").cat, "Non catégorisé");
  assert.equal(sup.products.find(p => p._id === "1").cat, "Pommes du Québec");
  assert.equal(sup.categories.includes("Poires"), false);
  assert.ok(sup.categories.includes("Non catégorisé"));
  const cats = PLU.ajouterCategorie(sup.categories, "Herbes fines", sup.products);
  assert.ok(cats.includes("Herbes fines"));
});

test("confirmation seulement si le code scanné change", () => {
  const avant = P({ n: "Banane", p: "4011", c: "02-04011-00000", cat: "Bananes", tags: [], notes: "" });
  assert.equal(PLU.codeModifie(avant, Object.assign({}, avant, { n: "Banane jaune" })), false);
  assert.equal(PLU.codeModifie(avant, Object.assign({}, avant, { cat: "Fruits" })), false);
  assert.equal(PLU.codeModifie(avant, Object.assign({}, avant, { tags: ["bio"], notes: "mûr" })), false);
  assert.equal(PLU.codeModifie(avant, Object.assign({}, avant, { c: "999999999999" })), true);
  assert.equal(PLU.codeModifie(avant, Object.assign({}, avant, { p: "94011" })), true);
  assert.equal(PLU.codeModifie(null, avant), false);
  assert.equal(PLU.CONFIRM_CODE, "Êtes-vous sûr que c'est le bon produit ?");
});

test("code de suppression : 0000 par défaut, puis hash sans affichage", () => {
  const store = mem();
  assert.equal(PLU.pinEstDefaut(store), true);
  assert.equal(PLU.pinValide(store, "0000"), true);
  assert.equal(PLU.pinValide(store, "1234"), false);
  const ch = PLU.changerPin(store, "0000", "4321");
  assert.equal(ch.ok, true);
  assert.equal(PLU.pinEstDefaut(store), false);
  assert.equal(PLU.pinValide(store, "0000"), false);
  assert.equal(PLU.pinValide(store, "4321"), true);
  assert.notEqual(store.getItem(PLU.PIN_KEY), "4321");
  assert.equal(store.getItem(PLU.PIN_KEY), PLU.sha256("4321"));
});

test("suppression multiple : tombstone, pas de réinjection", () => {
  const produits = [
    P({ _id: "a", n: "A", p: "4011", c: "02-04011-00000" }),
    P({ _id: "b", n: "B", p: "4028", c: "02-04028-00000" }),
    P({ _id: "c", n: "C", p: "", c: "555555555555" })
  ];
  const at = "2026-12-18T15:00:00.000Z";
  const sup = PLU.supprimerProduits(produits, PLU.metaVide(), ["b", "c"], at);
  assert.deepEqual(sup.products.map(p => p._id), ["a"]);
  assert.equal(sup.meta.tombstones.length, 2);
  const telB = [produits[0], produits[1], produits[2]];
  const fusion = PLU.fusionner({
    hasBase: true,
    base: telB,
    local: telB,
    remote: sup.products,
    pending: new Set(),
    localMeta: PLU.metaVide(),
    remoteMeta: sup.meta,
    embeddedMeta: PLU.metaVide()
  });
  assert.deepEqual(fusion.products.map(p => p._id), ["a"]);
});

test("scan : 4-5 chiffres = PLU, 8-14 = UPC", () => {
  assert.equal(PLU.classifyScan("4011"), "plu");
  assert.equal(PLU.classifyScan("94011"), "plu");
  assert.equal(PLU.classifyScan("123"), "inconnu");
  assert.equal(PLU.classifyScan("1234567"), "inconnu");
  assert.equal(PLU.classifyScan("12345678"), "upc");
  assert.equal(PLU.classifyScan("123456789012"), "upc");
  assert.equal(PLU.classifyScan("1234567890123"), "upc");
  assert.equal(PLU.classifyScan("12345678901234"), "upc");
  assert.equal(PLU.classifyScan("02-04011-00000"), "upc");
  const produits = [
    P({ _id: "1", n: "BANANE", p: "4011", c: "02-04011-00000" }),
    P({ _id: "2", n: "BANANE BIO", p: "94011", c: "02-94011-00000" }),
    P({ _id: "3", n: "FRAISE 454G", p: "", c: "333333333333" })
  ];
  assert.equal(PLU.trouverParScan(produits, "4011")[0]._id, "1");
  assert.equal(PLU.trouverParScan(produits, "94011")[0]._id, "2");
  assert.equal(PLU.trouverParScan(produits, "333333333333")[0]._id, "3");
  assert.equal(PLU.formatsCode(produits[0]).plu.format, "CODE128");
  assert.equal(PLU.formatsCode(produits[0]).upc.format, "UPC");
  assert.equal(PLU.formatsCode(produits[2]).plu, null);
  assert.equal(PLU.formatsCode({ p: "", c: "1234567890123" }).upc.format, "EAN13");
  assert.equal(PLU.formatsCode({ p: "", c: "12345678" }).upc.format, "EAN8");
});

test("visuel : photo, sinon emoji du nom, sinon catégorie, sans écraser la photo", () => {
  const photo = P({ n: "Banane", cat: "Bananes", photo: { path: "images/b.jpg", v: 3 }, img: "data:image/svg+xml;base64,abc" });
  assert.equal(PLU.visualPour(photo).kind, "photo");
  assert.equal(PLU.visualPour(photo).src, "images/b.jpg");
  const avant = JSON.stringify(photo);
  PLU.visualPour(photo);
  assert.equal(JSON.stringify(photo), avant);
  const nom = P({ n: "Fraise du Québec", cat: "Baies", photo: null, img: "" });
  assert.equal(PLU.visualPour(nom).kind, "emoji");
  assert.equal(PLU.visualPour(nom).emoji, "🍓");
  const inconnu = P({ n: "Widget interne XYZ", cat: "Ingrédients", img: "data:image/svg+xml;base64,zzz" });
  assert.equal(PLU.estPhotoUtilisateur(inconnu), false);
  assert.equal(PLU.visualPour(inconnu).kind, "categorie");
  const raster = P({ n: "Chose", cat: "Ingrédients", img: "data:image/jpeg;base64,aaaa" });
  assert.equal(PLU.visualPour(raster).kind, "photo");
});

test("synchro : une vieille base embarquée ne réinjecte pas par-dessus GitHub", () => {
  const embarque = [
    P({ _id: "old", n: "ADG Catch All POS Inbound - Prod", p: "", c: "00-99000-46411" }),
    P({ _id: "pomme", n: "POMME", p: "4130", c: "02-04130-00000" }),
    P({ _id: "retire", n: "PRODUIT RETIRE", p: "4999", c: "02-04999-00000" })
  ];
  const distant = [
    P({ _id: "pomme", n: "POMME GALA", p: "4130", c: "02-04130-00000" }),
    P({ _id: "neuf", n: "POIRE", p: "4416", c: "02-04416-00000" })
  ];
  const metaDist = PLU.normaliserMeta({
    dbVersion: 9,
    updatedAt: "2026-12-18T12:30:00.000Z",
    tombstones: [{ id: "retire", upc: "020499900000", plu: "4999", at: "2026-12-01T00:00:00.000Z", n: "PRODUIT RETIRE" },
      { id: "old", upc: "009900046411", plu: "", at: "2026-12-18T12:30:00.000Z", n: "ADG Catch All POS Inbound - Prod" }]
  });
  const metaEmb = PLU.normaliserMeta({ dbVersion: 8, updatedAt: "2026-06-01T00:00:00.000Z", tombstones: [] });
  const frais = PLU.fusionner({
    hasBase: false,
    base: null,
    local: embarque,
    remote: distant,
    pending: new Set(),
    localMeta: metaEmb,
    remoteMeta: metaDist,
    embeddedMeta: metaEmb
  });
  assert.equal(frais.source, "remote");
  assert.deepEqual(frais.products.map(p => p._id).sort(), ["neuf", "pomme"]);
  assert.equal(frais.products.find(p => p._id === "pomme").n, "POMME GALA");
  const autre = PLU.fusionner({
    hasBase: true,
    base: embarque.filter(p => p._id !== "old"),
    local: embarque.filter(p => p._id !== "old"),
    remote: distant,
    pending: new Set(),
    localMeta: metaEmb,
    remoteMeta: metaDist,
    embeddedMeta: metaEmb
  });
  assert.equal(autre.products.some(p => p._id === "retire"), false);
  assert.equal(autre.products.find(p => p._id === "pomme").n, "POMME GALA");
  const horsLigne = PLU.fusionner({
    hasBase: false,
    local: [embarque[1]],
    remote: null,
    pending: new Set(),
    localMeta: metaEmb,
    remoteMeta: null,
    embeddedMeta: metaEmb
  });
  assert.equal(horsLigne.products[0]._id, "pomme");
  const ajout = P({ _id: "manuel", n: "AJOUT LOCAL", p: "", c: "", modifieLe: "2026-12-18T18:00:00.000Z" });
  const avecAjout = PLU.fusionner({
    hasBase: false,
    local: embarque.concat([ajout]),
    remote: distant,
    pending: new Set(["manuel"]),
    localMeta: metaEmb,
    remoteMeta: metaDist,
    embeddedMeta: metaEmb
  });
  assert.ok(avecAjout.products.some(p => p._id === "manuel"));
  assert.equal(avecAjout.products.some(p => p._id === "retire"), false);
  assert.equal(avecAjout.products.some(p => p._id === "old"), false);
});

test("interface v9 : pas de Supprimer dans Modifier, inventaire protégé, écoute, pagination", () => {
  const html = fs.readFileSync(path.join(root, "IGA_PLU.html"), "utf8");
  const boot = fs.readFileSync(path.join(root, "plu-v9-boot.js"), "utf8");
  assert.equal(html.includes("PLU-IGA v9"), true);
  assert.equal(html.includes(">🔒 Enlever de la liste<"), false);
  assert.equal(html.includes('id="fdelB"'), false);
  assert.match(boot, /Êtes-vous sûr que c'est le bon produit \?/);
  assert.match(boot, /Non catégorisé/);
  assert.match(boot, /id="invSupprB"|invSupprB/);
  assert.match(boot, /pinValide/);
  assert.match(boot, /CODE128/);
  assert.match(boot, /PLU_EMBED_META|pourGitHub|fusionner|adopterMeta/);
  assert.match(html, /plu-v9-core\.js/);
  assert.match(html, /plu-v9-boot\.js/);
  assert.ok(html.includes(String(PLU.ECOUTE_MS)) || boot.includes(String(PLU.ECOUTE_MS)));
  assert.match(boot, /estIOS|iPhone|Safari/);
  assert.match(boot, /scroll/);
  assert.equal(PLU.PAGE_SIZE >= 24 && PLU.PAGE_SIZE <= 60, true);
  const page = PLU.tranche(new Array(200).fill(1), 1, PLU.PAGE_SIZE);
  assert.equal(page.items.length, PLU.PAGE_SIZE);
  assert.equal(page.reste, 200 - PLU.PAGE_SIZE);
  const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(index, /IGA_PLU\.html/);
});
