-- Appao : données initiales (rechargées par `npx supabase db reset`).

-- Fiche socle validée par le demandeur le 30/11/2026 (source : docs/fiche-contexte-socle.md,
-- recherche dans docs/contexte-frenchflair-recherche.md). Modifiable depuis l'administration.
insert into public.fiche_socle (id, contenu, provisoire) values (1, $socle$FrenchFlair est un cabinet de conseil et un organisme de formation, créé en 2017 à Paris, spécialisé dans le handicap au travail, la diversité et l'inclusion, et la qualité de vie et des conditions de travail. Ses clients sont jusqu'ici des entreprises privées, surtout des grands groupes ; elle n'a pas encore de référence dans le secteur public et n'a jamais répondu à un appel d'offres. Elle est certifiée Qualiopi pour les actions de formation. C'est une petite équipe, qui conçoit elle-même ses outils : réalité virtuelle, jeux, plateformes en ligne, modules e-learning.

# Ce que FrenchFlair fait

Le handicap au travail est son cœur de métier :
- conseil et pilotage : diagnostic de la politique handicap, plan d'action, obligation d'emploi (OETH, DOETH, bénéficiaires de l'obligation d'emploi), rédaction et suivi d'un accord handicap, appui à une mission handicap ou à un référent handicap, maintien dans l'emploi, recrutement et intégration de personnes en situation de handicap ;
- sensibilisation des salariés, agents et managers : ateliers, conférences, webinaires, semaine du handicap (SEEPH), DuoDay, campagnes itinérantes sur plusieurs sites, formation d'ambassadeurs internes, ateliers handisport encadrés par des athlètes, initiation à la langue des signes, handicaps invisibles, troubles DYS ;
- outils et dispositifs : expériences en réalité virtuelle qui font vivre une situation de handicap, serious games, jeux de plateau et de cartes, quiz, micro-learning et e-learning, campagnes en ligne gamifiées ;
- communication interne sur le handicap : kits, affiches, newsletters, campagnes.

Elle forme et sensibilise aussi, comme organisme de formation, sur :
- l'égalité entre les femmes et les hommes ;
- les violences sexistes et sexuelles, le sexisme, le harcèlement ;
- les risques psychosociaux et la santé mentale ;
- la laïcité et le fait religieux ;
- le racisme et l'antisémitisme ;
- les sujets LGBT+, l'identité de genre et l'orientation sexuelle ;
- les discriminations et les biais, les relations entre générations, le management inclusif.

En qualité de vie et des conditions de travail, elle anime des ateliers de prévention et de bien-être (gestion du stress, ergonomie du poste, fatigue visuelle) et réalise des diagnostics.

Elle conçoit sur mesure des serious games, des modules e-learning et des contenus de réalité virtuelle, à condition que le sujet soit l'un de ceux ci-dessus.

# Ce que FrenchFlair peut apprendre à faire, ou faire avec un partenaire

- La politique handicap d'un employeur public (convention avec le FIPHFP, déclaration propre à la fonction publique) : elle maîtrise le sujet côté entreprises privées, pas encore ses règles propres au secteur public.
- Un diagnostic ou une stratégie RSE d'ensemble, ou un rapport de durabilité (CSRD) : elle traite le volet social et humain, et s'associerait pour le volet environnemental.
- Un marché dont elle peut assurer le contenu mais pas tout le reste, par exemple un événement de sensibilisation qui comprend aussi la logistique, la restauration ou la technique : elle fournit le contenu et l'animation, en groupement ou avec un sous-traitant.
- Un sujet voisin des siens qu'elle n'a pas encore traité, quand la prestation demandée reste de la formation, de la sensibilisation ou du conseil en ressources humaines sur l'inclusion ou les conditions de travail.

FrenchFlair accepte de répondre en groupement ou comme sous-traitante, mais elle n'a pas de partenaires habituels.

# Ce que FrenchFlair ne fait pas

- Tout ce qui est purement environnemental ou écologique : bilan carbone, énergie, déchets, biodiversité, transition écologique, achats verts.
- Les travaux, la maîtrise d'œuvre et les fournitures, y compris la mise en accessibilité des bâtiments et l'aménagement matériel des postes de travail.
- L'audit d'accessibilité numérique (audit RGAA) et le diagnostic d'accessibilité des bâtiments. Elle peut former sur ces sujets, elle ne réalise pas les audits.
- L'interprétariat en langue des signes, la transcription, le transport adapté, l'aide humaine et l'accompagnement social des personnes.
- La médecine et la santé au travail, le travail temporaire, le recrutement comme cabinet.
- Les marchés réservés aux entreprises adaptées et aux ESAT.
- Le coaching individuel, la marque employeur, les marchés consacrés aux seniors et à l'usure professionnelle, les marchés consacrés aux proches aidants.
- La conception de jeux, de modules e-learning ou de réalité virtuelle sur un sujet étranger à ses thèmes (sécurité, cybersécurité, métier technique).
- La seule logistique d'un événement, sans contenu à concevoir ni à animer.
- Les formations techniques, linguistiques ou de métier.

Deux mots trompeurs : « handicap » apparaît aussi dans des marchés de transport, d'aide à la personne, de travaux ou d'achats réservés, et « sensibilisation » dans des marchés d'environnement, de sécurité routière ou de santé publique. Ce qui compte est la prestation demandée, pas le mot.

# Contraintes

- Montant : un marché dont le montant estimé est inférieur à 7 500 euros hors taxes est trop petit pour valoir une réponse. Il n'y a pas de montant maximal. Quand l'avis ne donne aucun montant, ce critère ne joue pas.
- Lieu : elle intervient sur place partout en France métropolitaine. Elle ne se déplace ni dans les départements et territoires d'outre-mer ni à l'étranger ; une prestation entièrement à distance reste possible.
- Langues : français et anglais.
- Durée : les marchés pluriannuels et les accords-cadres à bons de commande conviennent.
- Références : faute de référence publique, signale dans le résumé tout avis qui exige des références de marchés publics comparables ou un chiffre d'affaires minimal, sans l'écarter pour cette seule raison.
$socle$, false);

