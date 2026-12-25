import { allMarkers, type TowingDraft } from './towingPlanModel';
import { breakingComparison } from './towingLoads';
import { strengthLabels } from './towingStrengthLabels';

export function TowingStrengthPanel({ plan, disabled, change }: {
  plan: TowingDraft; disabled: boolean; change: (patch: Partial<TowingDraft>) => void;
}) {
  return <fieldset className="tp-fields tp-strength" disabled={disabled}>
    <legend>Résistance du train en traction</legend>
    <label className="tp-check">
      <input type="checkbox" checked={plan.showStrength === true}
        onChange={event => change({ showStrength: event.target.checked })}/>
      Afficher l’estimation sur le plan
    </label>
    {plan.showStrength && strengthLabels(plan).map(({ line, value, note }, i) =>
      <div key={line}>
        <strong>{line} · {value}</strong>
        {plan.secondTrain && <small>{i === (plan.extraLines?.length ?? 0) + 1 ? plan.secondTug?.name : plan.vessel}</small>}
        <small>{note}</small>
      </div>)}
    {allMarkers(plan).map((row, index) => row.items.map(item => {
      if (row.symbol === 'winch' || item.adjustment?.breaking == null) return null;
      const comparison = breakingComparison(row, item);
      return <div key={item.id}>
        <strong>Repère {index + 1} · {item.reference}</strong>
        <small>{comparison.summary}</small>
        {comparison.explanation && <small>{comparison.explanation}</small>}
      </div>;
    }))}
    {plan.showStrength && <details>
      <summary>Hypothèses de calcul</summary>
      <small>Estimation statique par ligne, hors treuil et points fixes. Elle ne donne ni la poussée, ni la charge admissible, ni une garantie de rupture.</small>
      <small>Vérifiez les charges de rupture sur les certificats. Les CMU arrondies sont signalées par ≈. Retenez la MBL de chaque brin avec ses terminaisons. N’attribuez pas celle de la patte d’oie complète à chacun des brins. Le calcul retient le maillon le plus faible en série.</small>
      <small>Avec deux brins identiques en longueur, tendus et équilibrés, la résistance du côté le plus faible est multipliée par 2 × cos(angle calculé / 2). L’ouverture graphique et les longueurs en série ne changent pas le résultat.</small>
      <small>La charge axiale de la manille de jonction fournit uniquement un plafond théorique en l’absence de valeur spécifique au montage. Vérifiez l’angle et les conditions du fabricant.</small>
      <small>Les chocs, les mouvements, les angles de travail des accessoires et l’usure peuvent réduire la résistance. Vérifiez le montage et les certificats.</small>
    </details>}
  </fieldset>;
}
