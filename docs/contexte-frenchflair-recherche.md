# FrenchFlair : recherche pour la fiche contexte d'Appao

Recherche menée le 30 novembre 2026. Elle sert à rédiger la fiche contexte qui dit à l'IA d'Appao ce que FrenchFlair sait faire, ce qu'elle peut apprendre ou faire avec un partenaire, et ce qu'elle ne fait pas.

**Conventions.** Chaque fait est suivi de sa source entre parenthèses. Les passages marqués **[Déduction]** sont mes interprétations et ne sont établis par aucune source. Abréviations des sources :

- `site/` = `/home/rjacquet/FrenchFlair/frenchflair-website/`
- `cat` = `site/src/data/catalogue.ts` (catalogue produit, 23 fiches)
- `simu` = `/home/rjacquet/FrenchFlair/SimulateurOETH/simulateur-oeth.html`
- `étude` = `/home/rjacquet/FrenchFlair/SimulateurOETH/Étude de marché – Simulateurs de contribution OETH (France & Europe).docx`
- `PRD JCD` = `/home/rjacquet/FrenchFlair/JCD/docs/PRD_Plateforme_Fiches_Produit_French_Flair.md`
- `en ligne` = page rendue de https://frenchflair.pro consultée le 30/11/2026 avec Chromium (Playwright)
- `API Entreprises` = https://recherche-entreprises.api.gouv.fr/search?q=828801167

---

## 1. Identité

| Élément | Valeur | Source |
|---|---|---|
| Raison sociale | FRENCH FLAIR, SAS au capital de 1 000 € | `site/src/app/mentions-legales/page.tsx` ; API Entreprises |
| SIREN / SIRET | 828 801 167 / 828 801 167 00010 (un seul établissement) | idem |
| Création | 25 mars 2017 | API Entreprises ; « depuis 2017 » (`site/PRODUCT.md`, en ligne) |
| NAF | 70.22Z, conseil pour les affaires et autres conseils de gestion | mentions légales ; API Entreprises |
| Convention collective | IDCC 1486 (Syntec) | API Entreprises |
| Président / fondateur | Sébastien Hugodot | mentions légales ; API Entreprises ; `site/src/data/team.ts` |
| Catégorie | PME | API Entreprises |
| Effectif salarié déclaré | tranche « 03 », soit 6 à 9 salariés (donnée 2024) | API Entreprises |
| Adresse affichée sur le site | 130 rue de Lourmel, 75015 Paris ; rendez-vous « en visio ou à l'agence Paris 15e » | mentions légales ; page contact en ligne ; `site/src/components/sections/contact/ContactFAQ.tsx` |
| Siège déclaré | 2 place de l'Amphithéâtre, 75014 Paris | API Entreprises ; certificat Qualiopi |
| Contact | contact@frenchflair.pro, 01 40 60 78 29, du lundi au vendredi de 9 h à 17 h | `site/src/lib/contact.ts` ; contact en ligne |

### Certifications et agréments

- **Organisme de formation déclaré, NDA 11756848975.** Sources : certificat `site/public/certificats/certificat-qualiopi.pdf` ; API Entreprises (`est_organisme_formation: true`).
- **Qualiopi, catégorie « L.6313-1 – 1° Actions de formation » uniquement.** Ni bilans de compétences, ni VAE, ni apprentissage. Le certificat publié porte le n° 177312-1, délivré par CERTIFOPAC (accréditation Cofrac 5-0620). Il a été édité le 24/09/2026 et couvre la période du 08/01/2027 au 07/01/2030. Il s'agit donc du cycle suivant. L'API Entreprises indique `est_qualiopi: true` aujourd'hui (certificat PDF ; API Entreprises).
- **Pastilles affichées sur le site :** « Bpifrance Accélérateurs », « La French Tech » et « Label Employeur Handi-Engagé » (`site/src/components/home/badges.ts`).
- **Clause figurant sur les fiches de formation :** « Convention de formation professionnelle établie conformément aux articles L. 6353-1 et D. 6353-1 du Code du travail. Dispositif éligible aux actions valorisables dans le cadre d'un Accord Handicap agréé (Agefiph/DRIEETS) et de l'OETH » (`cat`, fiches « Univers de formation » et « Ambassade handicap »).
- **Accessibilité :** le simulateur affirme suivre le RGAA 4.1 (`simu`). Le site propose un widget d'accessibilité (en ligne).

### Équipe

Le site affiche quatre pôles. La liste ci-dessous suit le dépôt (`site/src/data/team.ts`). La page en ligne `/equipe` montre la même chose, sauf Lucas Gonzalez et Léa Bridou, qui n'apparaissent qu'au dépôt.

- **Direction & stratégie :** Sébastien Hugodot (fondateur), Pierre Barreau (directeur général), Yohan Lasalle (COO), Davy Dambrun (directeur des études et référent handicap), Ryma Mezoued (responsable administrative et financière).
- **Conseil & événementiel :** Aurélien Desquesne, Enola Dubuisson et Lucas Gonzalez (chefs de projet), Léa Khalife et Mahenika Razafimamonjy (référentes handicap), Romane Martinet (cheffe de produit).
- **Création & contenu :** Antoine Errasti (graphiste designer et motion designer), Ruben Dias Oliveira (graphiste).
- **Digital & production :** Mihai Badescu (développeur front-end), Jason Bénédite et Antoine Ton That (webmasters), Jules Odin (UI/UX et digital), Léa Bridou (UX/UI designer), Gaganjot Shan (AI Engineer), Mathys Savinel (AI Builder).

Les biographies du dépôt sont encore du « Lorem ipsum ». Aucun diplôme, aucune certification individuelle et aucun formateur externe ne sont mentionnés.

