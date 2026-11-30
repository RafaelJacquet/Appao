# Appao v1 — document de conception

Date : 27 novembre 2026. Source : « Appao – Présentation du projet.docx » (racine du
dépôt) et les décisions prises en conversation avec le développeur du site.

Dans ce document, **« décidé »** signale une décision du demandeur ; **« choix du
concepteur »** signale une décision prise pour lui, qu'il peut encore corriger.

## 1. Intention

FrenchFlair est un cabinet de conseil RSE (Diversité & Inclusion, Handicap, QVCT,
formation, dispositifs VR). Répondre aux appels d'offres publics demande aujourd'hui
de lire le BOAMP à la main. Appao fait cette veille à la place des experts : il
collecte les avis, écarte le bruit, classe le reste, et ne sollicite l'humain que
pour dire GO ou NO-GO. Chaque décision humaine rend le tri suivant plus précis.

Principes repris du document source : automatiser tout ce qui peut l'être, solliciter
l'humain au bon moment, aucune formation nécessaire, ne stocker que le strict
nécessaire.

## 2. Périmètre

**Dans la v1 (décidé)** : étapes 1 à 4 du document source (collecte, tri par
mots-clés, tri par l'IA, décision GO / NO-GO) et l'administration.

**Hors v1** :

- étape 5 (aide à la candidature, formulaires pré-remplis) et étape 6 (suivi des
  réponses, e-mails) : prévues plus tard ;
- tout déploiement : la v1 tourne uniquement en local sur le poste du développeur
  (décidé) ;
- téléchargement et lecture du dossier de consultation (cahier des charges) : le
  BOAMP ne publie que l'avis, les documents sont sur les plateformes des acheteurs ;
- recherche de décisions passées par ressemblance (embeddings) : écartée pour
  l'instant.

**Ce qui ferait de la v1 un échec même si elle fonctionne** :

- une bonne offre écartée par l'IA ou par une règle apprise sans que personne
  puisse voir pourquoi ni la récupérer (les offres écartées par mots-clés font
  exception, voir 4.2) ;
- une interface qui demande une explication pour être utilisée ;
- une base qui grossit avec des avis écartés conservés en entier ;
- une réinitialisation déclenchable par un clic accidentel.

## 3. Utilisateurs et droits

| Rôle | Qui | Peut faire |
|---|---|---|
| Administrateur | le développeur du site | tout : collecte manuelle, mots-clés, fiche contexte, comptes, vidage des offres, et aussi décider |
| Validateur | les experts RSE | décider GO / NO-GO, reprendre une offre écartée, tout consulter |
| Lecteur | tous les employés | tout consulter en lecture seule, sauf l'administration |

Connexion par e-mail et mot de passe. Pas d'inscription libre : l'administrateur
crée les comptes et attribue le rôle (choix du concepteur). Le premier compte
administrateur est créé par un script en ligne de commande à partir de variables
d'environnement.

## 4. Le circuit d'une offre

### 4.1 Collecte

Source : l'API open data du BOAMP (Opendatasoft), vérifiée le 27/11/2026 :

- `https://boamp-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/boamp/records`
- sans clé ; 100 enregistrements maximum par appel (`limit=300` renvoie une erreur
  400), pagination par `offset`, tri par `order_by=dateparution desc` ;
- champs utiles : `idweb` (identifiant, ex. `26-114493`), `objet`, `nomacheteur`,
  `dateparution` (date sans heure), `datelimitereponse`, `nature`
  (ex. `APPEL_OFFRE`), `etat` (ex. `RECTIFICATIF`), `annonce_lie` (avis d'origine
  d'un rectificatif), `descripteur_libelle`, `type_marche`, `code_departement`,
  `url_avis`, `donnees` (l'avis complet, JSON en chaîne, environ 30 Ko).

Deux déclencheurs, **un seul et même circuit** (décidé) :

- **automatique** à 7h et 19h, heure de Paris ;
- **manuel**, bouton administrateur « Collecter les 300 derniers avis » (3 appels
  de 100).

La collecte automatique récupère tous les avis dont la date de parution est
postérieure ou égale à celle de la dernière collecte réussie ; s'il n'y en a jamais
eu, elle prend les 300 derniers (choix du concepteur). Un avis dont l'`idweb` est
déjà connu, sous n'importe quel statut, n'est jamais retraité : relancer une
collecte ne coûte rien en IA.

Choix du concepteur : seuls les **avis de marché** (appels à concurrence) et leurs
rectificatifs entrent dans le circuit. Les avis d'attribution et autres résultats
sont ignorés sans être enregistrés ; ils serviront à l'étape 6. Le document source
dit « on récupère tout » : c'est respecté pour tous les avis auxquels on peut
répondre.

Une seule collecte à la fois : un second déclenchement pendant qu'une collecte
tourne est refusé avec un message clair.

### 4.2 Tri par mots-clés

Gratuit, sans IA. La recherche porte sur l'objet, les descripteurs et le texte de
l'avis, sans tenir compte de la casse ni des accents, sur des mots entiers ou des
expressions.

- Aucun mot trouvé : l'offre part en poubelle, **seul son numéro est conservé**.
- Au moins un mot trouvé : l'offre passe au tri par l'IA ; les mots trouvés sont
  conservés pour être affichés.

Conséquence assumée, conforme au document source (choix du concepteur) : une offre
écartée par mots-clés n'est ni listée ni récupérable, et ajouter un mot plus tard
ne fait pas revenir les avis déjà écartés. Le filtre doit donc rester large ; pour
tout retraiter après une refonte de la banque, il reste « Vider les offres » puis
une collecte.

La banque est livrée avec environ 120 mots tirés des métiers FrenchFlair (choix du
concepteur), modifiable par l'administrateur : ajout, suppression, désactivation.
L'interface prévient si la banque passe sous 100 mots actifs, sans bloquer.

### 4.3 Tri par l'IA

Un appel à l'API Claude par offre retenue. L'IA reçoit la fiche contexte (section 5)
et le texte de l'avis, et renvoie une réponse structurée :

| Classement | Destination | Ce qui est produit | Ce qui est conservé |
|---|---|---|---|
| Peut faire | liste « À décider » | résumé, infos clés | offre complète, lien BOAMP |
| Peut apprendre (ou s'associer) | liste « À décider », onglet à part (décidé) | idem + court argumentaire | idem + argumentaire |
| Ne peut pas | poubelle | une raison en une phrase, et la règle apprise appliquée s'il y en a une | id de l'avis, client, raison, règle |

Infos clés extraites : date limite, client, lieu, sur place / à distance / mixte,
durée du marché, montant estimé s'il est indiqué.

L'IA donne aussi un **niveau de confiance** de 0 à 100. En dessous de 60, la
confiance est dite faible (seuil réglable, choix du concepteur) : l'offre est
signalée dans « À décider ». Une offre classée « ne peut pas » part toujours en
poubelle, mais si la confiance est faible elle est signalée « à vérifier » en tête
de la page « Écartées », avec un filtre dédié.

Si l'appel échoue pour une offre (panne, quota), elle reste en attente de tri et
est retentée à la collecte suivante ; la collecte continue pour les autres. Sans
clé d'API configurée, la collecte s'arrête après le tri par mots-clés avec un
message explicite, et les offres retenues attendent.

### 4.4 Décision GO / NO-GO

Réservée aux validateurs et à l'administrateur.

- **GO** : l'offre passe dans « Retenues ». Elle y reste, complète, en attendant
  l'étape 5. Un validateur ou l'administrateur peut annuler un GO : l'offre
  revient dans « À décider », où un NO-GO redevient possible dans les conditions
  normales (choix du concepteur).
- **NO-GO** : une phrase de justification est obligatoire. L'offre part en
  poubelle (id, client, raison) et la phrase produit aussitôt une règle apprise
  (section 5).

Une offre « à décider » dont la date limite est dépassée part en poubelle avec la
raison « date limite dépassée » (numéro, client, raison). Elle ne crée pas de
règle et ne sert pas d'exemple à l'IA. Les offres retenues ne sont pas concernées
(choix du concepteur).

### 4.5 Avis rectificatifs (choix du concepteur)

- L'offre d'origine est en attente de tri : elle garde l'avis et l'adresse d'origine, le texte du rectificatif s'ajoute à la suite (la date limite n'est remplacée que par une date structurée), elle est marquée « modifiée » (donc jamais écartée pour date dépassée) et sera triée normalement.
- L'offre d'origine est « à décider » ou « retenue » : son contenu est mis à jour,
  l'IA refait le classement, le résumé et les infos clés, l'offre est marquée
  « modifiée ». Elle peut passer de « peut faire » à « peut apprendre » ou
  l'inverse. Une offre déjà montrée à un humain n'est jamais écartée
  automatiquement : si l'IA la classerait désormais « ne peut pas », elle reste
  en place avec cet avis affiché. Une décision GO déjà prise est conservée.
- L'offre d'origine est en poubelle, ou inconnue : le rectificatif est enregistré
  comme écarté (numéro seul), sans appel à l'IA.

### 4.6 Reprendre une offre écartée

Les règles apprises s'appliquent immédiatement (section 5) ; il faut donc pouvoir
rattraper une erreur. Sur la page « Écartées », un validateur ou l'administrateur
peut cliquer « Reprendre » sur une offre écartée par l'IA ou par un NO-GO : Appao
recharge l'avis depuis le BOAMP par son numéro, refait le résumé et place l'offre
dans « À décider », marquée « reprise ». Les offres écartées par mots-clés ne sont
pas listées (on n'en garde que le numéro).

Détail de la reprise (choix du concepteur) : l'IA reclasse l'offre entre « peut
faire » et « peut apprendre » sans pouvoir l'écarter de nouveau. L'ancienne
décision d'écart est effacée, donc elle ne sert plus d'exemple. Si une règle
apprise était responsable, elle est marquée « contestée » dans la fiche contexte :
l'administrateur qui reprend l'offre se voit proposer de la désactiver tout de
suite ; pour un validateur, la règle reste active et l'administrateur voit le
signalement.

## 5. La fiche contexte

Solution retenue (décidé) : une fiche en trois couches, assemblées à chaque appel
à l'IA.

1. **Le socle**. Texte rédigé par un humain : ce que FrenchFlair fait, ce qu'elle
   ne fait pas (rappel du document source : **pas d'environnemental / écologique**),
   ses contraintes. Seul l'administrateur le modifie. Le demandeur
   fournira les informations sur FrenchFlair une fois l'outil construit, et le
   socle définitif sera rédigé à ce moment-là (décidé). En attendant, la v1 est
   livrée avec un socle provisoire court, clairement marqué « provisoire » dans
   l'interface, suffisant pour tester le circuit.
2. **Les règles apprises**. Après chaque NO-GO, l'IA transforme la phrase de
   justification en une règle courte et réutilisable (exemple : « Écarter si le
   délai de réponse est inférieur à 10 jours »). La règle est **active
   immédiatement, sans validation** (décidé). Elle s'applique aux tris à venir,
   y compris aux offres en attente de tri ; les offres déjà dans « À décider » ne
   sont pas retriées (choix du concepteur). Elle garde le lien vers la décision
   d'origine (numéro de l'avis, client, phrase d'origine, auteur, date). Dans la
   page de la fiche, l'administrateur peut la modifier, la désactiver ou la
   supprimer. Si la phrase ne se généralise pas (« pas le temps cette semaine »),
   l'IA peut ne pas créer de règle ; la décision reste enregistrée.
3. **Les dernières décisions**. Les GO récents (objet, client, classement) et les
   NO-GO récents (client, raison) servent d'exemples à l'IA. Les 30 plus récents
   (choix du concepteur).

Toute offre écartée automatiquement affiche la raison et, le cas échéant, la règle
responsable, avec un lien vers cette règle.

Les GO ne créent pas de règle : ils n'alimentent que la couche 3 (choix du
concepteur).

## 6. Administration

Réservée à l'administrateur. Cinq zones :

- **Collecte** : bouton « Collecter les 300 derniers avis », avec la progression
  et le résultat (reçus, nouveaux, écartés par mots-clés, écartés par l'IA,
  retenus) ; historique des collectes automatiques et manuelles, erreurs
  comprises.
- **Mots-clés** : la banque, modifiable.
- **Fiche contexte** : le socle modifiable, la liste des règles apprises, un
  aperçu des dernières décisions.
- **Comptes** : créer un compte, changer un rôle, désactiver un compte.
- **Vider les offres** (décidé, un seul bouton) : efface les offres, les décisions,
  toutes les poubelles, les règles apprises et l'historique des collectes.
  **Conserve** les comptes, les mots-clés et le socle de la fiche. Déroulé : le
  bouton ouvre un récapitulatif chiffré de ce qui sera supprimé, puis demande de
  taper `RÉINITIALISER` pour activer la confirmation. Refusé si une collecte est
  en cours.

## 7. Pages et apparence

Direction retenue sur maquette (décidé) : **« Registre »**. Fond blanc, navigation
horizontale en haut, les offres dans un tableau, une ligne s'ouvre au clic pour
montrer le résumé, les infos clés, les liens et les boutons GO / NO-GO. Le violet
FrenchFlair (`#4B0090`) est réservé aux actions et aux états ; l'encre est le
violet très sombre de la marque (`#1A0033`) ; pas de gris, les tons neutres sont
des transparences de ce violet. Police : Plus Jakarta Sans (celle du site
FrenchFlair). La maquette de référence est conservée dans
`.superpowers/brainstorm/` (`directions-visuelles.html`, section B).

Pages :

| Page | Contenu |
|---|---|
| Connexion | e-mail, mot de passe |
| À décider | tableau des offres ; filtres Toutes / Peut faire / Peut apprendre ; colonnes offre et client, classement, lieu, date limite, confiance ; tri par date limite par défaut ; dates limites à moins de 7 jours mises en avant ; offres à faible confiance signalées |
| Retenues | les offres GO, avec qui a décidé et quand |
| Écartées | offres écartées par l'IA ou par NO-GO : client, raison, règle, date ; bouton « Reprendre » |
| Tableau de bord | compteurs sur une période : avis collectés, écartés par mots-clés, écartés par l'IA, à décider, GO, NO-GO ; date de la dernière collecte |
| Administration | les zones de la section 6 |

Textes de l'interface en français, à la voix active, sans jargon. Chaque écran vide
dit quoi faire (exemple : « Aucune offre à décider. La prochaine collecte a lieu à
19h. »). L'interface fonctionne au clavier et sur un écran de téléphone.

## 8. Données conservées

Conforme au tableau « Ce que l'on conserve » du document source.

| Statut | Données |
|---|---|
| Écartée par mots-clés | numéro de l'avis |
| Écartée par l'IA | numéro, client, raison, règle appliquée |
| NO-GO | numéro, client, phrase de justification, auteur, date |
| En attente de tri, à décider, retenue | avis complet, mots trouvés, résumé, infos clés, argumentaire, confiance, lien BOAMP |

Pas de purge automatique en v1 : les poubelles sont minuscules, et la durée de
conservation reste un point ouvert du document source (choix du concepteur).

## 9. Technique

Approches envisagées :

1. **Next.js + Supabase en local** : retenue. Même base que le projet JCD de
   FrenchFlair (Next.js 16, React 19, Tailwind 4, Supabase, hébergé sur Coolify
   avec `next start`), donc mêmes habitudes et même hébergement plus tard.
   Supabase apporte les comptes, les rôles et la base Postgres. Docker est déjà
   installé sur le poste.
2. Next.js + fichier SQLite, sans Supabase : plus léger à lancer, mais il faudrait
   écrire la gestion des comptes et migrer la base au déploiement.
3. Site et programme de collecte séparés : deux choses à lancer et à maintenir,
   disproportionné pour un outil interne.

Le demandeur a laissé ce choix au concepteur.

Décisions techniques (choix du concepteur) :

- TypeScript, App Router, Tailwind 4 ; composants écrits pour le projet, sans kit
  d'interface générique.
- Supabase local lancé par `npx supabase start` ; schéma en migrations SQL ; droits
  par rôle appliqués dans la base (RLS) en plus des contrôles côté serveur.
- Le circuit (collecte, tris, règles) est du code serveur pur, indépendant de
  l'interface, appelé à la fois par le bouton administrateur et par le
  planificateur.
- Planification 7h / 19h (Europe/Paris) dans le processus Next.js lui-même, ce qui
  fonctionne en local comme avec `next start`. Elle ne tourne que quand
  l'application est lancée.
- IA : SDK officiel `@anthropic-ai/sdk`, clé dans `ANTHROPIC_API_KEY`, modèle
  réglable par variable d'environnement, réponses structurées validées avant
  enregistrement.
- Tests automatiques sur le circuit : filtre par mots-clés, dédoublonnage,
  rectificatifs, droits par rôle, vidage. L'API BOAMP et l'API Claude sont
  simulées dans les tests.
- Aucun fichier de déploiement en v1.

## 10. Laissé au constructeur

- Le schéma exact des tables et le découpage du code.
- Le choix du modèle Claude par défaut et la rédaction des consignes données à
  l'IA.
- La liste initiale des ~120 mots-clés, à soumettre au demandeur, et le socle
  provisoire.
- Le nombre d'offres traitées en parallèle par l'IA et la gestion fine des
  reprises après erreur.
- Le détail visuel au-delà de la maquette B.

## 11. Points ouverts, sans effet sur la v1

- Durée de conservation des poubelles et des offres en attente.
- Destinataires des e-mails de notification (étape 6).
- Formulaires administratifs à pré-remplir (étape 5).
