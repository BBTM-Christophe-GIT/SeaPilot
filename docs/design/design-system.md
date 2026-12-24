# Charte graphique de SeaPilot · Thème Apple

L’interface SeaPilot applique par défaut la charte Apple sur ordinateur, tablette et mobile. Cette charte s’impose à toute création ou modification d’interface, y compris les contenus existants, l’accueil, la navigation, les boîtes de dialogue, les menus et les variantes liées aux droits, à la taille de l’écran ou à l’état d’un contrôle. Les versions de production et de prévisualisation partagent la même apparence. Les besoins métier déterminent la disposition des données et des commandes dans ce cadre.

## Sources communes

- `src/styles/design-system.css` charge les feuilles communes depuis un point d’entrée unique. Les entrées autonomes qui utilisent les composants SeaPilot chargent ce même socle.
- `src/styles/design-tokens.css` définit directement les valeurs de référence `--sp-*`.
- `src/styles/module-ribbon.css` et `src/styles/module-design.css` définissent le ruban et les classes d’interface communes.
- `src/styles/apple-shell.css` couvre le cadre, la navigation et la marque. `src/styles/apple-modules.css` couvre les composants partagés, l’accueil, Certificats flotte et Planning.
- `src/styles/apple-operations.css`, `src/styles/apple-management.css` et `src/styles/apple-qhse.css` adaptent les familles Opérations, Gestion et QHSE aux mêmes composants et tokens.
- Réutiliser `ModuleRibbon`, `AppDialog`, `AppContextMenu` et `UserAvatar` pour leurs usages respectifs.

Ajouter toute règle commune au socle et limiter les feuilles d’un module à la composition ou aux besoins de ce module. Les feuilles `apple-*.css` s’appliquent à l’écran. Pour les adaptations des anciens sélecteurs, cibler les composants concernés avec une spécificité qui reste valable après un chargement différé. L’[audit historique](./module-design-audit.md) recense les surfaces, sélecteurs et cas de test existants.

### Navigation latérale

Chaque titre de rubrique et son icône partagent une couleur définie dans les tokens `--sp-shell-*`, sur le fond noir commun. Les chevrons, les liens enfants et leurs icônes gardent leurs propres styles de navigation. Un lien direct de premier niveau conserve la couleur de sa rubrique.

Le menu du compte propose trois présentations de départ. Le champ `seapilot_menu_mode` des métadonnées utilisateur contient `expanded` pour tout déplier, `sections` pour afficher les rubriques seules ou `icons` pour les icônes seules sur ordinateur. Sur téléphone, ce dernier choix affiche les rubriques repliées à l’ouverture du tiroir. Sans valeur reconnue, tout reste déplié. Le choix n’intervient pas dans les permissions. En préversion, il reste en mémoire jusqu’au rechargement.

### Focus des champs de recherche

Une recherche présente un seul contour de focus de 2 px avec `--sp-focus`. Quand la loupe et le champ sans bordure sont côte à côte, le cadre commun porte ce contour. Quand le champ possède sa propre bordure, il conserve son contour de focus et le libellé reste sans contour. Vérifier la navigation au clavier et la saisie dans la page et dans les dialogues.

## Valeurs obligatoires pour l'interface

| Élément | Règle |
| --- | --- |
| Barre latérale, barre supérieure, fond du logo | `--sp-shell` = `#000000`, fond uni et logo SeaPilot |
| Fond de travail | `--sp-canvas` = `#f5f5f7` |
| Surfaces | `--sp-surface` = `#ffffff`, `--sp-surface-subtle` = `#fafafc` |
| Bordures | `--sp-border` = `#dedee4`, `--sp-border-strong` = `#c7c7cf` |
| Panneau ordinaire | `--sp-panel-radius` = 14 px, bordure commune et ombre discrète `--sp-shadow` |
| Texte, titres et texte secondaire | `--sp-text` = `#25252a`, `--sp-heading` = `#1d1d1f`, `--sp-muted` = `#575760` |
| Action principale | `--sp-primary` = `#0058c9`, texte blanc |
| Vert partagé | `--sp-success` = `#25815f`, texte `--sp-surface` pour les pastilles |
| Survol, sélection et focus | `--sp-primary-hover` = `#00469f`, `--sp-primary-soft` = `#eaf3ff`, `--sp-focus` = `#0063d8` |
| Fond neutre des actions secondaires et sélecteurs groupés | `--sp-control-fill` |
| Relief des sélecteurs actifs et des fenêtres | `--sp-segment-shadow` et `--sp-sheet-shadow` |
| Typographie d’interface | `--sp-font` utilise les polices système `-apple-system`, `BlinkMacSystemFont`, `system-ui` et `Segoe UI` |
| Titre de module visible | `--sp-title-size` = 1,875 rem, ramené à 1,5 rem dans le cadre applicatif jusqu’à 720 px. Interligne 1,25 |
| Description du module | `--sp-subtitle-size` = 0,875 rem. Interligne 1,5 |
| Bouton ou champ ordinaire | `--sp-control-height` = 40 px, porté à 44 px au pointeur tactile. `--sp-control-radius` = 8 px |
| Espacement | Échelle commune de 4 px, avec des intervalles habituels de 8, 12, 16, 20 et 24 px |

