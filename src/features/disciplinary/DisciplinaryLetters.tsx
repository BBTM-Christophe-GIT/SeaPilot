import { FilePenLine, FileText } from 'lucide-react';
import { caseLetter, isLetterReviewed, letterIssues, type DisciplinaryCase, type LetterKind } from './disciplinaryModel';

const kinds: LetterKind[] = ['convocation', 'notification', 'conservatoire'];

export function DisciplinaryLetters({ record, canCreate, loading, editing, needsSave, activeIssues, onOpen }: {
  record: DisciplinaryCase;
  canCreate: boolean;
  loading: boolean;
  editing: boolean;
  needsSave: boolean;
  activeIssues: string[];
  onOpen: (kind: LetterKind) => void;
}) {
  const proposal = ['mutation', 'retrogradation'].includes(record.data.sanction);
  const names = {
    convocation: 'Convocation',
    notification: proposal ? 'Proposition de sanction' : 'Notification de sanction',
    conservatoire: 'Mise à pied conservatoire',
  };
  return <div className="disciplinary-letters" role="group" aria-label="Courriers du dossier">
    {kinds.map((kind) => {
      const letter = caseLetter(record, kind);
      if (!letter && (!canCreate || kind === 'conservatoire')) return null;
      const issues = letter && letter !== record.letter ? letterIssues(record.data, letter) : activeIssues;
      const status = !letter ? 'Préremplir' : !isLetterReviewed(record.data, letter) ? 'À actualiser'
        : issues.length ? 'À compléter' : needsSave ? 'À enregistrer' : 'Prêt';
      const Icon = letter ? FileText : FilePenLine;
      return <button type="button" className="sp-button sp-button--secondary" key={kind} disabled={!letter && loading}
        aria-pressed={editing ? record.letter?.kind === kind : undefined} onClick={() => onOpen(kind)}>
        <Icon size={18} aria-hidden="true" />
        <span>{names[kind]} <small>{status}</small></span>
      </button>;
    })}
  </div>;
}
