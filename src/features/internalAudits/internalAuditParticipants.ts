import { compareCrewNames } from '../planning/planningCrewPreferences';
import { normalizePlanningText } from '../planning/planningModel';
import type { AuditParticipant } from './internalAuditModel';

export function isAuditAuditor(auditorName: string, firstName: string, lastName: string): boolean {
  const auditor = normalizePlanningText(auditorName);
  return Boolean(auditor) && (
    auditor === normalizePlanningText(`${firstName} ${lastName}`)
    || auditor === normalizePlanningText(`${lastName} ${firstName}`)
  );
}

function auditParticipantRank(functionLabel: string): number {
  const key = normalizePlanningText(functionLabel);
  if (/^(?:2E|2EME|2ND|2NDE|SECOND|SECONDE)?CAPITAINE$/.test(key)) return 0;
  if (/^CHEFMECANICIEN(?:NE)?$/.test(key)) return 1;
  if (/^(?:1ER|2E|2EME|2ND|PREMIER|SECOND)?LIEUTENANT(?:E)?(?:PONT|DEPONT|MACHINE|DEMACHINE)?$/.test(key)) return 2;
  if (/^(?:MAITRED?EQUIPAGE|BOSS?CO)$/.test(key)) return 3;
  if (/^MAITRE(?:DE|DELA)?MACHINE$/.test(key)) return 4;
  return 5;
}

export function listAuditParticipants(participants: readonly AuditParticipant[], auditorName: string): AuditParticipant[] {
  return participants
    .filter((participant) => !isAuditAuditor(auditorName, participant.firstName, participant.lastName))
    .sort((left, right) => auditParticipantRank(left.functionLabel) - auditParticipantRank(right.functionLabel)
      || compareCrewNames(left, right));
}
