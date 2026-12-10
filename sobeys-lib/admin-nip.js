// NIP administrateur (4 chiffres) : seul un hash salé PBKDF2-SHA256 est stocké (fichier partagé sobeys/admin.json), jamais le NIP.
// Attention : dans une app web, ce NIP n'est pas une vraie sécurité contre quelqu'un qui lit le code ou les fichiers ;
// il évite les erreurs et les manipulations par inadvertance.
export const NIP_ITER = 120000;
export const SESSION_MS = 10 * 60 * 1000;

export function nipValide(nip) { return /^\d{4}$/.test(String(nip == null ? '' : nip)); }
const sub = () => (globalThis.crypto && globalThis.crypto.subtle) || null;
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function hacherNip(nip, sel, iter = NIP_ITER) {
  const s = sub(); if (!s) throw new Error('Chiffrement indisponible sur cet appareil');
  const cle = await s.importKey('raw', new TextEncoder().encode(String(nip)), 'PBKDF2', false, ['deriveBits']);
  const bits = await s.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(String(sel)), iterations: iter }, cle, 256);
  return hex(bits);
}

export async function creerFichierNip(nip, { auteur = 'Inconnu', maintenant = new Date() } = {}) {
  if (!nipValide(nip)) throw new Error('Le NIP doit avoir exactement 4 chiffres.');
  const sel = hex(globalThis.crypto.getRandomValues(new Uint8Array(16)));
  return { version: 1, algo: 'PBKDF2-SHA256', iter: NIP_ITER, sel, hash: await hacherNip(nip, sel, NIP_ITER), auteur, majLe: new Date(maintenant).toISOString() };
}

export function fichierNipValide(f) { return !!(f && typeof f === 'object' && typeof f.sel === 'string' && /^[0-9a-f]{64}$/.test(f.hash || '')); }

export async function verifierNip(nip, f) {
  if (!nipValide(nip) || !fichierNipValide(f)) return false;
  const h = await hacherNip(nip, f.sel, f.iter || NIP_ITER);
  let d = 0; for (let i = 0; i < 64; i++) d |= h.charCodeAt(i) ^ f.hash.charCodeAt(i);
  return d === 0;
}

/** Le plus récent des deux (local / dépôt). */
export function plusRecent(a, b) {
  const va = fichierNipValide(a), vb = fichierNipValide(b);
  if (!va) return vb ? b : null; if (!vb) return a;
  return String(b.majLe || '') > String(a.majLe || '') ? b : a;
}