**[Déduction]** Le site présente 18 à 20 personnes alors que le registre déclare 6 à 9 salariés en 2024. L'écart vient probablement d'alternants, de stagiaires, de prestataires ou d'une croissance depuis 2024. La moitié de l'équipe a un profil digital ou création, pas un profil de consultant. Seules trois personnes portent un intitulé « référent(e) handicap ».

### Zones d'intervention

- **Établi :** « Travaillez-vous partout en France ? Oui. Nos roadshows et dispositifs sont déployés sur l'ensemble du territoire, en présentiel comme en distanciel, avec une coordination centralisée et un interlocuteur unique » (`site/src/data/seeph26.ts`, FAQ SEEPH en ligne).
- **Réseau handisport :** « Format réplicable sur tout le territoire grâce à un réseau de clubs handisport » (`cat`, Ateliers Handisport).
- **Europe :** « Des dizaines de missions à travers l'Europe » (`site/src/components/sections/realisation/RealisationCta.tsx`, réalisations en ligne). Aucune mission étrangère n'est nommée. L'étude de marché classe l'Europe en « phase 2 », par les groupes multinationaux (`étude`).
- **Langues :** la campagne « Jouer, c'est donner » est livrée en français (« 1 langue ») et le multilingue est « reporté, et ce n'est pas une option facile » (`cat` ; `PRD JCD`, section Tarifs). Aucune prestation en anglais n'est mentionnée.

---

## 2. Prestations

### 2.1 Vue d'ensemble

- **Trois domaines revendiqués :** « Diversité & Inclusion, Handicap, QVCT » (`site/PRODUCT.md` ; accueil en ligne).
- **Méthode en quatre actes :** « Diagnostic → Stratégie & feuille de route → Déploiement innovant → Formation & accompagnement » (`site/src/components/home/acts.ts`, accueil en ligne).
- **Six expertises affichées sur l'accueil :** expériences immersives ; sensibilisation et formation ; roadshows et événements ; recrutement inclusif ; intelligence artificielle (« Chatbots RH, outils adaptatifs, reporting automatisé ») ; stratégie et pilotage (« Diagnostic, feuille de route, indicateurs CSRD ») (`site/src/components/home/Expertises.tsx`, accueil en ligne).
- **Taxonomie interne « handicap » en six univers**, non encore reliée aux produits : fondamentaux et culture handicap ; recruter et intégrer ; manager et maintenir dans l'emploi ; piloter une Mission Handicap ; accessibilité et environnements inclusifs ; expériences immersives et dispositifs blended (`cat`, constante `UNIVERS`).
- **Prix masqués sur le site :** ils sont remplacés par « Sur devis ». Le code précise que les montants du fichier « sont FAUX […] jamais validés commercialement » (`cat`, `AFFICHER_LES_PRIX = false`). Les prix cités plus bas sont donc indicatifs et non validés.
- **Catalogue en ligne :** 23 dispositifs, répartis ainsi : conseil (3), formation (1), sensibilisation (4), immersif et jeux (4), handisport (1), ateliers et bien-être (2), communication (2), digital (5), emploi (1) (`/catalogue` en ligne). Ce catalogue correspond au dépôt. Un 24e produit, le « Jeu des 7 familles », est suspendu (`cat`, en-tête).

### 2.2 Handicap : conseil, conformité et pilotage (OETH)

| Produit | Format | Contenu | Durée, prix indicatif | Source |
|---|---|---|---|---|
| **Diagnostic BOETH** | Diagnostic et conseil, présentiel | Entretiens terrain, analyse de la population BOETH, projection de la contribution Agefiph, recommandations priorisées, préparation d'un accord handicap. La fiche précise qu'il ne s'agit pas d'un audit légal ni d'une certification. | à partir de 4 500 € HT | `cat` ; `/catalogue/diagnostic-doeth/` |
| **Mission DOETH** | Accompagnement opérationnel, présentiel | Fiabilisation de la DOETH : statuts BOETH dans la DSN, validité des RQTH, achats handi-responsables (EA/ESAT), requêtes d'alerte, tableau de bord. La fiche précise que la mission ne remplace pas la validation de l'administration. | à partir de 7 500 € HT | `cat` |
| **Rédaction Accord Handicap Agréé** | Conseil et rédaction, présentiel | Diagnostic de l'accord précédent, plan d'action priorisé, rédaction thème par thème au fil des négociations avec les IRP, budget, dépôt à la DRIEETS. En option, formation des représentants du personnel. | 8 semaines de montage, accompagnement de 6 à 18 mois ; à partir de 12 000 € HT | `cat` |
| **Accompagnement de politique handicap** | Conseil | Analyse de maturité OETH, plan d'action D&I et OETH, budget et ROI projeté, programmes COMEX et managers, restitutions annuelles | non précisé | `site/src/components/home/acts.ts` |
| **Simulateur OETH** | Outil numérique gratuit, produit d'appel | Voir la section 3 | gratuit | `/oeth` en ligne ; `simu` |

### 2.3 Handicap : sensibilisation, événementiel et SEEPH

