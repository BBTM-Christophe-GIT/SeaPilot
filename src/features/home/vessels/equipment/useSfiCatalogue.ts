import { useEffect, useState } from 'react';

export type SfiCatalogue = typeof import('./sfi/catalogue');

export function useSfiCatalogue(enabled: boolean) {
  const [catalogue, setCatalogue] = useState<SfiCatalogue | null>();
  useEffect(() => {
    if (!enabled || catalogue !== undefined) return;
    let active = true;
    void import('./sfi/catalogue').then(data => { if (active) setCatalogue(data); })
      .catch(() => { if (active) setCatalogue(null); });
    return () => { active = false; };
  }, [enabled, catalogue]);
  return catalogue;
}
