const articles = {
  'R. 5531-5': 'LEGIARTI000037337927',
  'L. 5531-3-1': 'LEGIARTI000033556570',
  'L. 5531-3-3': 'LEGIARTI000033554651',
  'L. 5531-5': 'LEGIARTI000023079874',
  'L. 5531-20': 'LEGIARTI000054724617',
  'L. 5531-21': 'LEGIARTI000033555223',
  'L. 5531-22': 'LEGIARTI000033555230',
  'L. 5531-31': 'LEGIARTI000033555250',
  'L. 5531-45': 'LEGIARTI000054724604',
  'L. 5531-50': 'LEGIARTI000054724625',
  'L. 5534-2': 'LEGIARTI000027719419',
} as const;

type Article = keyof typeof articles;

// Each point of R. 5531-5 describes conduct, never the employer’s choice of sanction.
function discipline(point: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10, scope: string, ...related: Article[]) {
  return { label: `R. 5531-5, ${point}°`, scope, related };
}

export const REASONS = {
  stupefiants_averes: {
    label: 'Consommation de stupéfiants avérée',
    interviewTopic: 'le signalement d’une consommation de stupéfiants et son lien éventuel avec vos fonctions',
    definition: 'Préciser les preuves licitement recueillies, la date, les fonctions exercées et le lien entre la consommation et le manquement professionnel.',
    paragraph: 'Le grief porte sur le manquement à vos obligations professionnelles lié à la consommation de stupéfiants décrite ci-dessus.',
    maritime: discipline(2, 'l’usage illicite de stupéfiants. L’article L. 5531-50, en vigueur depuis le 20 août 2026, exige en matière pénale une analyse sanguine ou salivaire établissant cet usage chez les gens de mer en fonction visés à l’article L. 5531-20.', 'L. 5531-20', 'L. 5531-50'),
  },
  alcool_avere: {
    label: 'Consommation d’alcool avérée',
    interviewTopic: 'les circonstances d’une consommation d’alcool signalée et les règles applicables à votre poste',
    definition: 'Identifier la règle de consommation applicable et les preuves recueillies. Distinguer une consommation, une ivresse et une alcoolémie mesurée.',
    paragraph: 'Le grief concerne les conditions dans lesquelles vous avez consommé de l’alcool au regard des règles applicables à votre poste.',
    maritime: discipline(2, 'l’ivresse à bord ou le dépassement du seuil d’alcoolémie fixé à l’article L. 5531-21 pour les personnes en fonction visées à l’article L. 5531-20. L’article L. 5531-3-3 permet à l’armateur de limiter la consommation de manière proportionnée aux risques.', 'L. 5531-3-3', 'L. 5531-20', 'L. 5531-21'),
  },
  impregnation_presumee: {
    label: 'Signes d’ivresse présumée',
    interviewTopic: 'les signes observés et leur incidence éventuelle sur votre travail, sans présumer de leur cause',
    definition: 'Décrire les signes observés, l’heure, les témoins et les effets sur le travail. Préciser si la personne était en service ou au repos.',
    paragraph: 'Les signes observés ne suffisent pas à établir une consommation d’alcool ni un taux d’alcoolémie.',
    maritime: discipline(2, 'l’ivresse à bord ou le dépassement du seuil d’alcoolémie, que de simples signes ne suffisent pas à établir. L’article L. 5531-22 limite les contrôles pendant le repos et l’article L. 5531-31 précise les pouvoirs du capitaine sous pavillon français.', 'L. 5531-21', 'L. 5531-22', 'L. 5531-31'),
  },
  ivresse_manifeste: {
    label: 'État d’ivresse manifeste',
    interviewTopic: 'les manifestations d’ivresse rapportées et leurs effets éventuels sur le service',
    definition: 'Décrire les manifestations concrètes, les témoignages et les conséquences sur le service. Préciser les conditions de tout contrôle effectué.',
    paragraph: 'Les observations relatées ci-dessus portent sur les manifestations d’ivresse et leurs conséquences sur l’exercice de vos fonctions.',
    maritime: discipline(2, 'l’ivresse à bord. Sous pavillon français, l’article L. 5531-31 permet au capitaine ou à l’officier qui le supplée de contrôler l’alcoolémie des gens de mer en fonction en cas d’ivresse manifeste.', 'L. 5531-20', 'L. 5531-31', 'L. 5531-45'),
  },
  comportement_evocateur: {
    label: 'Comportement évocateur d’alcool ou de stupéfiants',
    interviewTopic: 'le comportement signalé et ses conséquences éventuelles sur la sécurité, sans présumer d’une consommation d’alcool ou de stupéfiants',
    definition: 'Décrire le comportement et ses conséquences concrètes sur le travail ou la sécurité. Ne pas attribuer une cause aux signes observés sans preuve.',
    paragraph: 'Les signes observés ne permettent pas, à eux seuls, de conclure à une consommation d’alcool ou de stupéfiants.',
    maritime: discipline(2, 'notamment l’ivresse à bord et l’usage illicite de stupéfiants. Le contrôle prévu par l’article L. 5531-31 concerne uniquement l’alcoolémie et ne constitue pas un fondement de dépistage des stupéfiants.', 'L. 5531-22', 'L. 5531-31'),
  },
  vol: {
    label: 'Vol',
    interviewTopic: 'les circonstances de la disparition signalée d’un bien',
    definition: 'Identifier le bien, son propriétaire et les circonstances de sa disparition. Distinguer le constat de perte des faits imputables à la personne.',
    paragraph: 'Le grief porte sur les actes décrits ci-dessus concernant un bien appartenant à autrui.',
    maritime: discipline(7, 'les vols commis à bord du navire.'),
  },
  harcelement_moral: {
    label: 'Harcèlement moral',
    interviewTopic: 'les agissements rapportés et leurs effets éventuels sur les conditions de travail',
    definition: 'Dater les agissements répétés et décrire leurs effets possibles sur les conditions de travail. Protéger les personnes qui signalent les faits ou témoignent.',
    paragraph: 'Le grief porte sur les agissements répétés décrits ci-dessus et sur leurs effets possibles sur les conditions de travail de la personne concernée.',
    maritime: discipline(6, 'les comportements de harcèlement moral. L’article L. 5534-2 protège le marin qui dépose une plainte, formule une réclamation ou assiste un autre marin dans cette démarche.', 'L. 5534-2'),
  },
  harcelement_sexuel: {
    label: 'Harcèlement sexuel',
    interviewTopic: 'les propos, comportements ou pressions signalés qui pourraient présenter un caractère sexuel ou sexiste',
    definition: 'Dater les propos ou comportements répétés à connotation sexuelle ou sexiste, ou la pression grave, même unique, visant à obtenir un acte sexuel. Protéger les personnes concernées.',
    paragraph: 'Le grief porte sur les faits décrits ci-dessus et sur l’obligation de respecter la dignité et l’intégrité des personnes au travail.',
    maritime: discipline(6, 'les comportements de harcèlement sexuel. L’article L. 5534-2 protège le marin qui dépose une plainte, formule une réclamation ou assiste un autre marin dans cette démarche.', 'L. 5534-2'),
  },
  violences: {
    label: 'Violences envers une personne',
    interviewTopic: 'les faits de violence signalés et les circonstances dans lesquelles ils auraient eu lieu',
    definition: 'Relater les actes ou paroles, leurs circonstances, les témoignages et les conséquences observées. Préserver la confidentialité des données de santé.',
    paragraph: 'Les actes décrits ci-dessus mettent en cause votre obligation de respecter l’intégrité physique et psychologique des personnes.',
    maritime: discipline(9, 'les violences envers les personnes.'),
  },
  voies_de_fait: {
    label: 'Voies de fait',
    interviewTopic: 'les gestes rapportés et les circonstances de l’incident',
    definition: 'Préciser les gestes, le lieu, les personnes présentes et le déroulement des faits. Indiquer le lien avec le travail si les faits ont eu lieu à terre.',
    paragraph: 'Le grief porte sur les gestes décrits ci-dessus et leurs conséquences pour les personnes concernées.',
    maritime: discipline(4, 'les voies de fait commises à bord ou à terre.'),
  },
  desobeissance: {
    label: 'Désobéissance à un ordre de service',
    interviewTopic: 'les conditions d’exécution d’un ordre de service et la réponse qui lui a été apportée',
    definition: 'Préciser l’ordre, son auteur, son objet et la réponse apportée. Vérifier sa légitimité et les motifs du refus, notamment un éventuel droit de retrait.',
    paragraph: 'Le grief concerne les conditions dans lesquelles l’instruction de service décrite ci-dessus est restée inexécutée.',
    maritime: discipline(1, 'la désobéissance aux ordres de service relatifs à la sécurité maritime, à la sûreté, à l’environnement, à la lutte contre les pollutions, aux règles portuaires ou à la conduite, à l’exploitation, à l’entretien ou à la manœuvre du navire.'),
  },
  absence_irreguliere: {
    label: 'Absence irrégulière ou abandon de poste',
    interviewTopic: 'les circonstances de l’absence signalée pendant votre service et les justificatifs éventuels',
    definition: 'Préciser les horaires prévus, la durée de l’absence, les autorisations et les justificatifs reçus. Une absence ne vaut pas à elle seule démission.',
    paragraph: 'Le grief concerne votre absence pendant la période de service indiquée ci-dessus et les obligations de présence liées à votre poste.',
    maritime: discipline(3, 'l’absence irrégulière du marin pendant son service ou son absence irrégulière du bord, notamment une descente à terre sans autorisation.'),
  },
  securite: {
    label: 'Risque pour les personnes, le navire ou les installations',
    interviewTopic: 'la situation signalée et les risques éventuels pour les personnes, le navire ou les installations',
    definition: 'Identifier le comportement, la règle de sécurité applicable et le risque concret pour les personnes, le navire ou les installations portuaires.',
    paragraph: 'Le grief porte sur le risque créé par le comportement décrit ci-dessus au regard des règles de sécurité applicables.',
    maritime: discipline(5, 'les comportements susceptibles de compromettre la sécurité du navire, des installations portuaires ou des personnes.'),
  },
  degradation: {
    label: 'Dégradation volontaire de matériel',
    interviewTopic: 'les circonstances dans lesquelles du matériel aurait été endommagé',
    definition: 'Identifier le matériel, les dommages et les éléments qui permettent de distinguer un acte volontaire d’un accident ou de l’usure.',
    paragraph: 'Le grief porte sur les actes ayant endommagé le matériel et sur les éléments qui en indiquent le caractère volontaire.',
    maritime: discipline(7, 'la dégradation volontaire de matériel.'),
  },
  trafic: {
    label: 'Trafic',
    interviewTopic: 'les opérations signalées concernant la circulation de biens ou de produits',
    definition: 'Décrire les biens ou produits, les opérations constatées, leur lieu et le rôle de la personne. Distinguer les faits des suppositions.',
    paragraph: 'Le grief concerne les opérations décrites ci-dessus et les règles qui encadrent la circulation des biens ou produits concernés.',
    maritime: discipline(7, 'les trafics commis à bord du navire.'),
  },
  introduction_alcool: {
    label: 'Introduction irrégulière d’alcool',
    interviewTopic: 'les circonstances de l’introduction signalée de boissons alcoolisées et les autorisations éventuelles',
    definition: 'Identifier les boissons, les circonstances de leur introduction et les autorisations ou exceptions applicables. Distinguer introduction et consommation.',
    paragraph: 'Le grief concerne les conditions d’introduction des boissons alcoolisées mentionnées ci-dessus, indépendamment de leur consommation.',
    maritime: discipline(2, 'l’introduction irrégulière de boissons alcoolisées à bord, sous réserve des autorisations et exceptions prévues à l’article L. 5531-3-1.', 'L. 5531-3-1'),
  },
  introduction_stupefiants: {
    label: 'Introduction irrégulière de stupéfiants',
    interviewTopic: 'le signalement d’une possible introduction de stupéfiants',
    definition: 'Préciser comment la substance et son introduction ont été établies. Vérifier les autorisations éventuelles sans déduire une consommation.',
    paragraph: 'Le grief porte sur les conditions d’introduction de la substance mentionnée ci-dessus, indépendamment de son usage.',
    maritime: discipline(2, 'l’introduction irrégulière à bord de plantes ou substances classées comme stupéfiants.'),
  },
  non_respect_consigne: {
    label: 'Non-respect d’une consigne à bord',
    interviewTopic: 'les conditions d’application de la mesure de consigne à bord',
    definition: 'Vérifier la décision de consigne, sa notification, sa durée et les conditions enfreintes. Une simple instruction de service relève d’un autre motif.',
    paragraph: 'Le grief concerne les conditions d’exécution de la mesure de consigne qui vous a été notifiée.',
    maritime: discipline(8, 'le non-respect des conditions d’une mesure de consigne à bord prononcée en application de l’article L. 5531-5.', 'L. 5531-5'),
  },
  ordre_public: {
    label: 'Atteinte à l’ordre public, aux bonnes mœurs ou à la réputation',
    interviewTopic: 'les faits signalés concernant l’ordre public, les bonnes mœurs ou la réputation de l’entreprise et leur lien éventuel avec vos fonctions',
    definition: 'Décrire l’atteinte concrète et le lien avec les obligations professionnelles. Vérifier le respect de la vie privée, de la liberté d’expression et du droit de signaler des faits.',
    paragraph: 'Le grief porte sur les faits décrits ci-dessus et leur lien avec vos obligations professionnelles.',
    maritime: discipline(10, 'les autres comportements portant atteinte à l’ordre public, aux bonnes mœurs ou à la réputation de l’entreprise d’armement maritime ou de la station de pilotage. L’article L. 5534-2 protège les marins qui exercent leur droit de plainte ou de réclamation ou aident un autre marin à l’exercer.', 'L. 5534-2'),
  },
  autre: {
    label: 'Autre motif',
    interviewTopic: 'les faits rapportés ci-dessous et leur lien éventuel avec vos obligations professionnelles',
    definition: 'Décrire les faits précis, les preuves et les obligations professionnelles concernées. Vérifier les textes applicables à cette situation.',
    paragraph: 'Nous avons examiné les faits décrits ci-dessus au regard des obligations professionnelles précisées ci-après.',
    maritime: null,
  },
} as const;

export type ReasonKey = keyof typeof REASONS;

function articleUrl(article: Article): string {
  return `https://www.legifrance.gouv.fr/codes/article_lc/${articles[article]}`;
}

export function maritimeReferences(reason: ReasonKey): { label: string; url: string }[] {
  const rule = REASONS[reason].maritime;
  if (!rule) return [];
  return [
    { label: rule.label, url: articleUrl('R. 5531-5') },
    ...rule.related.map((label) => ({ label, url: articleUrl(label) })),
  ];
}

export function maritimeCitation(reason: ReasonKey): string {
  const rule = REASONS[reason].maritime;
  return rule ? `L’article ${rule.label} du Code des transports vise ${rule.scope}` : '';
}
