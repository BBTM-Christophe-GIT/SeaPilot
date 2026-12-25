import { TriangleAlert } from 'lucide-react';
import { assessSeaOperationUkc, isNegativeSeaOperationUkc } from './seaOperationUkc';
import './seaOperationUkc.css';

export function SeaOperationUkcIndicator({ value, draftMeters, approximate = false }: { value: string; draftMeters?: number | null; approximate?: boolean }) {
  const assessment = assessSeaOperationUkc(value, draftMeters, approximate);
  const negative = isNegativeSeaOperationUkc(value, approximate);
  if (!assessment && !negative) return <span className="so-ukc-unclassified" title={value.trim() ? 'Indicateur indisponible : renseignez une UKC numérique en mètres et le tirant d’eau du navire.' : undefined}>{value.trim() || 'À renseigner'}</span>;
  const displayedValue = approximate && assessment ? `≈ ${assessment.valueMeters.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m` : assessment?.formattedValue ?? value.trim();
  const title = [negative && 'UKC négative.', approximate && 'Estimation statique du modèle, incertitude totale non quantifiée.', assessment?.tooltip].filter(Boolean).join(' ');
  return <span role="img" className={assessment ? `so-ukc-pill is-${assessment.level}` : 'so-ukc-unclassified'} title={title} aria-label={`${displayedValue} — ${negative ? 'UKC négative' : assessment?.label}`}>
    {assessment?.level !== 'success' && <TriangleAlert size={13} aria-hidden="true" />}
    <span>{displayedValue}{negative && <><br /><strong className="so-ukc-negative">UKC négative</strong></>}</span>
  </span>;
}
