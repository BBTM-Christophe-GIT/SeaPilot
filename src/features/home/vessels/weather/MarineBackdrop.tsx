import { memo, useId } from 'react';

type Kind = 'clear' | 'fair' | 'partly' | 'cloudy' | 'rain' | 'snow' | 'sleet' | 'thunder' | 'fog';
const labels: Record<Kind, string> = {
  clear: 'Ensoleillé', fair: 'Peu nuageux', partly: 'Éclaircies', cloudy: 'Nuageux', rain: 'Pluvieux',
  snow: 'Neige', sleet: 'Pluie et neige', thunder: 'Orageux', fog: 'Brouillard',
};

export function skyCondition(symbol?: string): { kind: Kind; night: boolean; label: string } | undefined {
  if (!symbol) return;
  const [code, suffix] = symbol.split('_');
  const night = suffix === 'night' || suffix === 'polartwilight';
  const kind = code.includes('thunder') ? 'thunder' : code.includes('sleet') ? 'sleet' : code.includes('snow') ? 'snow'
    : code.includes('rain') ? 'rain' : code === 'cloudy' ? 'cloudy' : code === 'partlycloudy' ? 'partly'
    : code === 'fair' ? 'fair' : code === 'clearsky' ? 'clear' : code === 'fog' ? 'fog' : undefined;
  if (kind) return { kind, night, label: night && kind === 'clear' ? 'Nuit claire' : labels[kind] };
}

// One static sky behind the transparent canvas. No directional or sea-state data enters the illustration.
export const MarineBackdrop = memo(function MarineBackdrop({ kind, night, windy }: {
  kind?: Kind; night?: boolean; windy: boolean;
}) {
  const id = useId();
  if (!kind && !windy) return null;
  const bright = kind === 'clear' || kind === 'fair' || kind === 'partly';
  const wet = kind === 'rain' || kind === 'thunder' || kind === 'sleet';
  const overcast = kind && !bright && kind !== 'fog';
  const clouds = overcast || kind === 'partly' || kind === 'fair';
  return <span className="hv-marine" aria-hidden="true" data-sky={kind} data-night={night} data-windy={windy} data-overcast={!!overcast}>
    {bright && <span className="hv-sun" />}
    {clouds && <svg className="hv-clouds" viewBox="0 0 1000 300" preserveAspectRatio="none">
      <defs>
        <linearGradient id={id + '-fill'} x2="0" y2="1">
          <stop stopColor="var(--sp-surface)" />
          <stop offset="1" stopColor="var(--sp-shell-regulatory)" stopOpacity=".55" />
        </linearGradient>
        <path id={id} fill={'url(#' + id + '-fill)'} d="M0 76 Q5 48 36 52 Q46 19 83 29
          C98 -12 168 -13 181 35 Q214 28 227 55 Q259 50 271 76 C242 90 43 90 0 76Z" />
      </defs>
      <use href={'#' + id} transform="translate(-65 61) scale(1.16 .92)" opacity=".74" />
      <use href={'#' + id} transform={kind === 'fair' ? 'translate(863 78) scale(.85 .74)' : 'translate(681 75) scale(1.44 .96)'} />
      {kind !== 'fair' && <use href={'#' + id} transform="translate(259 21) scale(1.2 .89)" opacity=".76" />}
      {overcast && <>
        <use href={'#' + id} transform="translate(480 -62) scale(2.5 1.98)" opacity=".81" />
        <use href={'#' + id} transform="translate(-127 -53) scale(2.76 1.89)" />
        <use href={'#' + id} transform="translate(258 52) scale(1.84 1.24)" opacity=".84" />
      </>}
      {kind === 'thunder' && <path d="M820 138l-34 51h23l-15 44 49-64h-25l21-31z" fill="var(--sp-shell-planning)" />}
    </svg>}
    {(wet || kind === 'snow') && <svg className="hv-precipitation" width="100%" height="100%">
      <defs><pattern id={id + '-drops'} patternUnits="userSpaceOnUse" width="83" height="76">
        {wet && <path d="M5 9v8 M34 58v10 M62 29v12 M78 70v4 M17 35v6 M49 2v5" stroke="var(--sp-surface)" strokeWidth="1.8" strokeLinecap="round" />}
        {(kind === 'snow' || kind === 'sleet') && <g fill="var(--sp-surface)">
          <circle cx="22" cy="12" r="2.4" /><circle cx="61" cy="52" r="3" /><circle cx="35" cy="42" r="1.8" />
        </g>}
      </pattern></defs>
      <rect width="100%" height="100%" fill={'url(#' + id + '-drops)'} />
    </svg>}
  </span>;
});
