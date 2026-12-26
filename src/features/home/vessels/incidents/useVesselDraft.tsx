import { useState } from 'react';
import { reportHit, type ShipDraft } from '../../../workPermits/useShipContextMenu';
import type { Deck, ShipHit } from '../../../workPermits/vesselPlans';
import { isValidPolygon, MAX_POLYGON_VERTICES } from '../../../workPermits/workPermitGeometry';
import type { ExclusionZone, PlanPoint } from '../../../workPermits/workPermitQueries';
import type { EmbeddedPlan } from '../../../workPermits/workPermitPlans';
import type { Marker } from '../chartMarkers';

export function useVesselDraft(decks: Deck[], level: string, changeDeck: (deck: string) => void) {
  const [draft, setDraft] = useState<ShipDraft>();
  const [busy, setBusy] = useState(false);
  const [zones, setZones] = useState<ExclusionZone[]>([]);
  const [points, setPoints] = useState<PlanPoint[]>();
  const [error, setError] = useState('');
  const hit = draft?.hit;
  const permit = draft?.kind === 'permit';
  const deckKey = '3d-' + level;
  const marker: Marker | undefined = draft && hit && (!level || hit.key === deckKey)
    ? { id: 'draft', layer: draft.kind === 'permit' ? 'permits' : draft.kind, label: hit.name, hit } : undefined;

  function reset(next?: ShipDraft) {
    setDraft(next);
    setZones([]);
    setPoints(undefined);
    setError('');
  }
  function pick(point: ShipHit) {
    if (!draft || busy) return;
    setError('');
    if (points) {
      if (point.key !== deckKey) return setError('Placez tous les sommets sur le pont choisi.');
      if (points.length >= MAX_POLYGON_VERTICES) return setError('La zone peut avoir 40 sommets au maximum.');
      setPoints([...points, point.point]);
    } else {
      setDraft({ ...draft, hit: reportHit(point, decks) });
    }
  }
  function finish() {
    if (!points || !isValidPolygon(points)) return setError('Tracez au moins trois sommets distincts sans croiser les côtés.');
    setZones([...zones, { planKey: deckKey, points }]);
    setPoints(undefined);
    setError('');
  }
  const controls = <>
    {permit && <div className="work-permits-actions">
      {points ? <>
        <button type="button" disabled={!points.length} onClick={() => { setPoints(points.slice(0, -1)); setError(''); }}>Retirer le dernier sommet</button>
        <button type="button" onClick={() => { setPoints(undefined); setError(''); }}>Annuler le tracé</button>
        <button type="button" disabled={points.length < 3} onClick={finish}>Fermer la zone ({points.length})</button>
      </> : <>
        {zones.map((zone, index) => <button key={index} type="button" onClick={() => setZones(zones.filter(item => item !== zone))}>
          Retirer la zone {index + 1} · {decks.find(deck => '3d-' + deck.key === zone.planKey)?.label}
        </button>)}
        <button type="button" disabled={zones.length >= 30} onClick={() => {
          if (!level) changeDeck(hit?.key.slice(3) || 'main');
          setPoints([]);
        }}>Tracer une zone d’exclusion</button>
      </>}
    </div>}
    {error && <p role="alert">{error}</p>}
  </>;
  const plan: EmbeddedPlan = { hit, zones, drawing: !!points, controls };
  return { draft, marker, plan, points, pick, reset, busy, setBusy };
}
