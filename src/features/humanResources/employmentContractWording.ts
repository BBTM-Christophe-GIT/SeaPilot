/** Shared wording for the revised parts of the original BBTM templates. */
export function contractParties({ fullName, signaturePlace, headerDate }: Record<string, string>) {
  return [
    { text: 'Entre ', bold: false },
    { text: fullName, bold: true },
    { text: ' et l’entreprise Benjamin Bon Travaux Maritimes SAS, 15 impasse du Pou, 50340 Le Rozel, SIRET 884 601 170 00019, représentée par Benjamin BON, président. ', bold: false },
    { text: `Lieu de conclusion et date de l’engagement contractuel — ${signaturePlace}, le ${headerDate}.`, bold: false },
  ];
}

export const CDD_DURATION_HEADING = 'Durée et échéance';

export function cddDurationParagraphs({ startDate, endDate, initialReason }: Record<string, string>) {
  const reason = initialReason?.trim();
  return [
    `L’engagement est conclu pour une durée déterminée du ${startDate} au ${endDate} inclus.`,
    ...(reason ? [`Motif du CDD initial — ${reason}`] : []),
    'Si le terme survient en voyage, le contrat prend fin au premier port d’opération commerciale. Si le retour en France est prévu dans le mois suivant le terme, il se poursuit jusqu’au port français (art. L. 5542-45 du Code des transports).',
    'Tout renouvellement autorisé fait l’objet d’un accord écrit soumis au marin avant le terme. Il ne crée aucun nouvel essai. Les règles maritimes de durée, de report et de succession des contrats s’appliquent (art. L. 5542-7 à L. 5542-14).',
  ];
}

export const CONTRACT_HANDOVER_HEADING = 'Remise du contrat';
export const CONTRACT_HANDOVER_TEXT = 'Le marin dispose du temps nécessaire pour lire le contrat et demander conseil avant de le signer. Chaque partie reçoit un exemplaire signé avant embarquement. Le capitaine conserve à bord une copie à disposition du marin.';