| Produit | Format | Détails | Source |
|---|---|---|---|
| **Atelier de sensibilisation** | Atelier présentiel dans les locaux du client | 3 h, 25 personnes au plus, animateur inclus, thème choisi parmi 4 ou 5 sujets handicap et inclusion. Mise en place en moins d'une semaine. À partir de 1 800 € HT. | `cat` |
| **Flash Learning** | Session courte de formation ou sensibilisation | Déploiement national « en 48 heures », sans déplacement. Thèmes RSE au sens large : « bien-être, QVCT, handicap ou inclusion », et « tout sujet RH sensible (égalité, biais, santé mentale) ». À partir de 1 500 € HT. La fiche porte la pastille « Présentiel » mais dit « sans déplacement ». | `cat` |
| **Webinaire handicap** | Webinaire à distance | 1 h, jusqu'à 500 participants, animé par un expert, questions-réponses. Thèmes donnés en exemple : faire reconnaître son handicap, proches aidants, handicaps invisibles. À partir de 1 500 € HT. | `cat` |
| **Road Show** | Campagne itinérante multi-sites, présentiel | Un même dispositif (VR, ateliers, animations) décliné de ville en ville, « d'une poignée de dates à plusieurs dizaines ». À partir de 10 000 € HT. | `cat` ; réalisation « Roadshow national » |
| **Ambassade handicap** | Formation d'ambassadeurs et mallettes mobiles, labellisée Qualiopi | Formation de managers de proximité comme relais, avec un parc de mallettes pour animer en autonomie. « Jusqu'à 4 000 collaborateurs sensibilisables », satisfaction de 4,84/5. Sur devis. | `cat` |
| **Ateliers Handisport / Handi-Olympiades** | Événement sportif inclusif, présentiel | Cécifoot, basket fauteuil, para-volley, cécitir, paratir, encadrés par des athlètes. À partir de 3 000 € HT par session. | `cat` ; réalisation « Handi-Olympiades » |
| **Atelier Langue des Signes (LSF)** | Atelier présentiel | Initiation de 3 h animée par un formateur sourd. À partir de 1 800 € HT. | `cat` |
| **Conférences inspirantes** | Conférence avec témoignages, présentiel | « +1 250 participants ». Absent du catalogue produit, présent seulement sur la page SEEPH. | `site/src/data/seeph26.ts` ; `/seeph26` en ligne |
| **Offre SEEPH clé en main** | Programme événementiel | Diagnostic (« Audit politique handicap, benchmark »), programme et dossier COMEX, exécution multi-sites, rapport d'impact (« KPI participation + NPS », « indicateurs OETH »). Formats DuoDay possibles. Thèmes d'atelier : « handicaps invisibles, biais, troubles DYS, LSF ». | `site/src/data/seeph26.ts` ; `/seeph26` en ligne |

### 2.4 Handicap : immersif, jeux et numérique

| Produit | Format | Détails | Source |
|---|---|---|---|
| **Expériences VR / « Immersion Handicap »** | Réalité virtuelle, présentiel | Casque et contrôleurs. Simulateurs TSA (autisme), sclérose en plaques, rétinopathie diabétique. « +3 000 salariés conscientisés », « 97 % jugent l'expérience marquante ». À partir de 3 000 € HT par session. | `cat` ; `site/src/data/seeph26.ts` ; `site/src/data/bentoProjects.ts` ; vidéos dans `/home/rjacquet/FrenchFlair/LibVR/videos/` |
| **Serious Game** | Jeu de rôle présentiel d'une demi-journée | Groupes d'une dizaine de personnes, rôles cachés, « perturbateurs », débrief. Cible : postures managériales face au handicap, transposable à l'égalité, l'âge et l'origine. La fiche précise que ce n'est « pas une formation certifiante ». À partir de 15 500 € HT. | `cat` |
| **Serious Game Diversité** | Jeu sérieux interactif (réalisation) | Discriminations et biais inconscients dans le recrutement, le management et la vie d'équipe. « 95 % jugent l'expérience utile. » | `site/src/data/bentoProjects.ts` ; réalisations en ligne |
| **Jeu de plateau** | Jeu collaboratif physique, en autonomie | De 2 à 6 joueurs, 4 situations de handicap en entreprise. Sur devis. | `cat` |
| **À vue d'oeil** | Jeu de cartes | 57 symboles liés au handicap, parties de 5 minutes. Sur devis. | `cat` |
| **1PAD · One Pill A Day** | Application web de micro-learning gamifiée, à distance, labellisée Qualiopi | Une question par jour (365 par an), cartes pédagogiques, test de positionnement, challenges, classements. Engagement de 36 mois. Formules Essentiel, Personnalisé et Signature, à partir de 5 000, 10 000 et 20 000 € HT. Déjà déployée chez Action et Thom. | `cat` |
| **Jouer, c'est donner (JCD)** | Plateforme de campagne gamifiée avec dons, à distance | 3 semaines, site à la marque du client (`jouercestdonner.com/<client>`), quiz, jeux, podcasts, cagnotte versée à une association handicap, tirage au sort. 15 campagnes, 1 337 participants, 45 % de participation moyenne, 4,7/5 de satisfaction, « +67 % de participation ». | `cat` ; `/home/rjacquet/FrenchFlair/JCD/README.md` ; `PRD JCD` ; `site/src/data/seeph26.ts` |
| **E-learning / micro-learning** | Capsules de 3 à 5 minutes, mobile et ordinateur | Troubles DYS, LSF, daltonisme, maintien dans l'emploi. « +750 expériences réalisées. » | `site/src/data/bentoProjects.ts` ; `site/src/data/seeph26.ts` |
| **Quiz digital SEEPH** | Quiz en ligne autoporté | 15 questions, chacune suivie d'une explication. Challenge et classement en option. À partir de 1 800 € HT. | `cat` |

Les jeux de la plateforme JCD portent sur l'attention, l'audition, le bégaiement, le daltonisme, la dyslexie, la fatigue chronique, le fauteuil roulant, « main dans le dos », un quiz handicap et la RQTH (`/home/rjacquet/FrenchFlair/JCD/docs/jeux/`).

**Tarifs JCD.** Le PRD donne Standard 4 500 € (15 jours), Premium à partir de 9 000 € (31 jours) et Made to Order à partir de 15 000 € (93 jours) (`PRD JCD`, « Tarifs (brief du 03/08/2026) »). Le catalogue du site donne 4 500, 7 500 et 9 500 € (`cat`). Les deux sources divergent.

### 2.5 Handicap : communication interne

