#!/usr/bin/env node
"use strict";
const fs = require("fs");
const path = require("path");
const PLU = require("../plu-v9-core.js");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "IGA_PLU.html"), "utf8");
const i = html.indexOf("let P = ");
const j = html.indexOf("];let cur=");
if (i < 0 || j < 0) throw new Error("Tableau embarqué introuvable");
const embarque = JSON.parse(html.slice(i + "let P = ".length, j + 1));
const fichier = JSON.parse(fs.readFileSync(path.join(root, "plu_data.json"), "utf8"));
if (!Array.isArray(fichier)) {
  console.log("plu_data.json est déjà une enveloppe v9 — rien à régénérer.");
  process.exit(0);
}

const updatedAt = "2026-12-18T12:30:00.000Z";
const parCle = new Map();
const retraits = [];

function garder(p, source) {
  if (PLU.estParasite(p)) {
    retraits.push(Object.assign(PLU.nettoyerListe([p]).removed[0] || {}, { source: source }));
    return;
  }
  const c = PLU.assurerIdentite(p);
  const k = PLU.clePrimaire(c);
  if (!parCle.has(k)) parCle.set(k, c);
}

fichier.forEach(p => garder(p, "plu_data.json"));
embarque.forEach(p => garder(p, "IGA_PLU.html"));

const products = [...parCle.values()];
const categories = PLU.categoriesDe(products, []);
const vus = new Set();
const tombstones = [];
for (const r of retraits) {
  const id = r._id || "";
  if (vus.has(id)) continue;
  vus.add(id);
  tombstones.push({
    id: id,
    upc: r.upc || "",
    plu: r.p || "",
    at: updatedAt,
    n: r.n || "",
    raison: r.raison || "parasite",
    source: r.source || ""
  });
}
const envelope = {
  format: PLU.FORMAT,
  dbVersion: PLU.DB_VERSION,
  revision: PLU.DB_VERSION,
  updatedAt: updatedAt,
  categories: categories,
  tombstones: tombstones.map(t => ({ id: t.id, upc: t.upc, plu: t.plu, at: t.at, n: t.n })),
  products: products
};

fs.writeFileSync(path.join(root, "plu_data.json"), JSON.stringify(envelope, null, 2) + "\n");
fs.writeFileSync(path.join(root, "plu-v9-retraits.json"), JSON.stringify({
  baseEmbarquee: embarque.length,
  baseFichier: fichier.length,
  unionAvantRetrait: embarque.length + fichier.length,
  produits: products.length,
  retraits: tombstones
}, null, 2) + "\n");

const meta = {
  format: PLU.FORMAT,
  dbVersion: PLU.DB_VERSION,
  revision: PLU.DB_VERSION,
  updatedAt: updatedAt,
  tombstones: envelope.tombstones,
  categories: categories
};
fs.writeFileSync("/tmp/plu_v9_products.json", JSON.stringify(products));
fs.writeFileSync("/tmp/plu_v9_meta.json", JSON.stringify(meta));
console.log(JSON.stringify({
  embarque: embarque.length,
  fichier: fichier.length,
  produits: products.length,
  retraits: tombstones.map(t => t.n),
  sansUpc: products.filter(p => !PLU.upc(p)).map(p => p._id + " " + p.n)
}, null, 2));
