import { useEffect, useRef, useState } from 'react';
import { Anchor, ArrowDown, ArrowUp, ChevronRight, Plus, Settings2, Trash2 } from 'lucide-react';
import { AppDialog } from '../../components/AppDialog';
import { planBreaking } from './towingStrength';
import { junctionParts } from './towingJunction';
import { TowingJunctionDialog } from './TowingJunctionDialog';
import { movableMarker, rep, TowingMarkerDialog } from './TowingMarkerDialog';
import {
  bridleAngle, bridleLimitExceeded, bridleRatingLabel, equipmentSnapshot, marker, matchEquipment, MAX_EXTRA_LINES, MAX_MARKERS, planLines, sameBridleRating, sharedLength,
  type Marker, type TowingDraft,
} from './towingPlanModel';
import type { TowingPlanItem } from './towingPlanQueries';
import { markerLabel, useSymbolDesigns } from './towingSymbolCatalog';
import type { SymbolMap } from './towingSymbols';
import './towingTrain.css';

interface Props {
  plan: TowingDraft;
  items: TowingPlanItem[];
  secondItems?: TowingPlanItem[];
  addSecond?: () => void;
  onConnections?: (line: number) => void;
  disabled: boolean;
  onSymbols?: () => void;
  settings: SymbolMap;
  change: (patch: Partial<TowingDraft>) => void;
}

type Edit = { line: number; index: number; adding?: boolean };
type Removal = { line: number; index?: number };

function lengthLabel({ symbol, bridle, lengthM }: Marker) {
  const format = (n: number) => n.toLocaleString('fr-FR', { maximumSignificantDigits: 17 }) + ' m';
  if (symbol === 'bridle' && bridle?.port && bridle.starboard) {
    return bridle.port === bridle.starboard ? '2 × ' + format(bridle.port)
      : 'Bâbord ' + format(bridle.port) + ' · Tribord ' + format(bridle.starboard);
  }
  return lengthM ? format(lengthM) : '';
}

function withoutMarker(rows: Marker[], index: number) {
  const bridle = rows[index].symbol === 'bridle';
  return rows.filter((row, i) => i !== index && !(bridle && (row.leg || row.junction)));
}

