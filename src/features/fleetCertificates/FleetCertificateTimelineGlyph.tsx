const glyphs = {
  "extincteur": <>
    <path d="M8.1 7.3h5.2V5.8h1.3l2.5 2.3" fill="none" stroke="#812633" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M9.8 5.7V3.9h4.5" fill="none" stroke="#812633" strokeWidth="1.7" strokeLinecap="round"/>
    <path d="M13.5 6.7h2.1c2.4 0 4 2.1 4 4.4v4l-1.1 1.3" fill="none" stroke="#364a54" strokeWidth="1.6" strokeLinecap="round"/>
    <path d="M9 8h3.8a3.3 3.3 0 0 1 3.3 3.3v7.5a2.1 2.1 0 0 1-2.1 2.1H7.8a2.1 2.1 0 0 1-2.1-2.1v-7.5A3.3 3.3 0 0 1 9 8z" fill="#c5353e"/>
    <path d="M8.3 13.5h5.2" stroke="#fff" strokeWidth="1.4" strokeLinecap="round"/>
  </>,
  "extinction-fixe": <>
    <rect x="1.5" y="1.5" width="21" height="21" rx="3" fill="#b92332"/>
    <rect x="4" y="9" width="11" height="6.5" rx="2.8" fill="#fff"/>
    <path d="M5.5 15.8v1.7m7-1.7v1.7M14.8 11.6h2.1" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round"/>
    <path d="M18 14.8c-1.3-1.7-.5-2.5.2-3.5.1.7.6.9.9 1.3.2-1.2.7-2 1.4-2.6.1 1.7 1.3 2.4 1.1 3.5-.2 1.8-2.3 2.8-3.6 1.3z" fill="#fff"/>
  </>,
  "radeau": <>
    <rect x="1.5" y="1.5" width="21" height="21" rx="3" fill="#127149"/>
    <path d="M5.8 13.3 9 7.5h6l3.2 5.8zm4.4-3.8-1.1 2.2h5.8l-1.1-2.2z" fill="#fff" fillRule="evenodd"/>
    <path d="M3.9 13.1h16.2l-1.6 3.2H5.5z" fill="#fff" stroke="#fff" strokeWidth=".8" strokeLinejoin="round"/>
    <path d="M4.6 18.8c2 .9 3.7.9 5.8 0 1.2-.5 2-.5 3.2 0 2.1.9 3.8.9 5.8 0" fill="none" stroke="#fff" strokeWidth="1.35" strokeLinecap="round"/>
  </>,
  "vfi": <>
    <path d="m8.7 3.5-4 2L3.8 11l1 9.1a.9.9 0 0 0 .9.8h12.6a.9.9 0 0 0 .9-.8l1-9.1-.9-5.5-4-2a3.3 3.3 0 0 1-6.6 0z" fill="#ed873a" stroke="#7f441d" strokeWidth="1.3" strokeLinejoin="round"/>
    <path d="M12 9v11.2" fill="none" stroke="#7f441d" strokeWidth="1.3"/>
    <path d="M6.9 14.8h3.6m3 0h3.6" fill="none" stroke="#fff" strokeWidth="1.65" strokeLinecap="round"/>
  </>,
  "casque-pompier": <>
    <path d="M4.6 15.1v4.7l3.6 1.1 1-4.1" fill="#424952" stroke="#382c30" strokeWidth="1.25" strokeLinejoin="round"/>
    <path d="M4 14.8C3.9 9 6.7 5.3 10.1 4.7l.5-1.6h2.7l.7 1.6c3.5.8 5.9 4.9 6.1 9.2l2 .9-.3 1.9c-6.7-1.4-12.8-.7-19.8 2l-.4-2.1z" fill="#c63737" stroke="#702a2c" strokeWidth="1.45" strokeLinejoin="round"/>
    <path d="m12 6.2 3.2 1.1-.4 3.6c-.2 1.1-1.5 2-2.8 2.6-1.4-.7-2.6-1.5-2.8-2.6l-.4-3.6z" fill="#ffda74" stroke="#7b402b" strokeWidth="1"/>
    <path d="M4.7 15.4c4.8-1.7 10.2-2.1 15-1.3" fill="none" stroke="#ffda74" strokeWidth="1.25" strokeLinecap="round"/>
  </>,
  "combinaison": <>
    <path d="m8 8.5-5.2 3.4-.7 3.1 2.5.9 2.9-3.3.4 3.5-1.6 5h3.5l2.2-4.4 2.2 4.4h3.5l-1.6-5 .4-3.5 2.9 3.3 2.5-.9-.7-3.1L16 8.5z" fill="#f3b84b" stroke="#825216" strokeWidth="1.25" strokeLinejoin="round"/>
    <circle cx="12" cy="5.4" r="3" fill="#f3b84b" stroke="#825216" strokeWidth="1.25"/>
    <path d="M12 9.9v5.3" stroke="#825216" strokeWidth="1.35" strokeLinecap="round"/>
  </>,
  "pharmacie": <>
    <path d="M8.4 6.5V4.6c0-.7.4-1.1 1.1-1.1h5c.7 0 1.1.4 1.1 1.1v1.9" fill="none" stroke="#256954" strokeWidth="1.5"/>
    <rect x="3.1" y="6.5" width="17.8" height="13.8" rx="2.4" fill="#e8f4ec" stroke="#256954" strokeWidth="1.45"/>
    <path d="M10.4 9.1h3.2v2.6h2.7v3.2h-2.7v2.7h-3.2v-2.7H7.7v-3.2h2.7z" fill="#12724d"/>
  </>,
  "defibrillateur": <>
    <path d="M12 20.6C8.6 18.1 3.5 14.8 3.5 9.8a4.8 4.8 0 0 1 8.5-3 4.8 4.8 0 0 1 8.5 3c0 5-5.1 8.3-8.5 10.8z" fill="#be313d"/>
    <path d="m12.5 7.4-3.2 5h2.2l-.9 4 4-5.6h-2.3l.2-3.4z" fill="#ffedaa"/>
  </>,
  "levage": <><path d="M3 21h10M8 21V4l12 5H4m16 0v5a2.5 2.5 0 1 1-2.5 2.5" fill="none" stroke="#674422" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></>,
  "pavillon": <>
    <path d="M6 21V4" fill="none" stroke="#213e53" strokeWidth="2" strokeLinecap="round"/>
    <path d="M6.5 4c4.5-2.8 8.5 2.8 13 0v10c-4.5 2.8-8.5-2.8-13 0z" fill="#c63040"/>
  </>,
  "ecmid": <>
    <rect x="1" y="4" width="22" height="16" rx="3" fill="#173751"/>
    <path d="M4.7 9v6m2.7 0V9l2 3 2-3v6m5-5.2c-.5-.8-1.6-1-2.2-.3-.7.8-.7 4.2 0 5 .6.7 1.7.5 2.2-.3m1.4.8 1.7-6h.4l1.7 6m-3.1-1.8h2.5" fill="none" stroke="#fff" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round"/>
  </>,
  "eau": <>
    <path d="M12 2.8c2.4 4 6.7 8.8 6.7 12.2a6.7 6.7 0 1 1-13.4 0c0-3.4 4.3-8.2 6.7-12.2z" fill="#deeffc" stroke="#17659a" strokeWidth="1.8" strokeLinejoin="round"/>
    <path d="M9 15.1a3 3 0 0 0 3 3" fill="none" stroke="#17659a" strokeWidth="1.65" strokeLinecap="round"/>
  </>,
  "anfr": <>
    <g fill="none" stroke="#584886" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 7V2m7 5V5"/>
      <rect x="5.5" y="7" width="13" height="14.5" rx="2" fill="#eee9f8"/>
      <rect x="8.5" y="10" width="7" height="4" rx=".5" fill="white"/>
      <path d="M9 17h6m-6 2h4" strokeWidth="1.4"/>
    </g>
  </>,
  "assurance": <>
    <path d="M12 3 4.8 5.7v5.4c0 3.9 2.8 7.2 7.2 9.9 4.4-2.7 7.2-6 7.2-9.9V5.7z" fill="#e1f3eb" stroke="#1b6654" strokeWidth="1.8" strokeLinejoin="round"/>
    <path d="m8.6 11.6 2.2 2.3 4.5-4.5" fill="none" stroke="#1b6654" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"/>
  </>,
  "document": <><path d="M6 3.5h8l4 4V20a.7.7 0 0 1-.7.7H6.7A.7.7 0 0 1 6 20zM14 4v4h4m-8 4h4.5m-4.5 3.5h4.5" fill="none" stroke="#315164" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></>,
};

