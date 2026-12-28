import { useLayoutEffect, useRef } from 'react';
import { ServiceNoteRichTextEditor } from '../serviceNotes/ServiceNoteRichTextEditor';
import { disciplinaryBodyToHtml } from './disciplinaryRichText';
import { Field } from './DisciplinaryForm';
import { frenchDate, type DisciplinaryLetter } from './disciplinaryModel';
import { imageFileDataUrl } from './disciplinaryDocx';
import type { Reviewer } from './disciplinaryWorkflow';

interface IssuerSelection { value: string; options: Reviewer[]; disabled: boolean; onChange: (id: string) => void }

export function DisciplinaryLetterEditor({ letter, onChange, onError, disabled = false, readOnly = false, issuerSelection }: { letter: DisciplinaryLetter; onChange: (letter: DisciplinaryLetter) => void; onError: (error: string) => void; disabled?: boolean; readOnly?: boolean; issuerSelection?: IssuerSelection }) {
  const update = (key: keyof DisciplinaryLetter, value: string) => onChange({ ...letter, [key]: value });
  const latest = useRef({ letter, onChange });
  useLayoutEffect(() => { latest.current = { letter, onChange }; }, [letter, onChange]);
  return <fieldset disabled={disabled} className="disciplinary-letter-editor">
    <div className="disciplinary-form">
      <Field label="Date du courrier"><input disabled={readOnly} type="date" value={letter.date} onChange={(e) => update('date', e.target.value)} /></Field>
      <Field label="Objet"><input disabled={readOnly} value={letter.subject} onChange={(e) => update('subject', e.target.value)} /></Field>
      <Field label="Destinataire"><input disabled={readOnly} value={letter.employeeName} onChange={(e) => update('employeeName', e.target.value)} /></Field>
      <Field label="Adresse du courrier"><textarea disabled={readOnly} rows={2} value={letter.address} onChange={(e) => update('address', e.target.value)} /></Field>
    </div>
    <div className="disciplinary-paper">
      <header><img src="/bbtm-logo.png" alt="BBTM" /><div><strong>BENJAMIN BON TRAVAUX MARITIMES</strong><small>Société par Actions Simplifiée au capital de 30.000 Euros<br />Siège social : 15 impasse du Pou, 50340 Le Rozel</small></div></header>
      <div className="disciplinary-recipient">{letter.employeeName}<br />{letter.address}</div>
      <p className="disciplinary-place">Cherbourg-en-Cotentin, le {frenchDate(letter.date)}</p>
      <strong>Objet : {letter.subject}</strong>
      <div className="disciplinary-letter-body"><ServiceNoteRichTextEditor ariaLabel="Corps du courrier modifiable" toolbarLabel="Mise en forme du courrier" disabled={disabled || readOnly} value={disciplinaryBodyToHtml(letter.body)} onChange={(value) => update('body', value)} /></div>
      <div className="disciplinary-signature"><Field label="Prénom et NOM de l’émetteur">{issuerSelection ? <select value={issuerSelection.value} disabled={issuerSelection.disabled} onChange={(e) => issuerSelection.onChange(e.target.value)}>
        {!issuerSelection.options.some((person) => person.id === issuerSelection.value) ? <option value={issuerSelection.value} disabled>{letter.emitterName || 'Émetteur actuel indisponible'}</option> : null}
        {issuerSelection.options.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
      </select> : <input value={letter.emitterName} readOnly />}</Field>
        {issuerSelection ? <small>Profils Administration et Direction.</small> : null}
        <Field label="Fonction de l’émetteur"><input disabled={readOnly} value={letter.emitterFunction} onChange={(e) => update('emitterFunction', e.target.value)} /></Field>
        {letter.signatureDataUrl ? <img src={letter.signatureDataUrl} alt="Signature de l’émetteur" /> : <small>Signature à ajouter</small>}
        <label className="disciplinary-signature-upload">{letter.signatureDataUrl ? 'Remplacer la signature' : 'Ajouter ma signature'}<input aria-label="Signature de l’émetteur" disabled={disabled || readOnly} type="file" accept="image/png,image/jpeg" onChange={(e) => {
          const input = e.currentTarget;
          const file = input.files?.[0];
          if (file) void imageFileDataUrl(file).then((url) => {
            // A different draft may have replaced this editor while the file was read.
            if (input.isConnected && !input.matches(':disabled') && input.files?.[0] === file) {
              latest.current.onChange({ ...latest.current.letter, signatureDataUrl: url });
            }
          }).catch((error) => onError(error.message));
        }} /></label>
      </div>
      <footer>BBTM sas · Remorquages – Travaux Maritimes – Énergies Marines Renouvelables<br />Siren : 884 601 170 · 4 rue Pierre Guinard · 76600 LE HAVRE · www.bbtm.fr</footer>
    </div>
    <p className="disciplinary-muted">Le fichier Word conserve l’en-tête, le pied de page et la mise en page du modèle BBTM fourni. La validation fige la version conservée dans SeaPilot ; une copie ouverte dans Word reste un fichier externe.</p>
  </fieldset>;
}
