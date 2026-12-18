import { Measure } from './TowingMeasure';
import { schematicAnchor } from '../projects/towedSchematic';
import { lengths, targetView, tugDeckDefault, towDeckDefault } from './towingLayout';
import type { PlanLayout, Quay, TowingDraft } from './towingPlanModel';

interface Props {
  plan: TowingDraft;
  disabled: boolean;
  onChange: (layout: PlanLayout) => void;
}

export function TowingPositionTools({ plan, disabled, onChange }: Props) {
  const { target, layout = {} } = plan;
  const dimensions = lengths(plan);
  if (target?.kind !== 'towed') {
    if (!plan.secondTug || (layout.quay && !layout.quay.hidden)) return null;
    return <fieldset className="tp-fields tp-dock-fields" disabled={disabled}>
      <Measure label="Longueur du remorqueur (m)" value={dimensions.tug} change={tugLengthM => onChange({ ...layout, tugLengthM })}/>
    </fieldset>;
  }
  return <fieldset className="tp-fields tp-dock-fields" disabled={disabled}>
    <label>Position du remorqueur
      <select value={layout.push ? 'push' : layout.alongside ?? 'inline'} onChange={event => {
        const value = event.target.value;
        const alongside = value === 'port' || value === 'starboard' ? value : undefined;
        const push = value === 'push' ? { contact: true, gapM: 5 } : undefined;
        onChange({ ...layout, alongside, push, centered: alongside || push ? undefined : layout.centered });
      }}>
        <option value="inline">En ligne</option>
        <option value="push">En pousseur</option>
        <option value="port">À couple à bâbord</option>
        <option value="starboard">À couple à tribord</option>
      </select>
    </label>
    {layout.push && <>
      <label className="tp-check">
        <input type="checkbox" checked={layout.push.contact} onChange={event => onChange({
          ...layout, push: { ...layout.push!, contact: event.target.checked },
        })}/>
        Coller le remorqueur au remorqué
      </label>
      {!layout.push.contact && <Measure label="Distance entre les navires (m)" value={layout.push.gapM}
        min={.1} max={1000} change={gapM => onChange({ ...layout, push: { contact: false, gapM } })}/>}
      <small>Remorqueur à gauche, remorqué à droite. Le train est détaillé à part.</small>
    </>}
    {layout.alongside && <>
      <label>Décalage longitudinal · {layout.alongsideOffset ?? 0} %
        <input aria-label="Décalage longitudinal" type="range" min={-100} max={100} value={layout.alongsideOffset ?? 0}
          onChange={e => onChange({ ...layout, alongsideOffset: e.target.valueAsNumber })}/>
      </label>
      <small>En plan, les coques se touchent. Le détail du train est présenté à gauche. Les profils sont juxtaposés pour rester lisibles.</small>
    </>}
    <div className="tp-dock-pair">
      <Measure label="Longueur du remorqueur (m)" value={dimensions.tug} change={tugLengthM => onChange({ ...layout, tugLengthM })}/>
      <Measure label="Longueur du remorqué (m)" value={dimensions.target} change={targetLengthM => onChange({ ...layout, targetLengthM })}/>
    </div>
    <small>Longueurs hors tout propres à ce plan. Le train reste schématique.</small>
  </fieldset>;
}

export function TowingQuayTools({ plan, disabled, onChange }: Props) {
  const { layout = {}, target } = plan;
  const { quay } = layout;
  const hasProfile = plan.view === 'profile' || plan.view === 'both';
  const towProfile = target?.kind === 'towed' && targetView(plan) !== 'plan';
  const automatic = target?.kind === 'towed' && !target.profilePath && target.automatic;
  function setQuay(patch: Partial<Quay>) {
    if (quay) onChange({ ...layout, quay: { ...quay, ...patch } });
  }
  return <details className="tp-tool-section">
    <summary>Quai</summary>
    <fieldset className="tp-fields tp-tool-body tp-dock-fields" disabled={disabled}>
      <label className="tp-check">
        <input type="checkbox" checked={!!quay && !quay.hidden}
          onChange={event => {
            if (event.target.checked) {
              onChange({ ...layout, quay: { side: 'port', spacingM: 10, ...quay, hidden: undefined } });
            } else setQuay({ hidden: true });
          }}/>
        Afficher le quai
      </label>
      {quay && !quay.hidden && <>
        <label>Côté du quai
          <select value={quay.side} onChange={e => setQuay({ side: e.target.value === 'port' ? 'port' : 'starboard' })}>
            <option value="port">Bâbord</option>
            <option value="starboard">Tribord</option>
          </select>
        </label>
        {layout.alongside && <small>À couple, le côté du quai est défini par rapport au remorqué.</small>}
        <Measure label="Espacement des bollards (m)" min={.1} max={1000} value={quay.spacingM} change={spacingM => setQuay({ spacingM })}/>
        {target?.kind !== 'towed' && <Measure label="Longueur du remorqueur (m)" value={layout.tugLengthM}
          change={tugLengthM => onChange({ ...layout, tugLengthM })}/>}
        {!layout.tugLengthM && <small className="tp-caution">Indiquez la longueur du remorqueur pour placer les bollards à l’échelle.</small>}
        {(hasProfile || towProfile) && <>
          <strong>Pont de franc-bord</strong>
          <small>Sur chaque profil importé, réglez le niveau du pont en pourcentage depuis le haut du dessin. Les valeurs proposées sont indicatives.</small>
          {hasProfile && <Measure label="Pont du remorqueur (%)" value={quay.tugDeck ?? tugDeckDefault} min={0} max={100}
            change={tugDeck => setQuay({ tugDeck })}/>}
          {towProfile && (automatic
            ? <small>Pont du remorqué · {Math.round(schematicAnchor(automatic, 'profile', 0).y)} % sur la vue automatique</small>
            : <Measure label="Pont du remorqué (%)" value={quay.towDeck ?? towDeckDefault} min={0} max={100}
              change={towDeck => setQuay({ towDeck })}/>)}
        </>}
      </>}
    </fieldset>
  </details>;
}
