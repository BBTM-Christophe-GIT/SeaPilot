import type { SymbolKind } from './towingPlanModel';
import { useSymbolDesigns, type SymbolDesigns } from './towingSymbolCatalog';
import { bowCurves, bowStart } from './towingShackle';
import { ropeTextures } from './towingRopes';

// The key follows the strokes used on the A3 sheet, including the shape of the braid.
const glyphs = {
  line: <>{[1, 13.5, 26, 38.5].map(x =>
    <image key={x} href={ropeTextures.line.src} x={x} width="12.5" height="20"/>)}</>,
  dyneema: <image href={ropeTextures.dyneema.src} x="1" width="50" height="20"/>,
  dyneema_eye: <image href={ropeTextures.dyneema_eye.src} x="1" width="50" height="20"/>,
  chain: <>{[2, 20, 38].map(x => <rect key={x} x={x} y="6" width="12" height="8" rx="4"/>)}<path d="M10 10H24M28 10H42"/></>,
  wire: <image href={ropeTextures.wire.src} x="1" width="50" height="20"/>,
  hook: <><path d="M31 4C13 -4 10 20 25 17Q30 16 34 10H38"/><circle cx="41" cy="10" r="3"/><path d="M30 5L35 11" stroke="var(--sp-primary)"/></>,
  plate: <><path d="M13 1L41 10 13 19Z" fill="var(--sp-primary-soft)"/><circle cx="17" cy="6" r="1.5"/><circle cx="17" cy="14" r="1.5"/><circle cx="32" cy="10" r="1.5"/></>,
  bridle: <><ellipse cx="9" cy="4" rx="5" ry="2.5"/><ellipse cx="9" cy="16" rx="5" ry="2.5"/><path d="M14 4L34 8M14 16L34 12" strokeDasharray="4 2"/><path d="M34 4L45 10 34 16Z"/></>,
  shackle: <g transform="translate(36 10) scale(-2.6 2.6)">
    <path d={'M' + bowStart.join(' ') + bowCurves.map(c => 'C' + c.join(' ')).join('')} strokeWidth=".94"/>
    <path d="M0 -2.58V2.58" stroke="var(--sp-text)" strokeWidth=".66"/>
    <path d="M-.57 -1.84H.57M-.57 1.84H.57" strokeWidth="1.06" strokeLinecap="round"/>
    <circle cx="0" cy="-2.99" r=".55" strokeWidth=".46"/>
  </g>,
  winch: <><circle cx="26" cy="10" r="7"/><circle cx="26" cy="10" r="3"/><path d="M5 10H19"/></>,
};

export function SymbolSample({ symbol, designs }: { symbol: SymbolKind; designs?: SymbolDesigns }) {
  const active = useSymbolDesigns();
  const image = symbol !== 'winch' && (designs ?? active)[symbol]?.image;
  return <svg viewBox="0 0 52 20" width="52" height="20" className={'tp-symbol tp-symbol-' + symbol}
    aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
    {image ? <image href={image} width="52" height="20"/> : glyphs[symbol]}
  </svg>;
}