Une action identique garde la même représentation d’un module à l’autre. Réserver le bleu plein à l’action principale du contexte. Utiliser les surfaces opaques du socle pour les panneaux, les listes, les fiches et les tableaux. Appliquer les bordures et séparateurs communs pour faciliter la lecture. Un éventuel effet de flou reste limité à la couche transitoire et respecte la préférence de réduction de la transparence.

Regrouper les choix de même niveau dans un contrôle segmenté lorsque le composant s’y prête. Donner au choix actif un relief discret sur fond clair et un libellé lisible. Reprendre le focus commun au clavier et exposer l’état réel avec `aria-selected`, `aria-pressed` ou `aria-current` selon le rôle du composant. Associer les couleurs d’état à un libellé, une icône ou un autre indice perceptible.

## Boutons et menus dans toutes les pages

Le ruban partagé reprend l’organisation des commandes du Planning. Toute création ou modification de barre de commandes utilise ce composant et les tokens de la charte. Les deux rangées du Planning conservent leurs dimensions.

### Ruban des commandes du module

Regrouper les commandes de même niveau dans une seule barre placée sous le titre du module, en privilégiant toujours une seule rangée de boutons pour les nouvelles utilisations et les barres retravaillées. Utiliser `ModuleRibbon` avec la propriété `singleRow`, `ModuleRibbonGroup` et `ModuleRibbonCommand` ; ne pas créer une famille de boutons propre à chaque page. Un groupe correspond à une famille métier de commandes, par exemple « Catalogue », la gestion du projet ou les documents. Les onglets de navigation et les filtres conservent leurs composants dédiés.

| Élément | Règle du ruban Planning |
| --- | --- |
| Barre | Dégradé discret entre `--sp-surface` et `--sp-surface-subtle`, bordure fine de 1 px `--sp-border`, rayon `--sp-panel-radius` et ombre discrète |
| Groupes | Séparateur vertical de 1 px ; aucun séparateur après le dernier groupe ; espacement de base 3 px en haut et 4 px sur les côtés |
| Commande | Icône centrée au-dessus du texte, fond et bordure transparents au repos. Le rayon dérive de `--sp-control-radius` |
| Dimensions de référence | Colonne de 78 px, commande d’au moins 65 px de haut et pictogramme de 22 px dans Planning |
| Texte de commande | Libellé visible, centré, court, pouvant occuper jusqu'à trois lignes ; reprendre la typographie du composant commun |
| Nom de groupe | Sous les commandes, sur une ligne de 20 px ; centré, en capitales, couleur secondaire `--sp-muted` |
| Couleurs | Icônes `--sp-primary` et texte de la charte. Le survol et la sélection utilisent `--sp-primary-soft` et la bordure du composant |
| Organisation | Une rangée de 65 px avec `singleRow`, dans une barre d'au moins 90 px ; conserver les deux rangées existantes du Planning et les exceptions justifiées par les besoins métier |

L'icône aide à reconnaître la commande ; elle ne remplace pas son libellé. Conserver les pictogrammes existants lorsqu'ils représentent déjà la bonne action. Le badge de compteur reste attaché à l'icône et conserve son sens métier ; il ne sert pas de décoration.

La propriété `singleRow` applique le mode commun `.is-single-row`. Sur une largeur insuffisante, les commandes restent sur la même rangée et le ruban défile horizontalement. Ne pas provoquer un retour automatique sur une deuxième rangée ni réduire les dimensions des boutons pour faire entrer toutes les commandes. Le Planning actuel garde son organisation sur deux rangées ; une exception métier existante n'est pas modifiée par l'ajout de cette règle.

Une commande qui ouvre un menu garde le même dessin que les autres commandes du ruban. Son état ouvert est visible, son bouton expose `aria-expanded` et `aria-haspopup`, et son menu utilise les composants de menu existants. Les entrées du menu conservent leurs libellés, ordre métier et conditions d'accès. Une commande directement disponible n'acquiert pas un menu inutile pour satisfaire le dessin.