export function TowingTrain({ plan, items, secondItems = [], disabled, settings, change, onSymbols, addSecond, onConnections }: Props) {
  const designs = useSymbolDesigns();
  const [edit, setEdit] = useState<Edit>();
  const [remove, setRemove] = useState<Removal>();
  const [junction, setJunction] = useState<number>();
  const panel = useRef<HTMLDivElement>(null);
  const focusAfterChange = useRef<{ number: number; direction?: number } | null>(null);
  const lines = planLines(plan);
  const primaryCount = 1 + (plan.extraLines?.length ?? 0);
  const second = (line: number) => !!plan.secondTrain && line === primaryCount;
  const central = (rows: Marker[]) => rows[0].symbol === 'bridle' ? junctionParts(rows).plate : undefined;
  const fixed = (line: number) => line === 0 || second(line);
  const inventory = (line: number) => second(line) ? secondItems : items;
  const offset = (line: number) => lines.slice(0, Math.min(primaryCount, line)).flat().length;
  const available = (line: number) => MAX_MARKERS - (second(line) ? lines[line].length : offset(primaryCount));
  const otherIds = (line: number) => lines.filter((_, n) => n !== line && second(n) === second(line))
    .flatMap(rows => rows.flatMap(row => row.items.map(item => item.id)));
  const remaining = remove?.index == null ? [] : withoutMarker(lines[remove.line], remove.index);
  const removedBridle = remove?.index === 0 && lines[remove.line][0].symbol === 'bridle';
  const pins = remove && removedBridle ? lines[remove.line].filter(row => row.leg).length : 0;

  // Positions are renumbered on each change. Keep keyboard focus on the moved
  // equipment instead of the item that took its former place.
  useEffect(() => {
    const next = focusAfterChange.current;
    if (!next) return;
    focusAfterChange.current = null;
    const chip = panel.current?.querySelector('[data-marker="' + next.number + '"]');
    const action = chip?.querySelector<HTMLButtonElement>('[data-move="' + next.direction + '"]:enabled');
    (action ?? chip?.querySelector<HTMLButtonElement>('.tp-marker'))?.focus();
  }, [plan]);

  function rowsFor({ line, index, adding }: Edit) {
    const rows = [...(lines[line] ?? [])];
    if (adding) rows.splice(index, 0, marker('line'));
    return rows;
  }
  function save(line: number, rows: Marker[]) {
    const previous = lines[line];
    const updated = lines.slice(0, primaryCount);
    const inserting = !previous;
    if (inserting) updated.push(rows);
    else if (!second(line)) updated[line] = rows;
    const same = previous?.length === rows.length && previous.every((row, i) => row.symbol === rows[i].symbol && row.leg === rows[i].leg);
    const before = previous?.[0]?.bridle;
    const after = rows[0].bridle;
    const measured = before?.port !== after?.port || before?.starboard !== after?.starboard || before?.spacing !== after?.spacing;
    const layout = plan.layout;
    const adjusted = layout?.lines?.map((value, i) => i !== line || (same && !measured) ? value : {
      ...value, divisions: same ? value.divisions : undefined, angle: !measured && rows[0].symbol === 'bridle' ? value.angle : undefined,
    });
    // Keep the second train's two sets of anchors attached to its own line.
    if (inserting && plan.secondTrain && adjusted && adjusted.length > primaryCount) adjusted.splice(primaryCount, 0, {});
    change({ ...(second(line) ? { secondTrain: rows } : { markers: updated[0], extraLines: updated.slice(1) }),
      ...(adjusted && { layout: { ...layout, lines: adjusted } }) });
    setEdit(undefined);
    setJunction(undefined);
  }
  function move(line: number, index: number, direction: -1 | 1) {
    const rows = [...lines[line]];
    const to = index + direction;
    [rows[index], rows[to]] = [rows[to], rows[index]];
    focusAfterChange.current = { number: offset(line) + to + 1, direction };
    save(line, rows);
  }

  function confirmRemoval() {
    if (!remove || disabled) return;
    const { line, index } = remove;
    if (remaining.length && index != null) {
      focusAfterChange.current = { number: offset(line) + Math.min(index + 1, remaining.length) };
      save(line, remaining);
    } else if (line > 0) {
      focusAfterChange.current = { number: offset(line) };
      change({ ...(second(line) ? { secondTrain: undefined } : { extraLines: plan.extraLines?.filter((_, i) => i + 1 !== line) }),
        ...(plan.layout && { layout: { ...plan.layout, lines: plan.layout.lines?.filter((_, i) => i !== line) } }) });
    }
    setRemove(undefined);
  }

  return <div ref={panel} className="tp-train tp-tool-body">
    <header>
      {onSymbols && <button type="button" className="sp-button sp-button--secondary" disabled={disabled}
        onClick={onSymbols}><Settings2 size={15}/>Symboles</button>}
      <button className="sp-button sp-button--secondary" type="button" disabled={disabled || !available(0) || primaryCount > MAX_EXTRA_LINES}
        onClick={() => setEdit({ line: lines.length, index: 0, adding: true })}><Plus size={15}/> Ajouter une ligne</button>
    </header>
    {plan.secondTug && !plan.secondTrain && addSecond && <button className="sp-button sp-button--secondary tp-assemble"
      type="button" disabled={disabled} onClick={addSecond}><Plus size={15}/>Créer le train de {plan.secondTug.name}</button>}
    {lines.map((rows, line) => <section className="tp-train-line" key={line} data-second={second(line) || undefined}>
      <div className="tp-line-head">
        <h3 tabIndex={second(line) ? -1 : undefined}>{line === 0 ? 'Ligne principale' : 'Ligne ' + (line + 1)}
          {plan.secondTrain && <small>{second(line) ? plan.secondTug?.name : plan.vessel}</small>}</h3>
        <div className="tp-arrows">
          {line > 0 && <button className="sp-button sp-button--secondary" disabled={disabled} type="button" aria-label={second(line) ? 'Supprimer le deuxième train' : 'Supprimer la ligne ' + (line + 1)}
            onClick={() => setRemove({ line })}><Trash2 size={15}/></button>}
          <button className="sp-button sp-button--secondary" type="button" disabled={disabled || !available(line)}
            aria-label={line ? 'Ajouter un repère à la ligne ' + (line + 1) : 'Ajouter un repère'} title="Ajouter un repère"
            onClick={() => setEdit({ line, index: rows.length - Number(fixed(line)), adding: true })}><Plus size={17}/></button>
        </div>
      </div>
      {plan.secondTrain && onConnections && (!plan.layout?.push || second(line)) &&
        <button type="button" className="sp-button sp-button--secondary tp-assemble"
          disabled={disabled} onClick={() => onConnections(line)} aria-label={'Placer les connexions · Ligne ' + (line + 1)}>
          <Anchor size={15}/>Placer les connexions
        </button>}
      {second(line) && plan.secondTug?.kind === 'generic' && <small>Remorqueur générique · Renseignez les caractéristiques dans chaque repère.</small>}
      {rows[0].symbol === 'bridle' && <button className="tp-assemble sp-button sp-button--secondary" type="button" disabled={disabled}
        onClick={() => setJunction(line)} aria-label={'Assembler la patte d’oie · Ligne ' + (line + 1)}>
        <svg width="35" height="20" viewBox="0 0 35 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          {rows.some(row => row.junction) ? <path d="M1 1L12 9M1 19L12 11M24 7C7 0 7 20 24 13M24 4V16M24 10H35"/> : <>
            <path d="M1 1L12 7M1 19L12 13M12 3L25 10 12 17ZM25 10H35"/>
            <circle cx="15" cy="8" r=".7"/><circle cx="15" cy="12" r=".7"/><circle cx="20" cy="10" r=".7"/>
          </>}
        </svg>Assembler la patte d’oie
      </button>}
      {rows.map((row, i) => {
        const unavailable = row.items.some(s => !matchEquipment(inventory(line), s));
        const refreshed = unavailable ? [] : row.items.map(item => ({
          ...equipmentSnapshot(matchEquipment(inventory(line), item)!), bridleSide: item.bridleSide,
        }));
        const changed = refreshed.some((fresh, n) => {
          const saved = row.items[n];
          return fresh.lengthM !== saved.lengthM || (fresh.factor ?? 5) !== (saved.factor ?? 5)
            || fresh.swl !== saved.swl || (fresh.mbl || '') !== (saved.mbl || '')
            || (row.junction && !sameBridleRating(saved, fresh));
        });
        const certificates = row.items.map(s => matchEquipment(inventory(line), s)?.certificates.length ?? 0);
        const status = unavailable ? 'À remplacer' : row.items.length ? 'N° ' + row.items.map(s => s.reference).join(' / ') : row.symbol === 'winch' ? 'Point fixe'
          : second(line) && plan.secondTug?.kind === 'generic' ? 'Saisie manuelle' : 'À choisir';
        const length = lengthLabel(row);
        const angle = bridleAngle(row);
        const number = offset(line) + i + 1;
        const label = 'le repère ' + rep(number);
        const connector = central(rows);
        const movable = !disabled && movableMarker(row, connector);
        const removable = row.symbol !== 'winch' && (!fixed(line) || withoutMarker(rows, i).length >= 2);
        return <div className="tp-train-chip" key={i} data-marker={number}>
          <button type="button" className="tp-marker" disabled={disabled} onClick={() => setEdit({ line, index: i })}>
            <span className="tp-number">{rep(number)}</span><span><strong>{markerLabel(row, designs)}</strong>
              <small className={unavailable ? 'tp-caution' : ''}>{status}{length && ' · ' + length}
                {!unavailable && certificates.length > 0 && (certificates.includes(0)
                  ? <span className="tp-caution"> · Certificat manquant</span>
                  : <span className="tp-ok"> · Certificat joint</span>)}
              </small>
              {row.junction && <small>CRM / MBL · {planBreaking(row, rows[0]) || 'À vérifier'}</small>}
              {row.symbol === 'bridle' && plan.layout?.lines?.[line]?.angle != null &&
                <small>Ouverture du dessin · {plan.layout.lines[line].angle?.toLocaleString('fr-FR')}°</small>}
              {angle !== null && <small className={bridleLimitExceeded(row) ? 'tp-caution' : ''}>
                Angle · {angle.toLocaleString('fr-FR', { maximumFractionDigits: 2 })}°{bridleLimitExceeded(row) ? ' · Limite dépassée' : ''}
              </small>}
            </span><ChevronRight size={16} aria-hidden="true"/>
          </button>
          <div className="tp-train-tools">
            <button type="button" className="sp-button sp-button--secondary" data-move="-1"
              aria-label={'Monter ' + label} title={'Monter ' + label}
              disabled={!movable || !movableMarker(rows[i - 1], connector)} onClick={() => move(line, i, -1)}>
              <ArrowUp size={16} aria-hidden="true"/>
            </button>
            <button type="button" className="sp-button sp-button--secondary" data-move="1"
              aria-label={'Descendre ' + label} title={'Descendre ' + label}
              disabled={!movable || !movableMarker(rows[i + 1], connector)} onClick={() => move(line, i, 1)}>
              <ArrowDown size={16} aria-hidden="true"/>
            </button>
            <button type="button" className="sp-button sp-button--secondary tp-train-delete"
              aria-label={'Supprimer ' + label} disabled={disabled || !removable}
              title={row.symbol === 'winch' ? 'Point fixe du remorqueur' : !removable
                ? 'Conservez au moins un repère avant le point fixe.' : 'Supprimer ' + label + ' du plan'}
              onClick={() => setRemove({ line, index: i })}>
              <Trash2 size={16} aria-hidden="true"/>
            </button>
          </div>
          {changed &&
            <button type="button" className="sp-button sp-button--secondary tp-refresh-rating" disabled={disabled}
              onClick={() => save(line, rows.map(part => part === row ? { ...row, items: refreshed, capacity: '', breaking: '',
                lengthM: row.symbol === 'bridle' ? undefined : sharedLength(refreshed) } : part))}>
              {row.junction && refreshed[0]?.bridleMbl ? 'Actualiser la manille de jonction · ' + bridleRatingLabel(refreshed[0])
                : 'Reprendre les valeurs du registre · ' + rep(number)}
            </button>}
        </div>;
      })}
    </section>)}
    {!available(0) && <small>{plan.secondTrain ? 'Les dix repères du premier remorqueur sont utilisés.' : 'Les dix repères du tableau A3 sont utilisés.'}</small>}
    {plan.secondTrain?.length === MAX_MARKERS && <small>Les dix repères du deuxième train sont utilisés.</small>}
    {edit && <TowingMarkerDialog vessel={second(edit.line) ? plan.secondTug!.name : plan.vessel} inventory={inventory(edit.line)} settings={settings} offset={offset(edit.line)}
      taken={otherIds(edit.line)}
      rows={rowsFor(edit)} index={edit.index} adding={!!edit.adding} onClose={() => setEdit(undefined)}
      onSave={rows => save(edit.line, rows)}/>}
    {junction !== undefined && <TowingJunctionDialog rows={lines[junction]} taken={otherIds(junction)}
      maximum={available(junction) + lines[junction].length} inventory={inventory(junction)} settings={settings}
      onClose={() => setJunction(undefined)} onSave={rows => save(junction, rows)}/>}
    {remove && <AppDialog title={remaining.length && remove.index != null
      ? 'Supprimer le repère ' + rep(offset(remove.line) + remove.index + 1) + ' ?'
      : second(remove.line) ? 'Supprimer le train de ' + plan.secondTug?.name + ' ?' : 'Supprimer la ligne ' + (remove.line + 1) + ' ?'} onClose={() => setRemove(undefined)}
      footer={<div className="app-dialog__actions">
        <button className="is-secondary" type="button" onClick={() => setRemove(undefined)}>Annuler</button>
        <button className="is-danger" type="button" disabled={disabled} onClick={confirmRemoval}>
          {remaining.length ? 'Supprimer le repère' : 'Supprimer la ligne'}
        </button>
      </div>}>
      {remove.index != null && <p>« {markerLabel(lines[remove.line][remove.index], designs)} » sera retiré du plan.</p>}
      {pins > 0 && <p>{pins === 1 ? 'La manille de brin associée sera également retirée.'
        : 'Les deux manilles de brin associées seront également retirées.'}</p>}
      {removedBridle && lines[remove.line].some(row => row.junction) && <p>La manille de jonction sera également retirée.</p>}
      {remove.index != null && lines[remove.line][remove.index].junction && <p>Le dessin reprendra la plaque triangulaire par défaut.</p>}
      {!remaining.length && <p>{remove.index != null ? 'La ligne deviendra vide et sera supprimée.' : 'Tous les repères de cette ligne seront retirés du plan.'}</p>}
      <p>Les autres repères seront renumérotés. Les registres de matériel resteront inchangés.</p>
    </AppDialog>}
  </div>;
}
