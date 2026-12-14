# Essai visuel Apple Design

Cette branche propose une comparaison interactive de deux apparences sur les écrans de SeaPilot. Elle utilise les données de démonstration existantes. Les deux boutons de la barre supérieure changent le rendu immédiatement. Le filtre, la sélection et les panneaux ouverts sont conservés. Le choix reste dans l’onglet après un rechargement.

Pour une revue, ouvrir `/modules/certificates`, sélectionner un navire et déplier une catégorie. Comparer les deux rendus, puis ouvrir `/modules/planning`. Dans RH / Brevets, comparer la liste du personnel et la fiche d’un salarié. Dans Projets, comparer le portefeuille et la fiche projet. Dans les registres et les audits, comparer les groupes, les lignes de données et les en-têtes de section. Documents Techniques affiche sa page de migration. La démonstration MARAD affiche son panneau d’information.

## Exécution

La branche `codex/preversion-apple-design` active la comparaison sur un déploiement Vercel Preview. Le build Production ignore cette option. En local, exécuter `$env:SEAPILOT_APPLE_DEMO='1'; pnpm dev` dans PowerShell. Aucune connexion au compte SeaPilot n’est nécessaire. Le client de données en mémoire est installé avant le démarrage de l’application.

## Référence visuelle

Le [skill communautaire Apple Design](https://github.com/dickwu/apple-design-skill/tree/b3711d34cc79ef974126e78e19ee4b9a524cad2c) a guidé le choix de la typographie système, des listes groupées, des contrôles segmentés et des états de sélection. Les styles restent propres à SeaPilot. Le logo, la navigation noire et les libellés existants sont conservés.
