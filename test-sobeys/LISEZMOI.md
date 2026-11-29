# Page de TEST — bottin Sobeys (ne remplace PAS la vraie app)

À pousser tel quel dans le dépôt `maxconsolemaintenance/plu-iga`, branche `main`, dossier `test-sobeys/`.
Lien de test sur téléphone (après publication GitHub Pages, ~1 min) :
https://maxconsolemaintenance.github.io/plu-iga/test-sobeys/

- `index.html` : copie de IGA_PLU.html (version du 28/11/2026) + bouton « 📥 Nouvelle base de données », fiche produit complète (2 codes par format : code caisse MSI + code PLU (vrac) ou code emballage, avec les chiffres scannés), recherche par code scanné (commandes et Pertes), 🗂️ Disparus.
- `plu_data.json` : base de départ du test (copie de la base publiée, 1168 produits).
- `sobeys-lib/` : pdf.js 4.10.38 (licence Apache 2.0), lecteur du bottin, import, gabarit.

Séparation d'avec la vraie app : la page n'écrit QUE dans `test-sobeys/` (plu_data.json, changelog.json, sobeys/…),
garde ses données du téléphone sous le préfixe `sobeystest_`, et n'envoie jamais de photo.
Elle partage seulement le jeton GitHub et le nom d'utilisateur.
Pour tout effacer : supprimer le dossier `test-sobeys/` du dépôt.
Regénérer : `python3 test-app/build_test_app.py` (dans /workspace/sobeys-pdf-plan).
