# Branche plu-textes

Textes des règlements de PLU extraits du Géoportail de l'urbanisme par GitHub Actions, pour rédiger les fiches `src/plu/` de la branche `main`.
Cette branche ne contient pas le site et n'est jamais déployée.

- Ajouter des documents : une ligne dans `a_extraire.txt` (partition `DU_xxxx`, ou code INSEE et nom de commune), puis push sur `plu-textes`.
- Résultat : `textes/<partition>/` (document.json, zones.json, un .txt par règlement ou OAP, page par page, OCR pour les pages en image).
- Compte rendu de la dernière exécution : `textes/journal.txt`.