| Produit | Détails | Source |
|---|---|---|
| **Kit communication SEEPH** | Affiches, leaflets, chevalets, livrets, aux couleurs du client. À partir de 2 500 € HT. | `cat` |
| **Newsletter handicap mensuelle** | Rédigée et mise en page par FrenchFlair. À partir de 1 500 € HT. | `cat` |
| **Habillage digital interne** | Économiseurs d'écran et bannières web. À partir de 1 000 € HT. | `cat` |
| **Campagne SEEPH multicanal** | « Charte visuelle SEEPH sur mesure, motion design, kits print, vidéos et formats courts, planning éditorial » ; présentée comme « un moment de marque employeur ». | `site/src/data/seeph26.ts` |

### 2.6 Recrutement inclusif

- **HANDI.JOBS.** Plateforme de mise en relation entre recruteurs et candidats en situation de handicap, avec IA : pré-qualification, matching, CV adaptés, diffusion sur les réseaux sociaux. Honoraires dus seulement au recrutement effectif. À partir de 2 500 € HT. La fiche précise : « ne constitue pas une agence d'intérim ni un cabinet de recrutement réglementé […] il s'agit d'une plateforme de mise en relation » (`cat` ; `/catalogue/handi-jobs/` en ligne).
- **Expertise « Recrutement inclusif ».** « Sourcing BOETH, intégration, suivi RH » (`site/src/components/home/Expertises.tsx`).

### 2.7 Formation (organisme Qualiopi) : « Univers de formation »

- **Fiche catalogue :** formations « clés en main et sur mesure », en présentiel et à distance. Repère de prix : « Une journée d'animation, trois semaines de préparation », à partir de 3 500 € HT (`cat` ; `/catalogue/formation/` en ligne).
- **Thèmes listés** (`site/src/data/formation-product.ts`, confirmés en ligne) :
  - **Handicap :** pilotage d'une Mission handicap ; l'accord handicap « de l'étude à la sortie » ; politique handicap « de l'écriture au déploiement » ; recrutement et insertion ; maintien dans l'emploi ; rôle du référent handicap.
  - **Diversité et inclusion :** anti-racisme ; **situations de harcèlement** ; **lutte contre le sexisme** ; respect de l'identité de genre et de l'orientation sexuelle ; gestion des situations de discrimination ; sensibilités culturelles ; intergénérationnel.
  - **Accessibilité :** accessibilité des ERP ; intégration de l'accessibilité numérique ; **conformité au RGAA 4.1.2** ; rédaction et diffusion de contenus accessibles.
