import { ServiceNoteRichTextEditor } from '../serviceNotes/ServiceNoteRichTextEditor';
import { disciplinaryBodyToHtml } from './disciplinaryRichText';
import type { ReactNode } from 'react';
import { maritimeCitation, maritimeReferences } from './disciplinaryReasons';
import type { ProcedureStep } from './disciplinaryWorkflow';
import { deadlines, frenchDate, requiresInterview, FAULTS, REASONS, SANCTIONS, type DisciplinaryForm as Form, type FaultKey, type ReasonKey, type SanctionKey } from './disciplinaryModel';

export function Field({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={wide ? 'disciplinary-field wide' : 'disciplinary-field'}><span>{label}</span>{children}</label>;
}
export function DisciplinaryForm({ step, value: f, onChange, disabled = false }: {
  step: ProcedureStep;
  value: Form;
  onChange: (value: Form) => void;
  disabled?: boolean;
}) {
  const update = <K extends keyof Form>(key: K, value: Form[K]) => onChange({ ...f, [key]: value });
  const dismissal = f.sanction === 'licenciement';
  const interview = requiresInterview(f);
  const captain = dismissal && f.maritime && f.captainMandate;
  const articles = step === 'facts' ? maritimeReferences(f.reason) : [];
  if (step === 'facts') return <fieldset disabled={disabled} className="disciplinary-form disciplinary-form-fields">
    <Field label="Prénom et NOM du collaborateur"><input value={f.employeeName} onChange={(e) => update('employeeName', e.target.value)} /></Field>
    <Field label="Adresse postale"><textarea rows={2} value={f.address} onChange={(e) => update('address', e.target.value)} /></Field>
    <Field label="Contrat"><input value={f.contractType} onChange={(e) => update('contractType', e.target.value)} placeholder="CDI, CDD…" /></Field>
    <Field label="Navire / lieu"><input value={f.vessel} onChange={(e) => update('vessel', e.target.value)} /></Field>
    <label className="disciplinary-check wide"><input type="checkbox" checked={Boolean(f.maritime)} onChange={(e) => onChange({ ...f, maritime: e.target.checked, captainMandate: false })} />Membre d’équipage relevant du droit maritime français</label>
    <label className="disciplinary-check wide"><input type="checkbox" checked={f.protectedEmployee} onChange={(e) => update('protectedEmployee', e.target.checked)} />Collaborateur bénéficiant d’une protection particulière</label>
    {dismissal && f.protectedEmployee && <p className="disciplinary-guidance wide" role="alert">Vérifiez la consultation du CSE et l’autorisation préalable de l’inspection du travail. Le modèle générique de licenciement doit être adapté.</p>}
    <Field label="Qualification de la faute"><select value={f.fault} onChange={(e) => update('fault', e.target.value as FaultKey)}>{Object.entries(FAULTS).map(([key, v]) => <option key={key} value={key}>{v.label}</option>)}</select><small>{FAULTS[f.fault].definition}</small></Field>
    <Field label="Sanction envisagée"><select value={f.sanction} onChange={(e) => onChange({ ...f, sanction: e.target.value as SanctionKey, dismissalSummonsConfirmed: false, captainMandate: false })}>{Object.entries(SANCTIONS).map(([key, v]) => <option key={key} value={key}>{v.label}</option>)}</select><small>{SANCTIONS[f.sanction].definition}</small></Field>
    <Field label="Motif" wide><select value={f.reason} onChange={(e) => update('reason', e.target.value as ReasonKey)}>{Object.entries(REASONS).map(([key, v]) => <option key={key} value={key}>{v.label}</option>)}</select><small>{REASONS[f.reason].definition}</small></Field>
    {articles.length > 0 && <div className="disciplinary-guidance wide" aria-live="polite">
      <strong>Code des transports · discipline à bord</strong>
      <p>{maritimeCitation(f.reason)}</p>
      <div>{articles.map(({ label, url }) => <a href={url} key={url} target="_blank" rel="noreferrer">{label}</a>)}</div>
      <small>{f.maritime ? 'Références ajoutées aux modèles. Vérifier la situation du marin et le champ de chaque texte.' : 'Pour inclure ces références dans les courriers, confirmez ci-dessus que le droit maritime français s’applique.'}</small>
    </div>}
    <Field label="Date des faits"><input type="date" value={f.factsOn} onChange={(e) => update('factsOn', e.target.value)} /></Field>
    <Field label="Connaissance par l’employeur"><input type="date" value={f.knownOn} onChange={(e) => update('knownOn', e.target.value)} /></Field>
    <div className="disciplinary-field wide"><span>Faits observés</span><ServiceNoteRichTextEditor ariaLabel="Faits observés" toolbarLabel="Mise en forme — Faits observés" disabled={disabled} value={f.facts ? disciplinaryBodyToHtml(f.facts) : ''} onChange={(value) => update('facts', value)} placeholder="Décrire les faits, l’heure, les signes effectivement observés et les conséquences sur le travail." /></div>
    <div className="disciplinary-field wide"><span>Éléments justificatifs</span><ServiceNoteRichTextEditor ariaLabel="Éléments justificatifs" toolbarLabel="Mise en forme — Éléments justificatifs" disabled={disabled} value={f.evidence ? disciplinaryBodyToHtml(f.evidence) : ''} onChange={(value) => update('evidence', value)} placeholder="Constat, témoignage, contrôle autorisé : préciser la date et les conditions de recueil." /></div>
    <div className="disciplinary-field wide"><span>Obligations et consignes applicables</span><ServiceNoteRichTextEditor ariaLabel="Obligations et consignes applicables" toolbarLabel="Mise en forme — Obligations et consignes applicables" disabled={disabled} value={f.rules ? disciplinaryBodyToHtml(f.rules) : ''} onChange={(value) => update('rules', value)} placeholder="Règlement intérieur, consigne de sécurité, contrat, convention collective…" /></div>
    {f.fault === 'lourde' ? <Field label="Éléments établissant l’intention de nuire" wide><textarea value={f.harmfulIntent} onChange={(e) => update('harmfulIntent', e.target.value)} /></Field> : null}
  </fieldset>;

  const dates = deadlines(f);
  if (step === 'summons_sent') return <fieldset disabled={disabled} className="disciplinary-form disciplinary-form-fields">
    {['avertissement', 'blame'].includes(f.sanction) && <label className="disciplinary-check wide">
      <input type="checkbox" checked={interview} disabled={Boolean(f.summonsSentOn || f.summonsReceivedOn)} onChange={(e) => update('optionalInterview', e.target.checked)} />
      Entretien nécessaire ou choisi pour un avertissement / blâme
    </label>}
    {!interview ? <p className="wide disciplinary-muted">Cochez la case pour préparer une convocation. Si aucun entretien n’est prévu, passez à l’onglet Notification.</p> : <>
      {dismissal && f.maritime && <label className="disciplinary-check wide"><input type="checkbox" checked={Boolean(f.captainMandate)} onChange={(e) => update('captainMandate', e.target.checked)} />Formalités à bord par le capitaine muni d’un mandat spécial de l’employeur</label>}
      {captain ? <p className="disciplinary-guidance wide">Remettez chaque lettre en main propre contre décharge. Faites signer au marin la mention de chaque remise au journal de bord (décret 78-389, art. 25-1).</p>
        : <Field label="Remise de la convocation" wide>
          <select value={f.summonsDelivery || 'registered'} onChange={(e) => update('summonsDelivery', e.target.value as Form['summonsDelivery'])}>
            <option value="registered">Lettre recommandée avec avis de réception</option>
            <option value="hand">Remise en main propre contre décharge</option>
          </select>
        </Field>}
      <Field label="Date d’envoi / remise de la convocation"><input type="date" value={f.summonsSentOn || ''} onChange={(e) => update('summonsSentOn', e.target.value)} /></Field>
      <Field label="Première présentation / remise de la convocation"><input type="date" value={f.summonsReceivedOn} onChange={(e) => update('summonsReceivedOn', e.target.value)} /></Field>
      <Field label="Entretien (heure de Paris)"><input type="datetime-local" value={f.interviewAt} onChange={(e) => update('interviewAt', e.target.value)} />
        <small>{dates.interviewFrom ? `Au plus tôt le ${frenchDate(dates.interviewFrom)}.` : dismissal ? 'Laissez 5 jours ouvrables complets après la première présentation ou la remise.' : 'Prévoyez un délai raisonnable de préparation.'}</small>
      </Field>
      <Field label="Lieu de l’entretien"><input value={f.interviewPlace} onChange={(e) => update('interviewPlace', e.target.value)} placeholder="Adresse et salle" /></Field>
      {dismissal && <>
        <label className="disciplinary-check wide"><input type="checkbox" checked={f.representatives} onChange={(e) => update('representatives', e.target.checked)} />L’entreprise dispose de représentants du personnel</label>
        {!f.representatives && <>
          <Field label="Adresse de l’inspection du travail"><textarea value={f.advisorAddresses} onChange={(e) => update('advisorAddresses', e.target.value)} /><small>Inspection compétente pour l’entreprise.</small></Field>
          <Field label="Adresse de la mairie"><textarea value={f.municipalityAddress || ''} onChange={(e) => update('municipalityAddress', e.target.value)} /><small>Mairie du domicile si le salarié réside dans le département de l’entreprise, sinon celle du lieu de travail.</small></Field>
        </>}
      </>}
    </>}
    <Field label="Jours chômés supplémentaires" wide><input value={f.extraHolidays} onChange={(e) => update('extraHolidays', e.target.value)} placeholder="2026-12-24, 2026-12-31" /><small>Dates AAAA-MM-JJ séparées par une virgule.</small></Field>
  </fieldset>;

  if (step === 'interview') return <fieldset disabled={disabled} className="disciplinary-form disciplinary-form-fields">
    {!interview ? <p className="wide disciplinary-muted">Aucun entretien prévu. Activez l’entretien dans l’onglet Convocation ou passez à l’onglet Notification.</p> : <>
      <p className="wide disciplinary-muted">
        {f.interviewAt ? `Entretien prévu le ${frenchDate(f.interviewAt)} à ${f.interviewAt.slice(11, 16)} (heure de Paris)` : 'Renseignez le rendez-vous dans l’onglet Convocation.'}
        {f.interviewPlace && ` · ${f.interviewPlace}`}
      </p>
      <Field label="Déroulement de l’entretien" wide>
        <select value={f.interviewOutcome || 'scheduled'} onChange={(e) => update('interviewOutcome', e.target.value as Form['interviewOutcome'])}>
          <option value="scheduled">Entretien à venir</option>
          <option value="held">Entretien réalisé</option>
          <option value="absent">Salarié absent à la date prévue</option>
        </select>
        <small>{f.interviewOutcome === 'absent' ? 'L’absence ne constitue pas un grief. Les délais courent à partir de la date fixée.' : 'Exposez les motifs et recueillez les explications du salarié avant toute décision.'}</small>
      </Field>
      {f.interviewOutcome !== 'absent' && <Field label="Explications du collaborateur" wide><textarea rows={3} value={f.explanations} onChange={(e) => update('explanations', e.target.value)} placeholder="Restituer fidèlement les observations ou indiquer que le salarié ne souhaite pas s’exprimer." /></Field>}
      {dismissal && <label className="disciplinary-check wide"><input type="checkbox" checked={Boolean(f.dismissalSummonsConfirmed)} onChange={(e) => update('dismissalSummonsConfirmed', e.target.checked)} />La convocation remise mentionnait un licenciement possible et les droits à assistance.</label>}
    </>}
  </fieldset>;

  if (step !== 'notification_sent') return null;
  return <fieldset disabled={disabled} className="disciplinary-form disciplinary-form-fields">
    <p className="wide disciplinary-muted">Pour modifier la sanction, revenez à l’onglet Faits. Pour un classement sans suite, passez à l’onglet Clôture.</p>
    <div className="disciplinary-field"><span>Mesure à notifier</span><strong>{SANCTIONS[f.sanction].label}</strong></div>
    <Field label="Date d’envoi / remise de la sanction"><input type="date" value={f.notificationOn} onChange={(e) => update('notificationOn', e.target.value)} />
      <small>{dates.notifyFrom && `Du ${frenchDate(dates.notifyFrom)} au ${frenchDate(dates.notifyBy)}. `}Aucun envoi automatique.</small>
    </Field>
    {dismissal && <p className="disciplinary-guidance wide">{f.fault === 'simple'
      ? 'Précisez la durée, le point de départ et les conditions du préavis, une éventuelle dispense et les indemnités dues.'
      : 'Détaillez les circonstances rendant le maintien dans l’entreprise impossible, même pendant le préavis.'}
      {f.maritime && ' Prévoyez les modalités du rapatriement si nécessaire.'}</p>}
    <div className="disciplinary-field wide"><span>Modalités de la sanction</span><ServiceNoteRichTextEditor ariaLabel="Modalités de la sanction" toolbarLabel="Mise en forme — Modalités de la sanction" disabled={disabled} value={f.sanctionDetails ? disciplinaryBodyToHtml(f.sanctionDetails) : ''} onChange={(value) => update('sanctionDetails', value)} placeholder="Durée et dates de suspension, affectation proposée, délai de réponse, préavis, indemnités…" /></div>
  </fieldset>;
}
