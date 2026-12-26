import { useOutletContext } from 'react-router-dom';
import { AppDialog } from '../../../../components/AppDialog';
import { HumanResourcesPage } from '../../../humanResources/HumanResourcesPage';
import { canAccessModule } from '../../../permissions/moduleAccess';
import type { AppShellOutletContext } from '../../../shell/AppShell';

interface Props {
  personId: number;
  documentId?: number;
  onClose: () => void;
}

export default function OnboardHr({ personId, documentId, onClose }: Props) {
  const { currentPerson, roles, visibleModules } = useOutletContext<AppShellOutletContext>();
  const hasModule = visibleModules?.some(module => module.key === 'humanResources') ?? canAccessModule(roles, 'humanResources');
  const canReadOthers = roles.some(role => ['admin', 'armement', 'direction', 'capitaine'].includes(role));
  if (!hasModule || (!canReadOthers && personId !== currentPerson?.id)) {
    return <AppDialog title="Fiche RH" onClose={onClose}><p role="alert">Fiche RH inaccessible.</p></AppDialog>;
  }
  return <HumanResourcesPage key={personId} initialPersonId={personId} initialDocumentId={documentId}
    initialSectionKey={documentId ? 'documents' : undefined} onProfileClose={onClose} />;
}
