# PLU IGA — version web (Safari / iPhone) — 2.9.1

À publier dans le dépôt `maxconsolemaintenance/plu-iga`, branche `main`, dossier `test-sobeys/`.

Lien : https://maxconsolemaintenance.github.io/plu-iga/test-sobeys/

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