-- Banque de mots-clés du pré-filtrage.
-- mot_normalise : minuscules, sans accents, ponctuation et apostrophes remplacées
-- par une espace, espaces réduites. Doit être égal à normaliser(mot) côté TypeScript.
insert into public.mots_cles (mot, mot_normalise) values
  -- Handicap
  ('handicap', 'handicap'),
  ('situation de handicap', 'situation de handicap'),
  ('personnes en situation de handicap', 'personnes en situation de handicap'),
  ('personnes handicapées', 'personnes handicapees'),
  ('travailleurs handicapés', 'travailleurs handicapes'),
  ('mission handicap', 'mission handicap'),
  ('politique handicap', 'politique handicap'),
  ('accord handicap', 'accord handicap'),
  ('handicap invisible', 'handicap invisible'),
  ('handicap psychique', 'handicap psychique'),
  ('handicap moteur', 'handicap moteur'),
  ('handicap auditif', 'handicap auditif'),
  ('handicap visuel', 'handicap visuel'),
  ('compensation du handicap', 'compensation du handicap'),
  ('aménagement de poste', 'amenagement de poste'),
  ('maintien dans l''emploi', 'maintien dans l emploi'),
  ('Agefiph', 'agefiph'),
  ('FIPHFP', 'fiphfp'),
  ('DuoDay', 'duoday'),
  -- Référent handicap, OETH, RQTH, SEEPH
  ('référent handicap', 'referent handicap'),
  ('référente handicap', 'referente handicap'),
  ('référents handicap', 'referents handicap'),
  ('OETH', 'oeth'),
  ('obligation d''emploi des travailleurs handicapés', 'obligation d emploi des travailleurs handicapes'),
  ('RQTH', 'rqth'),
  ('reconnaissance de la qualité de travailleur handicapé', 'reconnaissance de la qualite de travailleur handicape'),
  ('SEEPH', 'seeph'),
  ('semaine européenne pour l''emploi des personnes handicapées', 'semaine europeenne pour l emploi des personnes handicapees'),
  -- Inclusion
  ('inclusion', 'inclusion'),
  ('inclusif', 'inclusif'),
  ('inclusive', 'inclusive'),
  ('inclusion professionnelle', 'inclusion professionnelle'),
  ('inclusion des personnes handicapées', 'inclusion des personnes handicapees'),
  ('entreprise inclusive', 'entreprise inclusive'),
  ('recrutement inclusif', 'recrutement inclusif'),
  ('communication inclusive', 'communication inclusive'),
  -- Management inclusif
  ('management', 'management'),
  ('managérial', 'managerial'),
  ('management inclusif', 'management inclusif'),
  ('leadership inclusif', 'leadership inclusif'),
  -- Diversité
  ('diversité', 'diversite'),
  ('diversité et inclusion', 'diversite et inclusion'),
  ('charte de la diversité', 'charte de la diversite'),
  ('label diversité', 'label diversite'),
  ('mixité', 'mixite'),
  ('mixité des métiers', 'mixite des metiers'),
  -- Égalité professionnelle
  ('égalité professionnelle', 'egalite professionnelle'),
  ('égalité femmes-hommes', 'egalite femmes hommes'),
  ('égalité entre les femmes et les hommes', 'egalite entre les femmes et les hommes'),
  ('index de l''égalité professionnelle', 'index de l egalite professionnelle'),
  ('égalité des chances', 'egalite des chances'),
  ('égalité salariale', 'egalite salariale'),
  ('stéréotypes de genre', 'stereotypes de genre'),
  ('sexisme', 'sexisme'),
  -- QVCT et qualité de vie au travail
  ('QVCT', 'qvct'),
  ('qualité de vie et des conditions de travail', 'qualite de vie et des conditions de travail'),
  ('QVT', 'qvt'),
  ('qualité de vie au travail', 'qualite de vie au travail'),
  ('conditions de travail', 'conditions de travail'),
  ('bien-être au travail', 'bien etre au travail'),
  ('santé au travail', 'sante au travail'),
  ('santé mentale', 'sante mentale'),
  ('droit à la déconnexion', 'droit a la deconnexion'),
  -- Risques psychosociaux
  ('risques psychosociaux', 'risques psychosociaux'),
  ('RPS', 'rps'),
  ('prévention des risques psychosociaux', 'prevention des risques psychosociaux'),
  ('burn-out', 'burn out'),
  ('épuisement professionnel', 'epuisement professionnel'),
  ('stress au travail', 'stress au travail'),
  -- Sensibilisation
  ('sensibilisation', 'sensibilisation'),
  ('campagne de sensibilisation', 'campagne de sensibilisation'),
  ('sensibilisation au handicap', 'sensibilisation au handicap'),
  ('sensibilisation des managers', 'sensibilisation des managers'),
  -- Formation
  ('formation des managers', 'formation des managers'),
  ('formation managériale', 'formation manageriale'),
  ('formation des collaborateurs', 'formation des collaborateurs'),
  ('parcours de formation', 'parcours de formation'),
  ('e-learning', 'e learning'),
  ('formation-action', 'formation action'),
  ('ingénierie pédagogique', 'ingenierie pedagogique'),
  ('Qualiopi', 'qualiopi'),
  -- RSE
  ('RSE', 'rse'),
  ('responsabilité sociétale des entreprises', 'responsabilite societale des entreprises'),
  ('responsabilité sociale des entreprises', 'responsabilite sociale des entreprises'),
  ('politique RSE', 'politique rse'),
  ('stratégie RSE', 'strategie rse'),
  ('diagnostic RSE', 'diagnostic rse'),
  -- Discrimination
  ('discrimination', 'discrimination'),
  ('non-discrimination', 'non discrimination'),
  ('lutte contre les discriminations', 'lutte contre les discriminations'),
  ('prévention des discriminations', 'prevention des discriminations'),
  ('racisme', 'racisme'),
  ('antisémitisme', 'antisemitisme'),
  ('homophobie', 'homophobie'),
  ('LGBT', 'lgbt'),
  ('LGBTQIA+', 'lgbtqia'),
  -- Accessibilité
  ('accessibilité numérique', 'accessibilite numerique'),
  ('RGAA', 'rgaa'),
  ('conception universelle', 'conception universelle'),
  -- Réalité virtuelle et dispositifs immersifs
  ('réalité virtuelle', 'realite virtuelle'),
  ('formation immersive', 'formation immersive'),
  ('expérience immersive', 'experience immersive'),
  ('serious game', 'serious game'),
  -- Harcèlement et violences
  ('harcèlement', 'harcelement'),
  ('harcèlement moral', 'harcelement moral'),
  ('harcèlement sexuel', 'harcelement sexuel'),
  ('violences sexistes et sexuelles', 'violences sexistes et sexuelles'),
  ('VSS', 'vss'),
  ('agissements sexistes', 'agissements sexistes'),
  ('référent harcèlement', 'referent harcelement'),
  -- Laïcité
  ('laïcité', 'laicite'),
  ('fait religieux', 'fait religieux'),
  ('fait religieux en entreprise', 'fait religieux en entreprise'),
  -- Intergénérationnel
  ('intergénérationnel', 'intergenerationnel'),
  ('management intergénérationnel', 'management intergenerationnel'),
  ('emploi des seniors', 'emploi des seniors'),
  ('âgisme', 'agisme'),
  -- Neurodiversité et aidants
  ('neurodiversité', 'neurodiversite'),
  ('troubles dys', 'troubles dys'),
  ('autisme', 'autisme'),
  ('salariés aidants', 'salaries aidants'),
  ('proches aidants', 'proches aidants');
