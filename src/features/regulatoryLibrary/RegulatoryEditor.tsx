import { Link2 } from 'lucide-react';
import { useState } from 'react';
import { AppDialog } from '../../components/AppDialog';
import { AttachmentField } from '../../components/AttachmentField';
import { REGULATORY_CATEGORY_LABELS, type RegulatoryCategory, type RegulatoryText, type RegulatoryTextDraft } from './regulatoryModel';

export function RegulatoryEditor({ text, category, categories, busy, error, close, save }: {
  text?: RegulatoryText;
  category: RegulatoryCategory;
  categories: RegulatoryCategory[];
  busy: boolean;
  error: string;
  close: () => void;
  save: (draft: RegulatoryTextDraft) => void;
}) {
  const [draft, setDraft] = useState<RegulatoryTextDraft>(() => text
    ? { title: text.title, url: text.url, category: text.category, is_primary: text.is_primary, sort_order: text.sort_order }
    : { title: '', url: '', category });
  const fileName = draft.attachment === undefined ? text?.attachment_name : draft.attachment?.name;
  const title = text?.is_primary ? 'Modifier la pièce jointe' : text ? 'Modifier le lien' : 'Ajouter un lien';
  return (
    <AppDialog title={title} icon={<Link2 size={20} aria-hidden="true" />} isBusy={busy} onClose={close}
      onSubmit={(event) => { event.preventDefault(); save(draft); }}
      description={text?.is_primary ? text.title : 'Tous les champs sont facultatifs. Vous pouvez associer un lien et un fichier ou les ajouter séparément.'}
      footer={<div className="app-dialog__actions">
        <button type="button" className="sp-button sp-button--secondary" disabled={busy} onClick={close}>Annuler</button>
        <button type="submit" className="sp-button sp-button--primary" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
      </div>}>
      <div className="reg-library__form">
        {!text?.is_primary && <>
          <label>Titre du texte<input maxLength={240} value={draft.title} disabled={busy}
            onChange={(event) => setDraft({ ...draft, title: event.target.value })} placeholder={fileName || 'Ex. Attestation de remorquage'} /></label>
          <label>Adresse du lien<input type="url" maxLength={8000} value={draft.url} disabled={busy}
            onChange={(event) => setDraft({ ...draft, url: event.target.value })} placeholder="https://…" /></label>
        </>}
        <AttachmentField currentName={text?.attachment_name} file={draft.attachment} disabled={busy}
          onChange={(file) => setDraft({ ...draft, attachment: file })} />
        {!text?.is_primary && <label>Rubrique<select value={draft.category} disabled={busy}
          onChange={(event) => setDraft({ ...draft, category: event.target.value as RegulatoryCategory })}>
          {categories.map((key) => <option key={key} value={key}>{REGULATORY_CATEGORY_LABELS[key]}</option>)}
        </select></label>}
        {error && <p role="alert" className="reg-library__error">{error}</p>}
      </div>
    </AppDialog>
  );
}
