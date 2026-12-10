// File d'attente « à partager » : changements de données partagées (tags, prix changés « fait », produits/notes).
// Logique pure (sans DOM) : une seule invite à la fois, regroupée ; « garder sur mon téléphone » ne perd rien.

export const GENRES = ['tags', 'prix', 'produits', 'admin'];
const ETIQ = { tags: ['tag', 'tags'], prix: ['prix changé', 'prix changés'], produits: ['modification de produit', 'modifications de produits'], admin: ['réglage administrateur', 'réglages administrateur'] };

export function pendVide() { return { tags: 0, prix: 0, produits: 0, admin: 0 }; }

export function normaliserPend(o) {
  const out = pendVide();
  if (o && typeof o === 'object') for (const g of GENRES) { const n = Math.floor(Number(o[g])); out[g] = Number.isFinite(n) && n > 0 ? n : 0; }
  return out;
}

export function total(pend) { return GENRES.reduce((s, g) => s + ((pend && pend[g]) || 0), 0); }

export function libelle(pend) {
  const parts = GENRES.filter((g) => pend[g] > 0).map((g) => `${pend[g]} ${ETIQ[g][pend[g] > 1 ? 1 : 0]}`);
  return parts.join(', ');
}

export function retirer(pend, snap, genres = GENRES) {
  const out = { ...normaliserPend(pend) };
  for (const g of genres) out[g] = Math.max(0, out[g] - ((snap && snap[g]) || 0));
  return out;
}

/** Texte de l'invite (français). `nouveaux` = changements faits depuis la dernière réponse. */
export function texteInvite({ pend, nouveaux }) {
  const t = total(pend);
  const titre = 'Que veux-tu faire avec ' + (nouveaux > 1 ? 'ces changements ?' : 'ce changement ?');
  const lignes = [];
  lignes.push(nouveaux > 1 ? `${nouveaux} changements viennent d'être faits.` : 'Un changement vient d\'être fait.');
  if (t > nouveaux) lignes.push(`Il y a aussi ${t - nouveaux} changement${t - nouveaux > 1 ? 's' : ''} déjà gardé${t - nouveaux > 1 ? 's' : ''} sur ton téléphone ; « Partager avec tout le monde » envoie tout (${t} au total).`);
  return { titre, detail: lignes.join(' '), total: t, nouveaux };
}

/**
 * File avec état en mémoire. `pend` est persisté par l'appelant (localStorage).
 * marquer() renvoie 'planifier' (ouvrir une invite après un court délai), 'maj' (invite déjà ouverte, juste mettre le compte à jour)
 * ou 'attente' (un envoi est en cours : sera proposé ensuite).
 */
export function creerFile(pendInitial) {
  let pend = normaliserPend(pendInitial);
  let nouveaux = 0, invite = false, occupe = false, pendant = 0;
  const etat = () => ({ pend: { ...pend }, total: total(pend), nouveaux, invite, occupe });
  return {
    etat,
    marquer(genre) {
      if (!GENRES.includes(genre)) throw new Error('genre inconnu : ' + genre);
      pend[genre]++;
      if (occupe) { pendant++; return 'attente'; }
      nouveaux++;
      return invite ? 'maj' : 'planifier';
    },
    ouvrir() { if (invite || occupe || nouveaux === 0) return null; invite = true; return etat(); },
    garderLocal() { invite = false; nouveaux = 0; return etat(); },
    demarrer() { occupe = true; pendant = 0; return { ...pend }; },
    genreReussi(genre, snap) { pend = retirer(pend, snap, [genre]); return etat(); },
    /** Fin d'envoi réussie (tout) : renvoie 'replanifier' si des changements sont arrivés pendant l'envoi. */
    terminer() { occupe = false; invite = false; nouveaux = pendant; pendant = 0; return nouveaux > 0 ? 'replanifier' : 'fini'; },
    /** Échec (invite reste ouverte en mode erreur) */
    echec() { occupe = false; nouveaux += pendant; pendant = 0; return etat(); },
    fermer() { invite = false; occupe = false; nouveaux = 0; return etat(); },
    pend: () => ({ ...pend }),
  };
}
