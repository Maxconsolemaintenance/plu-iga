// Décodeur local de codes-barres (sans CDN). MSI : lecture des largeurs de barres, comme verif/codes-barres/decoder_msi.py.
// EAN/UPC/Code128/ITF : délégués à BarcodeDetector ou ZXing déjà embarqué dans l'app.

export function grisDe(data, i) {
  return (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000;
}

function runsDe(row) {
  const out = [];
  if (!row.length) return out;
  let cur = row[0], n = 0;
  for (const v of row) {
    if (v === cur) n++;
    else { out.push([cur, n]); cur = v; n = 1; }
  }
  out.push([cur, n]);
  return out;
}

/** Décode une ligne de pixels 0–255 (sombre < 128 = barre). Retourne les chiffres ou null. */
export function decoderMsiLigne(pixels, seuilLum = 128) {
  const row = [];
  for (let i = 0; i < pixels.length; i++) row.push(pixels[i] < seuilLum ? 1 : 0);
  let r = runsDe(row);
  while (r.length && r[0][0] === 0) r.shift();
  while (r.length && r[r.length - 1][0] === 0) r.pop();
  const w = r.map((x) => x[1]);
  if (w.length < 9) return null;
  const seuil = (Math.min(...w) + Math.max(...w)) / 2;
  const W = w.map((n) => n > seuil);
  if (!(W[0] && !W[1])) return null;
  if (W[W.length - 1] || !W[W.length - 2] || W[W.length - 3]) return null;
  const corps = W.slice(2, -3);
  if (corps.length % 8) return null;
  const bits = [];
  for (let i = 0; i < corps.length; i += 2) {
    const b = corps[i], s = corps[i + 1];
    if (b === s) return null;
    bits.push(b ? '1' : '0');
  }
  if (bits.length % 4) return null;
  let out = '';
  for (let i = 0; i < bits.length; i += 4) out += parseInt(bits.slice(i, i + 4).join(''), 2).toString();
  return out;
}

export function mod10Msi(d) {
  let t = 0;
  const s = String(d);
  for (let i = 0; i < s.length; i++) {
    const c = s[s.length - 1 - i];
    let v = Number(c) * (i % 2 === 0 ? 2 : 1);
    t += v > 9 ? v - 9 : v;
  }
  return String((10 - (t % 10)) % 10);
}

/** Encode un MSI (chiffres, sans ou avec contrôle) en modules 1=barre, 0=espace. */
export function encoderMsiModules(chiffres) {
  const bitsOf = { 0: '0000', 1: '0001', 2: '0010', 3: '0011', 4: '0100', 5: '0101', 6: '0110', 7: '0111', 8: '1000', 9: '1001' };
  const mod = [];
  const push = (barLarge, spaceLarge) => { for (let i = 0; i < (barLarge ? 2 : 1); i++) mod.push(1); for (let i = 0; i < (spaceLarge ? 2 : 1); i++) mod.push(0); };
  push(true, false); // départ
  for (const ch of String(chiffres)) {
    const b = bitsOf[ch];
    if (!b) throw new Error('chiffre MSI invalide');
    for (const bit of b) push(bit === '1', bit === '0');
  }
  // arrêt : barre étroite, espace large, barre étroite
  for (let i = 0; i < 1; i++) mod.push(1);
  for (let i = 0; i < 2; i++) mod.push(0);
  mod.push(1);
  return mod;
}

export function dessinerMsiSurCanvas(canvas, chiffres, { module = 3, hauteur = 80, marge = 16 } = {}) {
  const mods = encoderMsiModules(chiffres);
  const w = marge * 2 + mods.length * module;
  canvas.width = w;
  canvas.height = hauteur + 8;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, canvas.height);
  ctx.fillStyle = '#000';
  for (let i = 0; i < mods.length; i++) {
    if (mods[i]) ctx.fillRect(marge + i * module, 4, module, hauteur);
  }
  return canvas;
}

/** Parcourt plusieurs lignes et seuils d'une image ImageData. */
export function decoderMsiImageData(img, { seuils = [128, 100, 160, 80, 200] } = {}) {
  const { data, width, height } = img;
  const fractions = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8];
  for (const f of fractions) {
    const y = Math.max(0, Math.min(height - 1, Math.floor(height * f)));
    const pixels = [];
    for (let x = 0; x < width; x++) pixels.push(grisDe(data, (y * width + x) * 4));
    for (const s of seuils) {
      const lu = decoderMsiLigne(pixels, s);
      if (lu) return lu;
    }
  }
  return null;
}

export function imageDataDepuisCanvas(canvas) {
  return canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
}

export const FORMATS_DETECTEUR = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'itf', 'code_39', 'codabar'];

export function creerDetecteurNatif() {
  if (typeof BarcodeDetector !== 'function') return null;
  try { return new BarcodeDetector({ formats: FORMATS_DETECTEUR }); } catch (e) {
    try { return new BarcodeDetector(); } catch (e2) { return null; }
  }
}

export async function detecterSurCanvas(detecteur, canvas) {
  if (!detecteur) return null;
  try {
    const hits = await detecteur.detect(canvas);
    if (hits && hits.length && hits[0].rawValue) return { texte: String(hits[0].rawValue), format: hits[0].format || '' };
  } catch (e) {}
  return null;
}

// ---------- Code-barres lu → valeur du champ « CUP / code-barres » du formulaire produit
// Le bottin écrit le CUP sur 12 chiffres SANS chiffre de contrôle (ex. 07-15756-30009). Le code-barres sur l'emballage = CUP + contrôle :
// UPC-A (12 chiffres : on remet le 0 du début) ou EAN-13 (13 chiffres). Même logique que la recherche par scan (codeUnite / gtinOk).
export function gtinValide(d) { // d = chiffres avec le contrôle à la fin
  if (!/^\d{8,14}$/.test(d)) return false;
  let t = 0; const n = d.length;
  for (let i = 0; i < n - 1; i++) t += Number(d[n - 2 - i]) * (i % 2 === 0 ? 3 : 1);
  return (10 - (t % 10)) % 10 === Number(d[n - 1]);
}
export function formaterCup(d12) { return /^\d{12}$/.test(d12) ? `${d12.slice(0, 2)}-${d12.slice(2, 7)}-${d12.slice(7)}` : d12; }
export function cupDepuisScan(texte) {
  const brut = String(texte ?? '').trim();
  const d = brut.replace(/\D/g, '');
  if (!d || /[^\d\s\-<>*]/.test(brut)) return { brut, chiffres: d, type: 'texte', controleOk: null, cup: null, valeur: brut };
  if (d.length === 12 || d.length === 13) {
    const ok = gtinValide(d);
    const type = d.length === 12 ? 'UPC-A' : 'EAN-13';
    if (ok) { const c12 = d.length === 12 ? '0' + d.slice(0, 11) : d.slice(0, 12); return { brut, chiffres: d, type, controleOk: true, cup: formaterCup(c12), valeur: formaterCup(c12) }; }
    return { brut, chiffres: d, type, controleOk: false, cup: null, valeur: d };
  }
  return { brut, chiffres: d, type: d.length === 8 ? 'EAN-8' : 'autre', controleOk: d.length === 8 ? gtinValide(d) : null, cup: null, valeur: d };
}
