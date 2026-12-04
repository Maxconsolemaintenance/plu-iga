# PLU IGA — version web (Safari / iPhone)

À pousser tel quel dans le dépôt `maxconsolemaintenance/plu-iga`, branche `main`, dossier `test-sobeys/` seulement. **Ne pas toucher à la racine du dépôt.**

Lien après publication GitHub Pages (~1 min) :
https://maxconsolemaintenance.github.io/plu-iga/test-sobeys/

Version **2.7.1**. Pas besoin de clé d'accès GitHub pour consulter et utiliser l'app sur un téléphone (Safari sur iPhone compris).

- `index.html` + `sobeys-lib/` : l'app (même code que l'APK 2.7.1, dossier de test isolé).
- `JsBarcode.all.min.js`, `zxing.min.js` : codes-barres (copies locales, la racine n'est pas requise).
- `plu_data.json` : dernier bottin analysé (23/11, date d'effet 26/11/2026, 1150 produits, avec coûts et marges).
- `sobeys/` : catalogue, prix changés (42 vendant régulier), tags vides, notes vides, historique / disparus, meta.

Sans clé : tout consulter (recherche, fiches, spéciaux, propositions, prix changés, tags). Cocher « fait » ou ajouter un tag reste **sur cet appareil**. 💾 ou remplacer la base : message clair, pas d'envoi aux autres. Pour partager comme Max, une clé reste nécessaire (⚙️ Paramètres).

La page n'écrit que dans `test-sobeys/` (si une clé est fournie). Données du téléphone sous le préfixe `sobeystest_`. Photos non envoyées. La vraie app à la racine n'est pas touchée.

Régénérer : `AVEC_BOTTIN=1 python3 test-app/build_test_app.py` (dans sobeys-pdf-plan).
