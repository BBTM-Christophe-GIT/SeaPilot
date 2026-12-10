export type DesignPreviewAppearance = 'apple' | 'current';

const storageKey = 'seapilot:apple-design-demo:appearance';

export function readDesignPreviewAppearance(): DesignPreviewAppearance {
  try {
    return window.sessionStorage.getItem(storageKey) === 'current' ? 'current' : 'apple';
  } catch {
    return 'apple';
  }
}

export function applyDesignPreviewAppearance(appearance: DesignPreviewAppearance) {
  document.documentElement.dataset.seapilotDesign = appearance;
  try {
    window.sessionStorage.setItem(storageKey, appearance);
  } catch {
    // The comparison remains available when the browser disallows storage.
  }
}
