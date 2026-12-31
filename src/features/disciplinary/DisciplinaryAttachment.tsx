import { Paperclip, X } from 'lucide-react';
import { ATTACHMENT_TYPES } from './disciplinaryDrive';
import type { DisciplinaryDocument } from './disciplinaryModel';

export type Attachment = File | DisciplinaryDocument;

export function DisciplinaryAttachment({ value, documents, onChange }: {
  value: Attachment | null;
  documents: DisciplinaryDocument[];
  onChange: (selection: Attachment | null) => void;
}) {
  return <div className="disciplinary-note-attachment wide">
    {value ? <>
      <span>{value instanceof File ? value.name : value.file_name}</span>
      <button type="button" className="sp-button sp-button--secondary" onClick={() => onChange(null)}>
        <X aria-hidden="true" size={16} />Retirer la pièce
      </button>
    </> : <>
      <label className="disciplinary-file-button"><Paperclip size={16} aria-hidden="true" />Joindre un fichier
        <input type="file" accept={ATTACHMENT_TYPES} onChange={event => {
          const file = event.target.files?.[0];
          if (file) onChange(file);
          event.target.value = '';
        }} />
      </label>
      {documents.length > 0 && <select aria-label="Choisir une pièce du dossier" value=""
        onChange={event => onChange(documents.find(doc => doc.id === event.target.value) ?? null)}>
        <option value="">Choisir une pièce du dossier</option>
        {documents.map(doc => <option key={doc.id} value={doc.id}>{doc.file_name}</option>)}
      </select>}
    </>}
  </div>;
}
