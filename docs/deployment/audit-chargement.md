# Chargement de SeaPilot et calcul des indicateurs

## Connexion et navigation

Les pages de connexion et de mot de passe restent disponibles dès l’entrée dans l’application. La navigation interne se charge après le contrôle de session. Chaque page métier, dont l’administration, se charge à son ouverture. Les données de démonstration et le client des devis de démonstration sont réservés au mode de prévisualisation. Le plan de remorquage et son retour par la connexion conservent une authentification réelle, y compris sur un site de démonstration.

Le logo livré en WebP sans perte pèse 341 438 octets, contre 587 992 pour le PNG. Les deux fichiers décodés ont exactement les mêmes pixels RGBA sur 1 672 × 941 pixels. Le PNG reste disponible pour les navigateurs qui ne peuvent pas charger le WebP. Un logo personnalisé conserve son URL publiée et son cadrage. Le logo BBTM des documents PDF est distinct.

Pour remplacer le logo par défaut, conserver le PNG, réencoder également `public/seapilot-logo.webp` sans perte et vérifier que les deux décodages ont les mêmes dimensions et les mêmes pixels. Aucun nouveau paquet à installer pour exécuter SeaPilot.

### Mesure du chargement

Comparaison locale des compilations de production 3.169.9 et 3.169.10 servies par `vite preview` dans Chromium. Trois ouvertures de la connexion en session neuve ont été réalisées pour chaque taille d’écran, ordinateur et mobile. Les volumes étaient identiques à chaque essai.

| Ressources à la connexion | 3.169.9 | 3.169.10 | Baisse |
| --- | ---: | ---: | ---: |
| Octets transférés, hors document HTML | 2 050 894 | 606 507 | 70,4 % |
| Octets de JavaScript après décompression | 4 193 853 | 510 642 | 87,8 % |

Ces deux mesures décrivent des volumes de données. Le délai réel de connexion dépend aussi du réseau, du navigateur et du service d’authentification.

## Indicateurs et rapports

La synthèse, le graphique de sécurité et le panneau de qualité partagent le même calcul annuel pour le périmètre affiché. Les quatre taux mensuels utilisent une seule lecture du registre par année, en conservant l’ordre d’addition des heures. Un mois sans exposition documentée reste vide. La ventilation d’un historique officiel reste conditionnée au rapprochement du total des heures.

L’aperçu PDF continue à se préparer automatiquement. Sa préparation puis l’assemblage des pages sélectionnées s’exécutent chacun dans un Web Worker local. Chaque opération libère son worker à la fin, lors d’un changement de sélection ou en quittant l’écran. Si le navigateur empêche ce traitement, le même moteur de rendu reprend dans la page et rend la main entre chapitres. Sur ces navigateurs, les rapports volumineux peuvent encore ralentir l’interface. Les graphiques restent accessibles sans avoir à faire défiler la page pour les activer. L’export utilise les octets de l’aperçu validé.

Les workers reçoivent uniquement les données déjà lues pour le périmètre autorisé. Ils ne reçoivent ni client de connexion ni jeton de session. La sélection des chapitres et des effectifs RH continue à dépendre des droits du profil. Aucune migration, variable d’environnement ou modification des permissions n’est liée à cette optimisation.

Sur `/modules/kpi?preview=1` dans Chromium local, les réponses `prepared` puis `composed` ont confirmé le fonctionnement des deux étapes en arrière-plan. Seul le module partagé `jspdf.plugin.autotable` a été observé parmi les scripts jsPDF du fil principal.

## Contrôles de non-régression

- Dans une session privée, vider le cache et ouvrir `/login`. Contrôler le fichier WebP et l’absence de chargement des modules de démonstration et d’administration. Tester également une image personnalisée et un échec du WebP.
- Dans la démonstration, vérifier le planning, les devis et la demande de connexion du plan de remorquage. Utiliser les fixtures de session Marin et Capitaine pour contrôler les droits, notamment l’absence des données RH individuelles.
- Sur ordinateur et mobile, ouvrir les indicateurs, modifier un filtre pendant la préparation, sélectionner une page, ouvrir puis exporter l’aperçu. Vérifier la numérotation, le sommaire, le logo et l’impression. Vérifier le repli en bloquant le script du worker de rapport.
- Exécuter `pnpm test src/App.test.tsx src/App.loading.test.tsx src/features/branding/ApplicationLogoProvider.test.tsx src/features/shell/AppShell.test.tsx src/features/kpi` et `pnpm check:design`.

## Mesures de calcul isolées

Mesures locales sous Node 24 et Vitest sur trois passages, avec un registre synthétique de 30 000 lignes réparties sur les douze mois de 2026 et une clôture au 24 décembre. Les résultats incluent la sélection annuelle et le calcul des taux, hors réseau et rendu du navigateur. Les durées varient avec la charge de la machine.

| Calcul | Référence 83fece84 | Après optimisation |
| --- | ---: | ---: |
| Synthèse et graphique de fréquence | 55 à 68 ms | 19 à 24 ms |
| Fréquence et gravité du radar | 72 à 86 ms | 11 à 19 ms |