### Actions dans le contenu et les formulaires

Réserver `sp-button` aux actions du contenu, des formulaires et des confirmations. Utiliser `sp-button--primary` pour l’action principale du contexte, en bleu `--sp-primary` avec texte blanc. Utiliser `sp-button--secondary` pour les actions secondaires, avec le fond neutre du composant et un texte d’accent. Garder une hauteur minimale de 40 px, 44 px au pointeur tactile, et le rayon `--sp-control-radius`.

Les barres d'actions locales, comme celle de la facturation mensuelle, gardent leur disposition compacte horizontale. Privilégier également une seule ligne de boutons et, si nécessaire, un défilement horizontal contenu sur petit écran. Le ruban organise les commandes du module ; il ne remplace pas chaque barre d'actions située dans son contenu.

Un bouton du contenu peut placer une icône à gauche du texte. Les actions destructrices gardent leur traitement et leur confirmation existants. Réserver les boutons avec icône seule aux actions locales déjà explicites dans leur contexte et assurer un nom accessible et une cible de taille suffisante. Les onglets et cellules du Planning conservent leur rôle métier. Une pastille de statut interactive suit l’exception du portefeuille Projets ci-dessous.

### Boîtes de dialogue et menus contextuels

Utiliser `AppDialog` pour un dialogue et `AppContextMenu` pour un menu contextuel. Donner au dialogue un titre qui nomme la tâche et placer les actions principales et secondaires dans le pied prévu par le composant. Le contenu doit pouvoir défiler sur petit écran avec un accès à la commande de fermeture. Les menus gardent leur ordre métier et leur ancrage au déclencheur.

À l’ouverture, déplacer le focus au contrôle approprié. Dans un dialogue modal, garder la navigation clavier dans le dialogue puis rendre le focus à son déclencheur à la fermeture. Dans un menu, vérifier les flèches, Échap et le retour du focus.

### Actions contextuelles des cartes Projet

Le portefeuille Projets place Modifier et Favori sur chaque carte pour agir directement sur ce projet, indépendamment du dossier sélectionné. Modifier garde un libellé visible ; Favori peut utiliser une étoile, avec un nom accessible comprenant l'action et le projet, ainsi que `aria-pressed`. Séparer ces commandes du bouton qui sélectionne la carte : aucun `button` ne contient un autre bouton, une pastille interactive ou une commande de favori.

Les cartes reprennent le dessin dense existant : Modifier et les pastilles interactives peuvent mesurer 32 px de haut sur ordinateur. Les commandes de carte conservent une cible d'au moins 44 px au pointeur tactile, y compris l'étoile. Cette exception locale ne réduit ni les boutons ordinaires de 40 px ni les commandes du ruban. Le focus utilise les tokens communs, et les états chargement/désactivé restent visibles.

À la demande explicite de l'utilisateur, la pastille de statut Projet peut devenir un vrai bouton pour ouvrir le choix de statut. Elle conserve la forme et le sens de la pastille métier, son libellé, ses couleurs de statut et un indicateur d'ouverture. Le module réel et la préversion ouvrent directement un menu ancré à la pastille, avec `aria-haspopup` et `aria-expanded`, sans fenêtre de sélection. Le module réel réutilise `AppContextMenu` et les tokens communs. Le libellé accessible identifie le projet ; les flèches parcourent les choix, Échap ou un clic extérieur ferme le menu et le focus revient au déclencheur. Choisir le statut actuel ferme le menu sans écriture. Les comptes qui ne peuvent pas gérer le projet voient le statut en lecture seule.

Le choix reprend les cinq statuts métier existants et une commande Clôturer, confirmée. Clôturé est l'affichage d'un projet archivé, pas un nouveau statut métier ; Réactiver conserve le statut précédent. Ces actions, leurs droits et leurs contrôles serveur sont documentés et testés comme des changements fonctionnels autorisés, distincts d'une simple harmonisation des boutons.

### États, clavier et petits écrans

