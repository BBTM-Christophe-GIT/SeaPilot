import type { ProjectTowedAssetRecord } from './projectQueries';

type Feature = 'hasBow' | 'hasSpud';

export function towedFeatureLabel(value: boolean | null) {
  return value == null ? 'Non renseigné' : value ? 'Oui' : 'Non';
}

interface Props {
  asset: Pick<ProjectTowedAssetRecord, Feature>;
  onChange: (field: Feature, value: boolean | null) => void;
  disabled?: boolean;
}

export function ProjectTowedFeatures({ asset, onChange, disabled }: Props) {
  return <>
    {(['hasBow', 'hasSpud'] as const).map(field => (
      <label key={field}>
        <span>{field === 'hasBow' ? 'Étrave' : 'Spud'}</span>
        <select disabled={disabled} value={String(asset[field] ?? '')} onChange={event => {
          const value = event.currentTarget.value;
          onChange(field, value === '' ? null : value === 'true');
        }}>
          <option value="">Non renseigné</option>
          <option value="true">Oui</option>
          <option value="false">Non</option>
        </select>
      </label>
    ))}
  </>;
}
