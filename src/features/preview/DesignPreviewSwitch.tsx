import { useState } from 'react';
import { applyDesignPreviewAppearance, type DesignPreviewAppearance } from './designPreviewAppearance';

export function DesignPreviewSwitch() {
  const [appearance, setAppearance] = useState<DesignPreviewAppearance>(
    () => document.documentElement.dataset.seapilotDesign === 'current' ? 'current' : 'apple',
  );
  function choose(value: DesignPreviewAppearance) {
    applyDesignPreviewAppearance(value);
    setAppearance(value);
  }
  return (
    <div className="design-preview-control" role="group" aria-label="Comparer les apparences de SeaPilot">
      <span className="design-preview-caption" aria-hidden="true">Apparence</span>
      <div className="design-preview-segments">
        <button type="button" aria-pressed={appearance === 'current'} onClick={() => choose('current')}>Actuel</button>
        <button type="button" aria-pressed={appearance === 'apple'} onClick={() => choose('apple')}>Apple</button>
      </div>
    </div>
  );
}