export type FleetCertificateTimelineGlyphKind = keyof typeof glyphs;

interface TimelineGlyphProps {
  kind: FleetCertificateTimelineGlyphKind;
  selected: boolean;
  planned: boolean;
  hasPrescription: boolean;
  deadline?: 'renew_due' | 'expired';
}

const frame = { x: -14, y: -13, width: 28, height: 26, rx: 5 };
const haloColors = {
  planned: 'var(--sp-success, #25815f)',
  expired: '#ed342c',
  renew_due: '#ef8200',
};

export function FleetCertificateTimelineGlyph({ kind, selected, planned, hasPrescription, deadline }: TimelineGlyphProps) {
  const halo = planned ? 'planned' : deadline;
  const primary = 'var(--sp-primary, #0058c9)';
  const surface = 'var(--sp-surface, #fff)';
  const withBadges = planned || hasPrescription;
  const size = withBadges ? 18 : 20;
  return <>
    {halo && <g data-deadline-halo={halo} aria-hidden="true" pointerEvents="none" fill="none" stroke={haloColors[halo]}>
      <rect {...frame} strokeWidth="7" opacity=".19" />
      <rect {...frame} strokeWidth="4" opacity=".46" />
    </g>}
    <rect className="fcx-timeline-hit-frame" {...frame}
      fill={selected ? `color-mix(in srgb, ${primary} 24%, ${surface})` : surface}
      stroke={halo ? haloColors[halo] : 'var(--sp-border-strong, #c7c7cf)'} strokeWidth={halo ? 1.4 : 1} />
    {selected && <rect data-marker-highlight x="-12.5" y="-11.5" width="25" height="23" rx="4"
      fill="none" stroke={primary} strokeWidth="2.5" aria-hidden="true" pointerEvents="none" />}
    <svg data-document-glyph x={withBadges ? -12 : -10} y={-size / 2} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" pointerEvents="none">
      {glyphs[kind]}
    </svg>
    {planned && <svg data-planned-visit aria-hidden="true" x="6" y="-14" width="14" height="14" viewBox="0 0 14 14">
      <rect x=".5" y="1" width="13" height="12.5" rx="2.7" fill={primary} stroke={surface} />
      <path d="M4 1v2.2M10 1v2.2M3 5.5h8M4 9h.4M6.8 9h.4M9.6 9h.4" stroke={surface} strokeWidth="1.5" fill="none" strokeLinecap="round" />
    </svg>}
    {hasPrescription && <svg data-open-prescription aria-hidden="true" x="6" y="0" width="14" height="14" viewBox="0 0 14 14">
      <path d="M6.1 1.6Q7 .1 7.9 1.6l5.3 9.6Q14 13 12.2 13H1.8Q0 13 .8 11.2Z"
        fill="#ffda27" stroke="var(--sp-shell, #000)" strokeWidth="1" strokeLinejoin="round" />
      <path d="M7 4.7v3.1m0 2.5v.1" fill="none" stroke="var(--sp-shell, #000)" strokeWidth="1.9" strokeLinecap="round" />
    </svg>}
  </>;
}
