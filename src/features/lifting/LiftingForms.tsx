import { useId, useMemo, useState } from 'react';
import { CircleX } from 'lucide-react';
import { AppDialog } from '../../components/AppDialog';
import { LiftingBreakingLoadField, LiftingBridleLoadFields } from './LiftingBreakingLoadField';
import { formatBreakingLoad, noBridleRating, CHECK_LABELS, CONDITION_LABELS, DECISIONS, annualExpiry, editableEntry, entryComplete, entryUnsatisfactory, todayLocal, type CheckValue, type InspectionEntry, type ItemCondition, type ItemDraft, type LiftingKind, type LiftingVessel } from './liftingModel';
import { TOWING_TYPES, accessoryDefinition, applicableCodes, groupByAccessory, inspectionCategories, isCustomLiftingCategory, itemDefinition, liftingCategoryCode, type ControlCode, type LiftingInspectionCategory } from './liftingControls';
import { LiftingFilters } from './LiftingFilters';
import { matchesLiftingItem } from './liftingSearch';

const defaultCategories = inspectionCategories();

export function LiftingItemForm({ initial, kind, busy, error, categories = defaultCategories, onClose, onSave }: {
  initial: ItemDraft; kind: LiftingKind; busy: boolean; error: string; categories?: LiftingInspectionCategory[];
  onClose: () => void; onSave: (draft: ItemDraft) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const categoryHelpId = useId();
  const category = categories.find((candidate) => candidate.accessory_code === liftingCategoryCode(draft));
  const selectedCategory = category?.custom ? category.accessory_code : category?.name_fr
    || accessoryDefinition(draft.material_type)?.fr || draft.material_type;

  function selectCategory(value: string) {
    const selected = categories.find((candidate) => (candidate.custom ? candidate.accessory_code : candidate.name_fr) === value);
    setDraft((previous) => ({
      ...previous,
      material_type: selected?.name_fr || value,
      accessory_code: selected?.custom ? selected.accessory_code : null,
      ...noBridleRating,
      towing_type: value === 'Remorque' ? previous.towing_type || 'textile_line' : null,
    }));
  }
  const change = (key: keyof ItemDraft, value: string | number | null) => setDraft((previous) => ({ ...previous, [key]: value }));
  return <AppDialog title="Fiche matériel" eyebrow={kind === 'towing' ? 'Remorque maritime' : 'Accessoires de levage'} onClose={onClose} isBusy={busy}
    onSubmit={(event) => { event.preventDefault(); onSave(draft.bridle_mbl_tonnes == null ? { ...draft, ...noBridleRating } : draft); }}
    footer={<><button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Annuler</button><button className="primary-button" disabled={busy}>Enregistrer le matériel</button></>}>
    <div className="lifting-form-grid">
      <label>Identifiant du matériel<input readOnly value={draft.reference} placeholder="Attribué automatiquement à l’enregistrement" /><small className="lifting-muted">Identifiant conservé du registre source ou attribué automatiquement par navire et registre.</small></label>
      <div>
        <label>Type d’accessoire<select required disabled={busy} value={selectedCategory}
          aria-describedby={category ? categoryHelpId : undefined} onChange={(e) => selectCategory(e.currentTarget.value)}>
          {categories.map((entry) => <option key={entry.accessory_code} value={entry.custom ? entry.accessory_code : entry.name_fr}>
            {entry.custom ? entry.name_fr : `${entry.name_fr} (${entry.accessory_code})`}
          </option>)}
          <option value="Remorque">Remorque (TL)</option>
        </select></label>
        {category && <small id={categoryHelpId} className="lifting-muted">{category.control_points.length
          ? `Points de contrôle attribués · ${category.control_points.map((point) => point.code).join(', ')}`
          : 'Points de contrôle à définir dans la matrice.'}</small>}
      </div>
      {draft.material_type === 'Remorque' && <label className="lifting-span">Type de remorque<select required value={draft.towing_type || ''} onChange={(e) => change('towing_type', e.target.value)}><option disabled value="">Choisir le type de remorque</option>{TOWING_TYPES.map((type) => <option key={type.key} value={type.key}>{type.fr}</option>)}</select></label>}
      {draft.material_type === 'Remorque' && kind !== 'towing' && <p className="lifting-muted lifting-span">Ce matériel sera enregistré dans la section Remorques.</p>}
      <label className="lifting-span">Description<textarea required maxLength={2000} value={draft.description} onChange={(e) => change('description', e.target.value)} /></label>
      <label>CMU (tonnes)<input type="number" min="0.001" step="any" inputMode="decimal" value={draft.swl_tonnes ?? ''} onChange={(e) => change('swl_tonnes', e.target.value ? Number(e.target.value) : null)} placeholder="Non renseignée" /></label>
      <LiftingBreakingLoadField value={draft.mbl_tonnes} onChange={(value) => change('mbl_tonnes', value)} />
      <LiftingBridleLoadFields category={liftingCategoryCode(draft)} rating={draft} hasRating={initial.bridle_mbl_tonnes != null}
        onChange={(rating) => setDraft((previous) => ({ ...previous, ...rating }))} />
      <label>Date de mise en service<input type="date" required readOnly={Boolean(initial.reference)} max={todayLocal()} value={draft.commissioned_on || todayLocal()} onChange={(e) => change('commissioned_on', e.target.value)} /></label>
      <label>Numéro de série<input value={draft.serial_number} onChange={(e) => change('serial_number', e.target.value)} /></label>
      <label className="lifting-span">Emplacement à bord<input value={draft.location} onChange={(e) => change('location', e.target.value)} /></label>
      <label className="lifting-span">Notes<textarea value={draft.notes} onChange={(e) => change('notes', e.target.value)} /></label>
    </div>
    {error && <p className="lifting-error" role="alert">{error}</p>}
  </AppDialog>;
}

export function LiftingStartForm({ vessels, initialVesselId, kind = 'lifting', busy, error, onClose, onSave }: { vessels: LiftingVessel[]; initialVesselId: number; kind?: LiftingKind; busy: boolean; error: string; onClose: () => void; onSave: (vesselId: number, issued: string, expires: string) => void }) {
  const [vesselId, setVesselId] = useState(initialVesselId);
  const [issued, setIssued] = useState(todayLocal());
  const [expires, setExpires] = useState(annualExpiry(issued));
  return <AppDialog title="Nouveau contrôle annuel" onClose={onClose} isBusy={busy}
    description="Le formulaire reprend tous les matériels actifs de cette section et de ce navire."
    onSubmit={(e) => { e.preventDefault(); onSave(vesselId, issued, expires); }}
    footer={<><button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Annuler</button><button className="primary-button" disabled={busy || !vesselId}>Démarrer le contrôle</button></>}>
    <div className="lifting-form-grid">
      <label className="lifting-span">Navire / site à contrôler<select required disabled={busy} value={vesselId} onChange={(e) => setVesselId(Number(e.target.value))}><option value="">Choisir un navire ou un site</option>{vessels.map((vessel) => <option value={vessel.id} key={vessel.id}>{vessel.name}</option>)}</select></label>
      <label>Date d’émission<input type="date" required value={issued} onChange={(e) => { setIssued(e.target.value); setExpires(annualExpiry(e.target.value)); }} /></label>
      <label>Date d’échéance<input type="date" required min={issued} value={expires} onChange={(e) => setExpires(e.target.value)} /></label>
    </div>
    <p>Vérificateur : <strong>Antoine MONCEAUX</strong></p>
    {kind === 'lifting' && <p className="lifting-muted">La date d’émission sera appliquée à la date de mise en service de tous les accessoires de levage actifs du navire ou site sélectionné.</p>}
    <p className="lifting-muted">Vous pouvez démarrer un nouveau contrôle avant l’échéance du précédent, y compris la même année. Une échéance d’un an est proposée et reste ajustable. Le PDF final sera classé dans « Certificats flotte ».</p>
    {error && <p className="lifting-error" role="alert">{error}</p>}
  </AppDialog>;
}

export function LiftingControlForm({ entries, busy, error, onSave, onDirtyChange }: {
  entries: InspectionEntry[]; busy: boolean; error: string; onSave: (entries: InspectionEntry[]) => Promise<boolean>;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [changes, setChanges] = useState<Record<number, InspectionEntry>>({});
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const visible = useMemo(() => entries.filter((entry) => matchesLiftingItem(entry.item_snapshot, query, type, (changes[entry.id] || entry).observations)), [entries, query, type, changes]);
  const groups = useMemo(() => groupByAccessory(visible, (entry) => entry.item_snapshot), [visible]);
  const pending = visible.filter((entry) => changes[entry.id] || entry.condition === 'pending');
  const readyToSave = pending.map((entry) => changes[entry.id] || editableEntry(entry)).filter(canSaveEntry);
  const unanswered = pending.length - readyToSave.length;
  const hiddenChanges = entries.filter((entry) => changes[entry.id] && !visible.some((row) => row.id === entry.id)).length;
  const update = (entry: InspectionEntry) => { setChanges((previous) => ({ ...previous, [entry.id]: entry })); onDirtyChange(true); };
  async function save(rows: InspectionEntry[]) {
    if (rows.length && await onSave(rows)) {
      const remaining = { ...changes }; rows.forEach((entry) => { delete remaining[entry.id]; });
      setChanges(remaining); onDirtyChange(Object.keys(remaining).length > 0);
    }
  }
  return <form className="lifting-control-form" onSubmit={(e) => { e.preventDefault(); if (!busy) void save(readyToSave); }}>
    <p className="lifting-control-instructions">Décochez les cases des points non conformes ou choisissez le résultat de chaque point lorsque la grille le demande. Indiquez la décision et enregistrez les matériels examinés.</p>
    <LiftingFilters items={entries.map((entry) => entry.item_snapshot)} query={query} type={type} onQuery={setQuery} onType={setType} count={visible.length} context="contrôle" />
    {!visible.length && <p className="lifting-empty">Aucun matériel ne correspond aux filtres.</p>}
    {hiddenChanges > 0 && <p className="lifting-control-instructions">{hiddenChanges} matériel(s) masqué(s) ont des modifications non enregistrées. Réinitialisez les filtres pour les retrouver.</p>}
    {groups.map((group) => {
      const definition = group.rows.map((entry) => itemDefinition(entry.item_snapshot)).find((entry) => entry && Object.keys(entry.checks).length);
      return <section className="lifting-accessory-group" key={group.key} aria-label={group.label}>
      <header><div><h3>{group.label} <span>{!isCustomLiftingCategory(group.definition?.code) && group.definition?.code}</span></h3><i lang="en">{group.definition?.en}</i></div><strong>{group.rows.length} matériel{group.rows.length > 1 ? 's' : ''}</strong></header>
      <details className="lifting-control-help"><summary>Détail des points de contrôle</summary>
        {definition ? <dl>{Object.entries(definition.checks).map(([code, point]) => <div key={code}>
          <dt>{code}</dt><dd>{point.fr}{point.en && <i lang="en">{point.en}</i>}</dd>
        </div>)}</dl> : <p>Les points de contrôle de cette catégorie sont à définir dans la matrice d’inspection.</p>}
      </details>
      {group.rows.map((entry) => {
        const draft = changes[entry.id] || editableEntry(entry);
        const item = entry.item_snapshot;
        const codes = applicableCodes(item);
        const rowDefinition = itemDefinition(item);
        const customPoints = item.control_points?.length ? rowDefinition?.checks : undefined;
        function setCheck(code: ControlCode, value: CheckValue) {
          update({ ...draft, checks: { ...draft.checks, [code]: value },
            condition: value === 'defect' && draft.condition === 'good' ? 'repair' : draft.condition });
        }
        const unsatisfactory = entryUnsatisfactory(draft);
        return <article className={`lifting-control-item${unsatisfactory ? ' is-unsatisfactory' : ''}`} key={entry.id} aria-label={`Matériel ${item.reference}`}>
          <div className="lifting-control-item-heading"><span className="lifting-id">{item.reference}</span><div><h4>{item.description}</h4><p>{item.swl_tonnes === null ? 'CMU non renseignée' : `CMU ${item.swl_tonnes} t`}{item.mbl_tonnes != null && ` · MBL ${formatBreakingLoad(item.mbl_tonnes)}`}{item.serial_number && ` · N° ${item.serial_number}`}</p></div>{unsatisfactory && <span className="lifting-unsatisfactory"><CircleX size={19} aria-hidden="true" /> Résultat insatisfaisant</span>}<span className={`lifting-status ${changes[entry.id] || entry.condition === 'pending' ? 'draft' : entry.condition}`}>{changes[entry.id] || entry.condition === 'pending' ? 'À enregistrer' : entryComplete(entry) ? 'Enregistré' : 'À compléter'}</span></div>
          <div className="lifting-control-item-fields">
            <fieldset disabled={busy}><legend>Points de contrôle</legend>
              {customPoints ? <div className="lifting-custom-checks">{codes.map((code) => <label key={code}
                className={draft.checks[code] === 'defect' ? 'is-defect' : ''}>
                <span><strong>{code}</strong> · {customPoints[code]?.fr}</span>
                <select value={draft.checks[code] ?? 'pending'} onChange={(e) => setCheck(code, e.target.value as CheckValue)}>
                  <option value="pending">{CHECK_LABELS.pending}</option>
                  <option value="ok">Conforme</option>
                  <option value="defect">Non conforme</option>
                </select>
              </label>)}</div> : <div className="lifting-code-checkboxes">{codes.map((code) => <label key={code}
                title={rowDefinition?.checks[code]?.fr} className={draft.checks[code] === 'defect' ? 'is-defect' : ''}>
                <input type="checkbox" aria-label={code} checked={draft.checks[code] === 'ok'}
                  onChange={(e) => setCheck(code, e.target.checked ? 'ok' : 'defect')} />{code}
                {draft.checks[code] === 'defect' && <CircleX size={16} aria-label={code + ' : insatisfaisant'} />}
              </label>)}</div>}
              {!codes.length && <p className="lifting-muted">Grille de contrôle à renseigner.</p>}
            </fieldset>
            <label>Décision pour ce matériel<select disabled={busy || !codes.length} value={codes.length ? draft.condition : 'pending'}
              onChange={(e) => update({ ...draft, condition: e.target.value as ItemCondition })}>
              {!codes.length && <option value="pending">{CONDITION_LABELS.pending}</option>}
              {DECISIONS.map((decision) => <option key={decision} value={decision}>{CONDITION_LABELS[decision]}</option>)}
            </select></label>
            <label className="lifting-control-observation">Observation<textarea disabled={busy || !codes.length} rows={2}
              value={draft.observations} onChange={(e) => update({ ...draft, observations: e.target.value })}
              placeholder="Défaut constaté, réparation à réaliser…" /></label>
          </div>
          {unsatisfactory && draft.condition === 'good' && <p className="lifting-error">Le résultat est insatisfaisant. Choisissez le maintien après réparation ou la mise au rebut.</p>}
          <div className="lifting-control-item-footer"><span className="lifting-muted">{draft.condition === 'repair' ? 'Réparation à réaliser avant la remise en service.' : draft.condition === 'withdrawn' ? 'Matériel à retirer du service et à mettre au rebut.' : 'Les observations seront reprises dans le rapport.'}</span><button type="button" className="secondary-button" disabled={busy || !canSaveEntry(draft)} onClick={() => void save([draft])}>Enregistrer le matériel {item.reference}</button></div>
        </article>;
      })}
      </section>;
    })}
    {error && <p role="alert" className="lifting-error">{error}</p>}
    <div className="lifting-save-controls">
      <span>{unanswered > 0 ? `${unanswered} matériel(s) affiché(s) à compléter.` : readyToSave.length
        ? `${readyToSave.length} matériel(s) affiché(s) à enregistrer.`
        : hiddenChanges ? 'Des modifications masquées restent à enregistrer.' : !visible.length
          ? 'Aucun matériel affiché.' : query || type ? 'Les contrôles affichés sont enregistrés.' : 'Tous les changements sont enregistrés.'}</span>
      <button type="submit" className="primary-button" disabled={busy || !readyToSave.length}>
        {busy ? 'Enregistrement…' : unanswered ? 'Enregistrer les matériels prêts' : query || type
          ? 'Enregistrer les contrôles affichés' : 'Enregistrer tous les contrôles'}
      </button>
    </div>
  </form>;
}

function canSaveEntry(entry: InspectionEntry) {
  return applicableCodes(entry.item_snapshot).length > 0
    && (!entry.item_snapshot.control_points?.length || entryComplete(entry));
}