- **Processus en 10 étapes :** du brief jusqu'au questionnaire à froid à 6 mois, avec questionnaire de positionnement et évaluation des acquis.
- **Satisfaction affichée :** organisation 99 %, contenu 99 %, qualité 98 %, animation 99 %.
- **Accueil des apprenants en situation de handicap :** adaptations prévues.
- **Publics cités :** « Managers, dirigeants, équipes terrain » (`Expertises.tsx`), « Programmes COMEX & managers » (`acts.ts`), ambassadeurs internes, représentants du personnel (option de l'accord handicap).

### 2.8 QVCT

- **Ateliers QVCT et bien-être**, en présentiel. Méditation, cohérence cardiaque, yoga des yeux, massages sur chaise, sophrologie, étirements, auto-massage, respiration. S'y ajoutent des ateliers de « dépistage et prévention » : test de stress, test auditif, ergonomie du poste, fatigue visuelle. L'objectif affiché est la prévention de la surcharge cognitive, du stress et de la sédentarité. À partir de 1 800 € HT (`cat`).
- **Diagnostic QVCT, indicateurs QVCT et restitutions** (`acts.ts`).
- **[Déduction]** C'est l'offre la moins outillée : un seul produit, et aucune référence client QVCT nommée.

### 2.9 Diversité, inclusion, égalité professionnelle

- **Diagnostic D&I** et **cartographie des parties prenantes** (`acts.ts`).
- **« Égalité professionnelle »** citée dans la feuille de route (`acts.ts`) et comme obligation d'entrée dans `site/PRODUCT.md`. Aucun produit dédié à l'égalité femmes-hommes (index Egapro, plan d'action égalité) n'existe au catalogue.
- **Plusieurs fiches se disent transposables à « l'égalité, l'âge, l'origine, les biais »** : Serious Game, Jeu de plateau, Quiz, Webinaire, Flash Learning, Road Show, Ambassade (`cat`, blocs « Pour l'entreprise »).
- **Accord handicap :** la fiche dit que la méthode « est celle de tout accord d'entreprise : égalité, QVT, diversité » (`cat`).
- **[Déduction]** Pour l'égalité, le sexisme, les biais et les discriminations, FrenchFlair a des contenus de formation et des formats réutilisables, mais aucun produit ni aucune référence propre. Ces sujets relèvent de « peut faire » pour la formation et la sensibilisation, et de « peut apprendre » pour le conseil et le diagnostic.

### 2.10 RSE, stratégie, CSRD

- **KPMG, « Audit stratégique RSE », avec « 24 directions métiers alignées sur les indicateurs ESG »** (`site/PRODUCT.md`, section « Proof (verified) »). Cette référence n'apparaît pas sur les pages en ligne que j'ai lues.
- **« Indicateurs CSRD »** dans l'expertise Stratégie et pilotage (`Expertises.tsx`).
- **[Déduction]** Il s'agit du volet social (S) de l'ESG et de la CSRD, cohérent avec le fait connu que FrenchFlair ne fait pas d'environnemental.

### 2.11 Développement numérique, VR et IA en interne

- **LibVR.** « Application de réalité virtuelle pour Meta Quest qui permet de choisir et regarder des vidéos 360° de sensibilisation RSE, entièrement à la main, sans manettes ». Elle lit aussi des modules SCORM 1.2 et 2004 ou HTML5 (exports Storyline et Rise) hors ligne, sans LMS. Vidéos présentes : autisme (TMI), rétinopathie diabétique, sclérose en plaques ; scène « bureau » (`/home/rjacquet/FrenchFlair/LibVR/README.md`, `/home/rjacquet/FrenchFlair/LibVR/videos/`).
- **Moda.** Plateforme interne réservée aux adresses @frenchflair.pro, pour « accélérer le développement de jeux 3D / VR ». Elle génère des assets 3D par IA et Blender, édite des maps et exporte en GLB vers Unity ou Unreal. Scènes : bureau, open space, ascenseur, ville (`/home/rjacquet/FrenchFlair/Moda/README.md`, `/home/rjacquet/FrenchFlair/Moda/scenes/`).
- **JCD** et la plateforme de fiches produit : Next.js, Supabase, back-office, rapports de résultats (`/home/rjacquet/FrenchFlair/JCD/README.md` ; `PRD JCD`).
- **[Déduction]** FrenchFlair produit elle-même ses contenus VR, ses jeux, ses plateformes web gamifiées et ses modules e-learning (compatibilité SCORM). Elle peut répondre à des marchés de conception de serious game, d'e-learning ou de module VR **sur les thèmes handicap et inclusion**. Pour un e-learning sur un autre thème, je classerais en « peut apprendre ». Aucune source ne dit que FrenchFlair fournit un LMS ou héberge des formations pour des tiers.

---

## 3. Le simulateur OETH

### Ce qu'il est

- **Page publique.** Il est publié sur https://frenchflair.pro/oeth, avec le libellé « Simulateur DOETH, gratuit » dans le menu. Il est gratuit, sans inscription, et le calcul se fait dans le navigateur (`site/src/app/oeth/page.tsx`).
- **Back-end.** Un serveur Spring Boot avec PostgreSQL enregistre un compte rendu quand le visiteur télécharge le PDF ou prend rendez-vous (`/home/rjacquet/FrenchFlair/SimulateurOETH/README.md`).
- **Mentions.** Il est présenté « sans lien avec l'Urssaf ni l'Agefiph » (`simu`).
- **Démonstration autonome.** Une version de démonstration est publiée sur Netlify (`/home/rjacquet/FrenchFlair/simulateur-oeth-demo/netlify.toml`).

### Ce qu'il calcule

Constaté en ligne le 30/11/2026, avec un exemple de 250 salariés et 6 bénéficiaires, année 2026. Aucune donnée personnelle n'a été saisie. Les appels `/api/` ont été bloqués, si bien qu'aucun compte rendu n'a été transmis.

- **Contribution estimée :** de 49 200 à 61 600 €. Contribution brute de 55 395 €, taux d'emploi de 2,40 %, 9 bénéficiaires manquants sur 15 attendus, SMIC 2026 à 12,31 €.
- **Plafond des dépenses déductibles :** 5 540 € (10 % de la contribution brute). Plafond des achats au secteur adapté : 27 698 € (50 %), qui passerait à 75 % au-delà de 3 % de taux d'emploi.
- **Catégories déductibles affichées :** accessibilité ; maintien et reconversion ; accompagnement, sensibilisation et formation ; partenariats associatifs (jusqu'au 31/12/2029).
- **Leviers simulés :** bénéficiaires supplémentaires, main-d'œuvre achetée au secteur adapté, dépenses déductibles.
- **Scénarios pluriannuels de 2026 à 2033 :** rester sans accord, signer un accord de 3 ans, accord puis renouvellement. Les hypothèses portent sur les bénéficiaires gagnés et les départs.
- **Sorties :** synthèse DSN copiable ou exportable en CSV, rapport PDF, rendez-vous de 30 minutes sur Cal.com (`simu`).

### Produits présentés

Le bloc « Des pistes d'action à examiner » montre au plus trois produits. Ce ne sont « ni des devis, ni un avis sur leur éligibilité ».

- **Hors accord, les trois affichés sont :** **Serious Game**, **Road Show** et **1PAD · One Pill A Day**, dans la catégorie « Dépenses déductibles ».
- **Les dix autres, derrière « Voir 10 autres solutions » :** Ateliers Handisport, Expériences VR, Kit communication SEEPH, Atelier de sensibilisation, Atelier Langue des Signes, Quiz digital SEEPH, Flash Learning, Webinaire handicap, Newsletter handicap mensuelle, Jeu de plateau (en ligne).
- **Ordre et sélection.** Ils suivent l'ordre du référentiel `GAMME_FF`, filtré sur les catégories D2 et D3 hors accord, sur A25 (sensibilisation et pilotage plafonnés à 25 %) sous accord, et sur E (emploi direct) (`simu`, fonction `gamme`).
- **Contenu de chaque fiche :** « catégorie réglementaire potentielle », modalités, résultat visé (indicateur, horizon, base de ROI), avantages pour l'entreprise et pour les bénéficiaires, et fondement réglementaire. Ce fondement est presque toujours « Fiche 5, catégorie 3 : formation/sensibilisation des salariés ». L'Atelier LSF relève de la « catégorie 2 si l'action accompagne un salarié identifié ». Les prix sont masqués (`PRIX_PUBLIC = false`) (`simu`).
- **Ce que réduisent les produits :**
  - 13 des 14 produits s'imputent sur les **dépenses déductibles**, plafonnées à 10 % de la contribution brute.
  - **HANDI.JOBS** agit sur « l'assiette » : il réduit le nombre de bénéficiaires manquants et peut faire franchir le seuil de 3 % (`simu`).
  - L'étude de marché le résume ainsi : « 13 des 14 actions de votre gamme relèvent des dépenses déductibles […] Leur effet sur la facture est donc faible ; les gros leviers sont l'emploi direct, les achats au secteur adapté et les ECAP. Votre offre de conseil doit être construite sur ces leviers » (`étude`).

### Étude de marché

Le document est daté du 19/11/2026 et signé Sébastien Hugodot (`étude`).

- **Positionnement recommandé :** « le simulateur de sortie d'accord et de trajectoire 6 % ».
- **Cibles :** entreprises en fin d'accord agréé (tous les accords prennent fin au 31/12/2026), branches sorties d'accord (médicament, médico-social associatif), ETI de 250 à 1 000 salariés.
- **Secteur public :** il n'est jamais visé. Le FIPHFP n'est pas traité dans le simulateur, qui ne couvre que le régime Urssaf/Agefiph du privé.

---

## 4. Clients et références

### Noms cités

- **Clients de `site/PRODUCT.md` (« verified ») :** Amazon, KPMG, Action, THOM, L'Occitane, Vivendi, Canal+, Elior, Marionnaud, Emeria, Editis, Havas, Electro Depot, OGF (liste reprise dans `site/src/data/clients.ts`).
- **Bandeau de logos en ligne (accueil et contact), qui ajoute :** Thales, Arpège, Eiffage, Psychodon, Samsung, Foncia, LADAPT, Expleo, Un pas vers la vie, Handisport, Formula E, Canal+ Handi (`site/src/components/home/LogosBand.tsx` ; accueil en ligne).

### Résultats chiffrés publiés

- **Amazon :** sensibilisation handicap, 2 437 managers sensibilisés.
- **KPMG :** audit stratégique RSE, 24 directions métiers.
- **Action :** formations immersives VR, 87 % de complétion des modules D&I.
- **Emeria :** sensibilisation handicap en VR.

(source : `site/PRODUCT.md`)

- **Clients de 1PAD :** Action et Thom (`cat`).
- **Ambassade handicap :** 4,84/5 de satisfaction « sur un déploiement réel », client non nommé (`cat`).

### Indicateurs globaux

Ces chiffres sont incohérents d'une source à l'autre (voir la section 7) :

- **Site en ligne :** 98 % de satisfaction, +150 projets, 3 000 personnes formées, 11 000 sensibilisées (accueil en ligne ; `site/src/components/home/kpi.ts`).
- **`site/PRODUCT.md` :** 60 entreprises et plus depuis 2017, 240 projets et plus, 12 000 formés, 45 000 sensibilisés.

### Secteurs et tailles

- **Secteurs cités :** distribution (Amazon, Action, Marionnaud, Electro Depot, Thom, L'Occitane), audit et conseil (KPMG), médias et édition (Vivendi, Canal+, Editis, Havas), restauration collective (Elior), santé et médico-social privé (Emeria), BTP (Eiffage), industrie et défense (Thales, Expleo), services funéraires (OGF), immobilier (Foncia), sport (Formula E, Handisport), associations (LADAPT, Psychodon, Un pas vers la vie) (sources ci-dessus).
- **Tailles :** « grands groupes » d'abord (`site/PRODUCT.md`), mais aussi « PME, ETI, grands groupes » (`kpi.ts` ; `seeph26.ts`).
- **Acheteurs visés :** DRH, directeurs RSE, responsables diversité, missions handicap (`site/PRODUCT.md`).

### Clients publics

**Aucune trace.**

- **Site et dépôts :** aucune collectivité, aucun hôpital, aucune université, aucun ministère et aucun établissement public n'est cité. Le FIPHFP n'est mentionné que comme co-organisateur de la SEEPH (recherche dans `site/src` ; pages en ligne).
- **Données essentielles de la commande publique (DECP v3, data.economie.gouv.fr) :** aucun marché n'a pour titulaire le SIRET 82880116700010 ou le SIREN 828801167. Requêtes du 30/11/2026, contrôlées avec un autre SIRET qui renvoyait bien des résultats. Le jeu de données DECP n'est pas exhaustif, surtout pour les petits montants.
- **Recherche web :** aucun avis d'attribution BOAMP ou TED ne mentionne French Flair.

**[Déduction]** FrenchFlair n'a probablement aucune référence publique, et probablement aucune expérience de réponse aux appels d'offres. Le contexte OETH du public (FIPHFP, employeurs publics) n'est pas outillé.

---

## 5. Ce que FrenchFlair dit ne pas faire, et ce qui est hors champ

### Exclusions explicites

- **Environnement et écologie :** fait connu, donné par le demandeur. À noter qu'un profil tiers ancien affirme le contraire (voir la section 7).
- **Audit légal et certification :** « ne se substitue pas à un audit légal ou à une certification réglementaire » (`cat`, Diagnostic BOETH).
- **Validation administrative et juridique :** « ne se substitue pas […] à l'appréciation de l'administration (DRIEETS) ni à la validation juridique finale » (`cat`, Accord, Mission DOETH).
- **Intérim et recrutement réglementé :** HANDI.JOBS « ne constitue pas une agence d'intérim ni un cabinet de recrutement réglementé » (`cat`).
- **Formation certifiante :** le Serious Game et le Jeu de plateau ne constituent « pas une action de formation certifiante » (`cat`). Le Qualiopi couvre les seules actions de formation, sans bilans, VAE ni apprentissage (certificat).
- **Conformité d'accessibilité numérique :** 1PAD « ne garantit pas […] la conformité réglementaire, sociale, RSE ou d'accessibilité numérique » (`cat`).
- **Avis sur l'éligibilité OETH :** le simulateur ne donne « ni devis, ni avis sur l'éligibilité » ; « L'entreprise reste responsable de la validation de son traitement comptable, fiscal et OETH » (`simu` ; `cat`, JCD).
- **Multilingue :** non disponible pour JCD (`PRD JCD`).
- **Positionnement :** « Premium agency, not a campaigning association » (`site/PRODUCT.md`).

### Manifestement hors champ [Déduction]

Aucune source ne mentionne les sujets suivants :

- travaux d'accessibilité du bâti, maîtrise d'œuvre ;
- aménagement de poste matériel ;
- ergonomie au sens de l'ergonome certifié ;
- médecine et santé au travail ;
- prestations d'insertion de type SIAE, ESAT ou EA ;
- interprétariat LSF en continu, vélotypie, transcription ;
- accompagnement social individuel ;
- formation linguistique ;
- formation technique ou métier ;
- logiciels SIRH et paie ;
- audits financiers et comptables ;
- bilan carbone, environnement, achats verts ;
- pur événementiel logistique sans contenu inclusion (traiteur, location de salle, transport) ;
- impression en volume ;
- fourniture de matériel ;
- travail temporaire.

---

## 6. Vocabulaire

### Mots employés par FrenchFlair

Relevés dans `cat`, `acts.ts`, `seeph26.ts`, `Expertises.tsx` et `simu` :

- **Handicap et OETH :** handicap, Mission Handicap, référent handicap, OETH, DOETH, BOETH, RQTH, contribution Agefiph, accord handicap agréé, DRIEETS, IRP, achats handi-responsables, EA/ESAT/TIH, ECAP, maintien dans l'emploi, handicaps invisibles, troubles DYS, surdité, LSF, daltonisme, TSA, sclérose en plaques, rétinopathie, proche aidant.
- **Événements et temps forts :** SEEPH, DuoDay.
- **Diversité et inclusion :** D&I, diversité et inclusion, culture inclusive, biais inconscients, discriminations, sexisme, anti-racisme, harcèlement, identité de genre, orientation sexuelle, intergénérationnel.
- **QVCT :** QVCT, bien-être, accord QVCT, charge cognitive, stress, sédentarité.
- **Accessibilité :** accessibilité numérique, RGAA, ERP.
- **Formats :** sensibilisation, formation, atelier, webinaire, conférence, roadshow ou road show, serious game, jeu de rôle, réalité virtuelle (VR), immersion, micro-learning, e-learning, quiz, challenge digital, gamification, kit de communication, newsletter, ambassadeurs, mallettes, handisport, Handi-Olympiades.
- **Conseil :** diagnostic, feuille de route, plan d'action, pilotage, indicateurs, CSRD, ESG, marque employeur.

### Termes probables d'un acheteur public [Déduction]

Ces termes ne viennent d'aucune source. Ce sont des propositions de mots-clés.

**Correspondances directes :**

- « prestations de sensibilisation au handicap », « actions de sensibilisation des agents », « formation des encadrants / managers à l'accueil des personnes en situation de handicap » ;
- « animation de la SEEPH / semaine du handicap », « organisation d'événements de sensibilisation », « journée handisport » ;
- « accompagnement à la politique handicap », « assistance à maîtrise d'ouvrage (AMO) politique handicap », « diagnostic handicap », « élaboration d'un plan d'action handicap » ;
- « convention FIPHFP », « référent handicap », « maintien dans l'emploi des agents », « déclaration FIPHFP », « taux d'emploi légal », « BOETH » ;
- « formation diversité / lutte contre les discriminations », « prévention du sexisme et des violences sexistes et sexuelles (VSS) », « harcèlement », « égalité professionnelle femmes-hommes », « label Diversité / label Égalité (AFNOR) » ;
- « qualité de vie et des conditions de travail (QVCT) », « prévention des risques psychosociaux (RPS) », « ateliers bien-être », « gestion du stress » ;
- « accessibilité numérique », « audit RGAA », « formation RGAA », « accessibilité des ERP » ;
- « conception d'un serious game », « module e-learning », « réalité virtuelle », « dispositif immersif », « outil pédagogique ludique », « campagne de communication interne ».

**Codes CPV probables :**

- 80500000 (services de formation), 80530000 (formation professionnelle), 80570000 (formation au développement personnel) ;
- 79952000 (services d'événements) ;
- 79411000 / 79414000 (conseil en gestion, conseil en ressources humaines) ;
- 79342200 (services de promotion) ;
- 72212000 (programmation de logiciels d'application) ;
- 85312320 (services de conseils).

**Pièges de vocabulaire :**

- « Handicap » apparaît aussi dans des marchés de transport adapté, d'aide humaine, d'auxiliaires de vie scolaire (AESH), de travaux PMR, d'interprétariat LSF et d'achats réservés EA/ESAT (article L2113-12 du code de la commande publique).
- « Sensibilisation » apparaît aussi dans des marchés d'environnement, de tri des déchets, de sécurité routière, de cybersécurité et de prévention santé.

---

## 7. Contradictions entre sources et informations datées

1. **Adresse.** Le site indique 130 rue de Lourmel, 75015 (mentions légales, contact). Le certificat Qualiopi et le registre indiquent 2 place de l'Amphithéâtre, 75014. Dans un dossier de candidature, c'est l'adresse du Kbis et du registre qui compte.
2. **Indicateurs.** `site/PRODUCT.md` donne 240+ projets, 12 000 formés et 45 000 sensibilisés. Le site en ligne et `kpi.ts` donnent +150 projets, 3 000 formés et 11 000 sensibilisés. Le site dit « Dix ans de terrain » alors que l'entreprise a été créée en 2017, ce qui fait neuf ans en 2026.
3. **Effectif.** Le registre déclare 6 à 9 salariés (2024). Le site présente 18 personnes en ligne, 20 au dépôt.
4. **Équipe.** Lucas Gonzalez et Léa Bridou figurent au dépôt mais pas en ligne. Le dépôt est en avance.
5. **Simulateur.** La version en ligne (`/oeth/simulateur.html`, identique à `site/public/oeth/simulateur.html`) présente 13 produits, sans HANDI.JOBS. Le dépôt `SimulateurOETH` et la démonstration Netlify en ont 14, avec HANDI.JOBS. Le dépôt est en avance.
6. **Prix.** Ils sont masqués partout parce qu'ils sont déclarés « FAUX » (`cat`). Les tarifs JCD diffèrent entre le PRD (4 500 / 9 000 / 15 000 €) et le catalogue (4 500 / 7 500 / 9 500 €). Les prix du référentiel du simulateur diffèrent eux aussi : HANDI.JOBS à 3 000 € contre 2 500 € au catalogue (`simu` ; `cat`).
7. **Modalités.** Plusieurs fiches portent la pastille « Présentiel » alors que le produit est à distance ou en ligne : Quiz digital SEEPH, Newsletter, HANDI.JOBS, Flash Learning (« sans déplacement ») (`cat`).
8. **Profil makesense.** Une page tierce décrit French Flair comme accompagnant « les entreprises dans leur stratégie handicap » mais avec la mission « design eco-responsible products and services » (https://jobs.makesense.org/en/projects/french-flair-4515). Cela contredit le fait connu que FrenchFlair ne fait pas d'environnemental. Il s'agit probablement d'un texte ancien ou générique.
9. **Informations datées :**
   - SEEPH 2026 du 16 au 22 novembre, « calendrier déjà réservé à 60 % » (`seeph26.ts`) : passé à la date de la recherche.
   - Certificat Qualiopi publié valable à partir du 08/01/2027.
   - Fin des accords agréés au 31/12/2026 (`étude`).
   - Le catalogue est issu de `ff_produits_2026-08-24.json` (`cat`, en-tête).
   - Le référentiel du simulateur a été relevé le 2026-11-17 (`simu`).
10. **Pages et visuels.** La page `/seeph26` répond en ligne mais n'est pas dans le sitemap. Une section Expertises porte encore « Section réservée · contenu à fournir » dans le code (`Expertises.tsx`). Le chiffre « PAYS » de la page réalisations s'affiche vide (en ligne).

---

## 8. Questions à poser au demandeur

Elles sont classées par importance pour le tri des appels d'offres.

### Décisives

1. **Volonté et capacité de répondre à des marchés publics.** FrenchFlair a-t-elle déjà répondu à un appel d'offres, ou en a-t-elle remporté un, même en sous-traitance ? Dispose-t-elle de références publiques, même hors site : collectivité, hôpital, université, ministère, établissement public, ou employeur public relevant du FIPHFP ?
2. **Taille de marché.** Quel montant minimal vaut une réponse, et quel montant maximal FrenchFlair peut-elle porter seule ? Quel est le chiffre d'affaires annuel, souvent exigé avec un minimum égal à deux fois le montant du marché ? Quel volume maximal de sessions ou de participants sur un an ? Les accords-cadres multi-attributaires et à bons de commande sont-ils acceptés ?
3. **Géographie.** Les interventions en présentiel hors Île-de-France sont-elles réalistes pour un marché récurrent (tous les mois dans une région, par exemple) ? Les DROM ? Le réseau d'animateurs est-il salarié ou freelance ? Les sites indiquent « partout en France » mais ne citent aucune implantation.
4. **Thèmes voisins.** Pour chacun, la réponse attendue est « on le fait », « on peut l'apprendre ou le sous-traiter » ou « on refuse » :
   - égalité femmes-hommes (plan d'action, index, label Égalité) ;
   - VSS, harcèlement sexuel ;
   - RPS et santé mentale ;
   - laïcité et fait religieux ;
   - lutte contre le racisme et l'antisémitisme ;
   - LGBT+ ;
   - accessibilité numérique (audit RGAA et non seulement formation) ;
   - accessibilité ERP (diagnostic et non seulement formation) ;
   - marque employeur ;
   - coaching individuel ;
   - recrutement (cabinet) ;
   - bilan social et index ;
   - CSRD, volet social ;
   - prévention de l'usure professionnelle et seniors ;
   - aidants ;
   - inclusion des jeunes et des quartiers.

   Les fiches disent que les formats sont transposables, mais rien ne dit que FrenchFlair vend ces sujets.
5. **Sous-traitance et groupements.** FrenchFlair accepte-t-elle d'être sous-traitante, cotraitante ou mandataire ? Y a-t-il des partenaires habituels : formateurs sourds, clubs handisport, ergonomes, interprètes LSF, auditeurs RGAA, psychologues du travail ?

### Importantes

6. **Formats de marché fréquents.** FrenchFlair veut-elle se positionner sur la conception de serious games, de modules e-learning ou de contenus VR pour des thèmes hors handicap ? Sur la livraison de modules SCORM pour le LMS d'un acheteur ? Sur la maintenance de plateformes ?
7. **Langues.** Peut-elle intervenir en anglais ou dans une autre langue ?
8. **Organisation d'événements purs.** Prend-elle des marchés de type « organisation de la semaine du handicap » qui incluent logistique, traiteur et prestataires techniques ?
9. **Qualiopi.** Le certificat en cours (avant celui du 08/01/2027) est-il valide et peut-il être produit ? Quels sont les numéros et dates exacts ? L'adresse du siège à déclarer est-elle celle du 75014 ou du 75015 ?
10. **Effectif réel et profils.** Combien de consultants et formateurs, quels diplômes et certifications individuelles (CV demandés en mémoire technique) ? Le « directeur conseil » est-il une personne ou une fonction ?
11. **Indicateurs à retenir.** Quels chiffres sont validés pour un mémoire technique : 150 ou 240 projets, 3 000 ou 12 000 formés ? Les noms et chiffres des références KPMG, Amazon et Action peuvent-ils être cités, et ces clients peuvent-ils fournir une attestation ?

### Utiles

12. **Prix réels.** Les prix « faux » doivent être remplacés par une fourchette de jour-homme ou de session, pour juger la cohérence avec les estimations des avis.
13. **Durée d'engagement.** Les marchés pluriannuels de 3 ou 4 ans sont-ils acceptés ? 1PAD est vendu sur 36 mois.
14. **Secteurs à éviter.** Y en a-t-il, par exemple défense ou administration pénitentiaire ?
15. **Exclusions explicites à confirmer.** Interprétariat LSF continu, aménagement matériel de poste, travaux d'accessibilité, médecine du travail et intérim sont-ils bien hors champ ?
16. **Sens du mot « environnemental ».** Le refus de l'environnemental couvre-t-il aussi la « RSE globale » (diagnostic RSE complet, rapport de durabilité) ou seulement le volet écologique ?
