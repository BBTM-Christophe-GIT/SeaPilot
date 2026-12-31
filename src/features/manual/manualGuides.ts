import { fleetWorkspaceNavigation, type AppModule, type ModuleKey } from '../permissions/moduleAccess';
import { LIFTING_REGISTER_TITLE } from '../lifting/liftingSections';

export interface ManualGuide {
  purpose: string;
  access: string;
  steps: { title: string; detail: string }[];
  reminders: string[];
}

function documentaryAuditGuide(label: string, multipleClients = false): ManualGuide {
  const selection = multipleClients
    ? 'Dans Audits, ouvrez Audit Client et choisissez le navire. Dans l’arborescence, dépliez l’année et choisissez le dossier du client. Pour ajouter un client, sélectionnez l’année, cliquez sur Nouvel audit client et renseignez son nom. Chaque dossier contient les documents et les écarts du client sélectionné.'
    : `Dans Audits, ouvrez ${label}, puis choisissez l’année et le navire. Les responsables créent un dossier annuel par navire et par type d’audit. Le titre, la date de l’audit et l’auditeur peuvent être précisés.`;
  return {
    purpose: multipleClients
      ? 'Conserver les audits de chaque client par navire et par année et suivre les écarts avec leurs preuves.'
      : `Conserver le dossier annuel ${label} de chaque navire et suivre les écarts avec leurs preuves.`,
    access: 'Administration, Direction et Armement créent les dossiers et affectent les écarts. Marin et Capitaine accèdent aux dossiers contenant les écarts qui leur sont affectés, à titre personnel ou par une fonction réellement exercée sur un embarquement confirmé et en cours. Ils peuvent documenter leur traitement ; le responsable habilité vérifie et clôture.',
    steps: [
      { title: 'Choisir le dossier annuel', detail: selection },
      { title: 'Constituer le dossier', detail: 'Dans Documents, ajoutez un ou plusieurs fichiers : PDF, Word, Excel, PowerPoint, texte, CSV ou photos. Les fichiers enregistrés sont conservés. Vous pouvez ajouter une nouvelle version en complément et télécharger les pièces autorisées.' },
      { title: 'Émettre et affecter les écarts', detail: 'Dans Écarts, ajoutez un constat de type Findings, Non Conformité Majeure, Non Conformité Mineure ou Remarque. Désignez une personne ou une fonction sur un navire. Une majeure propose une semaine, une mineure un mois ; une remarque n’a pas de délai et sa clôture reste facultative. Un Findings peut recevoir un délai facultatif. Joignez les photos ou documents du constat.' },
      { title: 'Documenter le traitement', detail: 'Ouvrez Suivre le traitement pour décrire l’action et joindre des photos ou fichiers. Le responsable affecté peut proposer Traité, à vérifier ; le gestionnaire valide ensuite la clôture. Les auteurs, dates, notes et pièces restent dans l’historique. Une remarque peut être clôturée directement par un gestionnaire. Réouvrez un écart clôturé pour le modifier.' },
      { title: 'Exporter le suivi', detail: 'Exporter le PDF produit la liste des écarts du dossier, leur traitement, les photos et les pièces jointes. Exporter cet écart permet de produire le rapport d’un seul écart. Les photos sont visibles dans le rapport, les PDF joints sont repris en annexe et les autres documents restent attachés au PDF dans leur format original.' },
    ],
    reminders: ['La sélection conserve le classement annuel et les navires suivent l’ordre de la flotte.', 'Une photo est limitée à 10 Mo et un document à 25 Mo ; ajoutez jusqu’à 10 fichiers à la fois.', 'Les pièces jointes et les traitements enregistrés sont conservés. Une pièce indisponible bloque le rapport complet pour éviter un export incomplet.'],
  };
}

const REGULATORY_LIBRARY_ACCESS = 'Marin et Capitaine consultent les textes, les dernières revues et leur historique. Administration, Direction et Armement peuvent ajouter ou modifier les liens et enregistrer les revues de leur société. Seuls les administrateurs peuvent supprimer un lien dans Administration → Liens réglementaires. Le lien disparaît de la bibliothèque et du carnet de veille pour toute la société. SeaPilot conserve les revues précédentes sans les afficher. La bibliothèque et chaque rubrique doivent être autorisées pour votre compte.';

const REGULATORY_FAVORITES_STEP = {
  title: 'Personnaliser Mes favoris',
  detail: 'Choisir mes favoris affiche tous les liens de la rubrique. Cliquez sur l’étoile d’un texte dans cette liste ou dans le Carnet de veille pour l’ajouter ou le retirer. Chaque choix est enregistré immédiatement pour votre compte, y compris si vous êtes Marin ou Capitaine. Mes favoris présente vos liens sur de petites cartes verticales avec une icône liée au titre. Cliquez sur l’étoile d’une carte pour retirer le favori sans modifier la bibliothèque partagée.',
};

const REGULATORY_ATTACHMENT_STEP = {
  title: 'Télécharger une pièce jointe',
  detail: 'Lorsqu’un fichier est joint, vous pouvez le télécharger depuis le Carnet de veille ou depuis Mes favoris dans la rubrique. Dans Historique, chaque revue conserve la pièce jointe disponible au moment de la vérification.',
};

const REGULATORY_REFERENCE_STEP = {
  title: 'Ajouter ou modifier une référence',
  detail: 'Administration, Direction et Armement utilisent Ajouter un lien. La rubrique est présélectionnée et tous les champs sont facultatifs. Si vous indiquez une adresse, utilisez HTTPS sans identifiant ni mot de passe. Sélectionnez un fichier dans Pièce jointe si nécessaire. Sans titre, SeaPilot utilise le nom du fichier, à défaut le domaine du lien, puis « Référence sans titre ». Cliquez sur Enregistrer. Pour remplacer ou retirer le fichier, cliquez sur le crayon, modifiez la pièce jointe puis cliquez sur Enregistrer.',
};

