# PLU IGA — version web (Safari / iPhone) — 3.0.3

À publier dans le dépôt `maxconsolemaintenance/plu-iga`, branche `main`, dossier `test-sobeys/`.

Lien : https://maxconsolemaintenance.github.io/plu-iga/test-sobeys/

## Ce qui change en 3.0.3
- **Historique** (onglet Tags › « Historique : étiquettes faites ») : il ne montre plus que les deux tâches **« Vérifier l'inventaire »** et **« Étiquette à remplacer »**. Cupping, « Produits pour les filles », tags perso, prix et codes n'y apparaissent plus. Affichage seulement : rien n'est supprimé (le journal reste complet).
- **Historique replié** : on appuie sur « Historique » pour le voir ; il ne s'affiche plus en permanence.
- **Fiche produit** : Cupping et « Produits pour les filles » sont des pastilles d'information « Identification » (sans case ni « fait »). Inventaire et Étiquette à remplacer gardent leur case de tâche.
- Rien d'autre ne change : règles de NIP de la 3.0.2, codes scannés supplémentaires, données.

## Ce qui change en 3.0.2
- **Étiquette à remplacer** : tout le monde peut l'ajouter et la retirer **sans NIP**. Cupping et « Produits pour les filles » : le NIP reste requis pour ajouter et pour retirer. Supprimer l'historique (étiquettes ou journal) exige toujours le NIP.
- **Codes scannés supplémentaires** : un code associé (scan non reconnu ou 📷 de la fiche) s'ajoute sans remplacer les codes existants, est conservé dans `sobeys/tags.json` (hors `plu_data.json`) lors des imports et synchros, et se retire seulement avec le ✕ de la fiche.

## Ce qui change en 3.0.1
- **Étiquette à remplacer** : la taille utilisée est retenue par produit, séparément pour le régulier et le spécial (clé PLU, sinon CUP), partagée dans `sobeys/tags.json › defautsEtiquette` (jamais dans `plu_data.json`, jamais effacée par un import). Le dernier type utilisé et sa taille sont pré-sélectionnés ; tout reste modifiable.
- **Filtre Tags** : la taille est l'axe principal (ET avec le type, OU dans un groupe) ; seulement pour « Étiquette à remplacer ».
- **Nouveau tag « 🥗 Produits pour les filles »** : permanent (pas de « Fait »), sans sous-options.
- **Identifications permanentes** (Étiquette à remplacer, Cupping, Produits pour les filles) : ancrées sur la clé PLU (sinon CUP), elles survivent aux imports, synchros, fusions et purges, et suivent le produit si son identifiant change. **Les ajouter ou les retirer demande le NIP admin**, même pour leur créateur ; cocher « fait » reste libre et ne les retire pas.

## Ce qui change en 3.0
- **Journal universel** : toute modification enregistrée est journalisée (point unique `enregistrerDonnees`, diff générique, champs et fichiers futurs compris). Import du bottin = une seule entrée ; changements en lot = une entrée. Purge automatique fixe de **30 jours** (sans réglage ; ne touche pas l'historique des étiquettes faites). Filtres par type et par auteur, recherche. Le journal part avec la 💾.
- **NIP administrateur** (4 chiffres) : défini par Max au premier usage (saisi deux fois). Seul un hash salé est stocké (`sobeys/admin.json`), jamais le NIP. Session d'environ 10 minutes. Le NIP permet d'ouvrir le journal, d'« Annuler » une entrée de moins de 3 jours et de supprimer totalement des entrées ou des tags (liste de suppression partagée `sobeys/supprimes.json`, sans réapparition). ⚠️ Un NIP dans une page web n'est pas une vraie sécurité.
- **Paramètres minimal** : sans NIP, seulement « Ton nom » et « 🔒 Déverrouiller (NIP) ». La 💾 et les liens `#cle=` marchent sans NIP.
- **Tags** : chacun peut supprimer les tags qu'il a créés ; ceux des autres se cochent seulement « fait » (sauf avec le NIP).
- Bouton 📁 « Gérer catégories » retiré. Inventaire et multi-sélection : Tout cocher / décocher / inverser / remettre, filtre par état, glisser le doigt, liste de catégories défilable avec recherche. Pastille 🆕 sur les produits modifiés depuis 7 jours. Pied de page « 3.0 ».
- **Règle : toute nouvelle donnée doit passer par `enregistrerDonnees`.**

## Ce qui change en 2.9.1
- **Lien personnel permanent** pour Safari / iPhone : `#cle=TOKEN` (et `&nom=Prénom` optionnel) dans l'URL. Au chargement, la page enregistre la clé (et le nom) avant la synchro. Le fragment n'est pas retiré (l'icône écran d'accueil le garde). Il n'est jamais envoyé au serveur, ni affiché en clair.
- **Paramètres** : bouton « 🔗 Créer un lien personnel » (prénom optionnel, Partager / Copier). Avertissement : « Ce lien contient la clé : envoie-le seulement à la personne concernée. » Sans clé : « Colle d'abord une clé ».

## Ce qui change en 2.9
- **Plus d'invite** à chaque changement : tout est gardé sur le téléphone (file persistante, compteur « N changements à partager », fusion, nouvel essai en cas de conflit).
- **Disquette 💾 permanente** (bas à droite, tous les onglets et écrans) avec pastille du nombre ; un tap = partager tout de suite. « Rien à partager » si rien en attente ; sans clé : explication + « Ouvrir les paramètres ».
- **Web** : pas d'invite à la sortie fiable dans Safari ; seulement un `beforeunload` « au mieux » s'il y a des changements. Le moyen principal : la disquette + la mémoire persistante. (L'invite « Partager avant de quitter ? » existe dans l'APK.)
- **Fiche produit** : bouton « 📷 Scanner » à côté du champ code ; scan de recherche non reconnu → « Associer à un produit » / « Copier ce code » / « Réessayer ».
- **Icône SVG** de barquette pour « Emballé en cupping » (migration à l'affichage de 🧁/🍱 ; tags perso inchangés ; fichiers de données inchangés ; 🍱 écrit dans le fichier partagé pour les anciennes versions). Dessinée d'après la description (photos privées).
- Correctif : l'index de recherche par code est refait après chaque modification de produit.
- Tags, « fait » et notes toujours à la RACINE du dépôt (`sobeys/tags.json`, `notes.json`, `prix-changes.json`).

## Ce que ce dossier contient
- CODE : `index.html`, `sobeys-lib/`, `JsBarcode.all.min.js`, `zxing.min.js`, `LISEZMOI.md`.
- DONNÉES (copie de développement seulement, **NE PAS PUBLIER** : plus anciennes que celles du dépôt) : `plu_data.json`, `sobeys/` (bottin 23/11). Le dépôt a déjà le bottin du 30/11 (importId 2026-11-30T08:14:14-08296) dans `test-sobeys/` et à la racine.

Le catalogue / bottin de la page (catalogue, meta, historique, lignes de prix changés) reste dans `test-sobeys/sobeys/`. Données du téléphone sous le préfixe `sobeystest_`. La vraie app à la racine n'est pas touchée (hors les 3 fichiers partagés, uniquement après un « Partager »).

Régénérer : `AVEC_BOTTIN=1 python3 test-app/build_test_app.py` (dans sobeys-pdf-plan).