- Utiliser un vrai `button` pour une action et un lien pour une navigation. Donner un nom accessible au ruban et à chaque groupe, comme le font les composants communs.
- Afficher le focus avec `--sp-focus`. Les commandes restent accessibles par Tab ; un menu permet l'ouverture au clavier, la fermeture par Échap et le retour du focus sur son bouton.
- Une action désactivée conserve son emplacement et reste identifiable, avec `disabled` et le traitement atténué du composant. Une action interdite par les droits conserve sa règle de visibilité existante. Un chargement expose son état sans autoriser une deuxième exécution.
- Sur petit écran, conserver la rangée unique, les groupes, leurs noms et l'ordre des commandes ; faire défiler le ruban horizontalement dans son propre conteneur sans élargir la page. Les exceptions existantes, dont les deux rangées du Planning, gardent leur organisation. Ne pas compacter en supprimant les libellés ou en rétrécissant les cibles tactiles.
- Vérifier les commandes au repos, au survol, au focus, désactivées et avec un menu ouvert sur desktop et mobile. Une harmonisation visuelle préserve les gestionnaires d'action, les données, les confirmations, les droits et les règles métier.

## Appliquer et vérifier la charte

1. Réutiliser le shell et sa marge extérieure ; ne pas cumuler des marges de page propres au module.
2. Utiliser `sp-module-header` pour l'en-tête, `sp-panel` pour un panneau, `sp-filters` pour les filtres et `sp-toolbar` pour une barre simple. Utiliser `ModuleRibbon` avec `singleRow` pour les commandes regroupées et `AppDialog` pour les fenêtres.
3. Utiliser `sp-button` avec `sp-button--primary` ou `sp-button--secondary` pour une action ordinaire. Consommer les tokens `--sp-*` dans les styles spécifiques. Ne pas recopier une palette, police, ombre ou rayon indépendant pour l'interface.
4. Conserver la même hiérarchie : titre et description, commandes existantes, filtres, contenu. La densité, le positionnement et les dimensions des rubans, grilles et frises peuvent répondre aux besoins métier.
5. Pour chaque changement d’interface, exécuter `pnpm check:design` pour vérifier l’intégration des styles et les tokens. Vérifier aussi les tests concernés et le build de production.
6. Vérifier le rendu réel sur ordinateur et mobile, y compris le clavier, le focus, le contraste, le zoom et les préférences de réduction des animations et de la transparence lorsque pertinentes. Tester les états sélectionné, désactivé, chargement, vide et erreur, ainsi que l’ouverture des menus et dialogues sans couper une commande ou élargir la page. Pour un parcours Marin ou Capitaine, utiliser les fixtures du compte réel correspondant.

Les adaptations des anciens sélecteurs sont une transition. Un nouveau module doit utiliser les composants/classes communs directement au lieu d'ajouter une nouvelle liste d'exceptions.

### Contrôle automatique des contributions

La validation GitHub exécute `pnpm check:design` à chaque proposition de modification. Elle vérifie les imports communs, les couleurs de référence documentées et les nouvelles déclarations CSS ou valeurs littérales des attributs JSX `style`. Elle signale les couleurs, polices, rayons et ombres indépendants du socle. Le contrôle visuel reste nécessaire pour la composition, le contraste et les styles calculés dynamiquement.

Les règles `@media print` sont exclues de ce contrôle. Pour une couleur métier ou une contrainte documentaire précise, placer un commentaire immédiatement avant la seule déclaration CSS concernée, par exemple `/* charte-metier: couleur réglementaire de la balise */` ou `/* charte-document: reproduction du formulaire A4 */`. Réutiliser les variables existantes dès qu’elles conviennent.

## Exceptions métier à préserver

Les urgences, validations, statuts Planning, couleurs des catégories et graphiques conservent leur sens et leur légende. Les PDF, rapports imprimés, courriers, éditeurs de document et modèles A4 conservent leur typographie et leur géométrie propres. Ne pas modifier la taille des cases des grilles temporelles ni rendre visible un titre volontairement masqué.

Les catégories documentaires Projet utilisent les tokens partagés `--sp-category-*` : dossier bleu pour les documents du projet, contrat violet, offre commerciale terre cuite, bouclier vert pour HSE, reçu ambre pour la facturation et vagues turquoise pour Toilette de Mer. Les catégories personnalisées reçoivent une identité stable parmi ces couleurs et des icônes de classement. Cette identité métier colore le repère de catégorie et sa sélection ; les boutons, la typographie et les panneaux gardent la charte commune.

Une correction strictement visuelle ne change aucun libellé, action, workflow, donnée, accès, RPC ou règle RLS. Une demande explicite portant sur le fonctionnement, comme les statuts interactifs et la clôture/réactivation des projets, se traite avec ses contrôles et validations métier. La photo du compte utilise le portrait RH privé existant, puis la photo déjà associée au compte ; en son absence ou en cas d'échec, les initiales restent affichées.