// Notices du profil Marin. Les noms, l’ordre et les accès viennent de la navigation.
export const MANUAL_GUIDES: Partial<Record<ModuleKey, ManualGuide>> = {
  pharmacy: {
    purpose: 'Consulter et tenir à jour la pharmacie de chaque navire et son document de contrôle.',
    access: 'Administration, Direction et Armement gèrent les inventaires de leur société. Les Capitaines peuvent modifier les navires de leur périmètre Planning ; les Marins les consultent. Le module doit être autorisé pour votre profil.',
    steps: [
      { title: 'Choisir le navire', detail: 'Dans Registres → Inventaire Pharmacie, repéré par une croix verte, cliquez sur l’illustration du navire. Les navires sont classés du plus long au plus court. Une pastille orange compte ses articles à échéance sous 30 jours, une rouge ses articles périmés ou dont le stock est insuffisant. Ces pastilles couvrent les navires affichés et ne changent pas avec les filtres. Les inventaires de GOURY, SUROIT et HIRONDELLE DE LA MANCHE sont préremplis depuis les classeurs fournis.' },
      { title: 'Repérer les priorités', detail: 'Les articles sont séparés par catégorie numérotée, par exemple 1. CARDIOLOGIE. Les compteurs Périmés, Échéance ≤ 30 j, Stock insuffisant et À vérifier filtrent le tableau. Affinez la recherche par article, marque, lot ou catégorie. Cliquez sur un article pour consulter les observations et sa provenance.' },
      { title: 'Mettre à jour le stock', detail: 'Les profils habilités utilisent Ajouter un article ou le crayon. Renseignez séparément le Stock à bord et la Dotation. La dotation commune s’applique aux navires de même type. Si l’article n’a pas encore de stock saisi sur ce navire, utilisez Renseigner le stock. Une quantité vide reste à vérifier ; saisissez 0 pour un stock nul. Décochez Article présent dans l’inventaire actif pour le retirer sans perdre sa fiche.' },
      { title: 'Déposer le contrôle', detail: 'Dans Contrôle Pharmacie, déposez un PDF, JPG ou PNG de 20 Mo maximum et renseignez sa date d’échéance obligatoire. La date du contrôle est facultative. Le remplacement conserve les versions précédentes et leurs téléchargements.' },
    ],
    reminders: ['Les échéances apparaissent à J−30 dans le module, les notifications et l’accueil, et restent signalées après expiration.', 'Pour les volumes comparables, 10 unités de 10 mL couvrent une dotation de 20 unités de 5 mL. La case Hors dotation garde uniquement les alertes de péremption.', 'Les dates au mois gardent la date interne du fichier comme repère des alertes. Une date inconnue ne crée aucune échéance fictive.', 'Si un autre utilisateur a enregistré une modification, actualisez avant de reprendre votre correction.'],
  },
  workPermits: {
    purpose: 'Déclarer un évènement QHSE et suivre les permis de travaux à bord et à quai.',
    access: 'Les profils affectés accèdent aux permis de leur navire ou site. Administration et Direction voient tous les permis de leur entreprise. Seul le Capitaine affecté peut valider avec sa signature RH active.',
    steps: [
      { title: 'Localiser sur le plan 3D', detail: 'Dans QHSE → Evènements QHSE, choisissez le navire ou le quai. Sur la maquette du navire, sélectionnez un pont pour le voir en coupe. Cliquez sur le lieu de l’évènement ou des travaux. Vous pouvez aussi placer ou déplacer le repère en cliquant sur le plan dans la fiche.' },
      { title: 'Déclarer un évènement', detail: 'Choisissez Accident, Presque accident ou Situation dangereuse. Saisissez un intitulé, la date, l’heure et les faits observés. Précisez le lieu si nécessaire. Vous pouvez joindre des photos ou des vidéos de 50 Mo maximum par fichier.' },
      { title: 'Suivre une déclaration', detail: 'Ouvrez la déclaration sur l’accueil ou dans le registre. Choisissez Commentaire, Action corrective, Photo ou vidéo ou Preuve de traitement. L’historique indique la date et l’auteur de chaque ajout. Une déclaration passe de Non traité à En cours dès le premier commentaire d’Administration, Direction ou Armement.' },
      { title: 'Solder une déclaration', detail: 'Le capitaine affecté, l’Administration, la Direction ou l’Armement peuvent sélectionner Solder et confirmer. Les preuves sont facultatives. La déclaration disparaît de la carte et reste consultable dans le registre.' },
      { title: 'Préparer le permis', detail: 'Choisissez Nouveau permis. Saisissez l’heure de début et remplissez la checklist du type de travaux. Vous pouvez tracer des zones d’exclusion sur plusieurs ponts pour le même permis.' },
      { title: 'Signer et suivre', detail: 'Le Capitaine valide le permis. La frise affiche les permis ouverts, y compris pendant une pause, et déduit les pauses de la durée de travail.' },
      { title: 'Clôturer', detail: 'Complétez la checklist de fermeture puis clôturez le permis. SeaPilot enregistre l’heure de fin et conserve la fiche dans les archives.' },
    ],
    reminders: ['Une modification du périmètre signé remet le permis en attente de signature. Après la première pause, ce périmètre est verrouillé.'],
  },
  qhsePolicy: {
    purpose: 'Consulter la politique de sécurité et de protection de l’environnement et suivre les objectifs de la société par Processus.',
    access: 'Tous les profils autorisés consultent la politique, les objectifs, leur historique et leurs pièces jointes. Marin et Capitaine consultent tous les objectifs et suivis de leur société. Seuls Administration et Direction peuvent modifier la politique, les Processus, les objectifs et ajouter un suivi.',
    steps: [
      { title: 'Ouvrir la politique', detail: 'Le bloc Politique QHSE se trouve tout en haut de l’accueil. Il ouvre le module, également disponible dans le menu QHSE. Cliquez sur l’aperçu de la première page ou sur Lire la politique pour agrandir le PDF. Administration et Direction utilisent Modifier la politique pour choisir un document dans la liste recherchable des PDF publiés.' },
      { title: 'Consulter les objectifs', detail: 'Les objectifs sont regroupés par Processus. Chaque objectif affiche sa progression en pourcentage, son responsable et son échéance lorsqu’ils sont renseignés. Le filtre Processus réduit la liste ; les objectifs archivés restent accessibles.' },
      { title: 'Gérer les objectifs', detail: 'Administration et Direction ajoutent un Processus, puis un objectif avec son titre, son descriptif, son échéance facultative et son pourcentage initial. Choisissez comme responsable une personne En poste, l’équipage d’un navire ou un bureau nommé, par exemple Armement - Cherbourg. Modifier permet de corriger les informations ; archiver conserve les données et l’historique.' },
      { title: 'Enregistrer un suivi', detail: 'Administration et Direction utilisent Ajouter un suivi dans Détails et suivi sur l’objectif, saisissent le pourcentage, la date du suivi et un commentaire. Ajoutez au besoin jusqu’à 10 pièces jointes de 25 Mo chacune. L’enregistrement conserve ensemble le suivi, ses pièces et le nouveau pourcentage. L’auteur, le responsable et l’heure d’enregistrement sont conservés automatiquement.' },
      { title: 'Consulter l’historique', detail: 'Ouvrez les détails de l’objectif pour consulter les suivis précédents, leurs commentaires et leurs pièces jointes. Les PDF et images disposent d’un aperçu ; les autres formats se téléchargent. Une correction de progression s’enregistre comme un nouveau suivi ; les entrées existantes restent conservées.' },
      { title: 'Compiler le dossier PDF', detail: 'Exporter le PDF reprend la politique, tous les processus et objectifs, les archives, l’historique et les pièces jointes. Les pages PDF et images sont visibles en annexes. Les originaux, dont les fichiers bureautiques, sont intégrés au dossier PDF et identifiés dans l’inventaire. Une pièce indisponible bloque l’export pour conserver un dossier complet.' },
    ],
    reminders: ['La progression globale est la moyenne simple des objectifs actifs.', 'Les versions Word des procédures restent gérées dans Procédures QHSE ; la politique se choisit parmi les versions PDF publiées.', 'Les pièces jointes sont privées et consultables uniquement dans la société autorisée ; un suivi et ses preuves finalisés restent conservés.'],
  },
  regulatoryLibrary: {
    purpose: 'Retrouver les textes de référence et suivre la revue mensuelle de leurs mises à jour dans le carnet de veille partagé de votre société.',
    access: REGULATORY_LIBRARY_ACCESS,
    steps: [
      { title: 'Ouvrir la bibliothèque', detail: 'Cliquez sur Bibliothèque Réglementaire dans le menu principal pour afficher la vue d’ensemble. Les cartes Sécurité Maritime et Code des Transports ouvrent les rubriques. La flèche à côté du menu replie ou déplie les sous-menus sans quitter la page.' },
      { title: 'Lire le carnet de veille', detail: 'Le tableau présente chaque texte, la date de sa dernière revue, son auteur, les mises à jour constatées et son état. Recherchez un titre ou utilisez Revues à réaliser pour afficher les textes sans revue ou dont la revue doit être renouvelée.' },
      { title: 'Effectuer la revue mensuelle', detail: 'Administration, Direction et Armement utilisent Faire la revue après consultation de la source officielle. Choisissez Aucune mise à jour constatée ou Des mises à jour ont été constatées ; dans ce dernier cas, décrivez les évolutions et les articles concernés. Valider la revue enregistre automatiquement la date et l’auteur. L’échéance suivante intervient un mois calendaire après la revue.' },
      { title: 'Consulter l’historique', detail: 'Ouvrez Historique sur la ligne d’un texte pour retrouver les revues, leurs auteurs, leurs dates et les mises à jour relevées. Chaque revue conserve le titre et l’adresse du texte à cette date. Pour un lien déjà vérifié, changer son adresse impose une nouvelle revue.' },
      REGULATORY_ATTACHMENT_STEP,
      REGULATORY_REFERENCE_STEP,
    ],
    reminders: ['Un texte sans revue enregistrée affiche À revoir. Après un mois calendaire sans nouvelle revue, il affiche En retard.', 'La date d’une version du document officiel ne remplace pas la date de revue dans SeaPilot. Les mises à jour sont renseignées après vérification de la source ; elles ne sont pas détectées automatiquement.', 'Marin et Capitaine disposent de la consultation ; demandez à un responsable habilité de compléter une revue ou un lien.'],
  },
  regulatorySafety: {
    purpose: 'Consulter les références officielles de sécurité maritime et les divisions applicables, puis retrouver leur suivi de revue.',
    access: REGULATORY_LIBRARY_ACCESS,
    steps: [
      { title: 'Ouvrir Sécurité Maritime', detail: 'Dans Bibliothèque Réglementaire, choisissez Sécurité Maritime. Vous y retrouvez vos favoris et l’accès au Pôle réglementation de la sécurité maritime sur mer.gouv.fr.' },
      REGULATORY_FAVORITES_STEP,
      { title: 'Choisir une division', detail: 'Les références initiales sont Division 160 - Gestion de la Sécurité, Division 213 - Prévention de la Pollution, Division 214 - Protection des travailleurs et appareils de levage et Division 222 - Conception et Exploitation des navires de charge de jauge brute inférieure à 500.' },
      { title: 'Lire un PDF ou ouvrir la source officielle', detail: 'Dans Mes favoris, cliquez sur Lire le PDF. Dans le Carnet de veille, cliquez sur Lire le PDF dans SeaPilot, même si le texte ne figure pas dans vos favoris. Utilisez Précédente et Suivante pour changer de page. Si le chargement échoue, cliquez sur Réessayer ou sur Ouvrir le PDF pour consulter la source dans un nouvel onglet. Ouvrir le site officiel donne accès au Pôle réglementation du ministère.' },
      REGULATORY_ATTACHMENT_STEP,
      { title: 'Consulter le suivi de la rubrique', detail: 'Le Carnet de veille reprend les dernières revues et les mises à jour constatées pour chaque texte. Administration, Direction et Armement réalisent les revues.' },
      REGULATORY_REFERENCE_STEP,
    ],
    reminders: ['Vérifiez les versions disponibles sur la source officielle avant de valider une revue.', 'Une alerte apparaît après un mois calendaire sans revue ; consulter un PDF ne valide pas la revue.', 'Les accès externes dépendent de la disponibilité du site officiel.'],
  },
  regulatoryTransport: {
    purpose: 'Ouvrir la référence Code des Transports sur Légifrance et consulter les revues et les mises à jour relevées.',
    access: REGULATORY_LIBRARY_ACCESS,
    steps: [
      { title: 'Ouvrir Code des Transports', detail: 'Dans Bibliothèque Réglementaire, choisissez Code des Transports. Le bouton Ouvrir le site officiel ouvre la référence Légifrance dans un nouvel onglet.' },
      REGULATORY_FAVORITES_STEP,
      REGULATORY_ATTACHMENT_STEP,
      { title: 'Consulter Légifrance', detail: 'Légifrance bloque son affichage intégré. Consultez le texte sur le site officiel et suivez sa vérification d’accès si elle apparaît. Le carnet de veille SeaPilot reste disponible pour suivre les vérifications du texte.' },
      { title: 'Lire les revues et les mises à jour', detail: 'Le Carnet de veille présente le suivi mensuel de chaque texte. Consultez la Dernière revue, les Mises à jour et l’État du texte. Administration, Direction et Armement utilisent Faire la revue après consultation de Légifrance, décrivent les évolutions constatées si nécessaire, puis choisissent Valider la revue.' },
      REGULATORY_REFERENCE_STEP,
    ],
    reminders: ['L’ouverture de Légifrance ne valide pas automatiquement une revue.', 'Un texte sans revue est À revoir ; après un mois calendaire sans nouvelle revue, l’alerte En retard apparaît.', 'Marin et Capitaine consultent les références et l’historique ; la saisie des liens et des revues est réservée aux responsables habilités.'],
  },
  ovid: documentaryAuditGuide('OVID'),
  ecmid: documentaryAuditGuide('eCMID'),
  externalIsmAudits: documentaryAuditGuide('Audit ISM Externe'),
  internalAudits: {
    purpose: 'Planifier les audits ISM internes annuels, conserver leurs réponses notées et suivre le traitement des non conformités et des remarques.',
    access: 'Administration, Direction et Armement peuvent planifier les audits, adapter les grilles, saisir les réponses et émettre les écarts. Marin et Capitaine consultent les audits de leur périmètre et peuvent traiter les écarts affectés à leur personne ou à une fonction qu’ils exercent sur le navire désigné. La clôture est réservée aux responsables habilités après vérification du traitement.',
    steps: [
      { title: 'Ouvrir le module et choisir un audit', detail: 'Dans le menu Audits, choisissez Audit ISM Interne. Les onglets Planning, Grilles, Grille d’audit, Synthèse et Graphique donnent accès aux étapes du suivi. Dans les trois derniers onglets, choisissez le site, le navire et l’année avec Audit sélectionné.' },
      { title: 'Planifier la campagne annuelle', detail: 'Les responsables utilisent Planning pour Armement - CHERBOURG, Yard - LE HAVRE, GOURY, LE ROZEL, LANDEMER, SUROIT, KROKDUR et HIRONDELLE DE LA MANCHE. Choisissez l’année, définissez la date anniversaire de référence et cliquez sur Planifier. La périodicité est de 1 an, avec une fenêtre de ± 3 mois calendaires autour de la date anniversaire. Choisissez la grille de référence, la date planifiée dans cette fenêtre et l’auditeur. Un seul audit est prévu par site et par année. La date planifiée peut être ajustée tant que l’audit reste planifié ; ce déplacement ne change pas la référence annuelle.' },
      { title: 'Adapter une grille au navire', detail: 'Dans Grilles, la grille BBTM issue du fichier de référence comporte 61 questions, avec un barème initial de 3 points par question. Les responsables peuvent créer une grille personnalisée, par exemple Grille LE ROZEL, en copiant une grille existante et en choisissant le navire. Ajoutez, modifiez ou supprimez des lignes ; renseignez le chapitre, la référence, la question, le barème, les éléments à vérifier et la fonction RH chargée de la ligne, puis enregistrez. Supprimer la grille la retire des modèles disponibles après confirmation ; les audits déjà créés conservent leur copie. Vous pouvez télécharger le PDF vierge du modèle avant de planifier un audit et le trier par fonction RH.' },
      { title: 'Renseigner et enregistrer les réponses', detail: 'Dans Grille d’audit, Conforme vaut le maximum du barème, Incomplet sa moitié et Non Conforme zéro point. N/A retire entièrement le barème de la question du calcul. Pour partager une réponse, ouvrez Réponse commune sur sa ligne et sélectionnez les autres références. Les lignes liées partagent la réponse, l’observation et les photos. Chacune garde son barème et ses écarts. Ajoutez les preuves dans la colonne Photo pour les retrouver également dans les écarts liés, puis cliquez sur Enregistrer les réponses. Pendant la préparation, utilisez Modifier la question pour adapter la copie d’audit. Une ligne liée à un écart doit être conservée. Enregistrez ou annulez vos modifications avant de changer d’audit, de grille ou d’onglet.' },
      { title: 'Émettre et affecter un écart', detail: 'Depuis une ligne, les responsables utilisent Émettre un écart. Choisissez Non conformité majeure, Non conformité mineure ou Remarque, décrivez le constat et désignez le responsable de traitement. Le délai de traitement proposé est de 1 semaine pour une majeure et de 1 mois calendaire pour une mineure ; il est modifiable en jours, semaines ou mois. L’échéance est calculée depuis la date de création de l’écart. Une remarque n’a pas de délai et sa clôture est facultative. Vous pouvez joindre des photos du constat, au format JPEG, PNG ou WebP, jusqu’à 10 Mo par photo. L’affectation peut viser une personne ou une fonction sur un navire, par exemple Capitaines LE ROZEL, Chefs Mécaniciens LE ROZEL ou Équipage LE ROZEL. Plusieurs écarts peuvent être émis pour la même ligne. La réponse Non Conforme et l’émission d’un écart sont deux actions distinctes : utilisez ce bouton pour créer le suivi.' },
      { title: 'Suivre le traitement dans la synthèse', detail: 'Synthèse compile toutes les non conformités majeures, mineures et remarques de l’audit sélectionné, avec le responsable, l’échéance éventuelle, le statut et les photos du constat. Les responsables habilités et la personne ou la fonction affectée ouvrent Suivre le traitement, décrivent l’action menée et ses preuves, puis enregistrent le traitement. Des photos peuvent être jointes au traitement et à la clôture. L’écart peut passer de Ouvert à En traitement, puis Traité · à valider. Le responsable habilité vérifie le traitement avant de le passer à Clôturé. Aucune date de clôture n’est demandée : l’action est horodatée automatiquement. Chaque enregistrement reste dans l’historique avec son auteur et sa date, ainsi que ses photos. Les remarques peuvent rester ouvertes sans retard ni obligation de clôture.' },
      { title: 'Finaliser et conserver l’audit', detail: 'La date de réalisation est renseignée automatiquement au démarrage. Désignez les participants dans la liste RH, renseignez l’auditeur et toutes les réponses, puis utilisez Finaliser l’audit et Confirmer la réalisation. Le serveur conserve les noms, prénoms et signatures de profil disponibles des participants et ajoute les personnes qui contribuent réellement à l’audit ou au traitement de ses écarts. Une signature de profil n’est pas une attestation de signature de l’audit. Les questions, fonctions RH, barèmes, réponses et observations sont figés et conservés dans la grille d’audit. Les écarts restent suivis après la réalisation et leurs nouveaux contributeurs apparaissent aussi sur le rapport.' },
      { title: 'Comparer les scores avec l’année précédente', detail: 'Après la réalisation, Graphique présente un radar des scores par chapitre avec l’audit réalisé du même site ou navire en année N−1, accompagné des scores et de leur évolution en points de pourcentage. Les N/A restent exclus du calcul de chaque audit. Si aucun audit réalisé n’existe pour cette année précédente, le graphique le signale et laisse le score précédent absent.' },
      { title: 'Imprimer la grille', detail: 'Enregistrez les modifications puis choisissez Imprimer la grille pour ouvrir le PDF de la grille seule. Il reprend les questions, les éléments à vérifier, les réponses, les observations, les photos de la grille et les points. Utilisez la commande d’impression du lecteur PDF.' },
      { title: 'Exporter le rapport', detail: 'Enregistrez vos modifications, puis choisissez le format PDF et cochez au moins une section : Grille d’audit, Synthèse ou Graphique. Vous pouvez trier la grille par fonction RH ; les lignes sans fonction apparaissent à la fin. La liste des participants suit cet ordre dans la grille et le PDF : capitaines, chefs mécaniciens, lieutenants, maîtres d’équipage, maîtres machine, puis autres fonctions. L’auditeur figure dans son champ dédié. Le PDF reprend les noms, prénoms et signatures de profil des participants. Une signature absente est signalée. Le PDF de la grille est également disponible avant que toutes les réponses soient complétées ; un audit non finalisé porte la mention Brouillon. Le classeur Excel garde ses trois onglets et son graphique annuel. Une preuve ou une signature enregistrée indisponible bloque l’export concerné et invite à réessayer.' },
    ],
    reminders: ['La date anniversaire annuelle reste la référence de la fenêtre, même si la date planifiée change.', 'Modifier une grille de référence ne remplace pas les questions et les réponses déjà copiées dans un audit.', 'Un barème personnalisé remplace les 3 points initiaux de la ligne concernée. Si toutes les questions sont N/A, aucun pourcentage de conformité n’est calculé.', 'Un écart doit toujours avoir un responsable de traitement. Vérifiez les non conformités en retard dans Synthèse ; les remarques n’ont aucune échéance.', 'La finalisation fige la grille ; elle ne clôture pas automatiquement les écarts.'],
  },
  clientAudits: documentaryAuditGuide('Audit Client', true),
  lsa: {
    purpose: 'Retrouver les équipements de sauvetage et leurs documents dans le Registre LSA.',
    access: 'Administration, Direction, Armement, Capitaine et Marin peuvent ajouter, mettre à jour, modifier et supprimer les fiches de leurs navires autorisés. Les actions sont désactivées sur les navires historiques accessibles uniquement en consultation.',
    steps: [
      { title: 'Choisir un navire', detail: 'Dans Registres → Registre LSA, sélectionnez la carte du navire comme dans le Registre des Remorques. Sur chaque navire, la pastille orange compte les matériels à échéance sous 30 jours, la rouge les matériels dont l’échéance est dépassée. Les pastilles restent indépendantes du navire sélectionné, de la recherche et des filtres.' },
      { title: 'Filtrer l’inventaire', detail: 'Choisissez Gilets de Sauvetage, GMDSS, Navigation, Pyrotechnie ou Survie. La recherche porte aussi sur la marque, le modèle et le numéro de série.' },
      { title: 'Mettre à jour une échéance', detail: 'Sur la fiche, cliquez sur Mettre à jour. La fenêtre propose la date du jour plus un an ; modifiez-la si nécessaire, puis enregistrez. Seule la date d’échéance est mise à jour.' },
      { title: 'Modifier ou supprimer un matériel', detail: 'Le crayon ouvre la fiche complète. La corbeille demande confirmation avant de retirer le matériel de l’inventaire ; ses documents et son historique sont conservés.' },
      { title: 'Consulter les documents', detail: 'Ouvrez Documents de contrôle, puis filtrez par année. Téléchargez les fichiers avec la flèche. Détails et historique conserve les notes et les événements de renouvellement de chaque fiche.' },
    ],
    reminders: ['Les quatre catégories ont quitté Certificats flotte après vérification de leur copie.', 'Les désignations sont classées par type et par ordre alphabétique. Le numéro est automatique pour chaque désignation et chaque navire.', 'Administration et Capitaine peuvent adapter l’arborescence depuis Gérer les désignations. Les éléments archivés restent conservés sur les fiches.', 'L’alarme se déclenche à J−90 de la date d’échéance. Les documents en attente de validation gardent leur statut. Une échéance absente reste à renseigner.'],
  },
  emergencyExercises: {
    purpose: 'Consulter les exercices d’urgence issus des Daily Progress Reports et télécharger le carnet annuel individuel.',
    access: 'Administration, Direction et Armement voient tous les marins, avec En poste sélectionné par défaut. Un Capitaine voit sa bordée ; un Marin consulte uniquement ses propres données.',
    steps: [
      { title: 'Choisir le périmètre', detail: 'Dans Registres, ouvrez Registre des Exercices. La vue Flotte est sélectionnée par défaut. Cliquez sur l’icône d’un navire pour restreindre le graphique et le tableau à ce navire, puis choisissez l’année.' },
      { title: 'Choisir le marin', detail: 'Sélectionnez le collaborateur dont vous souhaitez consulter le carnet. Administration, Direction et Armement peuvent aussi afficher les anciens marins ou tous les marins. Pour le profil Marin, le collaborateur est automatiquement votre propre fiche.' },
      { title: 'Exporter le carnet', detail: 'Après sélection d’un marin, cliquez sur Exporter le PDF. Le document reprend le graphique, le tableau mensuel, l’année et le périmètre navire sélectionnés. Pour le carnet complet, sélectionnez Flotte. Le nom reste Exercices-Urgence-Prénom-NOM-Année.pdf.' },
    ],
    reminders: ['Seuls les DPR soumis ou validés, non supprimés, sont comptabilisés.', 'La vue collective compte chaque exercice une fois par DPR, sans additionner les participations de chaque marin.', 'Si votre fiche personnelle n’est pas liée à votre compte, contactez l’armement.'],
  },
  chemicals: {
    purpose: 'Tenir l’inventaire des produits chimiques par navire et retrouver leurs fiches de données de sécurité.',
    access: 'Tous les profils, y compris Marin et Capitaine, peuvent consulter, ajouter, modifier et supprimer les produits de leur société, joindre leurs documents et exporter un inventaire.',
    steps: [
      { title: 'Choisir le navire', detail: 'Dans Registres, ouvrez Produits Chimiques. Cliquez sur l’illustration d’un navire pour filtrer son inventaire ou sur Flotte pour consulter tous les navires. La recherche retrouve un produit, une variante ou un usage.' },
      { title: 'Renseigner un produit', detail: 'Cliquez sur Ajouter un produit ou sur le crayon d’une ligne. Indiquez le navire, la marque, le type, la variante, le stock en litres et les conditions de stockage. Sélectionnez les pictogrammes de la FDS et complétez les dangers, les conseils de prudence et les EPI, puis enregistrez.' },
      { title: 'Consulter et joindre une FDS', detail: 'Cliquez sur le nom du produit pour lire toutes ses consignes. Dans FDS et pièces jointes, choisissez le type de document et ajoutez vos fichiers, jusqu’à 20 Mo chacun. Les fichiers sont classés dans Google Drive, sous SeaPilot / Produits Chimiques / navire / produit. Cliquez sur un nom de fichier pour le télécharger.' },
      { title: 'Exporter le PDF BBTM', detail: 'Choisissez Exporter en PDF, sélectionnez le navire et cochez Inclure les pièces jointes si nécessaire. L’export comprend tout l’inventaire de ce navire même lorsqu’une recherche est active. Les PDF et images sont ajoutés en annexe ; les autres fichiers sont inclus dans le panneau des pièces jointes du lecteur PDF.' },
      { title: 'Retirer un élément', detail: 'Utilisez la corbeille et confirmez la suppression du produit ou de sa pièce jointe. Le produit supprimé disparaît de l’inventaire et des exports. Les fichiers originaux restent sur Google Drive.' },
    ],
    reminders: ['L’ajout, le téléchargement et les exports avec pièces jointes nécessitent un PC Windows avec Google Drive synchronisé et le lanceur SeaPilot 2.2. Installez-le depuis Administration → Documents et Google Drive ; la racine existante est conservée.', 'Si un document a changé sur Drive, ajoutez sa nouvelle version dans SeaPilot.', 'Un stock vide signifie « À renseigner » ; saisissez 0 lorsque le stock est réellement nul.', 'Les informations du registre doivent correspondre à la FDS et à l’étiquette du produit.', 'Si un autre utilisateur a modifié le produit entre-temps, actualisez avant de reprendre votre correction.'],
  },
  usefulLinks: {
    purpose: 'Retrouver les portails, les outils et les réunions utiles à votre activité dans le répertoire partagé de votre société.',
    access: 'L’accès est activé par profil dans Administration. Marin, Capitaine et Armement consultent le répertoire ; Administration et Direction peuvent gérer les liens et les catégories.',
    steps: [
      { title: 'Ouvrir le répertoire', detail: 'Dans le menu Accueil, choisissez Liens utiles. Les sites sont présentés par titre et par catégorie avec leur icône.' },
      { title: 'Retrouver un lien', detail: 'Saisissez un titre ou une catégorie dans la recherche, ou choisissez une catégorie. Tous les liens permet de retirer le filtre de catégorie.' },
      { title: 'Ouvrir le site', detail: 'Cliquez sur la carte du lien. Le portail s’ouvre dans un nouvel onglet ; identifiez-vous sur ce site s’il le demande.' },
      { title: 'Faire mettre à jour le répertoire', detail: 'Demandez à Administration ou Direction d’ajouter, de renommer ou de supprimer un lien. Les responsables utilisent Ajouter un lien, les boutons de modification des cartes et Catégories. Supprimer une catégorie conserve ses liens dans Sans catégorie.' },
    ],
    reminders: ['L’accès à Liens utiles ne donne pas automatiquement les droits de connexion aux sites externes.', 'Si un lien ne fonctionne plus, signalez-le à un responsable du répertoire.'],
  },
  home: {
    purpose: 'Retrouver vos informations utiles et les actions à traiter dès votre connexion.',
    access: 'Les informations affichées dépendent de votre profil et de votre périmètre personnel.',
    steps: [
      { title: 'Prendre connaissance de votre accueil', detail: 'Consultez les informations et les échéances proposées. Ouvrez les éléments disponibles pour accéder à leur module.' },
      { title: 'Choisir le menu par défaut', detail: 'Cliquez sur votre nom ou votre avatar en haut à droite. Sous « Menu par défaut », choisissez « Tout déplier », « Rubriques seules » ou « Icônes seules sur ordinateur ». Votre compte conserve ce choix. Vous pouvez ensuite ouvrir une rubrique ou réduire la barre sans changer ce réglage. Sur téléphone, le menu reste fermé jusqu’à ce que vous ouvriez la navigation.' },
      { title: 'Consulter la cloche', detail: 'En haut à droite, la cloche regroupe notamment les notes de service à signer, les échéances de vos documents RH et les notifications qui vous concernent.' },
      { title: 'Ouvrir votre messagerie', detail: 'L’enveloppe à droite de la cloche ouvre Gmail pour votre adresse de connexion dans une nouvelle fenêtre. Google peut vous demander de connecter ce compte.' },
      { title: 'Ouvrir un module', detail: 'Utilisez le menu de gauche. Sur téléphone, ouvrez-le avec le bouton de navigation. En haut à droite, le point d’interrogation ouvre ce manuel. Seuls les administrateurs autorisés voient l’engrenage « Administration », juste à gauche de leur profil.' },
    ],
    reminders: ['Un menu absent peut dépendre des droits de votre compte. Contactez l’administrateur si un accès nécessaire manque.', 'Une notification ouvre l’élément concerné ; consultez la notice du module pour savoir comment le traiter.'],
  },
  kpi: {
    purpose: 'Consulter les indicateurs et les rapports QHSE pour suivre l’activité et la sécurité.',
    access: 'Les résultats sont calculés sur les données auxquelles votre compte a accès.',
    steps: [
      { title: 'Choisir le périmètre', detail: 'Sélectionnez les années, les navires et les projets disponibles dans les filtres.' },
      { title: 'Lire les indicateurs', detail: 'Consultez les valeurs et les graphiques. Ouvrez les définitions proposées pour comprendre ce qui est mesuré.' },
      { title: 'Vérifier la maturité', detail: 'La jauge avance dans le niveau en cours. Trois objectifs réalisés sur cinq placent l’aiguille à 60 % du secteur. Ouvrez Maturité pour consulter les niveaux validés et la matrice complète, classée par premier niveau visé.' },
      { title: 'Suivre les tâches par niveau', detail: 'Dépliez la carte d’un processus. Les tâches sont classées au premier niveau visé, dans l’ordre de la matrice. La teinte du fond reprend la couleur du niveau sur la jauge. Le pourcentage indique l’avancement de la tâche.' },
      { title: 'Masquer les tâches terminées', detail: 'Cochez Masquer les tâches à 100 % au-dessus des cartes ou dans la matrice. La sélection s’applique aux PDF et conserve les tâches sans mesure. Décochez la case pour tout revoir. Les scores et les jauges utilisent toujours la campagne complète.' },
      { title: 'Filtrer par pilotes', detail: 'Ouvrez Pilotes à côté de Projets ou dans la matrice. Cochez un ou plusieurs pilotes pour voir leurs tâches dans les cartes et les PDF. Une tâche partagée apparaît une seule fois par processus. Choisissez Tous les pilotes pour effacer la sélection.' },
      { title: 'Valider les niveaux', detail: 'Dans la campagne en cours, cochez Réalisé pour chaque niveau visé. La dernière coche porte la tâche à 100 %. Enregistrez pour confirmer. À l’inverse, saisir 100 % coche les niveaux visés. Une baisse ultérieure de l’avancement conserve les cases déjà validées.' },
      { title: 'Exporter les tâches', detail: 'Sur la carte, cliquez sur Suivi et PDF ou ouvrez Maturité puis Matrice. Combinez les filtres de processus, de pilote et de recherche. PDF par processus réunit tous les pilotes sur une seule ligne par tâche. PDF par pilote présente la tâche sur la fiche de chacun de ses pilotes. Les deux rapports conservent le classement par niveau.' },
      { title: 'Piloter les objectifs', detail: 'Choisissez Modifier la tâche sur une carte ou le crayon dans la matrice. Renseignez l’axe, les niveaux et l’échéance. Après le premier indicateur, cliquez sur Ajouter un indicateur pour en associer d’autres. La croix retire uniquement le lien choisi. Dans Choisir les pilotes, cochez les collaborateurs, groupes ou bureaux. Le premier pilote est responsable principal. Ajouter un suivi permet de dater et commenter la progression. Enregistrer valide toute la fiche.' },
      { title: 'Consulter les rapports', detail: 'Ouvrez le rapport souhaité dans le catalogue, puis vérifiez son périmètre et sa période avant de l’utiliser.' },
    ],
    reminders: ['Un résultat vide peut provenir des filtres ou de l’absence de données accessibles.', 'Actualisez après une mise à jour des données sources.'],
  },
  certificates: {
    purpose: 'Consulter les fiches de la flotte, les documents de chaque navire et leurs échéances.',
    access: 'Le Marin consulte les documents disponibles. Les commandes dépendent des droits sur le référentiel et les documents. L’administration gère les fiches des navires.',
    steps: [
      { title: 'Choisir un actif', detail: 'Sélectionnez la catégorie Navires, Bureaux ou Quais, puis recherchez l’actif souhaité.' },
      { title: 'Consulter la fiche', detail: 'Utilisez Fiche navire pour afficher la photo, les caractéristiques et les informations disponibles.' },
      { title: 'Conditions météo limites', detail: 'Dans chaque fiche Navire, ouvrez Conditions météo limites pour consulter sa matrice de hauteur significative de houle Hs et de période. L’administration peut la définir dans Modifier, choisir le niveau de chaque cellule et ajuster les intervalles. Appliquez les intervalles modifiés, puis utilisez Enregistrer dans la fiche du navire. Le modèle fourni pour GOURY est réservé à ce navire ; les autres matrices commencent sans niveau présumé. Sur petit écran, choisissez la tranche de période pour voir ses cellules Hs. Le Passage Plan d’Opération en Mer reprend automatiquement cette configuration pour évaluer les prévisions de chaque waypoint.' },
      { title: 'Consulter les informations du navire', detail: 'Pour un navire, consultez sa décision d’effectif et utilisez Éditer brochure si vous avez besoin de la brochure PDF.' },
      { title: 'Rechercher un certificat', detail: 'Dans le Calendrier des Visites, la vue Toute la flotte indique le nombre de documents déjà échus au mois de leur échéance. Cliquez sur le calendrier pour afficher les échéances par navire, y compris les échéances à venir, avec leurs pictogrammes. Cliquez ensuite sur un repère pour ouvrir le document, ou choisissez un navire pour filtrer sa bibliothèque.' },
      { title: 'Lire la fiche', detail: 'La carte Documents s’ouvre repliée. Dépliez le navire puis la catégorie. Seules les catégories qui contiennent des documents sont visibles. Cliquez sur le nom du document pour ouvrir son aperçu et déplier ses prescriptions dans la même carte. Un second clic les replie. La case à gauche du nom sélectionne le document pour le téléchargement. Cliquez sur une prescription pour consulter son traitement.' },
      { title: 'Consulter les visites et télécharger', detail: 'Le bouton Exporter PNG enregistre la vue affichée. La synthèse montre les nombres par mois. Dans le détail par navire, chaque pictogramme porte le nom du document sans extension de fichier. Utilisez Télécharger le document pour récupérer le fichier original.' },
    ],
    reminders: ['La brochure PDF reprend les informations enregistrées dans la fiche du navire.', 'Vérifiez le navire, la date d’expiration et la version du document.', 'Signalez un certificat manquant ou périmé à la personne chargée de son renouvellement.'],
  },
  procedures: {
    purpose: 'Lire les procédures QHSE approuvées et publiées pour préparer votre intervention.',
    access: 'Le Marin consulte uniquement les versions PDF approuvées et publiées. Les fichiers de travail restent réservés aux responsables.',
    steps: [
      { title: 'Trouver la procédure', detail: 'Recherchez par nom, numéro ou thème. Vous pouvez aussi filtrer par projet et par navire. Le filtre Navire inclut les procédures de ce navire et celles sans navire, communes à la flotte.' },
      { title: 'Parcourir la bibliothèque', detail: 'Développez le chapitre de classement, puis sélectionnez la procédure souhaitée.' },
      { title: 'Lire la version publiée', detail: 'Ouvrez le PDF disponible et vérifiez son titre ainsi que sa version avant d’appliquer les consignes.' },
      { title: 'Générer une liste', detail: 'Cliquez sur Générer une liste des documents, choisissez le navire et le statut, puis cochez les procédures à inclure. Tous les statuts est sélectionné par défaut. Tout sélectionner et Tout désélectionner portent sur les documents affichés. Le PDF A4 portrait regroupe les documents par chapitre ISM, sans statut ni navire. La mise en page vise une seule page selon la longueur de la sélection.' },
    ],
    reminders: ['Si la procédure attendue n’apparaît pas, vérifiez les filtres puis contactez le responsable QHSE.', 'Une ancienne copie conservée sur votre poste peut avoir été remplacée par une nouvelle publication.'],
  },
  serviceNotes: {
    purpose: 'Lire les notes de service qui vous sont adressées et confirmer leur lecture par votre signature.',
    access: 'Vous signez les notes dont vous êtes destinataire avec la signature active de votre profil RH.',
    steps: [
      { title: 'Ouvrir la note', detail: 'Sélectionnez une note dans le module ou utilisez le raccourci de la cloche.' },
      { title: 'Lire le contenu et les pièces jointes', detail: 'Parcourez la note et ses annexes. Les options de téléchargement permettent de conserver les documents proposés.' },
      { title: 'Confirmer puis signer', detail: 'Cochez « J’ai lu la note et ses pièces jointes. », puis cliquez sur Signer la note. Si aucune signature active n’est disponible, ouvrez votre profil RH pour la renseigner.' },
      { title: 'Vérifier la confirmation', detail: 'Le message Lecture confirmée indique que votre signature figure sur le registre commun.' },
    ],
    reminders: ['La signature confirme votre lecture : lisez aussi les pièces jointes avant de signer.', 'La création et la diffusion des notes sont réservées aux responsables habilités.'],
  },
  actionPlan: {
    purpose: 'Déclarer une situation, suivre les actions qui vous concernent et renseigner leur traitement.',
    access: 'Les fiches visibles et les boutons de traitement dépendent de votre affectation et des règles de confidentialité.',
    steps: [
      { title: 'Retrouver une fiche', detail: 'Utilisez les filtres de la liste ou ouvrez la fiche depuis une notification.' },
      { title: 'Créer un signalement', detail: 'Utilisez l’action de création, choisissez le type de fiche et renseignez les champs obligatoires, le contexte et les pièces utiles avant d’enregistrer.' },
      { title: 'Traiter une action affectée', detail: 'Ouvrez la fiche, lisez les mesures attendues, puis renseignez le traitement et les justificatifs demandés lorsque le bouton correspondant est disponible.' },
      { title: 'Suivre la clôture', detail: 'Demandez la clôture lorsque le traitement est terminé, puis consultez le statut et les éventuels retours de contre-validation.' },
    ],
    reminders: ['Une demande de clôture peut nécessiter une contre-validation.', 'Les rapports confidentiels ont un périmètre restreint. Les fonctions de gestion globale ne sont pas ouvertes au Marin.'],
  },
  qhse: {
    purpose: 'Consulter la bibliothèque documentaire QHSE historique lorsqu’elle est accessible à votre compte.',
    access: 'Cet écran peut être accessible par un lien direct sans apparaître dans le menu principal.',
    steps: [
      { title: 'Rechercher un document', detail: 'Utilisez les filtres disponibles pour retrouver le document dans la bibliothèque.' },
      { title: 'Vérifier les informations', detail: 'Contrôlez le titre, le classement et les dates renseignées avant d’ouvrir le fichier proposé.' },
    ],
    reminders: ['Pour les procédures approuvées et diffusées, utilisez en priorité Procédures QHSE.'],
  },
  portCalls: {
    purpose: 'Préparer un mail de demande d’escale à partir du planning, avec la crew list et les certificats du navire.',
    access: 'Ouvrez Opérations → Demande d’escale. Les projets, les équipages et les certificats affichés dépendent des droits de votre compte.',
    steps: [
      { title: 'Renseigner l’escale', detail: 'Cliquez sur Nouvelle demande et choisissez un projet sur les cinq jours affichés. Vérifiez le navire, le port et le quai. Vous pouvez choisir un autre port dans le répertoire et préciser un quai. Saisissez les heures locales de Paris. Si le départ reste à confirmer, cochez Date de départ de l’escale non définie. Renseignez la longueur totale du convoi en mètres à une décimale si elle est connue.' },
      { title: 'Préparer les pièces jointes', detail: 'Cochez les services portuaires et l’avitaillement souhaités. La crew list correspond à votre bordée à la date d’arrivée. Une bordée seule est présélectionnée. Si plusieurs bordées sont proposées et que vous n’en faites pas partie, choisissez-en une à l’aide du nom du capitaine. Vérifiez les documents puis utilisez Télécharger toutes les pièces pour récupérer les fichiers séparément.' },
      { title: 'Préparer le mail', detail: 'Complétez ou corrigez les éléments signalés en rouge avant de générer l’aperçu. Vérifiez les rubriques Documentation et Navire ou Convoi, puis le titre de la signature qui reprend le capitaine de la bordée choisie et le nom du navire. Si le capitaine est inconnu, le titre affiche le nom du navire seul. Les coordonnées proviennent de Navires ou, si les deux champs sont vides, du capitaine de la bordée. Copiez le mail ou cliquez sur Ouvrir dans Gmail pour préparer le message avec ses pièces jointes. Si la fenêtre de rédaction ne s’ouvre pas, utilisez le lien proposé par SeaPilot vers la rédaction ou vers le dossier Brouillons. Renseignez le destinataire, relisez et envoyez le mail dans Gmail.' },
    ],
    reminders: ['La demande est préparée à l’écran et le brouillon est conservé dans Gmail. Les coordonnées du navire se modifient dans Navires.'],
  },
  seaOperations: {
    purpose: 'Préparer une opération en mer et conserver la décision GO ou NO GO du Capitaine selon le formulaire OPE-FOR-10-C.',
    access: 'Le module est accessible à tous les profils dans Opérations. Les droits de modification dépendent du dossier. La signature est réservée au compte réel du Capitaine affecté au navire, selon les autorisations contrôlées par le serveur.',
    steps: [
      { title: 'Préparer la mission', detail: 'Dans Opérations, ouvrez Opération en Mer puis Nouvelle opération. La fiche s’ouvre dans une fenêtre avec les étapes à gauche, la saisie au centre, l’aperçu en direct et la complétude à droite. Choisissez la date et le projet du planning. Si plusieurs projets sont prévus le même jour, sélectionnez la mission et le navire concernés : le client, ses coordonnées, la description, les ports et le Capitaine sont actualisés automatiquement. La fonction temporaire du planning prime sur la fonction RH. Complétez les informations manquantes, les personnes à embarquer et la DAPAQ dans le formulaire compact. Documents du projet permet de consulter les pièces opérationnelles du projet sélectionné ; les catégories Offre commerciale et Facturation et leurs sous-catégories sont exclues. Enregistrer le brouillon conserve une préparation incomplète. Sur petit écran, utilisez Saisie ou Aperçu et complétude pour changer de volet.' },
      { title: 'Vérifier les conditions avant appareillage', detail: 'Les nouvelles fiches proposent Non par défaut pour Remorquage, Chargement de marchandise, Navire de support de plongeur et Approvisionnement / Avitaillement. Activez chaque rubrique concernée sur Oui pour afficher ses contrôles. Les autres contrôles proposent Oui par défaut : vérifiez chaque réponse et basculez sur Non si nécessaire. Les anciens brouillons conservent leurs réponses, y compris celles restant à vérifier. Les questions s’affichent intégralement. Justifiez les réponses qui le demandent. La décision et l’attestation finale restent à confirmer séparément.' },
      { title: 'Renseigner le Passage Plan', detail: 'Utilisez Ajouter un point de passage. Chaque ligne est identifiée par Waypoint et regroupe description, latitude, longitude, UKC, ETA date et heure de Paris, trafic dense, contacts VHF et prévisions météo, sans défilement horizontal. À chaque entrée dans l’étape Passage Plan, la date et l’heure de l’ETD du navire sont reprises dans l’ETA du waypoint 1 lorsque l’ETD est renseignée. Le tirant d’eau de référence est repris de Navires ; une mesure inconnue reste vide. Les contacts VHF proches des points et segments sont proposés avec leurs sources, sans déduire une limite SAR ou une portée radio. La météo Météo-France propose le vent moyen à 10 m et la houle significative Hs à l’ETA, avec le réseau, l’heure du modèle en UTC et la maille ; les échéances hors horizon et les mailles terrestres restent indisponibles. Aucun abonnement météo n’est nécessaire avec cette source publique. Enregistrez le brouillon pour conserver les contacts et les prévisions affichés, avec leurs sources et horaires. La fiche signée reprend cette copie ; les anciennes fiches sans copie indiquent que les données ne sont pas enregistrées. Si le calcul automatique est indisponible, la fiche indique « UKC non vérifiée » et affiche « Profondeur requise > X m » lorsque le tirant d’eau est connu. Le Capitaine peut valider après avoir vérifié l’UKC avec les données nautiques officielles et satisfait aux contrôles de la fiche. Au besoin, utilisez le mode Manuel pour saisir l’UKC vérifiée.' },
      { title: 'Retrouver les cartes SHOM', detail: 'Les coordonnées des points déclenchent la recherche des cartes SHOM. À la fin des recherches, tous les numéros identifiés, y compris ceux des résultats repliés, sont ajoutés automatiquement aux références de la fiche, sans clic et sans doublon. Vos références manuelles sont conservées ; le séparateur devient « - », par exemple 7399 - 7398 - 7400. La recherche ne retire aucune référence déjà présente. Enregistrez le brouillon pour conserver les ajouts ; le PDF reprend le champ des cartes habituel. Sur une fiche signée ou en lecture seule, la consultation reste possible sans modifier les références. Vérifiez l’édition, les corrections des cartes et la couverture de tout le trajet.' },
      { title: 'Placer et visualiser le parcours', detail: 'Dans un brouillon modifiable, choisissez Placer les waypoints puis cliquez ou touchez la carte : chaque position ajoute une ligne avec latitude, longitude et numéro disponible. Plein écran agrandit la carte ; Quitter le plein écran ou Échap revient à la fiche sans perdre les points ni le placement en cours. Zoomez et déplacez la vue avec les commandes ou un glissement ; glisser ne crée pas de point. Le clavier et Ajouter au centre permettent aussi de placer un point. Terminer le placement revient à la consultation. La saisie manuelle reste disponible pour affiner les coordonnées et compléter UKC et description. Le calendrier et la sélection de l’heure de Paris sont directement visibles dans chaque waypoint. Si l’ETA est vide, le mois courant est affiché sans date ni heure imposée. Choisissez la date et l’heure puis Appliquer ; le calendrier reste affiché. Annuler ou Échap réinitialise la saisie locale sans modifier la valeur enregistrée. Enregistrez le brouillon pour conserver les points. Les repères suivent l’ordre des lignes et les positions invalides interrompent le tracé. L’aperçu et le PDF reprennent la carte ; le fond indicatif Natural Earth ne calcule pas de route navigable et ne remplace pas les cartes marines.' },
      { title: 'Consigner la décision', detail: 'Le Capitaine habilité choisit GO ou NO GO, décrit les risques et vérifie son identité et sa signature RH proposées automatiquement. La date du jour est proposée par défaut ; vérifiez le lieu puis confirmez la signature. La validation recherche les prévisions disponibles avant d’enregistrer la version à signer. Une prévision déjà conservée n’est pas effacée lorsque l’ETA est passée ou que la source devient indisponible. Toute réponse bloquante interdit GO. Un NO GO motivé peut être signé même si la préparation a été interrompue.' },
      { title: 'Consulter la météo après le passage', detail: 'Sur une fiche signée, les prévisions validées restent figées. Les observations officielles de bouées Météo-France et du Met Office sont recherchées automatiquement chaque jour après le passage, pendant sept jours. Actualiser les mesures enregistrées relit cette annexe sans modifier la décision. Chaque mesure affiche sa station, sa distance, l’heure observée, la source, la licence et la qualité disponible. La station doit se trouver à 50 km maximum et l’heure à 30 minutes maximum de l’ETA. Le vent peut être mesuré à une hauteur différente de 10 m ; la mer totale et la période de pic sont distinguées de la houle seule et de la période moyenne. Sans mesure proche disponible, aucune valeur réelle n’est inventée ni remplacée par une réanalyse. L’annexe apparaît également dans le PDF.' },
      { title: 'Retrouver la fiche', detail: 'Le registre permet de rechercher les opérations et de filtrer les brouillons ou décisions signées. L’administration dispose des actions Modifier et Supprimer. Modifier une fiche signée crée une nouvelle préparation à signer par le Capitaine ; Version précédente signée permet de consulter la décision conservée. Supprimer demande confirmation puis retire la fiche du registre. Les décisions signées et leurs données météo sont conservées. Exporter le PDF présente le chapitre Passage Plan en A4 paysage pour garder ses colonnes lisibles. Les autres chapitres restent en portrait. L’en-tête et le pied de page du Word OPE-FOR-10-C conservent leurs proportions ; l’impression reste disponible depuis la fiche enregistrée.' },
    ],
    reminders: ['Chaque carte météo présente Hs et la période moyenne de houle en secondes. L’indicateur de chaque waypoint utilise la matrice Hs × période du navire, reprise depuis Navires → Conditions météo limites. Les niveaux vont de Confortable à Rude, avec 12 heures max comme catégorie distincte. Sans matrice ou sans cellule définie pour la tranche concernée, aucun indicateur ne s’affiche. Une prévision manquante ne reçoit aucun niveau supposé. La matrice est conservée à la sauvegarde et ne change plus après signature ; cet indicateur ne remplit pas automatiquement la décision GO / NO GO.', 'Une réponse non renseignée ne constitue jamais une confirmation.', 'Enregistrez vos modifications avant de quitter la fiche.', 'La signature enregistre l’identité du compte autorisé et fige la décision ; vérifiez le navire et le contenu avant de signer.'],
  },
  dpr: {
    purpose: 'Consulter les DPR des navires accessibles et rédiger vos propres Daily Progress Reports.',
    access: 'Le Marin consulte les DPR des navires autorisés par ses affectations, à partir d’un mois avant l’embarquement et jusqu’à un mois après le débarquement. La modification de ses propres brouillons ou rapports rouverts et leur validation restent limitées aux 3 jours suivant leur création.',
    steps: [
      { title: 'Commencer un rapport', detail: 'Cliquez sur Saisir un DPR, puis vérifiez la date, le navire, le projet et les personnes proposés à partir du planning.' },
      { title: 'Compléter les rubriques', detail: 'Parcourez les étapes du formulaire : informations projet, informations journalières, indicateurs QHSE, escale, photos et pièces jointes. Complétez les champs requis.' },
      { title: 'Enregistrer votre travail', detail: 'Utilisez Enregistrer le brouillon pour conserver la saisie. Le message Modifications non enregistrées signale les changements restant à sauvegarder.' },
      { title: 'Valider et consulter', detail: 'Vérifiez votre rapport complet avant de le valider. DPR des navires affiche les rapports autorisés, avec vos propres rapports. Le bouton Consulter remplace Modifier quand la modification n’est plus autorisée ; consulter le DPR d’un collègue ne donne aucun droit de correction.' },
    ],
    reminders: ['Le délai de 3 jours part de la création du rapport.', 'Le profil Marin ne dispose pas de la production PDF, de l’aperçu PDF ni des exports ZIP.', 'Si le rapport est verrouillé ou hors délai, contactez votre responsable pour une correction.'],
  },
  purchaseRequests: {
    purpose: 'Suivre le traitement des achats et confirmer la réception des commandes à bord.',
    access: 'Marin et Capitaine peuvent créer une demande et suivre son traitement. Le Marin peut aussi approuver une demande en attente. Seuls les profils Administrateur, Direction et Armement peuvent refuser ou annuler une demande.',
    steps: [
      { title: 'Retrouver la demande', detail: 'Parcourez les onglets du circuit d’achat et sélectionnez la demande concernée. Vérifiez le navire, le matériel et les quantités.' },
      { title: 'Prendre en charge une demande approuvée', detail: 'Quand Prendre en charge est proposé, utilisez-le pour démarrer le traitement de la commande.' },
      { title: 'Planifier la livraison', detail: 'Dans En commande, utilisez Planifier la livraison et renseignez les informations demandées.' },
      { title: 'Confirmer la réception', detail: 'Dans À réception, vérifiez la livraison physique puis utilisez Reçu à bord.' },
      { title: 'Consulter les annulations', detail: 'Une demande peut être annulée à toute étape, même après réception. Retrouvez-la dans Annulées avec son historique et ses pièces jointes. L’annulation dans SeaPilot ne prévient pas le fournisseur.' },
    ],
    reminders: ['Les boutons dépendent du statut de la demande : une étape doit être terminée avant la suivante.', 'Ne confirmez la réception qu’après le contrôle de la livraison.'],
  },
  planning: {
    purpose: 'Consulter vos affectations et transmettre vos demandes d’absence.',
    access: 'Le Marin peut consulter la dernière version diffusée du planning de toute la flotte de sa société. Il peut faire ses propres demandes de congés, mais ne modifie pas les affectations et ne valide pas les demandes. Dans Administration → Planning, les administrateurs choisissent les profils autorisés à utiliser le bouton « Jours fériés ». Il suffit qu’un de vos profils soit autorisé.',
    steps: [
      { title: 'Choisir le navire et la période', detail: 'Votre navire d’affectation du jour est sélectionné à l’ouverture. Utilisez le filtre pour choisir un autre navire ou Tous les navires, puis les commandes de date pour consulter la période souhaitée.' },
      { title: 'Afficher les jours fériés', detail: 'Dans Flotte, Projet ou Équipages, cliquez sur « Jours fériés » pour afficher ou masquer les jours fériés. Ils sont masqués à la première utilisation. Votre compte conserve ensuite votre choix pour cette société, même après déconnexion ou sur un autre appareil. Le nom du jour férié apparaît une seule fois par date sur la ligne « Statut collectif », même si aucun statut n’a été saisi. Le fond gris clair hachuré couvre toutes les lignes de la colonne. Les missions et les statuts restent au premier plan. Le calendrier suit le cas général de la France métropolitaine. Les commandes et les soldes restent inchangés.' },
      { title: 'Consulter une affectation', detail: 'Ouvrez les informations proposées sur une période pour vérifier le navire, le projet et les dates.' },
      { title: 'Retrouver une formation', detail: 'Dans Flotte ou Équipages, sélectionnez une formation pour lire les détails saisis dans RH et télécharger la pièce jointe selon vos droits. Un seul titre regroupe les jours consécutifs de la même formation. Le détail distingue chaque rendez-vous.' },
      { title: 'Retirer les jours en mer pendant une formation', detail: 'Le triangle et les hachures rouges signalent les jours en conflit. Dans la grille ou dans Flotte puis Alertes, ouvrez la formation. Si vous gérez le planning, choisissez Supprimer « En Mer ». Vérifiez le navire et les dates avant de confirmer. La formation, les journées de repos et les autres dates sont conservées.' },
      { title: 'Lire le nom complet d’une mission', detail: 'Dans la vue Flotte ou Projet, le nom complet d’une mission d’une journée s’affiche sous sa barre colorée et peut déborder sur les colonnes voisines. Si deux noms se chevauchent, la mission suivante descend d’une ligne avec sa barre.' },
      { title: 'Demander des congés ou des RTT', detail: 'Cliquez sur Demander des congés. Vérifiez votre nom et votre solde, choisissez le type Congés ou RTT, renseignez les dates de début et de fin et un motif si nécessaire, puis cliquez sur Envoyer la demande.' },
      { title: 'Suivre la décision', detail: 'Consultez le statut de votre demande. Une demande en attente n’est pas encore une absence approuvée.' },
      { title: 'Générer une crew list', detail: 'Utilisez Générer une crew list, choisissez la date, le navire et la bordée, puis sélectionnez le format Excel, PDF ou CSV. La colonne Country of birth utilise le code pays à deux lettres, par exemple FR pour la France. Une information manquante ou un pays indéterminé laisse la cellule vide.' },
    ],
    reminders: ['Pour corriger une affectation, contactez l’Armement.', 'Vérifiez les dates de début et de fin avant d’envoyer une demande.', 'Pour Christophe MINASSIAN et Sophie HAMEL, les compteurs Congés et RTT affichent les droits de la période moins les jours validés. Les demandes en attente restent séparées. Administration, Direction et Armement peuvent saisir les droits et les dates de période dans le formulaire.'],
  },
  humanResources: {
    purpose: 'Consulter votre fiche RH, mettre à jour vos informations personnelles et retrouver vos brevets.',
    access: 'Le Marin accède à sa propre fiche et peut modifier les informations personnelles autorisées. Le Capitaine peut aussi ajouter des documents dans son dossier et ceux de sa bordée ; les autres actions de gestion restent réservées aux profils habilités.',
    steps: [
      { title: 'Consulter votre fiche', detail: 'Parcourez les onglets de votre profil pour vérifier vos coordonnées, vos informations professionnelles et vos documents.' },
      { title: 'Afficher une formation dans le planning', detail: 'Dans Actions et rendez-vous, choisissez Formation ou Brevet / certificat. Saisissez l’intitulé à afficher et les dates du rendez-vous, puis enregistrez. Le Planning affiche le statut Formation jusqu’à la date de fin incluse. Si le planning est déjà ouvert, cliquez sur Actualiser après une modification ou une annulation.' },
      { title: 'Mettre à jour vos informations', detail: 'Cliquez sur Modifier la fiche RH, corrigez les champs disponibles, puis cliquez sur Enregistrer la fiche.' },
      { title: 'Vérifier vos brevets et visites médicales', detail: 'Consultez les documents et leurs échéances. Transmettez les nouveaux justificatifs au service chargé de les enregistrer.' },
      { title: 'Consulter les actions et rendez-vous', detail: 'Dans la fiche du marin, ouvrez Actions et rendez-vous juste sous Identité & poste. Sélectionnez le nom de la pièce jointe pour télécharger une convocation. Les entretiens annuels restent gérés dans Entretiens.' },
      { title: 'Planifier un rendez-vous', detail: 'Administration, Direction et Armement peuvent choisir Planifier une action. Indiquez la date de début. Le lieu est facultatif pour une formation ou un brevet. Pour plusieurs jours, ajoutez la date de fin incluse. Le responsable de suivi proposé est Sophie HAMEL. Vous pouvez le modifier et joindre un fichier avant de cliquer sur Enregistrer et partager. L’échéance du brevet et la date de réalisation se renseignent séparément.' },
      { title: 'Ajouter un document comme Capitaine', detail: 'Ouvrez votre fiche ou celle d’un membre de votre bordée, puis Documents → Ajouter un document. Choisissez le brevet ou document, son échéance et le fichier. Le bouton reste accessible pendant l’enregistrement de votre fiche RH.' },
      { title: 'Renseigner votre signature', detail: 'Utilisez la rubrique de signature de votre profil pour disposer d’une signature active, nécessaire notamment pour signer les notes de service.' },
    ],
    reminders: ['Une alerte dans la cloche peut annoncer une échéance documentaire dans les 40 prochains jours.', 'Si aucune fiche n’est associée à votre compte, demandez à l’administrateur de vérifier le rattachement.'],
  },
  workingTime: {
    purpose: 'Renseigner votre temps de travail, consulter les périodes de repos et suivre les validations.',
    access: 'Le Marin travaille sur son registre personnel. Les journées validées et les périodes dont la saisie est fermée ne sont plus modifiables librement.',
    steps: [
      { title: 'Choisir votre journée', detail: 'Sélectionnez la période et la journée dans votre registre. Vérifiez le navire et les informations issues du planning.' },
      { title: 'Saisir les périodes de travail', detail: 'Dans la frise, sélectionnez les plages horaires travaillées. Vous pouvez préparer plusieurs périodes avant de les enregistrer.' },
      { title: 'Contrôler la saisie', detail: 'Vérifiez les horaires, les totaux et les alertes de repos. Utilisez Enregistrer le brouillon quand cette option est proposée.' },
      { title: 'Signer et transmettre pour validation', detail: 'Une fois la saisie complète, utilisez la commande de signature de la journée avec votre signature active. Le capitaine affecté la valide ; en l’absence de capitaine, elle est transmise aux responsables habilités. Suivez ensuite son statut.' },
    ],
    reminders: ['Les alertes aident à repérer les écarts : vérifiez la réalité des horaires saisis.', 'Une journée transmise ou validée suit un circuit de validation. Contactez le responsable si une correction est nécessaire.'],
  },
  expenseNotes: {
    purpose: 'Émettre une note de frais, déclarer vos déplacements et retrouver vos justificatifs.',
    access: 'Le Marin consulte ses propres notes. Son carnet de véhicules est personnel et limité à sa société active.',
    steps: [
      { title: 'Choisir le type de note', detail: 'Ouvrez le formulaire de dépense ou d’indemnités kilométriques. Vérifiez l’émetteur et le navire proposés dans la section Informations.' },
      { title: 'Renseigner les frais', detail: 'Pour une dépense, complétez le montant et le paiement. Pour un trajet, choisissez votre véhicule et renseignez les déplacements. Développez chaque section pour vérifier les informations.' },
      { title: 'Joindre les justificatifs', detail: 'Ajoutez la description et les pièces nécessaires dans Compléments, puis contrôlez le total avant d’émettre la note.' },
      { title: 'Émettre et suivre', detail: 'L’émission enregistre la note et déclenche son envoi. Vérifiez le message de confirmation et le statut dans l’historique. Si seul l’envoi échoue, utilisez la commande de renvoi sur la note existante pour éviter un doublon.' },
      { title: 'Gérer vos véhicules', detail: 'Mes véhicules permet d’ajouter ou de modifier un véhicule et de choisir Utiliser par défaut. Cette préférence préremplit vos prochaines notes kilométriques.' },
    ],
    reminders: ['Une note émise et un envoi réussi sont deux étapes distinctes : contrôlez leur confirmation.', 'Modifier un véhicule ne change pas les notes déjà émises.'],
  },
  marad: {
    purpose: 'Ouvrir Marad Online et consulter les tâches de maintenance en retard sur votre flotte.',
    access: 'Les indicateurs sont en lecture seule. Les profils Marin et Capitaine consultent les navires auxquels ils sont affectés.',
    steps: [
      { title: 'Ouvrir Marad Online', detail: 'Dans Maintenance, choisissez Marad, puis Ouvrir MARAD. L’application s’ouvre dans un nouvel onglet avec les droits de votre compte Marad.' },
      { title: 'Consulter les indicateurs', detail: 'Choisissez la flotte ou l’un des navires proposés, puis chargez les indicateurs. SeaPilot affiche le nombre de tâches en retard et, parmi elles, le nombre de tâches critiques.' },
    ],
    reminders: ['Une lecture partielle indique que les données de certains navires sont indisponibles.', 'Pour saisir une intervention ou modifier une tâche, utilisez Marad Online.'],
  },
  technicalDocuments: {
    purpose: 'Retrouver les plans et les manuels par navire et par catégorie, sans date de péremption.',
    access: 'Les équipages consultent les documents de leur navire. Administration, Direction et Armement gèrent le catalogue commun avec SeaPilot - beta.',
    steps: [
      { title: 'Rechercher un document', detail: 'Dans QHSE, ouvrez Plans & Documentation Technique. Dépliez le navire puis la catégorie. Recherchez aussi par équipement ou référence. Double-cliquez sur un document ou sélectionnez-le puis choisissez Ouvrir.' },
      { title: 'Ajouter ou modifier', detail: 'Choisissez Ajouter, puis le navire et le fichier. Sélectionnez une catégorie proposée ou créez la vôtre avec « + Nouvelle catégorie… ». Le nom proposé est modifiable. Modifier permet de renommer, de reclasser ou de remplacer le fichier. Un changement de navire retire les liens avec les équipements du navire précédent.' },
      { title: 'Associer un équipement', detail: 'Sélectionnez un document puis Affecter. Choisissez un équipement du navire et confirmez. Vous retrouverez le document dans Plans associés sur la fiche de l’équipement.' },
    ],
    reminders: ['Les fichiers sont classés sur Google Drive dans SeaPilot / Plan et documentation technique. Le dépôt accepte jusqu’à 80 Mo par fichier avec le lanceur Windows 2.10. La version 2.9 reste limitée à 25 Mo. Le reclassement dans le catalogue conserve le chemin de dépôt initial. La suppression retire le document des deux écrans SeaPilot et conserve les originaux.'],
  },
  lifting: {
    purpose: 'Suivre les accessoires de levage et les remorques de chaque navire et retrouver leurs rapports de contrôle.',
    access: 'Le Marin consulte les équipements et les rapports accessibles. La gestion du registre et la finalisation des contrôles sont réservées aux profils habilités.',
    steps: [
      { title: 'Choisir le registre et le navire', detail: `Dans le menu Registres, ouvrez « ${LIFTING_REGISTER_TITLE} » ou « Registre des Remorques », puis sélectionnez le navire. La pastille orange compte les matériels actifs à échéance sous 30 jours. La rouge compte ceux dont l’échéance est dépassée. Chaque registre a ses propres compteurs, indépendants des filtres. Examen à Fond - Grue donne accès aux certificats existants.` },
      { title: 'Consulter le registre', detail: 'Vérifiez l’identification de l’équipement, ses caractéristiques et les informations de contrôle disponibles.' },
      { title: 'Transférer un matériel', detail: 'Administration, Direction et Armement peuvent cliquer sur Transférer dans la fiche d’un matériel actif, choisir l’icône du navire destinataire puis confirmer avec Transférer. Le matériel quitte l’inventaire de départ et apparaît dans le même registre du navire choisi, avec son identité, ses dates et ses certificats. Les rapports précédents restent conservés sur leur navire d’origine. Si la référence existe déjà à destination, le transfert est refusé sans modifier ni renuméroter le matériel.' },
      { title: 'Créer un contrôle annuel', detail: 'Les profils habilités utilisent Nouveau contrôle annuel et choisissent le navire ainsi que la date d’émission. Pour les accessoires de levage, cette date devient la date de mise en service de tous les accessoires actifs du navire sélectionné dès la création du contrôle.' },
      { title: 'Vérifier le dernier rapport', detail: 'Dans Rapports de contrôle, repérez la mention « Dernier rapport publié ». Le rapport reste « Valide » jusqu’au jour de son échéance inclus. La mention « Échéance proche » apparaît 60 jours avant cette date. Dès le lendemain de l’échéance, le statut passe à « Échu ».' },
      { title: 'Retrouver une visite ou reprendre la saisie', detail: 'Les rapports remplacés portent la mention « Archivé ». Utilisez le filtre Année pour les retrouver, puis Consulter ou Télécharger. Le filtre ne change pas leur statut. Pour poursuivre un « Brouillon », cliquez sur Reprendre. Il ne remplace le rapport en cours qu’après finalisation et si la visite est la plus récente.' },
      { title: 'Retrouver le PDF dans Certificats flotte', detail: 'Ouvrez le navire, puis « 08.3 - Accessoires de levage » ou « 08.5 - Remorques ». Pour les anciens rapports de levage générés par SeaPilot, l’ouverture et le téléchargement proposent une copie portant le nouvel intitulé et la mention « Copie - intitulé actualisé ». L’original est conservé.' },
    ],
    reminders: ['Un brouillon ne prolonge pas la validité du contrôle précédent.', 'Lisez les réserves et les décisions de chaque matériel, même si le rapport est valide. Signalez toute anomalie à votre responsable.'],
  },
};

export function getManualModules(visibleModules: AppModule[]): AppModule[] {
  const canOpenRegulatoryLibrary = visibleModules.some((module) => module.key === 'regulatoryLibrary');
  return fleetWorkspaceNavigation(visibleModules).filter((module) => MANUAL_GUIDES[module.key]
    && (module.family !== 'Bibliothèque Réglementaire' || canOpenRegulatoryLibrary));
}

export function normalizeManualSearch(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr-FR').trim();
}
