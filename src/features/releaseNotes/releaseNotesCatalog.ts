import type { RoleKey } from '../permissions/roles';

export interface ReleaseNote {
  id: string;
  version: string;
  publishedOn: string;
  title: string;
  changes: readonly string[];
  roles?: readonly RoleKey[];
}

// Add a note only when the user requests one. Published IDs and notes remain stable.
export const RELEASE_NOTES: readonly ReleaseNote[] = [
  {
    id: '3.60.0-project-workspace',
    version: '3.60.0',
    publishedOn: '2026-09-28',
    title: 'Un portefeuille Projets plus clair, de la flotte à la facturation',
    roles: ['admin', 'direction'],
    changes: [
      'Nouveau projet, Clients, Navires, Remorqués et Catalogue de prestations sont regroupés. Chaque gestion ouvre sa propre fenêtre. Un clic sur un projet ouvre son dossier complet ; le retour au portefeuille conserve les filtres.',
      'Les graphiques présentent, pour chaque navire, le prévu et le réalisé du mois et de l’année sélectionnés, ainsi que les types d’opérations du mois. Les archives restent consultables et participent aux historiques.',
      'Les PDF conservent leur mise en page habituelle. Les choix Loyers, Frais et pièces, Prestations BBTM et Référence client sont réunis dans l’export. Enregistrez une référence par combinaison de contenu : elle est reprise au même endroit dans le PDF.',
      'Les nouvelles prestations proposent automatiquement la quantité issue des DPR 24/24 Operation et Crew Change. Vous pouvez modifier les quantités avant export. Le suivi des factures, des échéances, des règlements et les fichiers exportés restent dans le dossier.',
      'Les nouveaux fichiers sont classés dans Google Drive, sous SeaPilot / Projet, avec un dossier par projet et des rubriques HSE, Contrat, Facturation, Opérations et Offres. Installez le lanceur Windows 2.5 depuis Administration sur les autres PC ; le dossier déjà configuré est conservé.',
      'Les données et événements historiques sont conservés. Les copies documentaires sont vérifiées avant leur activation dans Google Drive et les sources historiques restent disponibles.',
    ],
  },
  {
    id: '3.54.1-temporary-captain-rights',
    version: '3.54.1',
    publishedOn: '2026-09-23',
    title: 'Les fonctions temporaires de Capitaine sont prises en compte',
    changes: [
      'Une affectation confirmée comme Capitaine dans le Planning donne accès aux actions de Capitaine sur le navire et les journées concernés, y compris lorsque la fonction RH reste 2nd Capitaine.',
      'Le DPR reprend la fonction exercée dans le Planning. Le Capitaine temporaire peut gérer les DPR de son navire pendant son affectation.',
      'Le Capitaine temporaire peut saisir et valider ses heures et celles de sa bordée, avec les mêmes signatures et contrôles de conformité qu’un Capitaine titulaire.',
      'Les fonctions définies à la journée sont prises en compte. Les droits suivent les dates de l’affectation et ne modifient ni la fiche RH ni le profil permanent.',
    ],
  },
  {
    id: '3.53.0-lsa-register',
    version: '3.53.0',
    publishedOn: '2026-09-23',
    title: 'Vos équipements de sauvetage dans le Registre LSA',
    changes: [
      'Le menu Registres accueille le Registre LSA, avec la présentation et les filtres du Registre des Remorques : sélection du navire, type d’équipement, recherche et année des documents.',
      'Les fiches Life Jacket, GMDSS, Pyrotechnie et Bouée, Feux à retournement et MOB ont été transférées depuis Certificats flotte. Les dates, notes, documents et historiques sont conservés.',
      'La copie a été vérifiée avant le retrait des fiches des Certificats flotte. Les autres catégories restent à leur emplacement habituel.',
      'Administration, Direction et Armement peuvent ajouter et modifier les fiches LSA. Marin et Capitaine consultent les équipements et les documents dans leur périmètre autorisé.',
    ],
  },
  {
    id: '3.51.0-lifting-sections',
    version: '3.51.0',
    publishedOn: '2026-09-23',
    title: 'Vos registres de levage réunis dans Registres',
    changes: [
      'Le menu Registres propose trois accès directs : Registre des Apparaux de levage, Registre des Remorques et Examen à Fond - Grue. Le menu Levage a été supprimé.',
      'Les inventaires, contrôles, rapports, fiches papier, certificats et filtres restent disponibles dans leur rubrique respective.',
      'Les notes de mise à jour vous présentent les nouveautés à la première ouverture. Choisissez Ok pour les marquer comme lues ou Lire plus tard pour les retrouver en cliquant sur la version de SeaPilot.',
      'Une pastille rouge près de la version indique le nombre de notes non lues. Si plusieurs notes vous attendent, elles sont présentées de la plus ancienne à la plus récente.',
    ],
  },
  {
    id: '3.55.0-expense-notes-launch',
    version: '3.55.0',
    publishedOn: '2026-09-24',
    title: 'Le module « Notes de Frais » est disponible dans SeaPilot',
    changes: [
      'Le module « Notes de Frais » vous permet de retrouver et de suivre les notes de frais émises, directement dans SeaPilot.',
      'Il remplace l’ancienne application de notes de frais, qui sera arrêtée à la fin du mois de septembre 2026.',
      'Utilisez dès maintenant le module « Notes de Frais » de SeaPilot pour le suivi de vos notes de frais.',
    ],
  },
  {
    id: '3.56.0-planning-generic-crew',
    version: '3.56.0',
    publishedOn: '2026-09-26',
    title: 'Préparez vos bordées et repérez les journées du Planning',
    roles: ['admin', 'direction', 'armement'],
    changes: [
      'Le filtre actif introduit dans cette version a été retiré du Planning et de l’administration depuis la version 3.65.0. Il ne masque plus les collaborateurs ni les affectations.',
      'Dans Ajouter un marin, la catégorie Bordée Générique propose les fonctions habituelles pour créer des postes à pourvoir. Préparez leurs dates, statuts et annotations, puis cliquez sur le nom de la fonction dans le planning pour choisir un marin : toute la préparation lui est transférée.',
      'Cliquez sur les jours du calendrier pour surligner leurs colonnes en bleu léger. Vous pouvez sélectionner plusieurs jours, même séparés, et cliquer à nouveau pour les désélectionner. Ce repérage reste temporaire.',
      'Les notes de mise à jour sont désormais présentées de la plus récente à la plus ancienne.',
    ],
  },
  {
    id: '3.59.0-organigramme-exports-contacts',
    version: '3.59.0',
    publishedOn: '2026-09-27',
    title: 'Personnalisez vos organigrammes et vos listes de contacts',
    roles: ['admin', 'direction'],
    changes: [
      'Les cartes ont la même taille au sein de chaque catégorie. Les photos sont rondes et agrandies selon l’espace disponible.',
      'Pour l’organigramme, la liste du personnel et les numéros d’urgence, choisissez les informations à inclure : photos, fonctions, e-mails, téléphones, navires et bordées. Chaque document garde ses propres réglages.',
      'La liste du personnel tient sur une page A4. L’export PDF de l’organigramme se trouve désormais dans les Réglages, à côté des exports d’images.',
      'Modifiez la sélection des contacts d’urgence, puis cliquez sur Enregistrer comme liste par défaut pour la retrouver lors des prochaines ouvertures. Cette liste est partagée au sein de l’entreprise.',
      'La fonction affichée à bord suit la fonction RH ou celle définie dans la bordée. L’intitulé de Direction & Armement est conservé séparément.',
    ],
  },
  {
    id: '3.71.8-project-portfolio-closure',
    version: '3.71.8',
    publishedOn: '2026-10-10',
    title: 'Projets : modifier, retrouver et clôturer vos dossiers',
    roles: ['admin', 'direction'],
    changes: [
      'Chaque carte du portefeuille propose un bouton Modifier. Utilisez l’étoile pour retrouver un projet dans vos favoris personnels ; modifier une autre carte conserve le dossier que vous consultez.',
      'Cliquez sur la pastille du statut pour changer directement le statut du projet ou choisir Clôturer.',
      'Clôturer archive le projet et le retire des listes de saisie. Ses opérations déjà planifiées restent visibles dans le calendrier, et ses documents et DPR historiques sont conservés.',
      'Les projets clôturés sont masqués par défaut. Le filtre Afficher les projets clôturés permet de les retrouver ; cliquez sur leur pastille puis sur Réactiver le projet pour restaurer leur statut précédent.',
      'La saisie d’un nouveau projet conserve les mêmes étapes et règles : champs, validations, numérotation automatique, contrat et première opération.',
    ],
  },
  {
    id: '3.73.0-medical-logbook',
    version: '3.73.0',
    publishedOn: '2026-10-14',
    title: 'Registre médical : saisie directe et signature personnelle',
    roles: ['admin', 'capitaine'],
    changes: [
      'Le menu Registres accueille le Registre médical, entièrement en français. Sélectionnez un navire pour consigner la date, l’heure, le patient, la blessure ou maladie et les soins administrés.',
      'Nouvelle entrée ajoute une ligne de saisie dans le tableau. Modifier permet de corriger une ligne sur place ; utilisez Enregistrer l’entrée ou Annuler pour terminer.',
      'Le nom du secouriste et sa signature sont repris automatiquement du compte connecté. Enregistrez d’abord votre signature personnelle dans RH / Brevets, sur votre fiche, dans la rubrique Signature.',
      'L’accès est réservé aux administrateurs de leur société et aux capitaines de leurs navires autorisés pendant leur affectation confirmée et publiée.',
      'Chaque correction conserve la version précédente dans Historique. Les entrées archivées restent consultables et peuvent être restaurées. Exporter PDF reprend le registre avec ses signatures ; Registre vierge PDF fournit une grille à remplir à la main.',
    ],
  },
  {
    id: '3.77.4-sea-operations',
    version: '3.77.4',
    publishedOn: '2026-10-23',
    title: 'Préparez vos opérations en mer et consignez la décision du Capitaine',
    changes: [
      'Le menu Opérations accueille le module Opération en Mer. Sélectionnez une journée et une mission du Planning pour préparer la fiche avec les informations du projet, du navire et du Capitaine affecté.',
      'Complétez les contrôles avant appareillage, puis consignez la décision GO / NO GO. Le Capitaine confirme et signe la décision ; la fiche signée est conservée et peut être exportée en PDF.',
      'Le Passage Plan réunit les points de route, les contacts VHF, la recherche des cartes Shom et les prévisions disponibles de vent et de hauteur significative de houle (Hs) à l’ETA.',
      'Dans les nouvelles fiches, les rubriques Remorquage, Chargement de marchandise, Navire de support de plongeur et Approvisionnement / Avitaillement sont réglées sur Non au départ. Passez une rubrique sur Oui pour afficher et compléter ses contrôles.',
    ],
  },
  {
    id: '3.81.0-qhse-work-permits',
    version: '3.81.0',
    publishedOn: '2026-11-05',
    title: 'Permis de Travaux dans le menu QHSE',
    changes: [
      'Préparez un permis avec l’une des huit checklists. Sur les plans du GOURY et du Yard Le Havre, placez un repère et dessinez plusieurs zones d’exclusion.',
      'Le Capitaine affecté signe pour ouvrir le permis. La frise affiche les travaux en cours et en pause et déduit les pauses de la durée de travail. La clôture enregistre l’heure de fin et archive le permis.',
      'Les bordées accèdent aux permis de leur navire ou site d’affectation. Administration et Direction disposent de la vue globale de leur entreprise.',
    ],
  },
  {
    id: '3.130.1-port-call-attachments',
    version: '3.130.1',
    publishedOn: '2026-12-02',
    title: 'Téléchargez toutes les pièces jointes de votre demande d’escale',
    changes: [
      'Si le départ reste à confirmer, cochez « Date de départ de l’escale non définie » pour préparer le mail sans saisir de date ni d’heure de départ.',
      'Si une seule bordée est disponible pour le navire et la date choisis, SeaPilot la sélectionne automatiquement pour la crew list.',
      'Dans Opérations → Demande d’escale, téléchargez en un clic la crew list Excel, le certificat d’enregistrement et les certificats d’assurance disponibles. Chaque document est téléchargé dans un fichier séparé.',
      'Créer un brouillon Gmail joint les documents séparément au message. Retrouvez le brouillon dans Gmail pour le relire et l’envoyer.',
      'Le mail reprend la longueur et la largeur hors tout, le tirant d’eau, l’immatriculation et le numéro IMO du navire, ainsi que les caractéristiques du remorqué renseignées dans Projets. Vous pouvez ajouter la longueur du convoi en mètres, avec une décimale.',
      'La signature affiche directement le nom du navire et présente l’adresse postale en texte simple. Si le téléphone et le mail du navire sont tous deux absents, elle reprend les coordonnées disponibles du capitaine de la bordée.',
    ],
  },
  {
    id: '3.155.0-qhse-events-at-sea',
    version: '3.155.0',
    publishedOn: '2026-12-21',
    title: 'Évènements en mer',
    changes: [
      'Dans le menu QHSE, « Permis de Travaux » devient « Evènements QHSE ». Vous pouvez désormais y déclarer un accident, un presque accident ou une situation dangereuse.',
      'Sur Goury, Suroît, Landemer, Le Rozel et l’Île de France, choisissez un pont pour afficher sa coupe en 3D. Cliquez sur le lieu de l’évènement ou des travaux, puis choisissez le type de déclaration ou « Nouveau permis ».',
      'Dans la fiche, cliquez à nouveau sur la maquette pour déplacer le repère. Pour un permis, vous retrouvez les huit checklists, le tracé des zones d’exclusion et la signature du Capitaine.',
    ],
  },
  {
    id: '3.170.0-seapilot-beta',
    version: '3.170.0',
    publishedOn: '2026-12-26',
    title: 'SeaPilot - beta, vos navires en 3D',
    changes: [
      'Sous Accueil, ouvrez « SeaPilot - beta ». Cette page préfigure la prochaine grande mise à jour de SeaPilot. Nous voulons supprimer des menus et simplifier vos tâches quotidiennes en les rendant accessibles directement depuis le navire.',
      'Sélectionnez un navire pour consulter ses alertes et retrouver son équipage, ses registres ou ses équipements. La recherche et les filtres vous aident à les localiser.',
      'Sur la maquette, faites un clic droit à l’endroit concerné pour saisir un permis de travail ou déclarer un accident, un quasi-accident ou une situation dangereuse. Les actions disponibles dépendent de vos droits.',
    ],
  },
  {
    id: '3.181.0-qhse-technical-documents',
    version: '3.181.0',
    publishedOn: '2026-12-31',
    title: 'Vos plans et manuels accessibles depuis QHSE',
    changes: [
      'Ouvrez « Plans & Documentation Technique » dans QHSE. Dépliez le navire, puis la catégorie pour retrouver un document. Recherchez son nom, sa référence ou un équipement. À l’ajout ou à la modification, choisissez une catégorie proposée ou créez la vôtre.',
      'Le catalogue est commun avec SeaPilot - beta. Les copies des plans et manuels issus de SharePoint et de Workspace sont réunies dans Google Drive, sous SeaPilot / Plan et documentation technique.',
      'Administration, Direction et Armement peuvent ajouter, renommer, remplacer, déplacer ou supprimer un document sans saisir de date de péremption. Avec « Affecter », ils le relient aux équipements du navire. Pour déposer un fichier, installez le lanceur Windows 2.9 depuis Administration → Documents et Google Drive.',
    ],
  },
];

export function chronologicalNotes(notes: readonly ReleaseNote[]): ReleaseNote[] {
  return [...notes].sort((a, b) => b.publishedOn.localeCompare(a.publishedOn)
    || b.version.localeCompare(a.version, 'en', { numeric: true }) || b.id.localeCompare(a.id));
}
