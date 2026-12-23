import { Paperclip, X } from 'lucide-react';
import { useId } from 'react';
import { ATTACHMENT_ACCEPT, ATTACHMENT_HINT } from '../lib/privateAttachments';
import './attachmentField.css';

export function AttachmentField({ currentName, file, onChange, disabled }: {
  currentName?: string | null;
  file?: File | null;
  onChange: (file: File | null) => void;
  disabled: boolean;
}) {
  const id = useId();
  const fileName = file === undefined ? currentName : file?.name;
  return (
    <div className="sp-attachment">
      <label htmlFor={id}>Pièce jointe</label>
      {fileName && <div className="sp-attachment__current">
        <Paperclip aria-hidden="true" size={17} />
        <span>{fileName}</span>
        <button type="button" className="sp-button sp-button--secondary" aria-label="Retirer la pièce jointe" disabled={disabled}
          onClick={() => onChange(null)}><X size={15} aria-hidden="true" /> Retirer</button>
      </div>}
      <div className="sp-attachment__picker">
        <Paperclip size={17} aria-hidden="true" />{fileName ? 'Remplacer le fichier' : 'Choisir un fichier'}
        <input id={id} type="file" accept={ATTACHMENT_ACCEPT} aria-describedby={id + '-hint'} disabled={disabled}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onChange(file);
            event.target.value = '';
          }} />
      </div>
      <p id={id + '-hint'}>{ATTACHMENT_HINT}</p>
    </div>
  );
}
