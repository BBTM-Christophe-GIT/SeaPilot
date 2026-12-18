import type { TowingDraft } from './towingPlanModel';
import { strengthLabels } from './towingStrengthLabels';

export function TowingStrengthPanel({ plan, disabled, change }: {
  plan: TowingDraft; disabled: boolean; change: (patch: Partial<TowingDraft>) => void;
}) {
  return <fieldset className="tp-fields tp-strength" disabled={disabled}>
    <legend>Résistance du train en traction</legend>
    <label className="tp-check">
      <input type="checkbox" checked={plan.showStrength !== false}
        onChange={event => change({ showStrength: event.target.checked })}/>
      Afficher l’estimation sur le plan
    </label>
    {strengthLabels(plan).map(({ line, value, note }, i) =>
      <div key={line}>
        <strong>{line} · {value}</strong>
        {plan.secondTrain && <small>{i === (plan.extraLines?.length ?? 0) + 1 ? plan.secondTug?.name : plan.vessel}</small>}
        <small>{note}</small>
      </div>)}
    <details>
      <summary>Hypothèses de calcul</summary>
      <small>Estimation statique par ligne, hors treuil et points fixes. Elle ne donne ni la poussée, ni la charge admissible, ni une garantie de rupture.</small>
      <small>Utilisez les charges minimales de rupture (MBL) documentées en tf ou kN. Retenez la MBL de chaque brin avec ses terminaisons. N’attribuez pas celle de la patte d’oie complète à chacun des brins. Le calcul retient le maillon le plus faible en série.</small>
      <small>Avec deux brins identiques en longueur, tendus et équilibrés, la résistance du côté le plus faible est multipliée par 2 × cos(angle calculé / 2). L’ouverture graphique et les longueurs en série ne changent pas le résultat.</small>
      <small>La manille de jonction utilise directement la charge résultante des deux brins documentée par le fabricant. Vérifiez que cette valeur s’applique à l’angle calculé et au montage représenté.</small>
      <small>Les chocs, les mouvements, les angles de travail des accessoires et l’usure peuvent réduire la résistance. Vérifiez le montage et les certificats.</small>
    </details>
  </fieldset>;
}
