import { useState } from 'react';
import { ChevronRight, Plus, Trash2 } from 'lucide-react';
import { AppDialog } from '../../components/AppDialog';
import { TowingJunctionDialog } from './TowingJunctionDialog';
import { rep, TowingMarkerDialog } from './TowingMarkerDialog';
import {
  allMarkers, bridleAngle, bridleLimitExceeded, marker, matchEquipment, MAX_EXTRA_LINES, MAX_MARKERS,
  type Marker, type TowingDraft,
} from './towingPlanModel';
import type { TowingPlanItem } from './towingPlanQueries';
import { markerLabel, useSymbolDesigns } from './towingSymbolCatalog';
import type { SymbolMap } from './towingSymbols';

interface Props {
  plan: TowingDraft;
  items: TowingPlanItem[];
  disabled: boolean;
  settings: SymbolMap;
  change: (patch: Partial<TowingDraft>) => void;
}

type Edit = { line: number; index: number; adding?: boolean };

export function TowingTrain({ plan, items, disabled, settings, change }: Props) {
  const designs = useSymbolDesigns();
  const [edit, setEdit] = useState<Edit>();
  const [remove, setRemove] = useState<number>();
  const [junction, setJunction] = useState<number>();
  const lines = [plan.markers, ...plan.extraLines ?? []];
  const full = allMarkers(plan).length >= MAX_MARKERS;
  const offset = (line: number) => lines.slice(0, line).flat().length;
  const otherIds = (line: number) => lines.filter((_, n) => n !== line).flatMap(rows => rows.flatMap(row => row.items.map(item => item.id)));
  function rowsFor({ line, index, adding }: Edit) {
    const rows = [...(lines[line] ?? [])];
    if (adding) rows.splice(index, 0, marker('line'));
    return rows;
  }
  function save(line: number, rows: Marker[]) {
    const previous = lines[line];
    lines[line] = rows;
    const same = previous?.length === rows.length && previous.every((row, i) => row.symbol === rows[i].symbol && row.leg === rows[i].leg);
    const layout = plan.layout;
    const adjusted = layout?.lines?.map((value, i) => i !== line || same ? value : {
      ...value, divisions: undefined, angle: rows[0].symbol === 'bridle' ? value.angle : undefined,
    });
    change({ markers: lines[0], extraLines: lines.slice(1), ...(adjusted && { layout: { ...layout, lines: adjusted } }) });
    setEdit(undefined);
    setJunction(undefined);
  }
  return <div className="tp-sidebar sp-panel">
    <header>
      <h2>Train de remorque</h2>
      <button className="sp-button sp-button--secondary" type="button" disabled={disabled || full || lines.length > MAX_EXTRA_LINES}
        onClick={() => setEdit({ line: lines.length, index: 0, adding: true })}><Plus size={15}/> Ajouter une ligne</button>
    </header>
    {lines.map((rows, line) => <section key={line}>
      <div className="tp-line-head">
        <h3>{line === 0 ? 'Ligne principale' : 'Ligne ' + (line + 1)}</h3>
        <div className="tp-arrows">
          {line > 0 && <button className="sp-button sp-button--secondary" disabled={disabled} type="button" aria-label={'Supprimer la ligne ' + (line + 1)}
            onClick={() => setRemove(line)}><Trash2 size={15}/></button>}
          <button className="sp-button sp-button--secondary" type="button" disabled={disabled || full}
            aria-label={line ? 'Ajouter un repère à la ligne ' + (line + 1) : 'Ajouter un repère'} title="Ajouter un repère"
            onClick={() => setEdit({ line, index: rows.length - (line ? 0 : 1), adding: true })}><Plus size={17}/></button>
        </div>
      </div>
      {rows[0].symbol === 'bridle' && <button className="tp-assemble sp-button sp-button--secondary" type="button" disabled={disabled}
        onClick={() => setJunction(line)} aria-label={'Assembler la patte d’oie · Ligne ' + (line + 1)}>
        <svg width="35" height="20" viewBox="0 0 35 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="M1 1L12 7M1 19L12 13M12 3L25 10 12 17ZM25 10H35"/>
          <circle cx="15" cy="8" r=".7"/><circle cx="15" cy="12" r=".7"/><circle cx="20" cy="10" r=".7"/>
        </svg>Assembler la patte d’oie
      </button>}
      {rows.map((row, i) => {
        const unavailable = row.items.some(s => !matchEquipment(items, s));
        const certificates = row.items.map(s => matchEquipment(items, s)?.certificates.length ?? 0);
        const status = unavailable ? 'À remplacer' : row.items.length ? 'N° ' + row.items.map(s => s.reference).join(' / ') : row.symbol === 'winch' ? 'Point fixe' : 'À choisir';
        const angle = bridleAngle(row);
        return <button key={i} type="button" className="tp-marker" disabled={disabled} onClick={() => setEdit({ line, index: i })}>
          <span className="tp-number">{rep(offset(line) + i + 1)}</span><span><strong>{markerLabel(row, designs)}</strong>
            <small className={unavailable ? 'tp-caution' : ''}>{status}
              {!unavailable && certificates.length > 0 && (certificates.includes(0)
                ? <span className="tp-caution"> · Certificat manquant</span>
                : <span className="tp-ok"> · Certificat joint</span>)}
            </small>
            {row.symbol === 'bridle' && plan.layout?.lines?.[line]?.angle != null &&
              <small>Ouverture du dessin · {plan.layout.lines[line].angle?.toLocaleString('fr-FR')}°</small>}
            {angle !== null && <small className={bridleLimitExceeded(row) ? 'tp-caution' : ''}>
              Angle · {angle.toLocaleString('fr-FR', { maximumFractionDigits: 2 })}°{bridleLimitExceeded(row) ? ' · Limite dépassée' : ''}
            </small>}
          </span><ChevronRight size={16}/>
        </button>;
      })}
    </section>)}
    {full && <small>Les dix repères du tableau A3 sont utilisés.</small>}
    {edit && <TowingMarkerDialog vessel={plan.vessel} inventory={items} settings={settings} offset={offset(edit.line)}
      taken={otherIds(edit.line)}
      rows={rowsFor(edit)} index={edit.index} adding={!!edit.adding} onClose={() => setEdit(undefined)}
      onSave={rows => save(edit.line, rows)}/>}
    {junction !== undefined && <TowingJunctionDialog rows={lines[junction]} taken={otherIds(junction)}
      maximum={MAX_MARKERS - allMarkers(plan).length + lines[junction].length} inventory={items} settings={settings}
      onClose={() => setJunction(undefined)} onSave={rows => save(junction, rows)}/>}
    {remove !== undefined && <AppDialog title={'Supprimer la ligne ' + (remove + 1) + ' ?'} onClose={() => setRemove(undefined)}
      footer={<div className="app-dialog__actions">
        <button className="is-secondary" type="button" onClick={() => setRemove(undefined)}>Annuler</button>
        <button className="is-danger" type="button" onClick={() => {
          change({ extraLines: lines.slice(1).filter((_, i) => i + 1 !== remove),
            ...(plan.layout && { layout: { ...plan.layout, lines: plan.layout.lines?.filter((_, i) => i !== remove) } }) });
          setRemove(undefined);
        }}>Supprimer la ligne</button>
      </div>}><p>Les repères de cette ligne seront retirés du plan. Les autres seront renumérotés.</p></AppDialog>}
  </div>;
}
