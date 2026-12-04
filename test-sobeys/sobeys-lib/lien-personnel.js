// Lien personnel permanent (fragment #cle=…&nom=…) : la page reconnaît la clé même si Safari efface localStorage.
// Le fragment n'est jamais envoyé au serveur ; ces fonctions ne le journalisent pas et ne le renvoient pas en clair.

export const LIEN_BASE = 'https://maxconsolemaintenance.github.io/plu-iga/test-sobeys/';

/** Lit #cle=TOKEN et le &nom= Prénom optionnel. Sans clé valide : null. N'inclut le nom que s'il est non vide. */
export function lireFragment(hash) {
  if (hash == null || hash === '' || hash === '#') return null;
  const raw = String(hash);
  const corps = raw.charAt(0) === '#' ? raw.slice(1) : raw;
  let params;
  try { params = new URLSearchParams(corps); } catch (e) { return null; }
  const cle = (params.get('cle') || '').trim();
  if (!cle) return null;
  const nomBrut = params.get('nom');
  const nom = nomBrut != null ? String(nomBrut).trim() : '';
  return nom ? { cle, nom } : { cle };
}

/**
 * Enregistre la clé (et le nom) comme si on les avait collés dans les paramètres.
 * Si la clé du fragment diffère de celle déjà stockée, le fragment gagne.
 * Ne touche pas au nom stocké si le fragment n'en contient pas.
 * Ne modifie pas l'URL.
 * Retour : { applique, cleChangee, nomApplique } — jamais la clé elle-même.
 */
export function appliquerFragment(stockage, hash) {
  const lu = lireFragment(hash);
  if (!lu || !stockage || typeof stockage.getItem !== 'function' || typeof stockage.setItem !== 'function') {
    return { applique: false, cleChangee: false, nomApplique: false };
  }
  const actuel = (stockage.getItem('github_token') || '').trim();
  const cleChangee = actuel !== lu.cle;
  if (cleChangee) stockage.setItem('github_token', lu.cle); // journal: réglage local (clé personnelle), pas une donnée
  let nomApplique = false;
  if (lu.nom) {
    const nomActuel = (stockage.getItem('plu_user_name') || '').trim();
    if (nomActuel !== lu.nom) stockage.setItem('plu_user_name', lu.nom); // journal: réglage local (nom)
    if (typeof stockage.setItem === 'function') stockage.setItem('plu_user_asked', '1'); // journal: réglage local
    nomApplique = true;
  }
  return { applique: true, cleChangee, nomApplique };
}

/** Construit le lien GitHub Pages. Sans clé : chaîne vide. Le prénom est optionnel. */
export function construireLien({ base = LIEN_BASE, cle, nom } = {}) {
  const c = (cle || '').trim();
  if (!c) return '';
  const racine = String(base || LIEN_BASE);
  const prefixe = racine.endsWith('/') ? racine : racine + '/';
  let h = '#cle=' + encodeURIComponent(c);
  const n = (nom || '').trim();
  if (n) h += '&nom=' + encodeURIComponent(n);
  return prefixe + h;
}

/** Masque la clé dans un lien (4 premiers + … + 4 derniers), pour l'affichage. */
export function masquerLien(url) {
  if (!url) return '';
  const s = String(url);
  const i = s.indexOf('#');
  if (i < 0) return s;
  const lu = lireFragment(s.slice(i));
  if (!lu) return s;
  const c = lu.cle;
  const masque = c.length <= 8 ? '…' : (c.slice(0, 4) + '…' + c.slice(-4));
  return s.slice(0, i) + '#cle=' + masque + (lu.nom ? '&nom=' + encodeURIComponent(lu.nom) : '');
}

/** Applique le fragment de la page courante sur LS / localStorage. À appeler le plus tôt possible. */
export function appliquerFragmentDansLaPage() {
  if (typeof window === 'undefined') return { applique: false, cleChangee: false, nomApplique: false };
  const store = window.LS || window.localStorage;
  return appliquerFragment(store, window.location && window.location.hash);
}
